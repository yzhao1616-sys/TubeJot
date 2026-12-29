import {useEffect,useState} from 'react';
import {useRequest} from 'ahooks';
import {Ellipsis,LoaderCircle,Sparkles,X} from 'lucide-react';
import {action,Dialog,group,icon} from './Controls';
import {StudyPreview} from '../editor/MarkdownEditor';
import type {useNotebook} from '../hooks/useNotebook';
import type {Video} from '../models';
import {generateStudyNotes,MissingStudyKey,originals,type Original,type Cue} from '../services/studyNotes';
import {download,ensure,filename} from '../utils';
import './StudyFlow.css';

type Options={
  id:string;sourceVersion?:string;video:Video;cues:Cue[];note:ReturnType<typeof useNotebook>;seek:(at:number)=>void;
  editing:()=>boolean;setup:()=>void;warn:(e:Error)=>void;configured:boolean;
};

const describe=(v:Original)=>new Date(v.created).toLocaleString()+' · '+(v.original?'原文':'中文')+' · '+v.model;

export function useStudyFlow({id,sourceVersion,video,cues,note,seek,editing,setup,warn,configured}:Options){
  const [dialog,setDialog]=useState<'menu'|'generate'|'refresh'|'preview'|'replace'|'restore'>();
  const [versions,setVersions]=useState<Original[]>([]);
  const [index,setIndex]=useState(0);
  const [originalLanguage,setOriginalLanguage]=useState(false);
  const [startedAt,setStartedAt]=useState(0);
  const [result,setResult]=useState<{created:number;before:string}>();
  const [pending,setPending]=useState(false);
  const [expected,setExpected]=useState('');
  const current=versions[index];
  const changed=result&&result.created===current?.created&&result.before!==note.markdown;
  const first=note.unstarted&&!id.startsWith('demo:');
  const writable=note.editable&&note.conflict===null;
  const close=()=>setDialog(undefined);
  async function list(selected?:Original){
    const entries=await originals(id);
    setVersions(entries);
    setIndex(Math.max(0,entries.findIndex(v=>v.created===selected?.created&&v.fingerprint===selected.fingerprint)));
    return entries.length;
  }
  const [previous,setPrevious]=useState<string>();
  const more=()=>Promise.all([list(),note.previousBody()]).then(([,body])=>{
    setPrevious(body);
    setDialog('menu');
  }).catch(warn);
  const {run:start,loading:starting}=useRequest(async(body?:string)=>{
    ensure(await note.start(body),'Note changed. Open the saved AI original from More options.');
    close();
  },{manual:true,onError:warn});
  const {run:generate,loading:generating}=useRequest(async(original:boolean)=>{
    const replace=dialog==='refresh'?versions[0]:undefined;
    const before=note.currentBody();
    setStartedAt(Date.now());
    close();
    const entry=await generateStudyNotes(id,video,cues,original,replace,sourceVersion);
    if(first&&await note.start(entry.markdown))return;
    await list(entry);
    setResult({created:entry.created,before});
    // A late response must not steal focus from typing or an IME composition.
    if(first||before!==note.currentBody()||editing())setPending(true);
    else setDialog('preview');
  },{manual:true,onError:error=>error instanceof MissingStudyKey?setup():warn(error)});
  function choose(refresh=false){
    if(!cues.length){
      close();
      if(!configured)setup();
      else warn(new Error('Load the transcript before generating notes.'));
      return;
    }
    setOriginalLanguage(false);
    setDialog(refresh?'refresh':'generate');
  }
  const restoring=dialog==='restore';
  function confirm(action:'replace'|'restore'){
    setExpected(note.currentBody());
    setDialog(action);
  }
  const stale=expected!==note.markdown;
  const {run:replace,loading:replacing}=useRequest(async()=>{
    const text=restoring?previous:current?.markdown;
    ensure(text!==undefined&&await note.replaceBody(text,expected),'正文或同步状态已变化，请核对当前笔记后重试。');
    setPending(false);
    setResult(undefined);
    close();
  },{manual:true,onError:warn});
  const trigger=action(<><Sparkles size={16}/>{first?'Generate AI Notes':'AI Notes'}</>,
    ()=>pending?previewOriginal():list().then(count=>choose(count>0)).catch(warn),
    first?'study-primary':'study-shortcut',starting||generating||!writable);
  function previewOriginal(){
    setPending(false);
    setDialog('preview');
  }
  const progress=!first&&(generating||pending)&&<div className="study-progress">
    {generating?<><Generating start={startedAt}/><span>可继续编辑</span></>:<>
      <span role="status"><Sparkles size={15}/>{changed?'新稿就绪，修改已保留':'AI 原稿已就绪'}</span>
      {action('预览',previewOriginal,'study-review')}
      {icon('Dismiss AI preview',()=>setPending(false),<X size={14}/>)}
    </>}
  </div>;
  const entry=first&&<div className="study-start">
    {generating?<Generating start={startedAt}/>:trigger}
    {action('Start with timestamps',()=>start(),'study-timestamps',starting||!writable)}
  </div>;
  const shortcut=!first&&trigger;
  const menu=icon('More options',more,<Ellipsis size={19}/>,{disabled:starting||generating});
  const preview=dialog==='preview'&&current;
  const title=restoring?'Restore previous notes?':dialog==='replace'?'Replace notes?':preview?'AI Original':dialog==='menu'?'Notes':dialog==='refresh'?'Regenerate AI Notes':'Generate AI Notes';
  const modal=dialog&&group('workspace-dialog-host',
    <Dialog title={title} onClose={close} wide={!!preview}>
      {restoring||dialog==='replace'?<>
        <p className="dialog-intro">{stale?'正文又有变化，请取消并重新核对后再确认。':restoring?'恢复上一次替换前的笔记。当前正文将成为新的备份。':changed?'替换会移除生成开始后的修改。含这些修改的完整正文将备份到本机，可从「…」恢复。':'用这份 AI 原稿替换当前正文。替换前的正文会保存在本机，可从「…」恢复上一次备份。'}</p>
        {group('dialog-actions',action('Cancel',()=>setDialog(restoring?'menu':'preview'),'secondary',replacing),
          action(restoring?'Restore':'Replace',()=>replace(),'primary',replacing||stale||!writable))}
      </>:dialog==='menu'?<div className="study-menu">
        {previous!==undefined&&action('Restore previous notes',()=>confirm('restore'),'text-button',!writable||generating)}
        {current&&action('View AI original',previewOriginal)}
        {action(current?'Regenerate AI Notes':'Generate AI Notes',()=>choose(!!current),'text-button',generating||!writable)}
      </div>:preview?<div className="study-original">
        {changed&&<p className="study-changed">生成开始后，正文有了新修改。新稿未合并这些修改，关闭预览即可保留当前笔记。</p>}
        {versions.length>1?<select aria-label="AI original version" value={index} onChange={e=>setIndex(Number(e.target.value))}>
          {versions.map((v,i)=><option value={i} key={i}>{describe(v)}</option>)}
        </select>:<p className="field-help">{describe(current)}</p>}
        <StudyPreview text={current.markdown} id={video.id} seek={seek}/>
        {group('dialog-actions',
          action('Download',()=>download(current.markdown,'AI-'+filename(video)),'secondary'),
          action(first?'Use as notes':'Replace notes',()=>first?start(current.markdown):confirm('replace'),'primary',
            !writable||starting||(!first&&note.markdown.trim()===current.markdown.trim())))}
      </div>:dialog==='refresh'?<>
        <p className="dialog-intro">重新生成成功后将覆盖这份 AI 原稿，旧原稿无法恢复。当前笔记保持不变，你可以预览新稿后再决定是否替换正文。</p>
        <p className="field-help">{describe(versions[0])}</p>
        <label>新原稿语言<select value={originalLanguage?'original':'zh'} onChange={e=>setOriginalLanguage(e.target.value==='original')}>
          <option value="zh">中文</option><option value="original">原文</option>
        </select></label>
        {group('dialog-actions',action('Cancel',close,'secondary'),
          action('覆盖 AI 原稿',()=>generate(originalLanguage),'primary',generating||!writable))}
      </>:<>
        <p className="dialog-intro">将字幕和简介发送至已配置的 AI 服务。{!first&&'生成后先预览，当前笔记保持不变。'}</p>
        {group('dialog-actions',action('原文',()=>generate(true),'secondary',generating),action('中文',()=>generate(false),'primary',generating))}
      </>}
    </Dialog>);
  return {entry,shortcut,progress,menu,modal,generating,first};
}



function Generating({start}:{start:number}){
  const elapsed=()=>Math.floor((Date.now()-start)/1000);
  const [seconds,setSeconds]=useState(elapsed);
  useEffect(()=>{
    const timer=setInterval(()=>setSeconds(elapsed()),1000);
    return ()=>clearInterval(timer);
  },[start]);
  return <span className="study-wait" role="status"><LoaderCircle className="spinning" size={15}/>Generating…
    <time aria-hidden="true">{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</time>
  </span>;
}
