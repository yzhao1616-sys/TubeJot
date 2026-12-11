import { useCallback, useEffect, useReducer, useRef } from 'react';
import { binding, claim, clearDraft, Conflict, drafts, events, heartbeat, LostLease, preserve, readNote, recoveryChoices, release, resumableDraft, saveNote, withNoteLock } from '../storage/notes';
import { db } from '../storage/db';
import type { Binding, Draft, Lease, NoteRecord } from '../models';

const savedStatus=(record:NoteRecord)=>record.pendingVault?'Saved in browser · Vault sync pending.':record.vaultUnavailable?'Vault permission required. Changes are kept in this browser.':'All changes saved';
export function useNotebook(id:string,template:string){
  const s=useRef({owner:id+':'+crypto.randomUUID(),text:template,template,base:undefined as string|undefined,savedText:undefined as string|undefined,lease:null as Lease|null,dirty:false,generation:0,closed:false,parked:false,pendingVault:false,conflict:null as string|null,loadFailed:false,ready:false,mode:{mode:'local'} as Binding,status:'Loading note…',recovery:[] as Draft[],timer:undefined as ReturnType<typeof setTimeout>|undefined,saving:null as Promise<boolean>|null}).current;
  const [,render]=useReducer(n=>n+1,0);
  const publish=useCallback((patch:Partial<typeof s>={})=>{Object.assign(s,patch);if(!s.closed)render();},[s]);
  const acknowledge=(record:NoteRecord|undefined)=>Object.assign(s,{savedText:record?.markdown,base:record?.pendingVault?record.vaultBase:record?.markdown,pendingVault:!!record?.pendingVault});
  const backup=(reason:string,text=s.text,withBase=false,owner=s.owner)=>preserve(id,owner,text,reason,withBase?{base:s.base,savedBase:s.savedText}:undefined);
  const takeLease=(force=false)=>withNoteLock(id,()=>claim(id,s.owner,force));
  const write=(text:string,lease:Lease)=>saveNote(id,text,s.base,lease,{savedBase:s.savedText});
  const flush=useCallback(async():Promise<boolean>=>{
    if(s.saving){if(!await s.saving)return false;return s.dirty&&s.lease?flush():!s.dirty;}
    if(s.conflict!==null)return false;
    if(!s.dirty&&(!s.pendingVault||!s.lease))return true;
    if(!s.lease||s.closed)return false;
    clearTimeout(s.timer);const generation=s.generation,text=s.text,lease=s.lease;
    const work=(async()=>{try{
      await backup('Unsaved changes',text,true);const result=await write(text,lease);acknowledge(result);
      if(s.generation===generation){s.dirty=false;await clearDraft(id,s.owner,text);if(!s.closed&&s.generation===generation)publish({status:savedStatus(result),recovery:s.recovery.filter(d=>d.markdown!==text)});}
      if(s.generation!==generation&&s.dirty)await backup('Unsaved changes',s.text,true);
      return true;
    }catch(error){
      if(s.generation===generation)await backup(error instanceof Error?error.message:'Save failed',text,true);
      if(error instanceof LostLease){s.lease=null;s.generation++;}
      if(error instanceof Conflict)s.conflict=error.disk;
      publish({status:(error as Error).message});return false;
    }})();s.saving=work;
    let result:boolean;try{result=await work;}finally{s.saving=null;}
    return result&&s.dirty&&s.lease&&!s.closed?flush():result;
  },[id,publish]);
  const reload=useCallback(async()=>{try{
    const mode=await binding(id);if(s.closed)return;publish({mode});const record=await readNote(id);if(s.closed||!record)return;
    if(record.vaultConflict!==undefined){publish({conflict:record.vaultConflict,status:'Resolve changes before saving'});return;}
    if(s.dirty){if(!record.pendingVault&&record.markdown!==s.base){await backup('External changes detected');publish({conflict:record.markdown,status:'Resolve changes before saving'});}return;}
    const changed=s.loadFailed||s.text!==record.markdown;acknowledge(record);publish({text:record.markdown,loadFailed:false,status:savedStatus(record)});
    if(changed)publish({recovery:recoveryChoices(await drafts(id),record)});
    if(record.pendingVault&&!record.vaultUnavailable&&s.lease)await flush();
  }catch(error){publish({status:(error as Error).message});}},[id,flush,publish]);
  useEffect(()=>{
    s.closed=false;let initialized=false,checking=false;
    void(async()=>{try{
      publish({mode:await binding(id)});const record=await readNote(id);if(s.closed)return;
      acknowledge(record);publish({text:record?.markdown??s.template,conflict:record?.vaultConflict??null});s.lease=await takeLease();
      if(s.closed){if(s.lease)await release(id,s.lease);return;}
      const candidates=await drafts(id),resume=s.lease?resumableDraft(candidates,record):undefined;
      publish({status:record?savedStatus(record):'Ready to write',recovery:recoveryChoices(candidates,record)});
      if(resume){if(record)await backup('Before automatic recovery',s.text,false,s.owner+':before-recovery');s.dirty=true;s.generation++;publish({text:resume.markdown});if(await flush()){await clearDraft(id,resume.owner,resume.markdown);publish({recovery:[]});}}
    }catch(error){if(s.closed)return;publish({loadFailed:true,text:'',status:(error as Error).message,recovery:await drafts(id)});s.lease=await takeLease();if(s.closed){if(s.lease)await release(id,s.lease);return;}}
    if(!s.closed){initialized=true;publish({ready:true});}})();
    const check=async()=>{
      if(s.closed||s.parked||!initialized||checking)return;checking=true;
      try{if(s.lease&&!await heartbeat(id,s.lease)){clearTimeout(s.timer);if(s.dirty)await backup('Editing taken over by another view');s.generation++;publish({lease:null,status:'Read-only · another view is editing'});}
        if(!s.lease&&!s.dirty){const token=await takeLease();if(token&&!s.closed){s.lease=token;await reload();publish();}}
        if(!s.dirty)await reload();
      }finally{checking=false;}
    };
    const focus=()=>{if(document.visibilityState==='visible')void reload();};
    const leave=(event:BeforeUnloadEvent)=>{if(s.dirty){void backup('Workspace closed before save',s.text,true);event.preventDefault();}};
    const pagehide=()=>{if(s.dirty)void backup('Page unloaded',s.text,true);if(s.lease)void release(id,s.lease);};
    const receive=(event:MessageEvent)=>{if(event.data?.id===id)void check();};
    const listeners=[[events,'message',receive],[window,'focus',focus],[document,'visibilitychange',focus],[window,'beforeunload',leave],[window,'pagehide',pagehide]] as const;
    for(const[target,event,handler]of listeners)target?.addEventListener(event,handler as EventListener);
    const interval=setInterval(()=>void check(),3000);
    return()=>{s.closed=true;clearTimeout(s.timer);clearInterval(interval);for(const[target,event,handler]of listeners)target?.removeEventListener(event,handler as EventListener);
      // Keep the original lease for the final write; storage rejects a stale epoch.
      void(async()=>{if(s.dirty&&s.lease){await backup('Workspace closed',s.text,true);try{await write(s.text,s.lease);}catch{/* draft already preserved */}}if(s.lease)await release(id,s.lease);})();
    };
  },[id,reload]);
  useEffect(()=>{s.template=template;if(s.ready&&!s.loadFailed&&!s.dirty&&!s.pendingVault&&s.base===undefined)publish({text:template});},[template,s.ready]);
  const edit=useCallback((text:string)=>{if(!s.lease||s.closed||s.loadFailed)return;s.dirty=true;s.generation++;publish({text,status:'Saving…'});void backup('Unsaved changes',text,true);clearTimeout(s.timer);s.timer=setTimeout(()=>void flush(),600);},[id,flush,publish]);
  const takeover=async()=>{clearTimeout(s.timer);s.parked=false;const lease=await takeLease(true),record=await readNote(id);acknowledge(record);s.generation++;publish({lease,loadFailed:false,dirty:false,conflict:record?.vaultConflict??null,text:record?.markdown??s.template,status:record?savedStatus(record):'Editing in this view'});publish({recovery:await drafts(id)});};
  const relinquish=async()=>{if(!await flush())return false;clearTimeout(s.timer);s.parked=true;s.generation++;const lease=s.lease;publish({lease:null});if(lease)await release(id,lease);return true;};
  const resolve=async(useDraft:boolean)=>{if(!s.lease)return;const disk=await readNote(id);s.base=disk?.vaultConflict??disk?.markdown;s.conflict=null;
    if(useDraft){s.dirty=true;s.generation++;publish();await flush();}
    else{await backup('Draft before using external version');s.dirty=false;s.pendingVault=false;s.generation++;clearTimeout(s.timer);s.text=disk?.vaultConflict??disk?.markdown??'';await(await db()).put('notes',{markdown:s.text,revision:Date.now(),updatedAt:Date.now()},id);publish({status:'External version loaded'});}
  };
  return{markdown:s.text,editable:!!s.lease&&!s.loadFailed,ready:s.ready,status:s.status,mode:s.mode,conflict:s.conflict,recovery:s.recovery,loadFailed:s.loadFailed,edit,flush,reload,takeover,relinquish,resolve,lease:()=>s.lease,restore:(text:string)=>{if(s.lease){s.loadFailed=false;edit(text);publish({recovery:[]});}},dismissRecovery:()=>publish({recovery:[]})};
}
