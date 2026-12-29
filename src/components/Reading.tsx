import {useEffect,useRef,useState} from 'react';
import {ChevronDown,ChevronUp,Search,X,ArrowDownToLine,RefreshCw} from 'lucide-react';
import {icon,action,group,toggle} from './Controls';
import type {Language,Chapter,Segment,Translations} from '../models';
import {parseTime,time} from '../utils';

interface Reading {
  scan?:()=>void;progress?:number;stop?:()=>void;scanned?:boolean;
  translations:Translations;language:Language;time:number;seek:(time:number)=>void;
  visible:boolean;busy:boolean;error?:string;refresh:()=>void;
}
function useReading(props:Reading,title:string,active:number,count:number,follow?:boolean){
  const {visible,refresh,busy,error,language,translations}=props;
  const scroll=useRef<HTMLDivElement>(null),transcript=follow!==undefined;
  function reveal(i:number){
    const pane=scroll.current;
    if(!pane)return;
    const row=pane.querySelector(transcript?'[data-segment="'+i+'"]':'[aria-current="true"]');
    if(!row)return;
    const block=row.clientHeight>=pane.clientHeight?'start':transcript?'center':'nearest';
    const behavior=matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth';
    row.scrollIntoView({container:'nearest',block,behavior} as ScrollIntoViewOptions);
  }
  useEffect(()=>{
    if(!visible||follow===false)return;
    const frame=requestAnimationFrame(()=>reveal(active));
    return()=>cancelAnimationFrame(frame);
  },[active,visible,follow,count,language,translations]);
  const header=<header className="reading-title"><h2>{title}{props.scanned?' · OCR':''}</h2>
    {icon(transcript?'Refresh transcript':'Regenerate overview',refresh,<RefreshCw size={15} className={busy?'spinning':''}/>,{disabled:busy||props.progress!=null})}
  </header>;
  const failure=props.progress!=null?group('inline-error','识别画面字幕 '+props.progress+'%',action('停止',props.stop!)):
    error&&group('inline-error',error,action('Try again',refresh,'',busy),props.scan&&action('暂停并扫描顶部英文字幕',props.scan));
  function parallel(id:string,text:string){
    const translated=translations[id];
    return <>{language!=='zh'&&<span className="original-text">{text}</span>}{language!=='original'&&<span className={`translated-text ${translated?'':'pending'}`}>{translated||'Translation not available'}</span>}</>;
  }
  return {scroll,reveal,header,failure,parallel};
}

export function Overview(props:Reading&{title:string;chapters:Chapter[]}){
  const {chapters,title,time,seek,busy,error}=props;
  const active=Math.max(0,chapters.findLastIndex(c=>c.timestampSeconds<=time));
  const {scroll,header,failure,parallel}=useReading(props,title,active,chapters.length);
  return <section className="overview-panel" data-language={props.language}>{header}
    <div className="chapter-list" ref={scroll}>
      {failure}
      {!chapters.length&&!error&&<p className="empty-reading">{busy?'Finding the ideas that matter…':'Generate a chapter overview after loading the transcript. Your notes are always available.'}</p>}
      {chapters.map((c,i)=><button className="chapter-item" key={`${i}-${c.timestampSeconds}`} aria-current={active===i} onClick={()=>seek(c.timestampSeconds)}><span className="chapter-marker"><time>{c.timestamp}</time></span><span className="chapter-content"><strong className="chapter-title">{parallel(`chapter-${i}-title`,c.title)}</strong>{c.summary&&<span className="chapter-summary">{parallel(`chapter-${i}-summary`,c.summary)}</span>}</span></button>)}
    </div>
  </section>;
}

export function Transcript(props:Reading&{segments:Segment[];follow:boolean;setFollow:(value:boolean)=>void}){
  const {segments,follow,setFollow,seek,translations,busy,error}=props;
  const [query,setQuery]=useState(''),[match,setMatch]=useState(0);
  const active=segments.findLastIndex(s=>s.start<=props.time);
  const {scroll,reveal,header,failure,parallel}=useReading(props,'Full Transcript',active,segments.length,follow&&!query);
  const needle=query.toLocaleLowerCase().trim(),stamp=parseTime(query);
  const contains=(text?:string)=>text?.toLocaleLowerCase().includes(needle);
  const matches=needle?segments.flatMap((s,i)=>stamp!==null&&stamp>=s.start&&stamp<(s.end??s.start+20)||contains(s.text)||contains(translations[s.id])?[i]:[]):[];
  const count=matches.length,focused=matches[match%count];
  const step=(n:number)=>()=>setMatch((match+n+count)%count);
  useEffect(()=>{if(follow)setQuery('');},[follow]);
  useEffect(()=>{if(focused!==undefined)reveal(focused);},[query,match]);
  const pause=()=>setFollow(false);
  return <section className="transcript-panel">{header}
    <div className="transcript-search"><Search size={15}/><input aria-label="Search transcript" placeholder="Search words or time…" value={query} onChange={e=>{setQuery(e.target.value);setMatch(0);if(e.target.value)pause();}}/>{query&&<><span>{count?match%count+1:0}/{count}</span>
      {icon('Previous result',step(-1),<ChevronUp size={13}/>,{disabled:!count})}
      {icon('Next result',step(1),<ChevronDown size={13}/>,{disabled:!count})}
      {icon('Clear search',()=>setQuery(''),<X size={13}/>)}</>}</div>
    <div className="transcript-scroll" ref={scroll} onWheel={pause} onTouchMove={pause} onKeyDown={e=>{if(/^(?:(Page|Arrow)(Up|Down)|Home|End)$/.test(e.key))pause();}} onPointerDown={e=>{if(e.target===e.currentTarget)pause();}} tabIndex={0} aria-label="Transcript paragraphs">
      {failure}
      {!segments.length&&!error&&<div className="empty-reading">{busy?'Loading transcript…':'No transcript yet. Add your Supadata key in Settings to load captions.'}</div>}
      {segments.map((s,i)=><div key={s.id} data-segment={i} className={`transcript-row ${i===active?'current':''} ${matches.includes(i)?'search-match':''} ${i===focused?'focused-match':''}`}><button className="transcript-time" onClick={()=>seek(s.start)} aria-label={`Jump to ${time(s.start)}`}>{time(s.start)}</button><div className="transcript-copy" onDoubleClick={()=>seek(s.start)}>{parallel(s.id,s.text)}</div></div>)}
    </div>
    <footer className="transcript-footer">{toggle('Auto-follow',follow,()=>setFollow(!follow))}{!follow&&action(<><ArrowDownToLine size={13}/>Follow playback</>,()=>{setQuery('');setFollow(true);reveal(active);})}</footer>
  </section>;
}

