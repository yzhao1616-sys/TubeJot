import { useEffect, useRef } from 'react';
import { RefreshCw, ListVideo } from 'lucide-react';
import type { Language, OverviewCache } from '../models';
import { IconButton } from './Controls';
import { revealCurrent } from './follow';
import { ParallelText } from './Transcript';
export function Overview({overview,translations,language,time,seek,busy,error,refresh,title='Chapters',visible=true}:{title?:string;visible?:boolean;overview?:OverviewCache;translations:Record<string,string>;language:Language;time:number;seek:(time:number)=>void;busy:boolean;error:string;refresh:()=>void}){
  const list=useRef<HTMLDivElement>(null);const chapters=overview?.data.chapters||[];const active=Math.max(0,chapters.findLastIndex(c=>c.timestampSeconds<=time));
  useEffect(()=>{if(!visible)return;const frame=requestAnimationFrame(()=>revealCurrent(list.current,'[aria-current="true"]'));return()=>cancelAnimationFrame(frame);},[active,visible,chapters.length,language,translations]);
  return <section className="overview-panel"><header className="reading-title"><h2>{title}</h2><IconButton label="Regenerate overview" onClick={refresh} disabled={busy}><RefreshCw size={15} className={busy?'spinning':''}/></IconButton></header><div className="overview-caption"><ListVideo size={14}/>{chapters.length?`${chapters.length} chapters`:'Your guide to the video'}<span>{overview?.source==='native'?'From video':overview?.source==='demo'?'Sample':'AI chapters'}</span></div>
    <div className="chapter-list" ref={list}>
      {error&&<div className="inline-error">{error}<button onClick={refresh} disabled={busy}>Try again</button></div>}
      {!chapters.length&&!error&&<p className="empty-reading">{busy?'Finding the ideas that matter…':'Generate a chapter overview after loading the transcript. Your notes are always available.'}</p>}
      {chapters.map((c,i)=><button className="chapter-item" key={`${i}-${c.timestampSeconds}`} aria-current={active===i} onClick={()=>seek(c.timestampSeconds)}><span className="chapter-marker"><time>{c.timestamp}</time></span><span className="chapter-content"><strong className="chapter-title"><ParallelText text={c.title} translated={translations[`chapter-${i}-title`]} language={language}/></strong>{c.summary&&<span className="chapter-summary"><ParallelText text={c.summary} translated={translations[`chapter-${i}-summary`]} language={language}/></span>}</span></button>)}
      {!!overview?.data.keyQuotes.length&&<div className="key-quotes"><h3>A thought to keep</h3>{overview.data.keyQuotes.map((q,i)=><button onClick={()=>seek(q.timestampSeconds)} key={i}><span>“{q.quote}”</span><time>{q.timestamp}</time></button>)}</div>}
    </div><footer className="overview-footer">Watch with curiosity.<br/>Leave with something of your own.</footer>
  </section>;
}
