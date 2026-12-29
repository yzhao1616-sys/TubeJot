import {db,get} from './db';
import type {Asset,Binding,Draft,Lease,NoteRecord,Video} from '../models';
import {ensure,filename} from '../utils';
import {attachmentNames,writeFile} from './files';

class MissingAsset extends Error {}
export class LostLease extends Error {constructor(){super('Editing moved to another view. Your draft was preserved.');}}
export class Conflict extends Error {constructor(public disk:string){super('This file changed outside TubeJot. Choose which version to keep.');}}
const accessError=()=>new DOMException('Vault permission required. Changes are kept in this browser until access is restored.','NotAllowedError');
const denied=(e:unknown)=>['NotAllowedError','SecurityError'].includes((e as DOMException)?.name);
export const events=new BroadcastChannel('tubejot-notes');
const announce=(id:string)=>events.postMessage({id});
export async function withNoteLock<T>(id:string,work:()=>Promise<T>){
  return await navigator.locks.request('tubejot:'+id,work);
}
const valid=(a:Lease|undefined,b:Lease)=>a?.epoch===b.epoch&&a.owner===b.owner&&a.expires>Date.now();
const verify=(a:Lease|undefined,b:Lease)=>{if(!valid(a,b))throw new LostLease();};
async function updateEntry<T>(store:string,key:string,update:(old?:T)=>T|null|undefined){
  const tx=(await db()).transaction(store,'readwrite'),old=await tx.store.get(key),next=update(old);
  if(next===null)await tx.store.delete(key);
  else if(next&&next!==old)await tx.store.put(next,key);
  await tx.done;
  if(store==='leases'&&next!==undefined&&(next as Lease|null)?.epoch!==old?.epoch)announce(key);
  return next??null;
}
const expiry=()=>Date.now()+12000;
export function claim(id:string,owner:string,force=false){
  return updateEntry<Lease>('leases',id,old=>{
    if(!force&&old&&old.expires>Date.now())return old.owner===owner?old:undefined;
    return {owner,epoch:crypto.randomUUID(),expires:expiry()};
  });
}
export const heartbeat=async(id:string,lease:Lease)=>!!await updateEntry<Lease>('leases',id,old=>valid(old,lease)?{...lease,expires:expiry()}:undefined);
export const release=(id:string,lease:Lease)=>updateEntry<Lease>('leases',id,old=>old?.epoch===lease.epoch?null:undefined);

export const taken='Editing taken over by another view',beforeRecovery='Before automatic recovery';
const synced='Last synced Vault note';
export const baseline=(note?:NoteRecord)=>({savedBase:note?.markdown,base:note?.pendingVault?note.vaultBase:note?.markdown});
export async function preserve(id:string,owner:string,markdown:string,reason:string,base?:ReturnType<typeof baseline>,savedAt=Date.now()){
  await (await db()).put('drafts',{markdown,owner,reason,savedAt,...base,baseKnown:!!base},id+':'+owner);
}
export async function drafts(id:string){
  const all:Draft[]=await (await db()).getAll('drafts');
  return all.filter(d=>d.owner.startsWith(id+':')&&d.reason!==beforeRecovery).sort((a,b)=>b.savedAt-a.savedAt);
}
export const clearDraft=(id:string,owner:string,text:string)=>
  updateEntry<Draft>('drafts',id+':'+owner,d=>d?.markdown===text?null:undefined);
export function recoveryChoices(list:Draft[],note?:NoteRecord){
  return list.filter(d=>d.markdown!==note?.markdown&&!(d.reason===taken&&d.savedAt<=(note?.updatedAt??0)));
}
export function resumableDraft(list:Draft[],note?:NoteRecord){
  if(note?.vaultConflict!==undefined)return;
  const {savedBase,base}=baseline(note),at=note?.updatedAt??0;
  const draft=list.find(d=>d.markdown!==savedBase);
  if(draft?.baseKnown&&draft.savedBase===savedBase&&draft.base===base&&draft.savedAt>at)return draft;
  // Legacy takeover: only restore a strict superset of the stale lines.
  if(!note?.pendingVault||!base||!savedBase)return;
  const previous=list.find(d=>d.reason===synced&&d.markdown===base);
  if(!previous||!list.some(d=>d.reason===taken&&d.markdown===savedBase&&d.savedAt<at))return;
  if(list.some(d=>d.savedAt>at&&d.markdown!==savedBase&&d.markdown!==base))return;
  const lines=(text:string)=>text.split('\n').map(s=>s.trimEnd()).filter(Boolean);
  const old=lines(savedBase),full=lines(base);
  let index=0;
  for(const line of full)if(line===old[index])index++;
  if(index&&index===old.length&&index<full.length)return previous;
}

export const binding=async(id:string):Promise<Binding>=>await get<Binding>('binding:'+id)??{mode:'local'};
const writable=async(handle?:FileSystemHandle)=>await handle?.queryPermission({mode:'readwrite'})==='granted';
const record=(markdown:string,updatedAt=Date.now(),revision=updatedAt)=>({markdown,updatedAt,revision});
async function disk({file}:Binding,text?:string){
  if(!await writable(file))throw accessError();
  try{
    const data=await file!.getFile();
    return record(text??await data.text(),data.lastModified);
  }catch(e){
    if((e as DOMException).name==='NotFoundError')throw new Error('The Vault file is missing or was moved. Open Note storage to locate it again.');
    throw e;
  }
}
const conflict=(actual?:string,base?:string,text?:string)=>actual!==base&&actual!==text;
export function readNote(id:string){
  return withNoteLock(id,async():Promise<NoteRecord|undefined>=>{
    const b=await binding(id),store=await db(),local:NoteRecord|undefined=await store.get('notes',id);
    if(b.mode!=='vault')return local;
    if(local?.pendingVault&&local.vaultBase!==undefined&&local.vaultBase!==local.markdown&&
      (await drafts(id)).some(d=>d.markdown===local.markdown&&d.reason===taken)){
      await preserve(id,id+':vault-base',local.vaultBase,synced,undefined,local.updatedAt);
    }
    let remote;
    try{remote=await disk(b);}catch(e){
      if(!denied(e))throw e;
      if(local)return {...local,vaultUnavailable:true};
      throw accessError();
    }
    const {markdown}=remote;
    if(local?.pendingVault)return {...local,vaultUnavailable:!await writable(b.root),
      vaultConflict:conflict(markdown,local.vaultBase,local.markdown)?markdown:undefined};
    if(local&&local.markdown!==markdown)await preserve(id,id+':external:'+local.updatedAt,local.markdown,'Saved note before Vault changed',undefined,local.updatedAt);
    await store.put('notes',remote,id);
    return remote;
  });
}

function owned<T>(id:string,lease:Lease,work:(store:Awaited<ReturnType<typeof db>>)=>Promise<T>){
  return withNoteLock(id,async()=>{
    const store=await db();
    verify(await store.get('leases',id),lease);
    return work(store);
  });
}
// A timestamp choice stays a live template until the first edit, so late
// chapters can populate it. A generated first note is inserted, never upserted.
export const choseTimestamps=(id:string)=>get<boolean>('timestamps:'+id);
export function startNotebook(id:string,lease:Lease,markdown?:string){
  return owned(id,lease,async store=>{
    const tx=store.transaction(['data','notes','drafts','leases'],'readwrite');
    const data=tx.objectStore('data');
    const key='timestamps:'+id;
    const prefix=id+':';
    const [active,binding,chosen,existing,drafts]=await Promise.all([
      tx.objectStore('leases').get(id),data.get('binding:'+id),data.get(key),
      tx.objectStore('notes').getKey(id),
      tx.objectStore('drafts').count(IDBKeyRange.bound(prefix,prefix+'\uffff'))
    ]);
    verify(active,lease);
    if(binding?.mode==='vault'||existing!==undefined||chosen||drafts)return false;
    if(markdown===undefined)await data.add(true,key);
    else await tx.objectStore('notes').add(record(markdown),id);
    await tx.done;
    announce(id);
    return true;
  });
}
async function commit(id:string,note:NoteRecord){
  await (await db()).put('notes',note,id);
  announce(id);
  return note;
}
export function acceptExternal(id:string,text:string,lease:Lease){
  return owned(id,lease,()=>commit(id,record(text)));
}
export function saveNote(id:string,markdown:string,base:string|undefined,lease:Lease,expected?:{savedBase?:string}){
  const check=(actual:string|undefined,initial:string|undefined)=>{
    if(conflict(actual,initial,markdown))throw new Conflict(actual??'');
  };
  return owned(id,lease,async(store):Promise<NoteRecord>=>{
    const b=await binding(id),vault=b.mode==='vault';
    let assetError:string|undefined;
    const checkLocal=(old?:NoteRecord)=>check(old?.markdown,vault&&expected?expected.savedBase:base);
    if(vault){
      checkLocal(await store.get('notes',id));
      try{
        check((await disk(b)).markdown,base);
        if(base?.includes('<!-- tubejot:video-info -->')&&base.includes('\ndescription: "')&&!markdown.includes('\ndescription: "')){
          await preserve(id,id+':original-info',base,beforeRecovery,undefined);
        }
        await copyAssets(id,markdown,b,true);
        await writeFile(b.file!,markdown,async()=>{
          check(await (await b.file!.getFile()).text(),base);
          verify(await store.get('leases',id),lease);
        });
        return commit(id,await disk(b,markdown));
      }catch(e){
        if(e instanceof MissingAsset)assetError=e.message;
        else if(!denied(e))throw e;
      }
    }
    const tx=store.transaction(['leases','notes'],'readwrite'),notes=tx.objectStore('notes');
    verify(await tx.objectStore('leases').get(id),lease);
    const old=await notes.get(id);
    checkLocal(old);
    const saved={...record(markdown,Date.now(),(old?.revision||0)+1),...vault&&{pendingVault:true,vaultBase:base,assetError}};
    await notes.put(saved,id);
    await tx.done;
    announce(id);
    return saved;
  });
}
export interface VaultNote {path:string;file:FileSystemFileHandle}
type Folder=FileSystemDirectoryHandle;
export async function findVaultNotes(root:Folder,id:string,prefix='',depth=0):Promise<VaultNote[]>{
  const results:VaultNote[]=[],marker=new RegExp(`^video_id:\\s*["']?${id}["']?\\s*$`,'m');
  for await(const [name,entry] of root.entries()){
    if(name.startsWith('.'))continue;
    const path=prefix+name;
    if(entry.kind==='directory'&&depth<8)results.push(...await findVaultNotes(entry,id,path+'/',depth+1));
    if(entry.kind==='file'&&name.endsWith('.md')){
      if(marker.test(await (await entry.getFile()).text()))results.push({path,file:entry});
    }
  }
  return results;
}
const create=(dir:Folder,name:string)=>dir.getFileHandle(name,{create:true});
async function bind(id:string,location:Binding,note:NoteRecord,assets:Asset[]=[]){
  const tx=(await db()).transaction(['data','notes','assets'],'readwrite');
  for(const asset of assets)await tx.objectStore('assets').put(asset,id+':'+asset.name);
  await tx.objectStore('data').put(location,'binding:'+id);
  await tx.objectStore('notes').put(note,id);
  await tx.done;
  announce(id);
}
export function connectVault(video:Video,root:Folder,choice:VaultNote|null,text:string,lease:Lease){
  const {id}=video;
  return owned(id,lease,async()=>{
    if(choice)await preserve(id,id+':storage-switch',text,'Note before opening an existing Vault file');
    else{
      let path=filename(video);
      try{
        await root.getFileHandle(path);
        path=path.slice(0,-3)+' '+crypto.randomUUID().slice(0,6)+'.md';
      }catch(e){if((e as DOMException).name!=='NotFoundError')throw e;}
      choice={path,file:await exportToFolder(id,text,root,path,'attachment')};
    }
    const location:Binding={mode:'vault',root,...choice};
    const file=await choice.file.getFile();
    await bind(id,location,record(await file.text(),file.lastModified));
  });
}
export function connectLocal(id:string,text:string,lease:Lease){
  return owned(id,lease,async()=>{
    const assets=await Promise.all(attachmentNames(text).map(async name=>{
      const blob=await getAsset(id,name);
      ensure(blob,'Restore missing screenshots before switching storage.');
      return {name,blob,time:0};
    }));
    await bind(id,{mode:'local'},record(text,Date.now(),1),assets);
  });
}
export function storeAsset(id:string,asset:Asset,lease:Lease){
  return owned(id,lease,store=>store.put('assets',{...asset,pendingVault:true},id+':'+asset.name));
}
async function directory({root,file,path=''}:Binding,create=false){
  if(file&&root?.resolve){
    const actual=await root.resolve(file);
    if(!actual)throw accessError();
    path=actual.join('/');
  }
  let dir=root!;
  for(const part of path.split('/').slice(0,-1))dir=await dir.getDirectoryHandle(part);
  return dir.getDirectoryHandle('tubejot-assets',{create});
}
const safe=/^[\w.-]+$/;
export async function getAsset(id:string,name:string):Promise<Blob|undefined>{
  ensure(safe.test(name),'Invalid attachment path.');
  const local=await (await db()).get('assets',id+':'+name);
  if(local?.blob?.size)return local.blob;
  const b=await binding(id);
  if(b.mode==='vault'){
    try{return (await (await directory(b)).getFileHandle(name)).getFile();}
    catch(e){if(denied(e))throw accessError();throw e;}
  }
}
async function copyAssets(id:string,text:string,b:Binding,sync=false,missing='screenshot'){
  const store=await db();
  const names=new Set(attachmentNames(text));
  if(!names.size)return;
  const folder=await directory(b,true);
  const absent:string[]=[];
  for(const name of names){
    ensure(safe.test(name),'Invalid attachment path.');
    const key=id+':'+name;
    const asset=await store.get('assets',key);
    if(sync){
      try{
        const existing=await (await folder.getFileHandle(name)).getFile();
        if(existing.size)continue;
      }catch(e){if((e as DOMException).name!=='NotFoundError')throw e;}
    }
    const blob=sync?asset?.blob:await getAsset(id,name);
    if(!blob?.size){absent.push(name);continue;}
    await writeFile(await create(folder,name),blob);
    if(sync&&asset.pendingVault)await store.put('assets',{...asset,pendingVault:false},key);
  }
  if(absent.length)throw new MissingAsset('Missing '+missing+': '+absent.join(', ')+'. Vault sync pending.');
}
export async function exportToFolder(id:string,text:string,root:Folder,name:string,missing?:string){
  await copyAssets(id,text,{mode:'vault',root},false,missing);
  const file=await create(root,name);
  await writeFile(file,text);
  return file;
}
