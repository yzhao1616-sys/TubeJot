import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, Plus, X } from 'lucide-react';
import { IconButton, Switch } from './Controls';
import { ParallelText } from './Transcript';
import type { Language, Segment, Settings } from '../models';
import { time } from '../utils';
export function ExcerptPanel({segments,translations,language,time:now,settings,onClose,onInsert,disabled}:{segments:Segment[];translations:Record<string,string>;language:Language;time:number;settings:Settings;onClose:()=>void;onInsert:(s:Segment[])=>void;disabled:boolean}){
  const initial=useRef(now),[follow,setFollow]=useState(false),[paused,setPaused]=useState(false),[selected,setSelected]=useState<[number,number]|null>(null),list=useRef<HTMLDivElement>(null);
  const base=follow&&!paused?now:initial.current;
  const start=base-(settings.rangeMode==='after'?0:settings.rangeBefore),end=base+(settings.rangeMode==='before'?0:settings.rangeAfter);
  const defaultIndexes=segments.map((s,i)=>s.start<=end&&(s.end??s.start+20)>=start?i:-1).filter(i=>i>=0);
  const bounds=selected||[defaultIndexes[0]??0,defaultIndexes.at(-1)??0];
  const picked=segments.slice(Math.min(...bounds),Math.max(...bounds)+1);
  const visible=segments; // Full list remains available for manual range selection.
  useEffect(()=>{if(!selected)list.current?.querySelector(`[data-excerpt="${bounds[0]}"]`)?.scrollIntoView({block:'center'});},[Math.floor(base/4),selected]);
  const choose=(index:number,extend:boolean)=>{setPaused(true);setSelected(extend&&selected?[selected[0],index]:[index,index]);};
  const pause=()=>{if(follow&&!paused){initial.current=now;setPaused(true);}};
  return <section className="excerpt-panel" aria-label="Transcript range"><header><div><strong>Transcript range</strong><span>{picked.length?`${time(picked[0].start)} – ${time(picked.at(-1)!.end??picked.at(-1)!.start)}`:'No captions in this range'}</span></div><Switch label="Follow" checked={follow} onChange={()=>{setFollow(!follow);setPaused(false);setSelected(null);}}/><IconButton label="Close transcript range" onClick={onClose}><X size={15}/></IconButton></header>
    <div className="excerpt-scroll" ref={list} onWheel={pause} onTouchMove={pause}>{visible.map((s,i)=><button key={s.id} data-excerpt={i} aria-pressed={i>=Math.min(...bounds)&&i<=Math.max(...bounds)} onClick={e=>choose(i,e.shiftKey)}><time>{time(s.start)}</time><span><ParallelText text={s.text} translated={translations[s.id]} language={language}/></span></button>)}</div>
    <footer><span>{follow&&paused?<button className="text-button" onClick={()=>{initial.current=now;setPaused(false);setSelected(null);}}><ArrowDownToLine size={13}/>Back to playback</button>:'Shift-click to select a range'}</span><button className="primary small" disabled={disabled||!picked.length||(language!=='original'&&picked.some(s=>!translations[s.id]))} onClick={()=>{onInsert(picked);if(!follow)onClose();}}><Plus size={14}/>Insert excerpt</button></footer>
  </section>;
}
