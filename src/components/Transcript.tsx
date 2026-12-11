import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Search, X, RefreshCw, ArrowDownToLine } from 'lucide-react';
import { IconButton, Switch } from './Controls';
import type { Language, Segment } from '../models';
import { revealCurrent } from './follow';
import { parseTime, time } from '../utils';
export function ParallelText({text,translated,language}:{text:string;translated?:string;language:Language}){
  return <>{language!=='zh'&&<span className="original-text">{text}</span>}{language!=='original'&&<span className={`translated-text ${!translated?'pending':''}`}>{translated||'Translation not available'}</span>}</>;
}
interface Props{segments:Segment[];translations:Record<string,string>;language:Language;time:number;seek:(time:number)=>void;follow:boolean;setFollow:(value:boolean)=>void;refresh:()=>void;busy:boolean;error:string;cachedAt?:number;visible?:boolean}
export function Transcript(props:Props){
  const [query,setQuery]=useState(''),[match,setMatch]=useState(0);
  const scroll=useRef<HTMLDivElement>(null);
  const active=props.segments.findLastIndex(s=>s.start<=props.time);
  const needle=query.toLocaleLowerCase().trim(),stamp=parseTime(query);
  const matches=needle?props.segments.map((s,i)=>((stamp!==null&&stamp>=s.start&&stamp<(s.end??s.start+20))||s.text.toLocaleLowerCase().includes(needle)||(props.translations[s.id]||'').toLocaleLowerCase().includes(needle))?i:-1).filter(i=>i>=0):[];
  const reveal=(i:number)=>revealCurrent(scroll.current,`[data-segment="${i}"]`,true);
  useEffect(()=>{if(props.follow)setQuery('');},[props.follow]);
  useEffect(()=>{if(props.visible===false||!props.follow||query)return;const frame=requestAnimationFrame(()=>reveal(active));return()=>cancelAnimationFrame(frame);},[active,props.follow,query,props.visible,props.segments.length,props.language,props.translations]);
  useEffect(()=>{if(matches.length)reveal(matches[match%matches.length]);},[query,match]);
  return <section className="transcript-panel"><header className="reading-title"><h2>Full Transcript</h2><IconButton label="Refresh transcript" onClick={props.refresh} disabled={props.busy}><RefreshCw size={15} className={props.busy?'spinning':''}/></IconButton></header>
    <div className="transcript-search"><Search size={15}/><input aria-label="Search transcript" placeholder="Search words or time…" value={query} onChange={e=>{setQuery(e.target.value);setMatch(0);if(e.target.value)props.setFollow(false);}}/>{query&&<><span>{matches.length?match%matches.length+1:0}/{matches.length}</span><IconButton label="Previous result" onClick={()=>setMatch(m=>(m-1+matches.length)%matches.length)} disabled={!matches.length}><ChevronUp size={13}/></IconButton><IconButton label="Next result" onClick={()=>setMatch(m=>(m+1)%matches.length)} disabled={!matches.length}><ChevronDown size={13}/></IconButton><IconButton label="Clear search" onClick={()=>setQuery('')}><X size={13}/></IconButton></>}</div>
    <div className="transcript-scroll" ref={scroll} onWheel={()=>props.setFollow(false)} onTouchMove={()=>props.setFollow(false)} onKeyDown={e=>{if(['PageDown','PageUp','ArrowDown','ArrowUp','Home','End'].includes(e.key))props.setFollow(false);}} onPointerDown={e=>{if(e.target===e.currentTarget)props.setFollow(false);}} tabIndex={0} aria-label="Transcript paragraphs">
      {props.error&&<div className="inline-error">{props.error}<button onClick={props.refresh} disabled={props.busy}>Try again</button></div>}
      {!props.segments.length&&!props.error&&<div className="empty-reading">{props.busy?'Loading transcript…':'No transcript yet. Add your Supadata key in Settings to load captions.'}</div>}
      {props.segments.map((s,i)=><div key={s.id} data-segment={i} className={`transcript-row ${i===active?'current':''} ${matches.includes(i)?'search-match':''} ${matches.length&&i===matches[match%matches.length]?'focused-match':''}`}><button className="transcript-time" onClick={()=>props.seek(s.start)} aria-label={`Jump to ${time(s.start)}`}>{time(s.start)}</button><div className="transcript-copy" onDoubleClick={()=>props.seek(s.start)}><ParallelText text={s.text} translated={props.translations[s.id]} language={props.language}/></div></div>)}
    </div>
    <footer className="transcript-footer"><Switch label="Auto-follow" checked={props.follow} onChange={()=>{setQuery('');props.setFollow(!props.follow);}}/>{!props.follow&&<button className="text-button" onClick={()=>{setQuery('');props.setFollow(true);reveal(active);}}><ArrowDownToLine size={13}/>Follow playback</button>}</footer>
    {props.cachedAt&&<span className="cache-label">Cached {new Date(props.cachedAt).toLocaleDateString('en-US',{month:'short',day:'numeric'})}</span>}
  </section>;
}
