import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, BookOpen, Camera, Captions, Clock3, Download, FileText, Highlighter, List, LoaderCircle, Maximize2, Pause, Play, Plus, Settings as SettingsIcon, Settings2, X, Youtube, FolderSync } from 'lucide-react';
import type { Language, OverviewCache, Segment, Settings, TranscriptCache, Video } from './models';
import { defaultSettings } from './models';
import { Brand, Dialog, IconButton, Switch } from './components/Controls';
import { Overview } from './components/Overview';
import { Transcript } from './components/Transcript';
import { SettingsDialog, type SettingsScreen } from './components/SettingsDialog';
import { MarkdownEditor, type EditorHandle } from './editor/MarkdownEditor';
import { useNotebook } from './hooks/useNotebook';
import { useVideoContent } from './hooks/useVideoContent';
import { activeYouTubeVideo, isExtension, usePlayer } from './hooks/usePlayer';
import { getSettings } from './services/providers';
import * as content from './services/content';
import { capture } from './services/screenshot';
import { exportToFolder, preserve, readNote, storeAsset } from './storage/notes';
import { put } from './storage/db';
import { download, excerptMarkdown, filename, headings, initialNote, timestampLink, time, videoId, watchUrl } from './utils';
import { demoNote, demoOverview, demoTranscript, demoTranslations, demoVideo } from './demo';

const parameters=new URLSearchParams(location.search);
const sidebar=location.pathname.endsWith('sidepanel.html')||parameters.get('view')==='sidebar';
export function App(){
  const [video,setVideo]=useState<Video|null>(null),[demo,setDemo]=useState(parameters.get('demo')==='1'),[sourceTab,setSourceTab]=useState<number|undefined>(Number(parameters.get('source'))||undefined),[loading,setLoading]=useState(true),[error,setError]=useState(''),[input,setInput]=useState(''),[settings,setSettings]=useState<Settings>(defaultSettings),[settingScreen,setSettingScreen]=useState<SettingsScreen|null>(null);
  const load=async(value:string)=>{
    const id=videoId(value);if(!id){setError('Paste a valid YouTube video link or an 11-character video ID.');return;}
    setLoading(true);setError('');try{const data=await content.metadata(id);if(sidebar&&isExtension()){const [tab]=await chrome.tabs.query({active:true,currentWindow:true});if(tab?.id){setSourceTab(tab.id);if(!tab.url||videoId(tab.url)!==id)await chrome.tabs.update(tab.id,{url:watchUrl(id)});}}setDemo(false);setVideo(data);parameters.delete('demo');parameters.set('v',id);history.replaceState(null,'',`${location.pathname}?${parameters}`);}catch(e){setError((e as Error).message);}finally{setLoading(false);}
  };
  useEffect(()=>{
    let cancelled=false;
    void(async()=>{try{const configured=await getSettings();if(cancelled)return;setSettings(configured);if(demo){setVideo(demoVideo);return;}
      // In a native panel the current watch page is the source of identity,
      // never a welcome form or a stale query from a previously viewed video.
      if(sidebar&&isExtension()){const connected=await activeYouTubeVideo();if(cancelled)return;if(connected){if(connected.language)parameters.set('lang',connected.language);setVideo(connected.video);setSourceTab(connected.tabId);return;}}
      const id=parameters.get('v');if(id){await load(id);return;}
    }catch(e){if(!cancelled)setError((e as Error).message);}finally{if(!cancelled)setLoading(false);}})();return()=>{cancelled=true;};
  },[]);
  useEffect(()=>{if(!sidebar||!isExtension()||video)return;const receive=(message:{type:string;video:Video;tabId:number;language?:Language})=>{if(message.type==='TUBEJOT_ACTIVE_VIDEO'&&message.video?.id){if(message.language){parameters.set('lang',message.language);void chrome.storage.session.remove('tubejot:handoff');}setVideo(message.video);setSourceTab(message.tabId);void put(`video:${message.video.id}`,message.video);}};chrome.runtime.onMessage.addListener(receive);return()=>chrome.runtime.onMessage.removeListener(receive);},[video]);
  if(video)return <Workspace key={`${video.id}:${demo}`} video={video} demo={demo} sourceTab={sourceTab} settings={settings} onSettings={setSettings} onVideoSwitch={(next,tab)=>{setVideo(next);setSourceTab(tab);setDemo(false);}} onHome={()=>{setVideo(null);setDemo(false);parameters.delete('v');parameters.delete('demo');history.replaceState(null,'',location.pathname);}}/>;
  if(sidebar&&isExtension())return <div className="sidebar-connection"><header><Brand/><IconButton label="API services" onClick={()=>setSettingScreen('services')}><SettingsIcon size={18}/></IconButton></header><main>{loading?<><LoaderCircle className="spinning" size={22}/><h1>Connecting to YouTube…</h1><p>Detecting the video in your current tab.</p></>:<><Youtube size={28}/><h1>Open a YouTube video</h1><p>{error||'TubeJot automatically loads the current video, its transcript and overview.'}</p><button className="secondary" onClick={()=>{setLoading(true);void activeYouTubeVideo().then(connected=>{if(connected){setVideo(connected.video);setSourceTab(connected.tabId);}else setError('Select a YouTube video tab, then try again.');}).catch(e=>setError(e.message)).finally(()=>setLoading(false));}}>Retry connection</button></>}</main>{settingScreen&&<SettingsDialog initialScreen={settingScreen} settings={settings} onSettings={setSettings} onClose={()=>setSettingScreen(null)} video={demoVideo} mode={{mode:'local'}} markdown="" lease={()=>null} flush={async()=>true} onStorageChange={async()=>{}}/>}</div>;
  if(loading)return <div className="sidebar-connection"><main><LoaderCircle className="spinning" size={22}/><h1>Opening your notebook…</h1></main></div>;
  return <div className={`welcome ${sidebar?'sidebar-welcome':''}`}><header className="app-header"><Brand/><span className="header-tagline">A little space for big ideas.</span></header><main className="welcome-main"><div className="welcome-illustration"><BookOpen size={57} strokeWidth={1.1}/><span><Play size={20} fill="currentColor"/></span></div><p className="welcome-kicker">Your video notebook</p><h1>Watch with intention.<br/>Keep what stays with you.</h1><p className="welcome-description">A quiet space for your notes, the words worth saving,<br className="desktop-only"/> and the moments you want to come back to.</p><form className="video-form" onSubmit={e=>{e.preventDefault();void load(input);}}><Youtube size={22}/><input aria-label="YouTube video URL" placeholder="Paste a YouTube link to begin…" value={input} onChange={e=>setInput(e.target.value)}/><button className="primary" disabled={loading||!input.trim()}>{loading?<LoaderCircle size={18} className="spinning"/>:<ArrowUpRight size={19}/>}<span>Open video</span></button></form>{error&&<p className="form-error" role="alert">{error}</p>}<button className="demo-link" onClick={()=>{setDemo(true);setVideo(demoVideo);parameters.set('demo','1');history.replaceState(null,'',`${location.pathname}?${parameters}`);}}>Take a look around with a sample video <ArrowUpRight size={14}/></button><div className="welcome-features"><span><FileText size={16}/>Your notes, in Markdown</span><span><Clock3 size={16}/>Every moment, one click away</span><span><FolderSync size={16}/>At home in your Vault</span></div></main><footer className="welcome-footer"><span>Watch. Think. Keep.</span><button className="text-button" onClick={()=>setSettingScreen('services')}><Settings2 size={15}/>Set up API services</button></footer>{settingScreen&&<SettingsDialog initialScreen={settingScreen} settings={settings} onSettings={setSettings} onClose={()=>setSettingScreen(null)} video={demoVideo} mode={{mode:'local'}} markdown="" lease={()=>null} flush={async()=>true} onStorageChange={async()=>{}}/>}</div>;
}

function Workspace({video,demo,sourceTab,settings,onSettings,onHome,onVideoSwitch}:{video:Video;demo:boolean;sourceTab?:number;settings:Settings;onSettings:(s:Settings)=>void;onHome:()=>void;onVideoSwitch:(video:Video,tab:number)=>void}){
  const preferredLanguage=parameters.get('lang')||localStorage.getItem('tubejot-language')||'original';
  const [language,setLanguageState]=useState<Language>((['original','zh','bilingual'].includes(preferredLanguage)?preferredLanguage:'original') as Language);
  const setLanguage=(value:Language)=>{setLanguageState(value);parameters.set('lang',value);localStorage.setItem('tubejot-language',value);};
  const [tab,setTab]=useState('Notes'),[transcriptOpen,setTranscriptOpen]=useState(false),[follow,setFollow]=useState(true),[indexOpen,setIndexOpen]=useState(false),[reading,setReading]=useState(0),[screen,setScreen]=useState<SettingsScreen|null>(null),[toast,setToast]=useState(''),[captureBusy,setCaptureBusy]=useState(false);
  const [viewportWidth,setViewportWidth]=useState(()=>innerWidth);
  useEffect(()=>{const resize=()=>setViewportWidth(innerWidth);addEventListener('resize',resize);return()=>removeEventListener('resize',resize);},[]);
  const wideWatch=!sidebar&&viewportWidth>=1024, splitOverview=!sidebar&&viewportWidth>=1240;
  useEffect(()=>{if((wideWatch&&tab==='Transcript')||(splitOverview&&tab==='Overview'))setTab('Notes');},[wideWatch,splitOverview,tab]);
  const closeOutline=(target:EventTarget|null)=>{if(sidebar&&!(target instanceof Element&&target.closest('.chapter-outline-trigger,.chapter-index')))setIndexOpen(false);};
  const toggleTranscript=()=>{const open=!transcriptOpen;setTranscriptOpen(open);if(!wideWatch)setTab(open?'Transcript':'Notes');};
  const {transcript,overview,tBusy,oBusy,tError,oError,loadTranscript:getTranscript,loadOverview:getOverview}=useVideoContent(video,settings,demo);
  const [translations,setTranslations]=useState<Record<string,string>>(demo?demoTranslations:{}),[overviewTranslations,setOverviewTranslations]=useState<Record<string,string>>(demo?demoTranslations:{});
  const [translationBusy,setTranslationBusy]=useState(false);
  const editor=useRef<EditorHandle>(null),toastTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const player=usePlayer(video,sidebar,demo,sourceTab);
  const notify=(message:string)=>{setToast(message);clearTimeout(toastTimer.current);toastTimer.current=setTimeout(()=>setToast(''),6000);};
  const run=(work:()=>Promise<unknown>)=>void work().catch(e=>notify((e as Error).message));
  useEffect(()=>{
    if(demo||language==='original'||!transcript)return;
    let cancelled=false;setTranslationBusy(true);
    void content.translate(video.id,transcript.version,transcript.segments.map(s=>({id:s.id,text:s.text})),video.title,values=>{if(!cancelled)setTranslations(values);}).catch(e=>{if(!cancelled)notify(`Translation: ${e.message}`);}).finally(()=>{if(!cancelled)setTranslationBusy(false);});
    return()=>{cancelled=true;};
  },[demo,language,transcript?.version,settings.translationApiKey,settings.translationModel,settings.translationBaseUrl,settings.aiApiKey]);
  useEffect(()=>{
    if(demo||language==='original'||!overview)return;let cancelled=false;
    const items=overview.data.chapters.flatMap((c,i)=>[{id:`chapter-${i}-title`,text:c.title},{id:`chapter-${i}-summary`,text:c.summary}]).filter(c=>c.text);
    void content.translate(video.id,overview.fingerprint,items,video.title,values=>{if(!cancelled)setOverviewTranslations(values);},'interfaceBatch').catch(e=>{if(!cancelled)notify(`Chapter translation: ${e.message}`);});return()=>{cancelled=true;};
  },[language,overview?.fingerprint,settings.translationApiKey,settings.translationModel,settings.translationBaseUrl,settings.aiApiKey]);
  const visibleOverview=useMemo<OverviewCache|undefined>(()=>overview||(video.nativeChapters?.length?{data:{chapters:video.nativeChapters,keyQuotes:[],keyMoments:video.nativeChapters.map(c=>c.timestampSeconds)},fingerprint:`native:${video.id}`,generatedAt:0,source:'native'}:undefined),[overview,video]);
  const template=useMemo(()=>demo?demoNote:initialNote(video,visibleOverview?.data.chapters||[],language,overviewTranslations),[video,visibleOverview,demo]);
  const note=useNotebook(demo?`demo:${video.id}`:video.id,template);
  const noteId=demo?`demo:${video.id}`:video.id;
  const [recoveryOwner,setRecoveryOwner]=useState('');
  const recoveryDraft=note.recovery.find(d=>d.owner===recoveryOwner)||note.recovery[0];
  const switchRef=useRef({note,onVideoSwitch});switchRef.current={note,onVideoSwitch};
  useEffect(()=>{
    if(!sidebar||!isExtension()||demo)return;
    const receive=(message:{type:string;video:Video;tabId:number;language?:Language})=>{
      if(message.type!=='TUBEJOT_ACTIVE_VIDEO'||!message.video?.id)return;
      if(message.language){setLanguage(message.language);void chrome.storage.session.remove('tubejot:handoff');}
      if(message.video.id===video.id){player.sourceTab.current=message.tabId;switchRef.current.onVideoSwitch(message.video,message.tabId);return;}
      run(async()=>{if(!await switchRef.current.note.flush())throw new Error('Save or resolve your changes before switching to the active video.');await put(`video:${message.video.id}`,message.video);switchRef.current.onVideoSwitch(message.video,message.tabId);});
    };chrome.runtime.onMessage.addListener(receive);return()=>chrome.runtime.onMessage.removeListener(receive);
  },[video.id,demo]);
  const noteHeadings=useMemo(()=>headings(note.markdown),[note.markdown]);
  const seek=(seconds:number)=>{setFollow(true);run(()=>player.seek(seconds));};
  const activeChapter=visibleOverview?.data.chapters.findLast(c=>c.timestampSeconds<=player.time);
  const fallbackPosition=()=>{
    if(!activeChapter)return undefined;const matching=noteHeadings.find(h=>h.title.includes(activeChapter.title)||h.title.startsWith(time(activeChapter.timestampSeconds)+' '));if(!matching)return undefined;
    const next=noteHeadings.find(h=>h.from>matching.from);return next?Math.max(matching.from,next.from-1):note.markdown.length;
  };
  const insert=(text:string)=>editor.current?.insert(text,fallbackPosition());
  const insertExcerpt=(segments:Segment[])=>{try{insert(excerptMarkdown(video.id,segments,language,translations));notify('Excerpt inserted');}catch(e){notify((e as Error).message);}};
  const exportNote=async()=>{
    if(note.mode.mode==='vault'){if(await note.flush())notify((await readNote(noteId))?.pendingVault?'Saved in browser · Vault sync pending.':'Saved to your Vault');return;}
    if(note.markdown.includes('tubejot-assets/')){if(!window.showDirectoryPicker)throw new Error('Open this workspace in desktop Chrome to export attachments.');const folder=await window.showDirectoryPicker({mode:'readwrite'});await exportToFolder(noteId,note.markdown,folder,filename(video));notify('Markdown and attachments exported');}
    else{download(new Blob([note.markdown],{type:'text/markdown;charset=utf-8'}),filename(video));notify('Markdown exported');}
  };
  const screenshot=async()=>{setCaptureBusy(true);try{if(demo)throw new Error('Open a real video in the Chrome extension to capture a screenshot.');const asset=await capture(video.id,player.time,sidebar,player.iframe.current,player.sourceTab.current);const lease=note.lease();if(!lease)throw new Error('Take over editing before inserting a screenshot.');await storeAsset(noteId,asset,lease);insert(`\n![Video frame at ${time(asset.time)}](tubejot-assets/${asset.name})\n${settings.screenshotTimestamp?'\n'+timestampLink(video.id,asset.time)+'\n':''}\n`);notify('Screenshot inserted');}finally{setCaptureBusy(false);}};
  const navigateView=async()=>{
    const panelRequest=!sidebar&&isExtension()?chrome.runtime.sendMessage({type:'TUBEJOT_OPEN_SIDEBAR',videoId:video.id,video,language,time:player.time}):null;
    if(!await note.flush())throw new Error('Resolve unsaved changes before changing views.');
    if(!isExtension()){const url=new URL(location.href);url.searchParams.set('view',sidebar?'workspace':'sidebar');url.searchParams.set('t',String(player.time));url.searchParams.set('lang',language);location.href=url.href;return;}
    await player.command('pause');
    const url=sidebar?chrome.runtime.getURL(`index.html?v=${video.id}&t=${Math.floor(player.time)}&lang=${language}`):watchUrl(video.id,player.time);
    const current=sidebar?player.sourceTab.current:(await chrome.tabs.getCurrent())?.id;
    if(!current)throw new Error('The source tab is no longer available. Open this video in YouTube again.');
    if(sidebar){if(!await note.relinquish())throw new Error('Save your note before switching views.');const result=await chrome.runtime.sendMessage({type:'TUBEJOT_TO_WORKSPACE',tabId:current,videoId:video.id,time:player.time,language});if(result.error){await note.takeover();throw new Error(result.error);}}
    else{
      const opened=await panelRequest;if(opened?.error)throw new Error(opened.error);
      if(!await note.relinquish())throw new Error('Save your note before switching views.');
      try{await chrome.tabs.update(current,{url});}catch(error){await note.takeover();throw error;}
    }
  };
  const home=()=>run(async()=>{if(await note.flush())onHome();else throw new Error('Save or resolve your changes before opening another video.');});
  const left=<Overview overview={visibleOverview} translations={overviewTranslations} language={language} time={player.time} visible={sidebar?tab==='Overview':splitOverview||tab==='Overview'} title={splitOverview?'Overview':'Chapters'} seek={seek} busy={oBusy} error={oError} refresh={()=>void getOverview(true)}/>;
  const right=<Transcript segments={transcript?.segments||[]} translations={translations} language={language} time={player.time} seek={seek} visible={sidebar?tab==='Transcript':wideWatch?transcriptOpen:tab==='Transcript'} follow={follow} setFollow={setFollow} refresh={()=>void getTranscript(true)} busy={tBusy} error={tError} cachedAt={transcript?.fetchedAt}/>;
  const languageControl=<div className="language-control" role="group" aria-label="Content language">{([['original','Original'],['zh','Chinese'],['bilingual','Bilingual']] as const).map(([key,label])=><button key={key} aria-pressed={language===key} onClick={()=>setLanguage(key)}>{sidebar?({original:"Original",zh:"中文",bilingual:"双语"}[key]):label}</button>)}</div>;
  const videoHeading=<div className="video-heading-row"><h1>{video.title}</h1>{sidebar&&<button className="video-settings" onClick={()=>setScreen('settings')}>Settings</button>}<div className="video-subline"><span className="video-author">{video.author}</span>{languageControl}</div></div>;
  const tabs=<nav className="workspace-tabs" aria-label="Workspace views">{['Overview','Notes','Transcript'].filter(name=>sidebar||(name!=='Overview'||!splitOverview)&&(name!=='Transcript'||!wideWatch&&transcriptOpen)).map(name=><button key={name} aria-selected={tab===name} onClick={()=>{setTab(name);if(name==='Notes')void note.reload();}}>{name}</button>)}</nav>;
  const waitingForOverview=!!transcript&&!overview&&!oError;
  const pipelineFeedback=!demo&&(tBusy||oBusy||waitingForOverview||tError||oError)?<div className={`pipeline-feedback ${tError||oError?'needs-attention':''}`} role="status">{tBusy||oBusy||waitingForOverview?<><LoaderCircle size={14} className="spinning"/><span>{tBusy?'Loading transcript…':'Transcript ready · Generating overview…'}</span></>:<><span>{tError||oError}</span><button className="text-button" onClick={()=>setScreen('services')}>API settings</button><button className="text-button" onClick={()=>void(tError?getTranscript():getOverview())}>Retry</button></>}</div>:null;
  const toolbar=[
    {key:'timestamp' as const,label:'Timestamp',icon:Clock3,action:()=>{insert(` ${timestampLink(video.id,player.time)} `);notify('Timestamp inserted');}},
    {key:'screenshot' as const,label:'Screenshot',icon:captureBusy?LoaderCircle:Camera,action:()=>run(screenshot)},
    {key:'range' as const,label:'Transcript Range',icon:Captions,action:()=>{const start=player.time-(settings.rangeMode==='after'?0:settings.rangeBefore),end=player.time+(settings.rangeMode==='before'?0:settings.rangeAfter);const picked=(transcript?.segments||[]).filter(s=>s.start<=end&&(s.end??s.start+20)>=start);if(!picked.length)notify('No captions in this range.');else insertExcerpt(picked);}},
    {key:'highlight' as const,label:'Highlight',icon:Highlighter,action:()=>{if(!editor.current?.selection())notify('Select note text to highlight it.');else editor.current.highlight();}},
    {key:'play' as const,label:player.playing?'Pause':'Play',icon:player.playing?Pause:Play,action:()=>run(player.toggle)},
  ];
  return <div className={`app ${sidebar?'sidebar-view':'full-view'} tab-${tab.toLowerCase()}`}>
    {!sidebar&&<header className="app-header"><div className="header-right"><><IconButton label="Open Sidebar View" onClick={()=>run(navigateView)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/></svg></IconButton><IconButton label="Toggle full transcript" active={transcriptOpen} onClick={toggleTranscript} aria-expanded={transcriptOpen} aria-controls="full-transcript"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round"><path d="M8 4H4v16h4m8-16h4v16h-4M9 8h6m-6 4h6m-6 4h6"/></svg></IconButton></></div></header>}
    {sidebar&&<>{videoHeading}{pipelineFeedback}{tabs}</>}
    <main className="workspace-grid">{(sidebar||splitOverview)&&<aside className="left-column">{left}</aside>}
      {!sidebar&&<div className="video-area"><div className="video-player">{demo?<DemoPlayer time={player.time} playing={player.playing} onToggle={()=>run(player.toggle)} onSeek={seek} duration={player.duration}/>:<iframe ref={player.iframe} src={player.bridgeReady?`player.html?v=${video.id}&t=${Math.floor(Number(parameters.get('t'))||0)}&token=${player.token}`:undefined} title="YouTube video player" allow="autoplay; encrypted-media; picture-in-picture; fullscreen"/>}</div><div className="player-underbar"><Switch label="Auto-follow" checked={follow} onChange={()=>setFollow(!follow)}/><div className="watch-meta"><time>{time(player.time)}</time>{!player.ready&&!player.error&&<span>Connecting to YouTube…</span>}</div></div>{player.error&&<p className="player-error" role="status">{player.error}</p>}</div>}
      <section className="center-column">{sidebar&&player.error&&<p className="player-error">{player.error}</p>}
      {!sidebar&&<>{videoHeading}{pipelineFeedback}{tabs}</>}
      {!sidebar&&!splitOverview&&tab==='Overview'&&<div className="inline-reading">{left}</div>}{!sidebar&&!wideWatch&&tab==='Transcript'&&<div className="inline-reading">{right}</div>}
      <section className="notes-workspace" hidden={!sidebar&&tab!=='Notes'}><header className="notes-heading"><h2>Notes</h2></header>
        {!note.editable&&note.ready&&!note.loadFailed&&<div className="readonly-banner"><span>Another view is editing this note.</span><button onClick={()=>run(note.takeover)}>Take over editing</button></div>}
        {note.recovery.length>0&&note.ready&&<div className="recovery-banner">{note.recovery.length>1?<select aria-label="Saved draft" value={recoveryDraft.owner} onChange={e=>setRecoveryOwner(e.target.value)}>{note.recovery.map(d=><option key={d.owner} value={d.owner}>{new Date(d.savedAt).toLocaleString()} · {d.reason}</option>)}</select>:<span>A saved draft is available.</span>}<button disabled={!note.lease()} onClick={()=>note.restore(recoveryDraft.markdown)}>Restore draft</button><button onClick={()=>{download(new Blob([recoveryDraft.markdown],{type:'text/markdown'}),'TubeJot-recovery.md');}}>Download draft</button><IconButton label="Dismiss recovery" onClick={note.dismissRecovery}><X size={13}/></IconButton></div>}
        <div className="note-editing-area"><div className="paper"><MarkdownEditor ref={editor} value={note.markdown} onChange={note.edit} readOnly={!note.editable||!note.ready||note.conflict!==null} videoId={video.id} onSeek={seek} onReading={setReading}/></div><button style={{'--note-mark-count':noteHeadings.length} as import('react').CSSProperties} className="chapter-outline-trigger" hidden={!noteHeadings.length} aria-label="Chapter index" aria-expanded={indexOpen} onMouseEnter={()=>{if(sidebar)setIndexOpen(true);}} onMouseLeave={e=>closeOutline(e.relatedTarget)} onFocus={()=>{if(sidebar)setIndexOpen(true);}} onBlur={e=>closeOutline(e.relatedTarget)} onKeyDown={e=>{if(e.key==='Escape')setIndexOpen(false);}} onClick={()=>setIndexOpen(sidebar?true:!indexOpen)}>{noteHeadings.map((h,i)=><span key={h.from} data-current={h.from<=reading&&(noteHeadings[i+1]?.from??Infinity)>reading}/>)}</button><div className="notes-rail"><div className="rail-top">{toolbar.filter(tool=>settings.visible[tool.key]).map(tool=><IconButton key={tool.key} label={tool.label} onMouseDown={e=>e.preventDefault()} onClick={tool.action} disabled={(tool.key!=='play'&&!note.editable)||(tool.key==='screenshot'&&captureBusy)}><tool.icon size={18} strokeWidth={1.65} className={tool.key==='screenshot'&&captureBusy?'spinning':''}/></IconButton>)}</div><div className="rail-bottom">{sidebar&&<IconButton label="Watch in new tab" onClick={()=>run(navigateView)}><Maximize2 size={18}/></IconButton>}{settings.visible.storage&&<IconButton label={note.mode.mode==='vault'?'Save to Vault':'Export Markdown'} onClick={()=>run(exportNote)}>{note.mode.mode==='vault'?<FolderSync size={18}/>:<Download size={18}/>}</IconButton>}{!sidebar&&<IconButton label="Settings" onClick={()=>setScreen('settings')}><SettingsIcon size={18}/></IconButton>}</div></div>
          {indexOpen&&<div className="chapter-index" onMouseLeave={e=>closeOutline(e.relatedTarget)} onBlur={e=>closeOutline(e.relatedTarget)} onKeyDown={e=>{if(e.key==='Escape')setIndexOpen(false);}}>{!sidebar&&<header><IconButton label="Close chapter index" onClick={()=>setIndexOpen(false)}><X size={14}/></IconButton></header>}{noteHeadings.map((h,i)=><button key={h.from} aria-current={h.from<=reading&&(noteHeadings[i+1]?.from??Infinity)>reading?'location':undefined} onClick={()=>{editor.current?.scrollTo(h.from);setIndexOpen(false);}}>{h.title}</button>)}</div>}
        </div>
        <footer className="notes-status"><span role="status">{!['Loading note…','All changes saved','Ready to write','Saving…','Editing in this view','External version loaded','Read-only · another view is editing'].includes(note.status)&&note.status}</span>{note.mode.mode==='vault'&&/permission|Vault sync pending/.test(note.status)&&<button className="text-button" onClick={()=>setScreen('storage')}>Restore access</button>}</footer>
      </section>
    </section>{(sidebar||wideWatch)&&<aside id="full-transcript" className={`right-column ${transcriptOpen?'':'closed'}`}>{right}</aside>}</main>
    {screen&&<div className="workspace-dialog-host"><SettingsDialog initialScreen={screen} settings={settings} onSettings={onSettings} onClose={()=>setScreen(null)} video={{...video,id:noteId}} mode={note.mode} markdown={note.markdown} lease={note.lease} flush={note.flush} onStorageChange={note.reload}/></div>}
    {note.conflict!==null&&<div className="workspace-dialog-host"><Dialog title="Your note changed elsewhere" onClose={()=>{}}><p className="dialog-intro">Your browser draft is safe. Choose which version to keep, or download both before deciding.</p><div className="conflict-preview"><div><strong>Browser draft</strong><pre>{note.markdown.slice(0,1500)}</pre></div><div><strong>Current saved version</strong><pre>{note.conflict.slice(0,1500)}</pre></div></div><div className="dialog-actions"><button className="secondary" onClick={()=>{download(new Blob([note.markdown]),'TubeJot-browser-draft.md');download(new Blob([note.conflict!]),'TubeJot-saved-version.md');}}>Download both</button><button className="secondary" onClick={()=>run(()=>note.resolve(false))}>Use saved version</button><button className="primary" onClick={()=>run(()=>note.resolve(true))}>Keep browser draft</button></div></Dialog></div>}
    {toast&&<div className="toast" role="status"><span>{toast}</span><button aria-label="Dismiss notification" onClick={()=>setToast('')}><X size={14}/></button></div>}
  </div>;
}

function DemoPlayer({time:now,playing,onToggle,onSeek,duration}:{time:number;playing:boolean;onToggle:()=>void;onSeek:(n:number)=>void;duration:number}){
  const layers=[5,7,7,4];
  return <div className="demo-player"><div className="demo-video-label"><span>3Blue1Brown</span><span>Sample player</span></div><div className="demo-video-content"><span className="neural-title">But what is a<br/><strong>neural network?</strong></span><svg viewBox="0 0 380 210" role="img" aria-label="Illustration of a neural network with four layers">{layers.slice(0,-1).flatMap((count,l)=>Array.from({length:count},(_,i)=>Array.from({length:layers[l+1]},(_,j)=><line key={`${l}-${i}-${j}`} x1={35+l*101} y1={105+(i-(count-1)/2)*24} x2={35+(l+1)*101} y2={105+(j-(layers[l+1]-1)/2)*24} stroke={(i+j+l)%3===0?'#d99d64':'#67b0ca'} opacity={.15+((i*3+j)%4)*.06} strokeWidth=".8"/>))).flat()}{layers.flatMap((count,l)=>Array.from({length:count},(_,i)=><circle key={`${l}-${i}`} cx={35+l*101} cy={105+(i-(count-1)/2)*24} r="7" fill={(i+l)%3===0?'#d4ecf3':'#183244'} stroke="#82bed3" strokeWidth="1.5"/>))}</svg></div><div className="demo-transport"><button onClick={onToggle} aria-label={playing?'Pause sample video':'Play sample video'}>{playing?<Pause size={16} fill="currentColor"/>:<Play size={16} fill="currentColor"/>}</button><span>{time(now)} / {time(duration)}</span><input type="range" min="0" max={duration} step="1" value={now} aria-label="Sample video timeline" onChange={e=>onSeek(Number(e.target.value))}/><span className="demo-hd">HD</span></div></div>;
}

