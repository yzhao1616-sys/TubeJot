import 'fake-indexeddb/auto';
import {beforeAll,beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import * as data from '../src/storage/db';
import {claim,saveNote,readNote,storeAsset,getAsset,Conflict,LostLease,drafts,preserve} from '../src/storage/notes';
import type {Binding} from '../src/models';
beforeAll(()=>Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{request:async(_name:string,work:()=>unknown)=>await work()}}}));
beforeEach(async()=>{const db=await data.db();for(const name of ['data','leases','notes','drafts','assets'])await db.clear(name);});
afterEach(()=>vi.restoreAllMocks());
function vault(){
 const state={permission:true,directoryPermission:true,text:'# Original Vault note',assets:new Map<string,Blob>()};
 const denied=()=>new DOMException('The request is not allowed in the current context.','NotAllowedError');
 const file={queryPermission:async()=>state.permission?'granted':'prompt',getFile:async()=>new File([state.text],'note.md',{lastModified:123}),createWritable:async()=>{if(!state.permission)throw denied();let next=state.text;return{write:async(value:string)=>{next=value;},close:async()=>{state.text=next;},abort:async()=>{}};}};
 const root={queryPermission:async()=>state.directoryPermission?'granted':'prompt',getDirectoryHandle:async()=>{if(!state.directoryPermission)throw denied();return{getFileHandle:async(name:string)=>({
   getFile:async()=>{
     const blob=state.assets.get(name);
     if(!blob)throw new DOMException('Missing','NotFoundError');
     return blob;
   },
   createWritable:async()=>({write:async(value:Blob)=>{state.assets.set(name,value);},close:async()=>{},abort:async()=>{}})})};}};
 const original=data.get;vi.spyOn(data,'get').mockImplementation(async key=>key==='binding:video'?{mode:'vault',file,root,path:'note.md'} as unknown as Binding:original(key));
 return state;
}
describe('Vault access loss without blocking screenshots or handoff',()=>{
 it('exposes the original Vault baseline when a legacy taken-over draft replaced the browser mirror',async()=>{
  const remote=vault();remote.permission=false;
  await(await data.db()).put('notes',{markdown:'Old chapter list',pendingVault:true,vaultBase:'Detailed original notes',revision:3,updatedAt:20},'video');
  await preserve('video','video:stale','Old chapter list','Editing taken over by another view');
  expect((await readNote('video'))?.markdown).toBe('Old chapter list');
  expect((await drafts('video')).find(d=>d.reason==='Last synced Vault note')?.markdown).toBe('Detailed original notes');
 });
 it('rejects a stale browser snapshot even when it shares the same Vault base and owns a fresh lease',async()=>{
  const remote=vault();await readNote('video');const first=(await claim('video','first'))!;remote.permission=false;
  await saveNote('video','Newer detailed notes','# Original Vault note',first,{savedBase:'# Original Vault note'});
  const second=(await claim('video','second',true))!;
  await expect(saveNote('video','Old chapter-only view','# Original Vault note',second,{savedBase:'# Original Vault note'})).rejects.toBeInstanceOf(Conflict);
  expect((await readNote('video'))?.markdown).toBe('Newer detailed notes');
 });
 it('preserves the previous mirror before loading a changed Vault file',async()=>{
  const remote=vault();await readNote('video');remote.text='Changed externally';
  expect((await readNote('video'))?.markdown).toBe('Changed externally');
  expect((await drafts('video'))[0].markdown).toBe('# Original Vault note');
 });
 it('retains screenshot bytes and a pending note when directory creation is denied, then syncs both after access returns',async()=>{
  const remote=vault(),lease=(await claim('video','owner'))!;await readNote('video');remote.directoryPermission=false;
  const image=new Blob(['png-bytes'],{type:'image/png'});await storeAsset('video',{name:'frame.png',blob:image,time:12},lease);
  expect(await (await getAsset('video','frame.png'))!.text()).toBe('png-bytes');
  const text='# Original Vault note\n\n![Frame](tubejot-assets/frame.png)';const pending=await saveNote('video',text,remote.text,lease);
  expect(pending.pendingVault).toBe(true);expect(remote.text).toBe('# Original Vault note');expect((await readNote('video'))?.vaultUnavailable).toBe(true);
  remote.directoryPermission=true;const synced=await saveNote('video',text,pending.vaultBase,lease);expect(synced.pendingVault).toBeUndefined();expect(remote.text).toBe(text);expect(await remote.assets.get('frame.png')!.text()).toBe('png-bytes');
 });
 it('a second view reads the durable pending text after full Vault permission is lost',async()=>{
  const remote=vault(),lease=(await claim('video','first'))!;await readNote('video');remote.permission=false;remote.directoryPermission=false;
  const pending=await saveNote('video','My latest browser draft','# Original Vault note',lease);expect(pending.pendingVault).toBe(true);
  const next=(await claim('video','second',true))!;expect((await readNote('video'))?.markdown).toBe('My latest browser draft');
  await expect(saveNote('video','STALE','# Original Vault note',lease)).rejects.toBeInstanceOf(LostLease);await expect(storeAsset('video',{name:'stale.png',blob:new Blob(['old']),time:1},lease)).rejects.toBeInstanceOf(LostLease);
  expect((await saveNote('video','Updated in new view',pending.vaultBase,next,{savedBase:pending.markdown})).pendingVault).toBe(true);
 });
 it('restored access never overwrites an externally changed Vault file',async()=>{
  const remote=vault(),lease=(await claim('video','owner'))!;await readNote('video');remote.permission=false;
  const pending=await saveNote('video','Browser draft','# Original Vault note',lease);remote.text='# Changed outside';remote.permission=true;
  const reopened=await readNote('video');expect(reopened?.markdown).toBe('Browser draft');expect(reopened?.vaultConflict).toBe('# Changed outside');
  await expect(saveNote('video','Browser draft',pending.vaultBase,lease)).rejects.toBeInstanceOf(Conflict);expect(remote.text).toBe('# Changed outside');
 });
});

it('repairs a missing synced screenshot from IndexedDB even after its pending flag was cleared',async()=>{
 const remote=vault(),lease=(await claim('video','owner'))!;
 await readNote('video');
 const text='![Frame](tubejot-assets/frame.png)';
 await storeAsset('video',{name:'frame.png',blob:new Blob(['frame']),time:4},lease);
 await saveNote('video',text,remote.text,lease);
 remote.assets.clear();
 await saveNote('video',text,remote.text,lease);
 expect(await remote.assets.get('frame.png')?.text()).toBe('frame');
 const missing=await saveNote('video',text+'\n![missing](tubejot-assets/absent.png)',text,lease);
 expect(missing.assetError).toContain('absent.png');
 expect(missing.pendingVault).toBe(true);
 expect(remote.text).toBe(text);
});
