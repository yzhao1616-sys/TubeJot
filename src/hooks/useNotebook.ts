import { useCallback, useEffect, useRef, useState } from 'react';
import { binding, claim, clearDraft, Conflict, drafts, events, heartbeat, LostLease, preserve, readNote, recoveryChoices, release, resumableDraft, saveNote, withNoteLock } from '../storage/notes';
import { db } from '../storage/db';
import type { Binding, Draft, Lease, NoteRecord } from '../models';

const savedStatus=(record:NoteRecord)=>record.pendingVault?'Saved in browser · Vault sync pending.':record.vaultUnavailable?'Vault permission required. Changes are kept in this browser.':'All changes saved';
export function useNotebook(id: string, template: string) {
  const owner = useRef(`${id}:${crypto.randomUUID()}`);
  const [markdown, setMarkdown] = useState(template);
  const [editable, setEditable] = useState(false);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState('Loading note…');
  const [mode, setMode] = useState<Binding>({mode:'local'});
  const [conflict, setConflict] = useState<string | null>(null);
  const [recovery, setRecovery] = useState<Draft[]>([]);
  const state = useRef({text:template, base:undefined as string | undefined, savedText:undefined as string | undefined, lease:null as Lease | null, dirty:false, generation:0, closed:false, parked:false, pendingVault:false, conflict:false, loadFailed:false, template});
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const saving = useRef<Promise<boolean> | null>(null);
  const flush = useCallback(async (): Promise<boolean> => {
    if (saving.current) { if (!await saving.current) return false; if (state.current.dirty && state.current.lease) return flush(); return !state.current.dirty; }
    const s = state.current;if(s.conflict)return false;if(!s.dirty&&(!s.pendingVault||!s.lease))return true;if(!s.lease||s.closed)return false;
    clearTimeout(timer.current);
    const generation = s.generation, text = s.text, lease = s.lease;
    const work = (async()=>{
      try {
        await preserve(id,owner.current,text,'Unsaved changes',{base:s.base,savedBase:s.savedText});
        const result = await saveNote(id,text,s.base,lease,{savedBase:s.savedText});
        // A completed write may acknowledge a base, but cannot revive a lost lease.
        s.savedText=result.markdown;s.base=result.pendingVault?result.vaultBase:result.markdown;s.pendingVault=!!result.pendingVault;
        if (s.generation === generation) { s.dirty=false; await clearDraft(id,owner.current,text); if (!s.closed&&s.generation===generation) {setStatus(savedStatus(result));setRecovery(items=>items.filter(d=>d.markdown!==text));} }
        if(s.generation!==generation&&s.dirty)await preserve(id,owner.current,s.text,'Unsaved changes',{base:s.base,savedBase:s.savedText});
        return true;
      } catch (error) {
        if(s.generation===generation)await preserve(id,owner.current,text,error instanceof Error ? error.message : 'Save failed',{base:s.base,savedBase:s.savedText});
        if (error instanceof LostLease) { s.lease=null; s.generation++; setEditable(false); }
        if (error instanceof Conflict) {s.conflict=true;setConflict(error.disk);}
        if (!s.closed) setStatus((error as Error).message); return false;
      }
    })(); saving.current=work;
    let result:boolean;try {result=await work;}finally{saving.current=null;}
    return result&&s.dirty&&s.lease&&!s.closed?flush():result;
  },[id]);
  const reload = useCallback(async()=>{
    const s = state.current;
    try {
      const b = await binding(id); if (s.closed) return; setMode(b);
      const record = await readNote(id); if (s.closed) return;
      if(record){
        if(record.vaultConflict!==undefined){s.conflict=true;setConflict(record.vaultConflict);setStatus('Resolve changes before saving');return;}
        if(s.dirty){if(!record.pendingVault&&record.markdown!==s.base){await preserve(id,owner.current,s.text,'External changes detected');s.conflict=true;setConflict(record.markdown);setStatus('Resolve changes before saving');}return;}
        const changed=s.loadFailed||s.text!==record.markdown;
        s.savedText=record.markdown;s.base=record.pendingVault?record.vaultBase:record.markdown;s.text=record.markdown;s.pendingVault=!!record.pendingVault;s.loadFailed=false;setEditable(!!s.lease);setMarkdown(record.markdown);setStatus(savedStatus(record));if(changed)setRecovery(recoveryChoices(await drafts(id),record));
        if(record.pendingVault&&!record.vaultUnavailable&&s.lease)await flush();
      }
    } catch(error) { if (!s.closed) setStatus((error as Error).message); }
  },[id,flush]);
  useEffect(()=>{
    const s=state.current; s.closed=false;let initialized=false,checking=false;
    void (async()=>{
      try {
        setMode(await binding(id)); const record=await readNote(id);
        if (s.closed) return;
        s.text=record?.markdown??s.template;s.savedText=record?.markdown;s.base=record?.pendingVault?record.vaultBase:record?.markdown;s.pendingVault=!!record?.pendingVault;if(record?.vaultConflict!==undefined){s.conflict=true;setConflict(record.vaultConflict);}setMarkdown(s.text);
        s.lease=await withNoteLock(id,()=>claim(id,owner.current));
        if(s.closed) {if(s.lease) await release(id,s.lease);return;}
        const candidates=await drafts(id),resume=s.lease?resumableDraft(candidates,record):undefined;
        setEditable(!!s.lease); setStatus(record?savedStatus(record):'Ready to write');
        setRecovery(recoveryChoices(candidates,record));
        if(resume){if(record)await preserve(id,`${owner.current}:before-recovery`,s.text,'Before automatic recovery');s.text=resume.markdown;s.dirty=true;s.generation++;setMarkdown(s.text);if(await flush()){await clearDraft(id,resume.owner,resume.markdown);setRecovery([]);}}
      } catch(error) {if(s.closed)return;s.loadFailed=true;s.text='';setMarkdown('');setStatus((error as Error).message);setRecovery(await drafts(id));s.lease=await withNoteLock(id,()=>claim(id,owner.current));if(s.closed){if(s.lease)await release(id,s.lease);return;}setEditable(false);}
      if(!s.closed) {initialized=true;setReady(true);}
    })();
    const check=async()=>{
      if (s.closed||s.parked||!initialized||checking) return;checking=true;
      try {
      if (s.lease && !await heartbeat(id,s.lease)) {
        clearTimeout(timer.current); if(s.dirty) await preserve(id,owner.current,s.text,'Editing taken over by another view');
        s.lease=null;s.generation++;setEditable(false);setStatus('Read-only · another view is editing');
      }
      if (!s.lease && !s.dirty) {
        const token=await withNoteLock(id,()=>claim(id,owner.current));
        if (token&&!s.closed) {s.lease=token;await reload();if(!s.loadFailed)setEditable(true);}
      }
      if (!s.dirty) await reload();
      } finally {checking=false;}
    };
    const interval=setInterval(()=>void check(),3000);
    const receive=(event:MessageEvent)=>{ if(event.data?.id===id) void check(); };
    const focus=()=>{if(document.visibilityState==='visible') void reload();};
    const leave=(event:BeforeUnloadEvent)=>{if(s.dirty) {void preserve(id,owner.current,s.text,'Workspace closed before save',{base:s.base,savedBase:s.savedText}); event.preventDefault();}};
    const pagehide=()=>{if(s.dirty)void preserve(id,owner.current,s.text,'Page unloaded',{base:s.base,savedBase:s.savedText});if(s.lease)void release(id,s.lease);};
    events?.addEventListener('message',receive); window.addEventListener('focus',focus); document.addEventListener('visibilitychange',focus); window.addEventListener('beforeunload',leave);window.addEventListener('pagehide',pagehide);
    return ()=>{
      s.closed=true;clearTimeout(timer.current);clearInterval(interval);events?.removeEventListener('message',receive);window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus);window.removeEventListener('beforeunload',leave);window.removeEventListener('pagehide',pagehide);
      // Unmount flushes before relinquishing ownership. Pending saves retain the
      // original token and are fenced if a newer view takes over first.
      void (async()=>{if(s.dirty && s.lease) {await preserve(id,owner.current,s.text,'Workspace closed',{base:s.base,savedBase:s.savedText});try {await saveNote(id,s.text,s.base,s.lease,{savedBase:s.savedText});} catch { /* preserved above */ }} if(s.lease) await release(id,s.lease);})();
    };
  },[id,reload]);
  useEffect(()=>{const s=state.current;s.template=template;if(ready&&!s.loadFailed&&!s.dirty&&!s.pendingVault&&s.base===undefined){s.text=template;setMarkdown(template);}},[template,ready]);
  const edit = useCallback((text:string)=>{
    const s=state.current;if(!s.lease||s.closed||s.loadFailed)return;
    s.text=text;s.dirty=true;s.generation++;setMarkdown(text);setStatus('Saving…');
    void preserve(id,owner.current,text,'Unsaved changes',{base:s.base,savedBase:s.savedText});clearTimeout(timer.current);timer.current=setTimeout(()=>void flush(),600);
  },[id,flush]);
  const takeover = async()=>{
    clearTimeout(timer.current);
    const s=state.current;s.parked=false; const next=await withNoteLock(id,()=>claim(id,owner.current,true));
    const record=await readNote(id);
    s.lease=next;s.savedText=record?.markdown;s.loadFailed=false;s.dirty=false;s.generation++;s.base=record?.pendingVault?record.vaultBase:record?.markdown;s.pendingVault=!!record?.pendingVault;s.conflict=record?.vaultConflict!==undefined;s.text=record?.markdown??s.template;
    setMarkdown(s.text);setEditable(true);setConflict(record?.vaultConflict??null);setStatus(record?savedStatus(record):'Editing in this view');setRecovery(await drafts(id));
  };
  const relinquish=async()=>{if(!await flush())return false;const s=state.current;clearTimeout(timer.current);s.parked=true;s.generation++;const lease=s.lease;s.lease=null;setEditable(false);if(lease)await release(id,lease);return true;};
  const resolve = async(useDraft:boolean)=>{
    const s=state.current;if(!s.lease) return;
    const disk=await readNote(id);s.base=disk?.vaultConflict??disk?.markdown;s.conflict=false;setConflict(null);
    if(useDraft){s.dirty=true;s.generation++;await flush();}
    else {await preserve(id,owner.current,s.text,'Draft before using external version');s.text=disk?.vaultConflict??disk?.markdown??'';s.dirty=false;s.pendingVault=false;s.generation++;clearTimeout(timer.current);await (await db()).put('notes',{markdown:s.text,revision:Date.now(),updatedAt:Date.now()},id);setMarkdown(s.text);setStatus('External version loaded');}
  };
  return {markdown,editable,ready,status,mode,conflict,recovery,loadFailed:state.current.loadFailed,edit,flush,reload,takeover,relinquish,resolve,lease:()=>state.current.lease,restore:(text:string)=>{if(!state.current.lease)return;state.current.loadFailed=false;setEditable(true);edit(text);setRecovery([]);},dismissRecovery:()=>setRecovery([])};
}
