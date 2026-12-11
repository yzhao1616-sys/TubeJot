import { useState } from 'react';
import { Camera, Clock3, Download, FolderOpen, Highlighter, LoaderCircle, Play, Settings2, SlidersHorizontal, Captions, ArrowLeft } from 'lucide-react';
import { Dialog, IconButton, Switch } from './Controls';
import type { Binding, Settings, Tool, Video, Lease } from '../models';
import { db, put } from '../storage/db';
import { connectLocal, connectVault, copyAttachments, findVaultNotes, getAsset } from '../storage/notes';
import {attachmentNames} from '../storage/files';
import { requestProviderPermissions } from '../services/providers';
export type SettingsScreen='settings'|'services'|'storage'|'screenshot'|'range';
const tools:{key:Tool;name:string;icon:typeof Clock3;screen?:SettingsScreen}[]=[
  {key:'timestamp',name:'Timestamp',icon:Clock3},{key:'screenshot',name:'Screenshot',icon:Camera,screen:'screenshot'},
  {key:'range',name:'Transcript Range',icon:Captions,screen:'range'},{key:'highlight',name:'Highlight',icon:Highlighter},
  {key:'play',name:'Play / Pause',icon:Play},{key:'storage',name:'Note storage',icon:Download,screen:'storage'},
];
export function SettingsDialog({initialScreen,settings,onSettings,onClose,video,mode,markdown,lease,flush,onStorageChange}:{initialScreen:SettingsScreen;settings:Settings;onSettings:(s:Settings)=>void;onClose:()=>void;video:Video;mode:Binding;markdown:string;lease:()=>Lease|null;flush:()=>Promise<boolean>;onStorageChange:()=>Promise<void>}){
  const [screen,setScreen]=useState(initialScreen),[values,setValues]=useState<Settings>(structuredClone(settings)),[error,setError]=useState(''),[busy,setBusy]=useState(false),[success,setSuccess]=useState('');
  const [rangeUnit,setRangeUnit]=useState(1);
  const [vault,setVault]=useState<FileSystemDirectoryHandle|null>(null),[choices,setChoices]=useState<{path:string;file:FileSystemFileHandle}[]>([]),[choice,setChoice]=useState('');
  const field=<K extends keyof Settings>(key:K,value:Settings[K])=>setValues(s=>({...s,[key]:value}));
  const run=async(work:()=>Promise<void>,{resetError=true,cancel=false}={})=>{setBusy(true);if(resetError)setError('');try{await work();}catch(e){if(!cancel||(e as DOMException).name!=='AbortError')setError((e as Error).message);}finally{setBusy(false);}};
  const save=()=>run(async()=>{if(screen==='services')await requestProviderPermissions(values);await put('settings',values);onSettings(values);setSuccess('Settings saved');if(screen!=='services')onClose();});
  const connect=async(root:FileSystemDirectoryHandle,existing:{path:string;file:FileSystemFileHandle}|null)=>{
    const token=lease();if(!token)throw new Error('Take over editing before changing note storage.');
    if(!await flush())throw new Error('Save or resolve your current changes before switching storage.');
    if(!existing)await copyAttachments(video.id,markdown,root,'attachment');
    await connectVault(video,root,existing,markdown,token);await onStorageChange();setSuccess('Vault connected. You are editing the Markdown file directly.');setChoices([]);
  };
  const chooseVault=()=>run(async()=>{
    if(!window.showDirectoryPicker)throw new Error('Folder access requires Chrome or Edge on desktop.');
    const root=await window.showDirectoryPicker({mode:'readwrite'});setVault(root);const matches=await findVaultNotes(root,video.id);
    if(matches.length){setChoices(matches);setChoice(matches[0].path);}else await connect(root,null);
  },{cancel:true});
  const reconnect=()=>run(async()=>{if(mode.root&&await mode.root.requestPermission({mode:'readwrite'})==='granted'){await mode.file?.requestPermission({mode:'readwrite'});await onStorageChange();setSuccess('Vault permission restored');}else setError('Folder permission was not granted.');},{resetError:false});
  const chooseLocal=()=>{if(mode.mode==='local')return;return run(async()=>{
    const token=lease();if(!token)throw new Error('Take over editing first.');if(!await flush())throw new Error('Resolve unsaved changes first.');
    const copies=await Promise.all(attachmentNames(markdown).map(async name=>({name,blob:await getAsset(video.id,name),time:0})));if(copies.some(a=>!a.blob))throw new Error('Restore missing screenshots before switching storage.');
    for(const a of copies)await(await db()).put('assets',a,video.id+':'+a.name);
    await connectLocal(video.id,markdown,token);await onStorageChange();setSuccess('The note is now stored locally. The Vault file is kept.');
  });};
  type TextKey={ [K in keyof Settings]:Settings[K] extends string?K:never }[keyof Settings];
  const input=(key:TextKey,label:string,attrs:import('react').InputHTMLAttributes<HTMLInputElement>={})=><label>{label}<input {...attrs} value={values[key]} onChange={e=>field(key,e.target.value)}/></label>;
  const select=(label:string,value:string|number,change:(value:string)=>void,options:readonly(readonly[string|number,string])[])=><label>{label}<select value={value} onChange={e=>change(e.target.value)}>{options.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>;
  const secret={type:'password',autoComplete:'off'};
  const titles={settings:'Settings',services:'API services',storage:'Note storage',screenshot:'Screenshot',range:'Transcript Range'};
  return <Dialog title={titles[screen]} onClose={onClose} wide={screen==='services'}>
    {screen!==initialScreen&&<button className="back-link" onClick={()=>{setScreen(initialScreen);setError('');setSuccess('');}}><ArrowLeft size={14}/>Back to settings</button>}
    {screen==='settings'&&<><div className="settings-table"><div className="settings-row settings-heading"><span>Button name</span><span>Visible</span><span>Setting</span></div>{tools.map(t=><div className="settings-row" key={t.key}><span><t.icon size={17}/>{t.name}</span><Switch label={`Show ${t.name}`} checked={values.visible[t.key]} onChange={()=>field('visible',{...values.visible,[t.key]:!values.visible[t.key]})}/>{t.screen?<IconButton label={`${t.name} settings`} onClick={()=>setScreen(t.screen!)}><Settings2 size={16}/></IconButton>:<span className="setting-dash">—</span>}</div>)}</div><button className="service-link" onClick={()=>setScreen('services')}><SlidersHorizontal size={17}/><span><strong>API services</strong></span><span>›</span></button></>}
    {screen==='services'&&<div className="provider-fields"><fieldset><legend>Transcript · Supadata</legend>{input('supadataApiKey','API key',{...secret,placeholder:'Supadata API key'})}</fieldset>{(['ai','translation'] as const).map(prefix=>{const placeholder=prefix==='translation'?'Same as overview':undefined;return <fieldset key={prefix}><legend>{prefix==='ai'?'AI overview & chapters':'Translation'}</legend>{input((prefix+'BaseUrl') as TextKey,'API base URL',{placeholder:placeholder||'https://api.deepseek.com/v1'})}<div className="field-pair">{input((prefix+'ApiKey') as TextKey,'API key',{...secret,placeholder})}{input((prefix+'Model') as TextKey,'Model',{placeholder})}</div></fieldset>;})}</div>}
    {screen==='screenshot'&&<><Switch label="Include timestamp with screenshots" checked={values.screenshotTimestamp} onChange={()=>field('screenshotTimestamp',!values.screenshotTimestamp)}/><p className="field-help">The whole player must be visible in the active tab. Chrome may ask for capture permission.</p></>}
    {screen==='range'&&<>{select('Range direction',values.rangeMode,value=>field('rangeMode',value as Settings['rangeMode']),[['before','Before playback'],['after','After playback'],['between','In between']])}{select('Duration unit',rangeUnit,value=>setRangeUnit(Number(value)),[[1,'Seconds'],[60,'Minutes']])}<div className="field-pair">{([['rangeBefore','Before','after'],['rangeAfter','After','before']] as const).filter(([,,hidden])=>values.rangeMode!==hidden).map(([key,label])=><label key={key}>{label}<input type="number" min="0" max={3600/rangeUnit} step="any" value={values[key]/rangeUnit} onChange={e=>field(key,Math.max(0,Math.min(3600,Number(e.target.value)*rangeUnit)))}/></label>)}</div></>}
    {screen==='storage'&&<>{([['local','Export Markdown',Download,chooseLocal],['vault','Sync to Obsidian',FolderOpen,chooseVault]] as const).map(([key,label,Icon,action])=><button key={key} className={'storage-option '+(mode.mode===key?'selected':'')} disabled={busy} onClick={()=>void action()}><Icon size={22}/><span><strong>{label}</strong></span><i/></button>)}{mode.mode==='vault'&&<div className="vault-location"><span>Current note</span><code>{mode.root?.name}/{mode.path}</code><button className="text-button" onClick={()=>void reconnect()} disabled={busy}>Restore folder permission</button></div>}{choices.length>0&&<div className="vault-choice"><label>Existing notes for this video<select value={choice} onChange={e=>setChoice(e.target.value)}>{choices.map(c=><option key={c.path}>{c.path}</option>)}</select></label><p className="field-help">Your current note is preserved as a recovery draft before opening the selected file.</p><button className="primary small" disabled={busy} onClick={()=>void run(()=>connect(vault!,choices.find(c=>c.path===choice)!),{resetError:false})}>Open selected note</button></div>}</>}
    {error&&<p className="inline-error" role="alert">{error}</p>}{success&&<p className="success-message" role="status">{success}</p>}
    <footer className="dialog-actions">{busy&&<LoaderCircle size={16} className="spinning"/>}<button className="secondary" onClick={onClose}>Close</button>{screen!=='storage'&&<button className="primary" onClick={()=>void save()} disabled={busy}>Save settings</button>}</footer>
  </Dialog>;
}
