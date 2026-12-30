import {useEffect,useMemo,useRef,useState} from 'react';
import {useReactive,useRequest,useDebounceFn,useEventListener,useMemoizedFn} from 'ahooks';
import {ScanLine,PanelsTopLeft,SkipBack,SkipForward,ArrowUpRight,BookOpen,Clock3,Download,FileText,LoaderCircle,Maximize2,Pause,Play,Settings as SettingsIcon,Settings2,X,Youtube,FolderSync} from 'lucide-react';
import type {Language} from './models';
import {Brand,Dialog,group,action,icon,toggle} from './components/Controls';
import {Overview,Transcript} from './components/Reading';
import {tools,useSettings} from './components/SettingsDialog';
import {useEditor} from './editor/MarkdownEditor';
import {useNotebook,pendingSync} from './hooks/useNotebook';
import {useVideoContent} from './hooks/useVideoContent';
import {type Source,activeTab,detached,extension,panel,params,sidebar,usePlayer,request} from './hooks/usePlayer';
import {getSettings} from './services/providers';
import {metadata} from './services/content';
import {useStudyFlow} from './components/StudyFlow';
import {slideDetector} from './services/slides';
import {capture} from './services/screenshot';
import {exportToFolder,readNote,storeAsset} from './storage/notes';
import {vaultMarkdown} from './storage/document';
import {put} from './storage/db';
import {ensure,externalVideo,download,excerptMarkdown,filename,headings,initialNote,timestampLink,time,videoId,watchUrl} from './utils';
import {demoNote,demoVideo} from './demo';

const languages={original:'Original',zh:sidebar?'中文':'Chinese',bilingual:sidebar?'双语':'Bilingual'};
const languageKey='tubejot-language';
function useWorkspace(){
  return {...useSettings(),beforeSwitch:useRef<(source:Source)=>Promise<boolean>>(null)};
}
export function App(){
  const [source,setSource]=useState<Source>(),[input,setInput]=useState('');
  const config=useWorkspace();
  const select=useMemoizedFn(async(next:Source)=>{
    if(!next?.video?.id||source?.video===demoVideo)return;
    if(await config.beforeSwitch.current?.(next)===false)return;
    if(next.language){
      params.set('lang',next.language);
      void chrome.storage.session.remove('tubejot:handoff');
    }
    setSource(next);
    void put('video:'+next.video.id,next.video);
  });
  useEffect(()=>{
    if(!panel)return;
    const bus=chrome.runtime.onMessage;
    const receive=(m:Source&{type:string})=>{if(m.type==='TUBEJOT_ACTIVE_VIDEO')void select(m);};
    bus.addListener(receive);
    return()=>bus.removeListener(receive);
  },[]);
  function open(video=demoVideo,tabId=Number(params.get('source'))||undefined){
    if(video===demoVideo)params.set('demo','1');
    else{params.delete('demo');params.set('v',video.id);}
    history.replaceState(null,'','?'+params);
    setSource({video,tabId});
  }
  const {loading,error,run}=useRequest(async(initial=true)=>{
    if(initial){
      config.onSettings(await getSettings());
      if(params.get('demo')==='1')return open();
    }
    if(panel){
      const active=await request('ACTIVE_SOURCE');
      if(active?.video?.id)return select(active);
      ensure(initial,'Select a supported video tab, then try again.');
    }
    const value=initial?params.get('v'):input;
    if(!value)return;
    const id=videoId(value);
    ensure(id,'Paste a YouTube or Bilibili video link, or an 11-character YouTube ID.');
    if(externalVideo(id)&&!detached){
      ensure(extension,'请在视频播放页打开 TubeJot。');
      const url=value.startsWith('https://')?value:watchUrl(id);
      if(panel)await chrome.tabs.update({url});
      else location.assign(url);
      return;
    }
    const video=await metadata(id);
    const tab=panel?await activeTab():null;
    if(tab?.id&&videoId(tab.url||'')!==id)await chrome.tabs.update(tab.id,{url:watchUrl(id)});
    open(video,tab?.id);
  },{onError:()=>{}});
  if(source)return <Workspace key={source.video.id} {...{source,config}}/>;
  const services=config.dialog(),setup=()=>config.show('services');
  if(panel||loading)return group('sidebar-connection',
    panel&&<header><Brand/>{icon('API services',setup,<SettingsIcon size={18}/>)}</header>,
    <main>{loading?<><LoaderCircle className="spinning" size={22}/><h1>{panel?'Connecting to video…':'Opening your notebook…'}</h1>{panel&&<p>Detecting the video in your current tab.</p>}</>:<><Youtube size={28}/><h1>Open a video</h1><p>{error?.message||'YouTube · Bilibili'}</p>{action('Retry connection',()=>run(false),'secondary')}</>}</main>,
    services
  );
  return <div className={`welcome ${sidebar?'sidebar-welcome':''}`}><header className="app-header"><Brand/><span className="header-tagline">A little space for big ideas.</span></header>
    <main className="welcome-main">{group('welcome-illustration',<BookOpen size={57} strokeWidth={1.1}/>,<span><Play size={20} fill="currentColor"/></span>)}<p className="welcome-kicker">Your video notebook</p>
      <h1>Watch with intention.<br/>Keep what stays with you.</h1>
      <p className="welcome-description">A quiet space for your notes, the words worth saving,<br className="desktop-only"/> and the moments you want to come back to.</p>
      <form className="video-form" onSubmit={e=>{e.preventDefault();run(false);}}>
        <Youtube size={22}/>
        <input aria-label="YouTube or Bilibili video URL" placeholder="YouTube · Bilibili" value={input} onChange={e=>setInput(e.target.value)}/>
        <button className="primary" disabled={!input.trim()}><ArrowUpRight size={19}/><span>Open video</span></button></form>
    {error&&<p className="form-error" role="alert">{error.message}</p>}{action(<>Take a look around with a sample video <ArrowUpRight size={14}/></>,()=>open(),'demo-link')}{group('welcome-features',
    <span><FileText size={16}/>Your notes, in Markdown</span>,
    <span><Clock3 size={16}/>Every moment, one click away</span>,
    <span><FolderSync size={16}/>At home in your Vault</span>
  )}</main>
    <footer className="welcome-footer"><span>Watch. Think. Keep.</span>{action(<><Settings2 size={15}/>Set up API services</>,setup)}</footer>
    {services}</div>;
}

function Workspace({source,config}:{source:Source;config:ReturnType<typeof useWorkspace>}){
  const {video}=source,{id}=video,demo=video===demoVideo;
  const external=externalVideo(id);
  const {settings,show,dialog,beforeSwitch}=config;
  const preferred=params.get('lang')||localStorage.getItem(languageKey)||'original';
  const ui=useReactive({
    language:(Object.hasOwn(languages,preferred)?preferred:'original') as Language,
    autoShots:false,tab:'Notes',transcript:false,follow:true,index:false,toast:'',width:innerWidth,owner:''
  });
  function setLanguage(lang:Language){
    ui.language=lang;
    params.set('lang',lang);
    localStorage.setItem(languageKey,lang);
  }
  const player=usePlayer(source,demo);
  const {language,tab,transcript,follow,index,toast,width}=ui;
  const {time:now,playing,iframe,tabId:sourceTab}=player;
  const wide=!sidebar&&width>=1024,split=!sidebar&&width>=(detached?740:1240);
  const views=[!split&&'Overview','Notes',(sidebar||!wide&&transcript)&&'Transcript'];
  useEventListener('resize',()=>ui.width=innerWidth);
  useEffect(()=>{if(!views.includes(tab))ui.tab='Notes';},[wide,split]);

  function toggleTranscript(){
    ui.transcript=!transcript;
    if(!wide)ui.tab=ui.transcript?'Transcript':'Notes';
  }
  function leave({relatedTarget}:React.MouseEvent|React.FocusEvent){
    if(sidebar&&!(relatedTarget instanceof Element&&relatedTarget.closest('.chapter-outline-trigger,.chapter-index')))ui.index=false;
  }
  const outlineEvents={onMouseLeave:leave,onBlur:leave,onKeyDown:(e:React.KeyboardEvent)=>{if(e.key==='Escape')ui.index=false;}};
  const hover=()=>{if(sidebar)ui.index=true;};
  const dismiss=()=>{ui.toast='';};
  const {run:hide}=useDebounceFn(dismiss,{wait:6000});
  function notify(message:string){ui.toast=message;hide();}
  const warn=(e:Error)=>notify(e.message);
  const run=(work:()=>Promise<unknown>)=>()=>work().catch(warn);
  const {captions,analysis,chapters,translations,overviewTranslations,segments,waiting}=useVideoContent(video,settings,demo,language,notify,sourceTab);
  const template=useMemo(()=>demo?demoNote:initialNote(video,chapters,language,overviewTranslations),[video,analysis.value,demo]);
  const noteId=demo?'demo:'+id:id;
  const format=useMemo(()=>(text:string)=>vaultMarkdown(text,video,chapters,captions.value?.raw??[]),
    [video,analysis.value,captions.value]);
  const note=useNotebook(noteId,template,format);
  const {markdown,recovery,conflict,editable,status,ready,loadFailed}=note,vault=note.mode.mode==='vault';
  const draft=recovery.find(d=>d.owner===ui.owner)||recovery[0];
  beforeSwitch.current=async next=>{
    if(next.language)setLanguage(next.language);
    if(next.video.id===id||await note.flush())return true;
    notify('Save or resolve your changes before switching to the active video.');
    return false;
  };
  const outline=useMemo(()=>headings(markdown),[markdown]);
  const seek=(seconds:number)=>{ui.follow=true;void player.seek(seconds).catch(warn);};
  const editor=useEditor(id,note,seek);
  useEffect(()=>{
    if(!editable||!params.has('cursor'))return;
    const cursor=Number(params.get('cursor'));
    params.delete('cursor');
    history.replaceState(null,'','?'+params);
    if(Number.isSafeInteger(cursor)&&cursor>=0&&cursor<=markdown.length)editor.scrollTo(cursor);
  },[editable]);
  const current=outline.findLastIndex(h=>h.from<=editor.reading);
  function insert(text:string){
    const chapter=chapters.findLast(c=>c.timestampSeconds<=now);
    const i=chapter?outline.findIndex(h=>h.title.includes(chapter.title)||h.title.startsWith(time(chapter.timestampSeconds)+' ')):-1;
    editor.insert(text,i<0||!outline[i+1]?markdown.length:outline[i+1].from-1);
  }
  const insertExcerpt=run(async()=>{
    const {rangeMode,rangeBefore,rangeAfter}=settings;
    const start=now-(rangeMode==='after'?0:rangeBefore),end=now+(rangeMode==='before'?0:rangeAfter);
    const picked=segments.filter(s=>s.start<=end&&(s.end??s.start+20)>=start);
    if(!picked.length)return notify('No captions in this range.');
    insert(excerptMarkdown(id,picked,language,translations));
    notify('Excerpt inserted');
  });
  async function exportNote(){
    if(vault){
      if(await note.flush(true)){
        const record=await readNote(noteId);
        notify(record?.assetError??(record?.pendingVault?pendingSync:'Saved to your Vault'));
      }
    }else if(markdown.includes('tubejot-assets/')){
      ensure(window.showDirectoryPicker,'Open this workspace in desktop Chrome to export attachments.');
      await exportToFolder(noteId,note.document(),await window.showDirectoryPicker({mode:'readwrite'}),filename(video));
      notify('Markdown and attachments exported');
    }else{download(note.document(),filename(video));notify('Markdown exported');}
  }
  const study=useStudyFlow({id:noteId,sourceVersion:id.startsWith("bili-")?captions.value?.version:undefined,video,cues:captions.value?.raw??segments,note,seek,configured:!!settings.aiApiKey,
    editing:editor.hasFocus,setup:()=>show('services'),warn});
  const {generating}=study;
  const choosing=study.first;
  async function saveFrame(automatic=false){
    ensure(!demo,'Open a real video in the Chrome extension to capture a screenshot.');
    const asset=await capture(id,player.clock,sidebar,iframe.current,sourceTab,automatic);
    if(automatic&&!ui.autoShots)return;
    const lease=note.lease();
    ensure(lease,'Take over editing before inserting a screenshot.');
    await storeAsset(noteId,asset,lease);
    const stamp=settings.screenshotTimestamp?'\n'+timestampLink(id,asset.time):'';
    const image=`\n![Video frame at ${time(asset.time)}](tubejot-assets/${asset.name})${stamp}\n`;
    if(automatic){
      if(ui.autoShots)editor.append(image);
    }else{
      insert(image);
      notify('Screenshot inserted');
    }
  }
  const {run:screenshot,loading:capturing}=useRequest(()=>saveFrame(),{manual:true,onError:warn});
  const sampleFrame=useMemoizedFn(async(detect:ReturnType<typeof slideDetector>)=>{
    if(!playing||!player.ready||capturing||!editable||!ui.autoShots)return;
    const frame=await request('SOURCE_COMMAND',{tabId:sourceTab,videoId:id,action:'sample'});
    if(ui.autoShots&&detect(frame))await saveFrame(true);
  });
  useEffect(()=>{
    if(!ui.autoShots||!external||!sourceTab)return;
    const detect=slideDetector();
    let pending=false;
    const timer=window.setInterval(async()=>{
      if(pending)return;
      pending=true;
      try{await sampleFrame(detect);}
      catch{ui.autoShots=false;notify('无法读取当前视频帧，自动截图已停止。');}
      finally{pending=false;}
    },1500);
    return()=>{clearInterval(timer);ui.autoShots=false;};
  },[ui.autoShots,sourceTab]);
  const autoShots=external&&settings.visible.screenshot&&icon('自动截图 · 画面变化并稳定后添加到笔记末尾',
    ()=>ui.autoShots=!ui.autoShots,<ScanLine size={18}/>,
    {'aria-pressed':ui.autoShots,disabled:!editable&&!ui.autoShots});
  const {run:switchNotes,loading:switching}=useRequest(async()=>{
    ensure(!capturing&&!generating,'Finish the current operation before changing views.');
    ensure(editable&&conflict===null,'Take over editing before changing views.');
    ensure(await note.relinquish(),'Save your note before switching views.');
    try{
      const transfer={videoId:id,language,time:player.clock(),playing,tabId:sourceTab,cursor:editor.cursor()};
      if(detached){
        const state=await request('SOURCE_COMMAND',{tabId:sourceTab,videoId:id,action:'state'});
        await request('TO_WORKSPACE',{...transfer,time:state.time,playing:state.playing,detached:true});
        window.close();
      }else{
        await put('video:'+id,video);
        await request('OPEN_NOTES',{...transfer,fromWatch:!sidebar});
      }
    }catch(error){await note.takeover();throw error;}
  },{manual:true,onError:warn});
  const notesSwitch=extension&&!demo&&!(external&&detached)&&icon(detached?'Return to Watch View':'Open Notes View',switchNotes,
    <PanelsTopLeft size={18}/>,{disabled:switching||capturing||generating||!editable});
  const navigate=run(async()=>{
    const transfer={videoId:id,language,time:now};
    const opening=!sidebar&&extension&&request('OPEN_SIDEBAR',{...transfer,video});
    const [saved]=await Promise.all([note.flush(),opening]);
    ensure(saved,'Resolve unsaved changes before changing views.');
    if(!extension){
      params.set('view',sidebar?'workspace':'sidebar');
      params.set('t',String(now));
      params.set('lang',language);
      location.search=params.toString();
      return;
    }
    await player.command('pause');
    const tabId=sidebar?sourceTab:(await chrome.tabs.getCurrent())?.id;
    ensure(tabId,'The source tab is no longer available. Open this video in YouTube again.');
    ensure(await note.relinquish(),'Save your note before switching views.');
    try{
      if(sidebar)await request('TO_WORKSPACE',{...transfer,tabId});
      else await chrome.tabs.update(tabId,{url:watchUrl(id,now)});
    }catch(error){await note.takeover();throw error;}
  });
  const settingsPage=()=>show('settings');
  const modal=dialog({...video,id:noteId},note);
  const playerError=player.error&&<p className="player-error" role={sidebar?undefined:'status'}>{player.error}</p>;
  const readingProps={language,time:now,seek,translations};
  const left=<Overview {...readingProps} {...analysis} chapters={chapters} translations={overviewTranslations} visible={split||tab==='Overview'} title={split?'Overview':'Chapters'}/>;
  const right=<Transcript {...readingProps} {...captions} segments={segments} visible={wide?transcript:tab==='Transcript'} follow={follow} setFollow={value=>ui.follow=value}/>;
  const inline=tab==='Overview'&&!split?left:tab==='Transcript'&&!wide?right:null;
  const languageControl=<div className="language-control" role="group" aria-label="Content language">{(Object.keys(languages) as Language[]).map(key=><button key={key} aria-pressed={language===key} onClick={()=>setLanguage(key)}>{languages[key]}</button>)}</div>;
  const videoHeading=group('video-heading-row',
    <h1>{video.title}</h1>,
    sidebar&&action('Settings',settingsPage,'video-settings'),
    group('video-subline',<span className="video-author">{video.author}</span>,languageControl)
  );
  const tabs=<nav className="workspace-tabs" aria-label="Workspace views">{views.map(name=>name&&<button key={name} aria-selected={tab===name} onClick={()=>{ui.tab=name;if(name==='Notes')void note.reload();}}>{name}</button>)}</nav>;
  const {error,retry}=captions.error?captions:analysis;
  const busy=captions.busy||analysis.busy||waiting;
  const heading=<>{videoHeading}{!demo&&!(external&&captions.error)&&(busy||error)&&<div className={`pipeline-feedback ${error?'needs-attention':''}`} role="status">
    {busy?<><LoaderCircle size={14} className="spinning"/><span>{captions.busy?'Loading transcript…':'Transcript ready · Generating overview…'}</span></>:<>
      <span>{error}</span>{action('API settings',()=>show('services'))}{action('Retry',retry)}
    </>}
  </div>}{(!detached||!split)&&tabs}</>;
  const actions={
    timestamp:()=>{insert(` ${timestampLink(id,now)} `);notify('Timestamp inserted');},
    screenshot,
    range:insertExcerpt,
    highlight:()=>{if(!editor.highlight())notify('Select note text to highlight it.');},
    play:run(player.toggle)
  };
  function demoPlayer(){
    const {duration,author}=video;
    const Icon=playing?Pause:Play;
    const layers=[5,7,7,4].map((count,l)=>Array.from({length:count},(_,i)=>({x:35+l*101,y:105+(i-(count-1)/2)*24})));
    return group('demo-player',
      group('demo-video-label',<span>{author}</span>,<span>Sample player</span>),
      group('demo-video-content',
        <span className="neural-title">But what is a<br/><strong>neural network?</strong></span>,
        <svg viewBox="0 0 380 210" role="img" aria-label="Illustration of a neural network with four layers">{layers.slice(0,-1).flatMap((layer,l)=>layer.flatMap(({x,y},i)=>layers[l+1].map((p,j)=><line key={l+'-'+i+'-'+j} x1={x} y1={y} x2={p.x} y2={p.y} stroke={(i+j+l)%3===0?'#d99d64':'#67b0ca'} opacity={.15+((i*3+j)%4)*.06} strokeWidth=".8"/>)))}{layers.flatMap((layer,l)=>layer.map(({x,y},i)=><circle key={l+'-'+i} cx={x} cy={y} r="7" fill={(i+l)%3===0?'#d4ecf3':'#183244'} stroke="#82bed3" strokeWidth="1.5"/>))}</svg>
      ),
      group('demo-transport',
        <button onClick={actions.play} aria-label={(playing?'Pause':'Play')+' sample video'}><Icon size={16} fill="currentColor"/></button>,
        <span>{time(now)} / {time(duration)}</span>,
        <input type="range" min="0" max={duration} step="1" value={now} aria-label="Sample video timeline" onChange={e=>seek(Number(e.target.value))}/>,
        <span className="demo-hd">HD</span>
      )
    );
  }

  const toolbar=tools.map(([key,name,glyph])=>{
    if(!settings.visible[key])return null;
    const spinning=key==='screenshot'&&capturing;
    const Icon=spinning?LoaderCircle:key==='play'&&playing?Pause:glyph;
    return icon(key==='play'?(playing?'Pause':'Play'):name,actions[key],<Icon size={18} strokeWidth={1.65} className={spinning?'spinning':''}/>,{key,onMouseDown:e=>e.preventDefault(),disabled:key!=='play'&&!editable||spinning||detached&&!player.ready&&key!=='highlight'});
  });
  return <div className={`app ${sidebar?'sidebar-view':'full-view'} ${detached?'notes-view':''} tab-${tab.toLowerCase()}`}>
    {!sidebar&&<header className="app-header">{group('header-right',
            notesSwitch,
      !detached&&icon('Open Sidebar View',navigate,headerIcon('M15 4v16',true)),
      !detached&&icon('Toggle full transcript',toggleTranscript,headerIcon('M8 4H4v16h4m8-16h4v16h-4M9 8h6m-6 4h6m-6 4h6'),{'aria-pressed':transcript,'aria-expanded':transcript,'aria-controls':'full-transcript'})
    )}</header>}
    {sidebar&&heading}
    <main className="workspace-grid">{(sidebar||split)&&<aside className="left-column">{left}</aside>}
      {!sidebar&&!detached&&group('video-area',
        group('video-player',
          demo?demoPlayer():<iframe onLoad={player.onLoad} ref={iframe} src={player.src||undefined} referrerPolicy="strict-origin-when-cross-origin" title="YouTube video player" allow="autoplay; encrypted-media; picture-in-picture; fullscreen"/>
        ),
        group('player-underbar',
          toggle('Auto-follow',follow,()=>ui.follow=!follow),
          group('watch-meta',<time>{time(now)}</time>,!player.ready&&!player.error&&<span>Connecting to YouTube…</span>)
        ),
        playerError
      )}
      <section className="center-column">{(sidebar||detached)&&playerError}
      {!sidebar&&heading}
      {!sidebar&&inline&&group('inline-reading',inline)}
      <section className="notes-workspace" hidden={!sidebar&&tab!=='Notes'}><header className="notes-heading"><h2>Notes</h2>{ready&&study.shortcut}</header>
        {!editable&&ready&&!loadFailed&&group('readonly-banner',<span>Another view is editing this note.</span>,action('Take over editing',run(note.takeover),''))}
        {recovery.length>0&&ready&&group('recovery-banner',
          recovery.length>1?<select aria-label="Saved draft" value={draft.owner} onChange={e=>ui.owner=e.target.value}>{recovery.map(d=><option key={d.owner} value={d.owner}>{new Date(d.savedAt).toLocaleString()} · {d.reason}</option>)}</select>:<span>A saved draft is available.</span>,
          action('Restore draft',()=>note.restore(draft.markdown),'',!note.lease()),
          action('Download draft',()=>download(draft.markdown,'TubeJot-recovery.md'),''),
          icon('Dismiss recovery',note.dismissRecovery,<X size={13}/>)
        )}
        {group('note-editing-area'+(!ready?' loading-note':choosing?' choosing':''),
          study.entry,
          group('paper',study.progress,editor.element),
          <button style={{'--note-mark-count':outline.length} as import('react').CSSProperties} className="chapter-outline-trigger" hidden={!outline.length} aria-label="Chapter index" aria-expanded={index} onMouseEnter={hover}  onFocus={hover} {...outlineEvents} onClick={()=>ui.index=sidebar||!index}>{outline.map((h,i)=><span key={i} data-current={i===current}/>)}</button>,
          group('notes-rail',
            group('rail-top',!choosing&&toolbar,!choosing&&autoShots,
              !choosing&&detached&&icon('Back 10 seconds',run(()=>player.command('skip',-10)),<SkipBack/>,{disabled:!player.ready}),
              !choosing&&detached&&icon('Forward 10 seconds',run(()=>player.command('skip',10)),<SkipForward/>,{disabled:!player.ready}),
              ready&&study.menu),
            group('rail-bottom',
              sidebar&&notesSwitch,
              sidebar&&!external&&icon('Watch in new tab',navigate,<Maximize2 size={18}/>),
              !choosing&&settings.visible.storage&&icon(vault?'Save to Vault':'Export Markdown',run(exportNote),vault?<FolderSync size={18}/>:<Download size={18}/>),
              !sidebar&&icon('Settings',settingsPage,<SettingsIcon size={18}/>)
            )
          ),
          index&&<div className="chapter-index"  {...outlineEvents}>{!sidebar&&<header>{icon('Close chapter index',()=>ui.index=false,<X size={14}/>)}</header>}{outline.map((h,i)=><button key={h.from} aria-current={i===current?'location':undefined} onClick={()=>{editor.scrollTo(h.from);ui.index=false;}}>{h.title}</button>)}</div>
        )}
        <footer className="notes-status"><span role="status">{status}</span>{vault&&/permission|Vault sync pending/.test(status)&&action('Restore access',()=>show('storage'))}</footer>
      </section>
    </section>{!detached&&(sidebar||wide)&&<aside id="full-transcript" className={`right-column ${transcript?'':'closed'}`}>{right}</aside>}</main>
    {study.modal}
    {modal&&group('workspace-dialog-host',modal)}
    {conflict!==null&&group('workspace-dialog-host',
      <Dialog title="Your note changed elsewhere" onClose={()=>{}}><p className="dialog-intro">Your browser draft is safe. Choose which version to keep, or download both before deciding.</p>{group('conflict-preview',
        <div><strong>Browser draft</strong><pre>{markdown.slice(0,1500)}</pre></div>,
        <div><strong>Current saved version</strong><pre>{conflict.slice(0,1500)}</pre></div>
      )}{group('dialog-actions',
      action('Download both',()=>{download(markdown,'TubeJot-browser-draft.md');download(conflict,'TubeJot-saved-version.md');},'secondary'),
      action('Use saved version',run(()=>note.resolve(false)),'secondary'),
      action('Keep browser draft',run(()=>note.resolve(true)),'primary')
      )}</Dialog>
    )}
    {toast&&<div className="toast" role="status"><span>{toast}</span><button aria-label="Dismiss notification" onClick={dismiss}><X size={14}/></button></div>}
  </div>;
}

function headerIcon(path:string,sidebar=false){
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">{sidebar&&<rect x="3" y="4" width="18" height="16" rx="2"/>}<path d={path}/></svg>;
}
