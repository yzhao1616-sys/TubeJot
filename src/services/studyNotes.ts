import type {Segment, Video} from '../models';
import {ensure, hash, seconds, time, watchUrl} from '../utils';
import {db} from '../storage/db';
import {getSettings,provider,requestAiCompletion} from './providers';
import prompt from './study-notes.md?raw';

export type Cue=Pick<Segment,'start'|'text'>;
function studyInput(video:Video,cues:Cue[],original:boolean){
  const times=new Set<number>();
  const valid=(at:number)=>Number.isFinite(at)&&at>=0&&(!video.duration||at<video.duration);
  function stamp(at:number){
    times.add(Math.floor(at));
    return '['+(at<3600?'00:'+time(at).padStart(5,'0'):time(at).padStart(8,'0'))+']';
  }
  const chapters=video.nativeChapters?.filter(c=>valid(c.timestampSeconds))
    .map(c=>stamp(c.timestampSeconds)+' '+c.title).join('\n');
  const lines:string[]=[];
  // Bound timestamp overhead for dense, multi-hour transcripts. Never interpolate times.
  const spacing=cues.length>2400?4:1;
  let last=-Infinity;
  for(const {start,text} of cues){
    if(!valid(start)||!text.trim())continue;
    const at=Math.floor(start);
    if(at>=last&&at-last<spacing)lines[lines.length-1]+=' '+text.trim();
    else{
      lines.push(stamp(at)+' '+text.trim());
      last=at;
    }
  }
  ensure(lines.length,'Load the transcript before generating notes.');
  const messages=[
    {role:'system', content:prompt
      .replace('{{duration}}',video.duration ? time(video.duration) : '未知')
      .replace('{{language}}',original ? '原文' : '中文')},
    {role:'user',content:'# Input\n## Video Title\n'+video.title+'\n## Video Description\n'+video.description+
      (chapters?'\n## Native Chapters\n'+chapters:'')+'\n## Transcript\n'+lines.join('\n')}
  ];
  return {messages,times};
}

function linkTimes(text:string,id:string,times:Set<number>){
  let fence='';
  return text.trim().split(/\r?\n/).map(line=>{
    const marker=line.match(/^\s*(`{3,}|~{3,})/)?.[1];
    if(marker){
      if(!fence)fence=marker;
      else if(marker.startsWith(fence))fence='';
      return line;
    }
    if(fence||/^\s*[>|]/.test(line))return line;
    return line.replace(/[ \t]*\[(\d+:[0-5]\d:[0-5]\d)\](?:\(https?:\/\/[^)\s]+\))?[ \t]*$/,(_,stamp)=>{
      const at=seconds(stamp);
      return times.has(at)?' ['+stamp+']('+watchUrl(id,at)+')':'';
    });
  }).join('\n');
}

export type Original={markdown:string;created:number;original:boolean;model:string;fingerprint:string};
const prefix=(id:string)=>'study:v1:'+id+':';
export async function originals(id:string){
  const key=prefix(id);
  const range=IDBKeyRange.bound(key,key+'\uffff');
  const store=(await db()).transaction('data').store;
  const [rows,keys]=await Promise.all([store.getAll(range),store.getAllKeys(range)]);
  return rows.map((row:Original,i)=>({...row,key:keys[i]})).sort((a,b)=>b.created-a.created);
}

export class MissingStudyKey extends Error {}

// A replacement is authorized for the exact original shown in the dialog.
export async function generateStudyNotes(id:string,video:Video,cues:Cue[],original:boolean,replace?:Original,sourceVersion?:string){
  const service=provider(await getSettings());
  const {messages,times}=studyInput(video,cues,original);
  const options={maxTokens:18000,temperature:0.35,study:true};
  const fingerprint=await hash(JSON.stringify([service.base,service.model,options,messages,...(sourceVersion?[sourceVersion]:[])]));
  const key=prefix(id)+'current';
  const store=await db();
  return navigator.locks.request(key,async()=>{
    const [hit]=await originals(id);
    const confirmed=hit&&replace&&hit.created===replace.created&&hit.fingerprint===replace.fingerprint;
    if(!confirmed&&hit?.fingerprint===fingerprint)return hit;
    ensure(confirmed||(!hit&&!replace),'AI 原稿已变更，请重新打开 AI Notes 确认。');
    if(!service.key)throw new MissingStudyKey();
    const {text}=await requestAiCompletion({...options,service,messages});
    const markdown=linkTimes(text,video.id,times);
    ensure(markdown.trim(),'AI 返回的笔记为空，已保留原稿。');
    const entry={markdown,created:Math.max(performance.timeOrigin+performance.now(),(hit?.created??0)+1),original,model:service.model,fingerprint};
    const tx=store.transaction('data','readwrite');
    await tx.store.put(entry,key);
    // Migrate only the confirmed legacy original. Leave older saved versions intact.
    if(hit&&hit.key!==key)await tx.store.delete(hit.key);
    await tx.done;
    return {...entry,key};
  });
}

