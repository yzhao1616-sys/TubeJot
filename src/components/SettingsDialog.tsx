import {useState} from 'react';
import {defaultSettings,type Settings} from '../models';
import {demoVideo} from '../demo';
import {ensure} from '../utils';
import {useReactive} from 'ahooks';
import {Camera,Clock3,Download,FolderOpen,Highlighter,LoaderCircle,Play,Settings2,SlidersHorizontal,Captions,ArrowLeft} from 'lucide-react';
import {Dialog,group,action,icon,toggle} from './Controls';
import type {useNotebook} from '../hooks/useNotebook';
import {put} from '../storage/db';
import {connectLocal,connectVault,findVaultNotes,type VaultNote} from '../storage/notes';
import {requestProviderPermissions} from '../services/providers';

const titles={settings:'Settings',services:'API services',storage:'Note storage',screenshot:'Screenshot',range:'Transcript Range'};
type SettingsScreen=keyof typeof titles;
export const tools=[
  ['timestamp','Timestamp',Clock3],['screenshot',titles.screenshot,Camera],
  ['range',titles.range,Captions],['highlight','Highlight',Highlighter],['play','Play / Pause',Play]
] as const;
const options=[...tools,['storage',titles.storage,Download]] as const;
export function useSettings(){
  const [settings,onSettings]=useState(defaultSettings);
  const ui=useReactive({
    initial:undefined as SettingsScreen|undefined,screen:'settings' as SettingsScreen,values:defaultSettings,
    busy:false,error:'',success:'',unit:1,choice:'',choices:[] as VaultNote[],vault:undefined as FileSystemDirectoryHandle|undefined
  });
  const show=(screen:SettingsScreen)=>Object.assign(ui,{
    initial:screen,screen,values:structuredClone(settings),unit:1,choices:[],error:'',success:''
  });
  const onClose=()=>{ui.initial=undefined;};
  const task=(work:()=>Promise<void>)=>async()=>{
    ui.busy=true;
    ui.error='';
    try{await work();}catch(e){if(e instanceof Error&&e.name!=='AbortError')ui.error=e.message;}
    finally{ui.busy=false;}
  };
  function dialog(video=demoVideo,note?:ReturnType<typeof useNotebook>){
    const {initial,screen,values,busy,error,success,unit,choice,choices}=ui;
    const {visible,rangeMode}=values;
    if(!initial)return null;
    const mode=note?.mode;
    const services=screen==='services';
    const save=task(async()=>{
      if(services)await requestProviderPermissions(values);
      const saved={...values,visible:{...values.visible}};
      await put('settings',saved);
      onSettings(saved);
      ui.success='Settings saved';
      if(!services)onClose();
    });
    const connect=async(root?:FileSystemDirectoryHandle,existing:VaultNote|null=null)=>{
      const token=note?.lease();
      ensure(note&&token,root?'Take over editing before changing note storage.':'Take over editing first.');
      ensure(await note.flush(),root?'Save or resolve your current changes before switching storage.':'Resolve unsaved changes first.');
      if(root)await connectVault(video,root,existing,note.document(),token);
      else await connectLocal(video.id,note.document(),token);
      await note.reload();
      ui.success=root?'Vault connected. You are editing the Markdown file directly.':'The note is now stored locally. The Vault file is kept.';
      if(root)ui.choices=[];
    }
    const access={mode:'readwrite'} as const;
    const chooseVault=task(async()=>{
      ensure(window.showDirectoryPicker,'Folder access requires Chrome or Edge on desktop.');
      ui.vault=await window.showDirectoryPicker(access);
      ui.choices=await findVaultNotes(ui.vault,video.id);
      if(ui.choices.length)ui.choice=ui.choices[0].path;
      else await connect(ui.vault);
    });
    const reconnect=task(async()=>{
      ensure(await mode?.root?.requestPermission(access)==='granted','Folder permission was not granted.');
      await mode?.file?.requestPermission(access);
      await note?.reload();
      ui.success='Vault permission restored';
    });
    const chooseLocal=task(async()=>{if(mode?.mode!=='local')await connect();});
    type Field=Extract<keyof Settings,`${string}${'ApiKey'|'Model'|'BaseUrl'}`>;
    const input=(key:Field,label:string,placeholder?:string)=><label>{label}<input placeholder={placeholder} {...key.endsWith('Key')&&{type:'password',autoComplete:'off'}} value={values[key]} onChange={e=>values[key]=e.target.value}/></label>;
    const select=(label:string,value:string|number,change:(value:string)=>void,items:Record<string,string>)=><label>{label}<select value={value} onChange={e=>change(e.target.value)}>{Object.entries(items).map(([key,text])=><option key={key} value={key}>{text}</option>)}</select></label>;
    return <Dialog title={titles[screen]} onClose={onClose} wide={services}>
      {screen!==initial&&action(<><ArrowLeft size={14}/>Back to settings</>,()=>{ui.screen=initial;ui.error=ui.success='';},'back-link')}
      {screen==='settings'&&<>{group('settings-table',
        group('settings-row settings-heading',<span>Button name</span>,<span>Visible</span>,<span>Setting</span>),
        options.map(([key,name,Icon])=><div className="settings-row" key={key}><span><Icon size={17}/>{name}</span>{toggle(`Show ${name}`,visible[key],()=>visible[key]=!visible[key])}{Object.hasOwn(titles,key)?icon(`${name} settings`,()=>ui.screen=key as SettingsScreen,<Settings2 size={16}/>):<span className="setting-dash">—</span>}</div>)
      )}{action(<><SlidersHorizontal size={17}/><span><strong>API services</strong></span><span>›</span></>,()=>ui.screen='services','service-link')}</>}
      {services&&group('provider-fields',
        <fieldset><legend>Transcript · Supadata</legend>{input('supadataApiKey','API key','Supadata API key')}</fieldset>,
        (['ai','translation'] as const).map(prefix=>{
          const placeholder=prefix==='translation'?'Same as overview':undefined;
          return <fieldset key={prefix}>
            <legend>{prefix==='ai'?'AI overview & chapters':'Translation'}</legend>{input(`${prefix}BaseUrl`,'API base URL',placeholder||'https://api.deepseek.com/v1')}{group('field-pair',input(`${prefix}ApiKey`,'API key',placeholder),input(`${prefix}Model`,'Model',placeholder))}
          </fieldset>;
        })
      )}
      {screen==='screenshot'&&<>{toggle('Include timestamp with screenshots',values.screenshotTimestamp,()=>values.screenshotTimestamp=!values.screenshotTimestamp)}<p className="field-help">The whole player must be visible in the active tab. Chrome may ask for capture permission.</p></>}
      {screen==='range'&&<>{select('Range direction',rangeMode,value=>values.rangeMode=value as Settings['rangeMode'],{before:'Before playback',after:'After playback',between:'In between'})}{select('Duration unit',unit,value=>ui.unit=Number(value),{1:'Seconds',60:'Minutes'})}{group('field-pair',
        ([['rangeBefore','Before','after'],['rangeAfter','After','before']] as const).filter(([,,hidden])=>rangeMode!==hidden).map(([key,label])=><label key={key}>{label}<input type="number" min="0" max={3600/unit} step="any" value={values[key]/unit} onChange={e=>values[key]=Math.max(0,Math.min(3600,+e.target.value*unit))}/></label>)
      )}</>}
      {screen==='storage'&&<>{([['local','Export Markdown',Download,chooseLocal],['vault','Sync to Obsidian',FolderOpen,chooseVault]] as const).map(([key,label,Icon,action])=><button key={key} className={'storage-option '+(mode?.mode===key?'selected':'')} disabled={busy} onClick={action}><Icon size={22}/><span><strong>{label}</strong></span><i/></button>)}{mode?.mode==='vault'&&group('vault-location',
        <span>Current note</span>,
        <code>{mode.root?.name}/{mode.path}</code>,
        action('Restore folder permission',reconnect,'text-button',busy)
      )}{choices.length>0&&group('vault-choice',
        select('Existing notes for this video',choice,value=>ui.choice=value,Object.fromEntries(choices.map(({path})=>[path,path]))),
        <p className="field-help">Your current note is preserved as a recovery draft before opening the selected file.</p>,
        action('Open selected note',task(()=>connect(ui.vault,choices.find(c=>c.path===choice))),'primary small',busy)
      )}</>}
      {error&&<p className="inline-error" role="alert">{error}</p>}{success&&<p className="success-message" role="status">{success}</p>}
      <footer className="dialog-actions">{busy&&<LoaderCircle size={16} className="spinning"/>}{action('Close',onClose,'secondary')}{screen!=='storage'&&action('Save settings',save,'primary',busy)}</footer>
    </Dialog>;
  }
  return {settings,onSettings,show,dialog};
}
