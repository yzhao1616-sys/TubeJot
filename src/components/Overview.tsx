import { useEffect, useRef } from 'react';
import { RefreshCw } from 'lucide-react';
import type { Language, OverviewCache } from '../models';
import { IconButton } from './Controls';
import { revealCurrent } from './follow';
import { ParallelText } from './Transcript';
export function Overview({overview,translations,language,time,seek,busy,error,refresh,title='Chapters',visible=true}:{title?:string;visible?:boolean;overview?:OverviewCache;translations:Record<string,string>;language:Language;time:number;seek:(time:number)=>void;busy:boolean;error:string;refresh:()=>void}){
  const list=useRef<HTMLDivElement>(null);const chapters=overview?.data.chapters||[];const active=Math.max(0,chapters.findLastIndex(c=>c.timestampSeconds<=time));
  useEffect(()=>{if(!visible)return;const frame=requestAnimationFrame(()=>revealCurrent(list.current,'[aria-current="true"]'));return()=>cancelAnimationFrame(frame);},[active,visible,chapters.length,language,translations]);
  return <section className="overview-panel" data-language={language}><header className="reading-title"><h2>{title}</h2><IconButton label="Regenerate overview" onClick={refresh} disabled={busy}><RefreshCw size={15} className={busy?'spinning':''}/></IconButton></header>
    <div className="chapter-list" ref={list}>
      {error&&<div className="inline-error">{error}<button onClick={refresh} disabled={busy}>Try again</button></div>}
      {!chapters.length&&!error&&<p className="empty-reading">{busy?'Finding the ideas that matter…':'Generate a chapter overview after loading the transcript. Your notes are always available.'}</p>}
      {chapters.map((c,i)=><button className="chapter-item" key={`${i}-${c.timestampSeconds}`} aria-current={active===i} onClick={()=>seek(c.timestampSeconds)}><span className="chapter-marker"><time>{c.timestamp}</time></span><span className="chapter-content"><strong className="chapter-title"><ParallelText text={c.title} translated={translations[`chapter-${i}-title`]} language={language}/></strong>{c.summary&&<span className="chapter-summary"><ParallelText text={c.summary} translated={translations[`chapter-${i}-summary`]} language={language}/></span>}</span></button>)}
    </div>
  </section>;
}
