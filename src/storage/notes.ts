import { db, get, put } from './db';
import type { Asset, Binding, Draft, Lease, NoteRecord, Video } from '../models';
import { filename } from '../utils';

export class LostLease extends Error { constructor() { super('Editing moved to another view. Your draft was preserved.'); } }
export class Conflict extends Error { constructor(public disk: string) { super('This file changed outside TubeJot. Choose which version to keep.'); } }
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('tubejot-notes') : null;
export const events = channel;
export const announce = (id: string) => channel?.postMessage({ id });
const leaseValid = (current: Lease | undefined, lease: Lease) => current?.owner === lease.owner && current.epoch === lease.epoch && current.expires > Date.now();

export async function claim(id: string, owner: string, force = false): Promise<Lease | null> {
  const store = await db(), tx = store.transaction('leases', 'readwrite'); const current: Lease | undefined = await tx.store.get(id);
  if (!force && current && current.owner !== owner && current.expires > Date.now()) { await tx.done; return null; }
  if (!force && current?.owner === owner && current.expires > Date.now()) { await tx.done; return current; }
  const next: Lease = { owner, epoch: crypto.randomUUID(), expires: Date.now() + 12000 }; await tx.store.put(next, id); await tx.done; announce(id); return next;
}
export async function heartbeat(id: string, lease: Lease): Promise<boolean> {
  const tx = (await db()).transaction('leases', 'readwrite'); const current: Lease | undefined = await tx.store.get(id);
  if (!leaseValid(current, lease)) { await tx.done; return false; }
  await tx.store.put({...current!, expires: Date.now() + 12000}, id); await tx.done; return true;
}
export async function release(id: string, lease: Lease) {
  const tx = (await db()).transaction('leases', 'readwrite'); const current = await tx.store.get(id);
  if (current?.epoch === lease.epoch) await tx.store.delete(id); await tx.done; announce(id);
}
export async function preserve(id: string, owner: string, markdown: string, reason: string, baseline?: {base:string|undefined;savedBase:string|undefined}) {
  const draft: Draft = { markdown, owner, reason, savedAt: Date.now(), ...(baseline?{base:baseline.base,savedBase:baseline.savedBase,baseKnown:true}:{}) };
  await (await db()).put('drafts', draft, `${id}:${owner}`);
}
export async function drafts(id: string): Promise<Draft[]> { const all: Draft[] = await (await db()).getAll('drafts'); return all.filter(d => d.owner.startsWith(id + ':')&&d.reason!=='Before automatic recovery').sort((a, b) => b.savedAt - a.savedAt); }
export async function clearDraft(id: string, owner: string, savedMarkdown: string) {
  const tx=(await db()).transaction('drafts','readwrite'),key=`${id}:${owner}`,draft=await tx.store.get(key);
  if(draft?.markdown===savedMarkdown)await tx.store.delete(key);
  await tx.done;
}
// A timestamp alone cannot decide between an old owner's draft and a newer
// saved note. Resume only when the draft's recorded starting content matches.
export function resumableDraft(candidates:Draft[],record:NoteRecord|undefined):Draft|undefined {
  if(record?.vaultConflict!==undefined)return;
  const d=candidates.find(candidate=>candidate.markdown!==record?.markdown);
  if(d?.baseKnown&&d.savedBase===record?.markdown&&d.savedAt>(record?.updatedAt??0)&&d.base===(record?.pendingVault?record.vaultBase:record?.markdown))return d;
  if(!record?.pendingVault||record.vaultBase===undefined)return;
  const previous=candidates.find(d=>d.reason==='Last synced Vault note'&&d.markdown===record.vaultBase);
  if(!previous||!candidates.some(d=>d.reason==='Editing taken over by another view'&&d.markdown===record.markdown&&d.savedAt<record.updatedAt))return;
  if(candidates.some(d=>d.savedAt>record.updatedAt&&d.markdown!==record.markdown&&d.markdown!==previous.markdown))return;
  // The known stale copy must be wholly contained in the complete version.
  // Diverging text remains a conflict; a newer timestamp alone is insufficient.
  const lines=(text:string)=>text.split('\n').map(line=>line.trimEnd()).filter(line=>line.trim());
  const old=lines(record.markdown),complete=lines(previous.markdown);let index=0;
  for(const line of complete)if(line===old[index])index++;
  return old.length>0&&complete.length>old.length&&index===old.length?previous:undefined;
}
export function recoveryChoices(candidates:Draft[],record:NoteRecord|undefined):Draft[]{
  return candidates.filter(d=>d.markdown!==record?.markdown&&!(d.reason==='Editing taken over by another view'&&d.savedAt<=(record?.updatedAt??0)));
}
export async function withNoteLock<T>(id: string, work: () => Promise<T>): Promise<T> {
  return navigator.locks.request(`tubejot:${id}`, work);
}
export async function binding(id: string): Promise<Binding> { return await get<Binding>(`binding:${id}`) || { mode: 'local' }; }
export class VaultAccessError extends Error { constructor(){super('Vault permission required. Changes are kept in this browser until access is restored.');} }
export const isVaultAccessError=(error:unknown)=>error instanceof VaultAccessError||['NotAllowedError','SecurityError'].includes((error as DOMException)?.name);
async function readVaultNote(b:Binding):Promise<NoteRecord>{
  if(!b.file||await b.file.queryPermission({mode:'readwrite'})!=='granted')throw new VaultAccessError();
  try{const file=await b.file.getFile();return {markdown:await file.text(),revision:file.lastModified,updatedAt:file.lastModified};}
  catch(error){if((error as DOMException).name==='NotFoundError')throw new Error('The Vault file is missing or was moved. Open Note storage to locate it again.');throw error;}
}
export async function readNote(id:string):Promise<NoteRecord|undefined>{
  return withNoteLock(id,async()=>{
  const b=await binding(id),store=await db();if(b.mode!=='vault')return store.get('notes',id);
  const mirror:NoteRecord|undefined=await store.get('notes',id);
  // Legacy views could save an older taken-over draft over the browser mirror.
  // Keep its original Vault baseline available to the existing recovery picker.
  if(mirror?.pendingVault&&mirror.vaultBase!==undefined&&mirror.vaultBase!==mirror.markdown&&(await drafts(id)).some(d=>d.markdown===mirror.markdown&&d.reason==='Editing taken over by another view')){
    const owner=`${id}:vault-base`;
    await store.put('drafts',{markdown:mirror.vaultBase,owner,reason:'Last synced Vault note',savedAt:mirror.updatedAt},`${id}:${owner}`);
  }
  let disk:NoteRecord;
  try{disk=await readVaultNote(b);}catch(error){if(!isVaultAccessError(error))throw error;const cached=await store.get('notes',id);if(cached)return {...cached,vaultUnavailable:true};throw new VaultAccessError();}
  const tx=store.transaction(['notes','drafts'],'readwrite'),cached:NoteRecord|undefined=await tx.objectStore('notes').get(id);
  if(cached?.pendingVault){await tx.done;return {...cached,vaultUnavailable:!b.root||await b.root.queryPermission({mode:'readwrite'})!=='granted',vaultConflict:disk.markdown!==cached.vaultBase&&disk.markdown!==cached.markdown?disk.markdown:undefined};}
  if(cached&&cached.markdown!==disk.markdown){const owner=`${id}:external:${cached.updatedAt}`;await tx.objectStore('drafts').put({markdown:cached.markdown,owner,reason:'Saved note before Vault changed',savedAt:cached.updatedAt},`${id}:${owner}`);}
  await tx.objectStore('notes').put(disk,id);await tx.done;return disk;
  });
}
async function keepPendingNote(id:string,markdown:string,base:string|undefined,lease:Lease):Promise<NoteRecord>{
  const tx=(await db()).transaction(['leases','notes'],'readwrite');
  if(!leaseValid(await tx.objectStore('leases').get(id),lease)){tx.abort();await tx.done.catch(()=>{});throw new LostLease();}
  const old:NoteRecord|undefined=await tx.objectStore('notes').get(id);
  const next:NoteRecord={markdown,revision:(old?.revision||0)+1,updatedAt:Date.now(),pendingVault:true,vaultBase:base};
  await tx.objectStore('notes').put(next,id);await tx.done;announce(id);return next;
}
async function syncAssets(id:string,markdown:string,b:Binding){
  const store=await db();
  for(const match of markdown.matchAll(/!\[[^\]]*\]\(tubejot-assets\/([\w.-]+)\)/g)){
    const key=`${id}:${match[1]}`,asset=await store.get('assets',key) as (Asset&{pendingVault?:boolean})|undefined;
    if(!asset?.pendingVault)continue;
    const dir=await assetDirectory(b,true),file=await dir.getFileHandle(asset.name,{create:true}),writer=await file.createWritable();
    try{await writer.write(asset.blob);await writer.close();}catch(error){await writer.abort().catch(()=>{});throw error;}
    await store.put('assets',{...asset,pendingVault:false},key);
  }
}
// The lock serializes transfer + writes across views. The lease is checked inside the
// transaction and immediately before a Vault commit, so stale delayed saves cannot win.
export async function saveNote(id: string, markdown: string, base: string | undefined, lease: Lease, expected?:{savedBase:string|undefined}): Promise<NoteRecord> {
  return withNoteLock(id, async () => {
    const store = await db(); if (!leaseValid(await store.get('leases', id), lease)) throw new LostLease();
    const b = await binding(id);
    if(b.mode==='vault'){const cached=await store.get('notes',id),savedBase=expected?expected.savedBase:base;if(cached?.markdown!==savedBase&&cached?.markdown!==markdown)throw new Conflict(cached?.markdown??'');}
    if (b.mode === 'vault') {
      try {
        const current=await readVaultNote(b);if(current.markdown!==base&&current.markdown!==markdown)throw new Conflict(current.markdown);
        await syncAssets(id,markdown,b);
        const writable=await b.file!.createWritable();
        try {
          await writable.write(markdown);
          const disk=await b.file!.getFile();if(await disk.text()!==base&&await disk.text()!==markdown)throw new Conflict(await disk.text());
          if(!leaseValid(await store.get('leases',id),lease))throw new LostLease();await writable.close();
        }catch(error){await writable.abort().catch(()=>{});throw error;}
        const file=await b.file!.getFile(),result={markdown,revision:file.lastModified,updatedAt:file.lastModified};
        await store.put('notes',result,id);announce(id);return result;
      }catch(error){if(isVaultAccessError(error))return keepPendingNote(id,markdown,base,lease);throw error;}
    }
    const tx = store.transaction(['leases', 'notes'], 'readwrite');
    if (!leaseValid(await tx.objectStore('leases').get(id), lease)) { tx.abort(); await tx.done.catch(() => {}); throw new LostLease(); }
    const old: NoteRecord | undefined = await tx.objectStore('notes').get(id);
    if (old?.markdown !== base && old?.markdown !== markdown) { tx.abort(); await tx.done.catch(() => {}); throw new Conflict(old?.markdown || ''); }
    const next = {markdown, revision: (old?.revision || 0) + 1, updatedAt: Date.now()};
    await tx.objectStore('notes').put(next, id); await tx.done; announce(id); return next;
  });
}
export async function findVaultNotes(root: FileSystemDirectoryHandle, id: string, prefix = '', depth = 0): Promise<{path: string; file: FileSystemFileHandle}[]> {
  const results: {path: string; file: FileSystemFileHandle}[] = [];
  for await (const [name, handle] of root.entries()) {
    if (name.startsWith('.')) continue;
    if (handle.kind === 'directory' && depth < 8) results.push(...await findVaultNotes(handle as FileSystemDirectoryHandle, id, prefix + name + '/', depth + 1));
    if (handle.kind === 'file' && name.endsWith('.md')) {
      const file = handle as FileSystemFileHandle; const text = await (await file.getFile()).text();
      if (new RegExp(`^video_id:\\s*["']?${id}["']?\\s*$`, 'm').test(text)) results.push({path: prefix + name, file});
    }
  } return results;
}
export async function connectVault(video: Video, root: FileSystemDirectoryHandle, choice: {file: FileSystemFileHandle; path: string} | null, markdown: string, lease: Lease) {
  await withNoteLock(video.id, async () => {
    if (!leaseValid(await (await db()).get('leases', video.id), lease)) throw new LostLease();
    let file = choice?.file; let path = choice?.path;
    if (!file) {
      path = filename(video);
      // Never replace an unrelated existing file just because the title matches.
      try { await root.getFileHandle(path); path = path.replace(/\.md$/, ` ${crypto.randomUUID().slice(0, 6)}.md`); } catch (e) { if ((e as DOMException).name !== 'NotFoundError') throw e; }
      file = await root.getFileHandle(path, {create: true});
      const writer = await file.createWritable(); await writer.write(markdown); await writer.close();
    }
    if (choice) await preserve(video.id, `${video.id}:storage-switch`, markdown, 'Note before opening an existing Vault file');
    const saved=await file!.getFile(),text=await saved.text();
    const tx=(await db()).transaction(['data','notes'],'readwrite');
    await tx.objectStore('data').put({mode:'vault',root,file,path} satisfies Binding,`binding:${video.id}`);
    await tx.objectStore('notes').put({markdown:text,revision:saved.lastModified,updatedAt:saved.lastModified},video.id);
    await tx.done;announce(video.id);
  });
}
export async function connectLocal(id: string, markdown: string, lease: Lease) {
  await withNoteLock(id, async () => { const store = await db(); if (!leaseValid(await store.get('leases', id), lease)) throw new LostLease();
    await store.put('notes', {markdown, revision: 1, updatedAt: Date.now()}, id); await put(`binding:${id}`, {mode: 'local'}); announce(id);
  });
}
export async function storeAsset(id:string,asset:Asset,lease:Lease){
  await withNoteLock(id,async()=>{const store=await db();if(!leaseValid(await store.get('leases',id),lease))throw new LostLease();
    // Capture is durable before any external directory access. The note's Vault
    // commit copies pending assets only when its directory is writable.
    await store.put('assets',{...asset,pendingVault:true},`${id}:${asset.name}`);
  });
}
export async function getAsset(id:string,name:string):Promise<Blob|undefined>{
  if(!/^[\w.-]+$/.test(name))throw new Error('Invalid attachment path.');
  const local=await (await db()).get('assets',`${id}:${name}`) as Asset|undefined;if(local)return local.blob;
  const b=await binding(id);if(b.mode==='vault'){try{const dir=await assetDirectory(b);return (await dir.getFileHandle(name)).getFile();}catch(error){if(isVaultAccessError(error))throw new VaultAccessError();throw error;}}
  return undefined;
}
async function assetDirectory(b: Binding, create = false) {
  let parent = b.root!;
  for (const part of (b.path || '').split('/').slice(0,-1)) parent = await parent.getDirectoryHandle(part);
  return parent.getDirectoryHandle('tubejot-assets', {create});
}
export async function exportToFolder(id: string, markdown: string, root: FileSystemDirectoryHandle, name: string) {
  const assets = [...markdown.matchAll(/!\[[^\]]*\]\(tubejot-assets\/([^\s)]+)\)/g)];
  if (assets.length) { const dir = await root.getDirectoryHandle('tubejot-assets', {create: true});
    for (const match of assets) { const blob = await getAsset(id, match[1]); if (!blob) throw new Error(`Missing screenshot: ${match[1]}`); const file = await dir.getFileHandle(match[1], {create: true}); const w = await file.createWritable(); await w.write(blob); await w.close(); }
  }
  const file = await root.getFileHandle(name, {create: true}); const writer = await file.createWritable(); await writer.write(markdown); await writer.close();
}
