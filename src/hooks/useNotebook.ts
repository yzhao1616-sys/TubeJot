import {get,put} from '../storage/db';
import {useEffect,useMemo,useState} from 'react';
import {parts} from "../storage/document";
import {useLatest,useReactive,useInterval,useEventListener,useLockFn} from 'ahooks';
import * as notes from '../storage/notes';
import type {Binding,Draft,Lease,NoteRecord} from '../models';

export const pendingSync='Saved in browser · Vault sync pending.';
const status=(r?:NoteRecord)=>r?.assetError??(r?.pendingVault?pendingSync:r?.vaultUnavailable?'Vault permission required. Changes are kept in this browser.':'');

export function useNotebook(id:string,template:string,format:(text:string)=>string){
  const latest=useLatest({template,format});
  const [owner]=useState(()=>id+':'+crypto.randomUUID());
  const s=useReactive({
    markdown:template,record:undefined as NoteRecord|undefined,token:null as Lease|null,
    timestamps:false,dirty:false,revision:0,closed:false,parked:false,loadFailed:false,ready:false,
    mode:{mode:'local'} as Binding,conflict:null as string|null,status:'',recovery:[] as Draft[],
    timer:0,saving:null as Promise<boolean>|null
  });
  const backup=(reason='Unsaved changes',base=true,key=owner)=>
    notes.preserve(id,key,s.markdown,reason,base?notes.baseline(s.record):undefined);
  function reset(dirty=false){
    clearTimeout(s.timer);
    s.revision++;
    s.dirty=dirty;
  }
  function edit(markdown:string){
    if(!s.token||s.closed||s.loadFailed)return;
    reset(true);
    s.markdown=markdown;
    void backup();
    s.timer=window.setTimeout(flush,600);
  }
  async function save(force=false){
    do{
      if(s.conflict!==null)return false;
      if(!force&&!s.dirty&&(!s.record?.pendingVault||!s.token))return true;
      if(!s.token)return false;
      clearTimeout(s.timer);
      const {revision,token,record}=s;
      const markdown=current();
      const managed=s.mode.mode==='vault'&&(force||parts(markdown).header);
      const output=managed?latest.current.format(markdown):markdown;
      const base=notes.baseline(record);
      try{
        await backup();
        const saved=await notes.saveNote(id,output,base.base,token,base);
        if(s.token!==token)return false;
        s.record=saved;
        if(revision!==s.revision)continue;
        s.markdown=output;
        s.dirty=false;
        await notes.clearDraft(id,owner,markdown);
        if(revision===s.revision)Object.assign(s,{status:status(saved),recovery:s.recovery.filter(d=>d.markdown!==markdown)});
      }catch(error){
        const message=(error as Error).message;
        if(revision===s.revision)await backup(message);
        if(error instanceof notes.LostLease)s.token=null;
        if(error instanceof notes.Conflict)s.conflict=error.disk;
        s.status=message;
        return false;
      }
    }while(s.dirty);
    return true;
  }
  function current(){
    return s.record||s.dirty||s.loadFailed?s.markdown:latest.current.template;
  }
  function flush(force=false):Promise<boolean>{
    if(force&&s.saving)return s.saving.then(ok=>ok&&flush(true));
    return s.saving??=save(force).finally(()=>s.saving=null);
  }
  async function acquire(force=false){
    const token=await notes.withNoteLock(id,()=>notes.claim(id,owner,force));
    if(!s.closed)s.token=token;
    else if(token)await notes.release(id,token);
  }
  async function load(action?:'open'|'takeover'){
    const open=action==='open',takeover=action==='takeover';
    try{
      if(takeover){
        s.ready=false;
        await acquire(true);
        reset();
      }
      const {revision,record:previous}=s;
      s.mode=await notes.binding(id);
      const record=await notes.readNote(id);
      if(!record&&!s.timestamps&&await notes.choseTimestamps(id))s.timestamps=true;
      if(s.closed||!action&&(s.saving||revision!==s.revision||previous!==s.record||!record))return;
      const conflict=record?.vaultConflict;
      if(!action&&(s.dirty||conflict!==undefined)){
        if(conflict===undefined){
          if(record?.pendingVault||record?.markdown===notes.baseline(s.record).base)return;
          await backup('External changes detected',false);
        }
        s.conflict=conflict??record!.markdown;
        s.status='Resolve changes before saving';
        return;
      }
      const markdown=record?.markdown??template;
      const changed=!!action||s.loadFailed||s.markdown!==markdown;
      Object.assign(s,{markdown,record,loadFailed:false,status:status(record),conflict:action?conflict??null:s.conflict});
      if(open)await acquire();
      if(takeover){
        s.parked=false;
        s.ready=true;
      }
      if(changed&&!s.closed){
        const list=await notes.drafts(id);
        if(!record&&list.length)s.timestamps=true;
        s.recovery=notes.recoveryChoices(list,record);
        const resume=open&&s.token&&notes.resumableDraft(list,record);
        if(resume&&!s.closed){
          if(record)await backup(notes.beforeRecovery,false,owner+':before-recovery');
          edit(resume.markdown);
          if(await flush()){
            await notes.clearDraft(id,resume.owner,resume.markdown);
            s.recovery=[];
          }
        }
      }
      if(!action&&record?.pendingVault&&!record.vaultUnavailable&&!record.assetError&&s.token)await flush();
    }catch(error){
      s.status=(error as Error).message;
      if(takeover&&!s.ready){await release();s.ready=true;throw error;}
      if(!open||s.closed)return;
      Object.assign(s,{loadFailed:true,markdown:'',recovery:await notes.drafts(id)});
      if(!s.token)await acquire();
    }
    if(open)s.ready=true;
  }
  const check=useLockFn(async()=>{
    if(s.closed||s.parked||!s.ready)return;
    if(s.token&&!await notes.heartbeat(id,s.token)){
      reset(s.dirty);
      if(s.dirty)await backup(notes.taken,false);
      s.token=null;
      s.status='';
    }
    if(s.dirty||s.saving)return;
    if(!s.token)await acquire();
    await load();
  });
  useInterval(check,3000);
  useEventListener(['focus','visibilitychange'],()=>{if(!document.hidden&&s.ready&&!s.parked)void load();});
  useEventListener('beforeunload',e=>{if(s.dirty){void backup('Workspace closed before save');e.preventDefault();}});
  useEventListener('pagehide',()=>{if(s.dirty)void backup('Page unloaded');void release();});
  useEffect(()=>{
    const {events}=notes;
    const receive=(e:MessageEvent)=>{if(e.data?.id===id)void check();};
    s.closed=false;
    void load('open');
    events.addEventListener('message',receive);
    return()=>{
      s.closed=true;
      clearTimeout(s.timer);
      events.removeEventListener('message',receive);
      void flush().finally(release);
    };
  },[id]);

  async function release(){
    const {token}=s;
    s.token=null;
    if(token)await notes.release(id,token);
  }
  async function relinquish(){
    if(!await flush())return false;
    s.parked=true;
    await release();
    return true;
  }
  async function resolve(useDraft:boolean){
    if(!s.token)return;
    const record=await notes.readNote(id);
    const disk=record?.vaultConflict??record?.markdown;
    if(!useDraft)await backup('Draft before using external version',false);
    reset(useDraft);
    s.conflict=null;
    if(useDraft){
      s.record=record&&{...record,vaultBase:disk};
      await flush();
    }else{
      const markdown=disk??'';
      const saved=await notes.acceptExternal(id,markdown,s.token);
      Object.assign(s,{record:saved,markdown,status:''});
    }
  }
  const dismissRecovery=()=>{s.recovery=[];};
  const raw=current();
  const {body}=useMemo(()=>parts(raw),[raw]);
  // Finish files saved before either the transcript or the chapter list arrived.
  useEffect(()=>{
    if(!s.ready||!s.record||s.mode.mode!=='vault')return;
    let cancelled=false;
    void Promise.resolve(s.saving).then(()=>{
      if(cancelled||s.closed||!s.token||s.dirty||s.conflict!==null||s.loadFailed||s.record?.pendingVault||s.record?.vaultUnavailable)return;
      const text=current(),before=parts(text);
      if(!before.header||before.footer&&before.header.includes('## Chapters\n'))return;
      const after=parts(format(text));
      if(!before.footer&&after.footer||!before.header.includes('## Chapters\n')&&after.header.includes('## Chapters\n'))void flush(true);
    });
    return()=>{cancelled=true;};
  },[s.ready,s.mode.mode,format]);
  function unstarted(){
    return s.ready&&!s.record&&!s.timestamps&&!s.dirty&&!s.loadFailed&&!s.closed&&!s.parked&&
      s.mode.mode==='local'&&!s.recovery.length&&s.conflict===null;
  }
  async function start(body?:string){
    const lease=s.token;
    if(!lease||!unstarted())return false;
    const text=body===undefined?undefined:parts(latest.current.template).header+body+'\n';
    const created=await notes.startNotebook(id,lease,text);
    if(s.closed||lease!==s.token)return false;
    if(created&&body===undefined)s.timestamps=true;
    else await load();
    return created;
  }
  function editBody(value:string){
    const {header,footer}=parts(current());
    edit(header+value+footer);
  }
  const previousKey="before-replace:"+id;
  async function replaceBody(next:string,expected:string){
    const lease=s.token,revision=s.revision;
    const unchanged=()=>lease&&lease===s.token&&!s.closed&&!s.loadFailed&&s.conflict===null&&
      revision===s.revision&&parts(current()).body===expected;
    if(!unchanged()||!await flush()||!unchanged())return false;
    await put(previousKey,expected);
    if(!unchanged())return false;
    editBody(next);
    return flush();
  }
  return {...s,replaceBody,previousBody:()=>get<string>(previousKey),start,unstarted:unstarted(),markdown:body,document:()=>latest.current.format(current()),currentBody:()=>parts(current()).body,editable:!!s.token&&s.ready&&!s.loadFailed,edit:editBody,flush,reload:()=>load(),takeover:()=>load('takeover'),
    relinquish,resolve,lease:()=>s.token,dismissRecovery,restore:(text:string)=>{
      if(s.token){s.loadFailed=false;edit(text);dismissRecovery();}
    }};
}
