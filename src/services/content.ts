import { get, put } from '../storage/db';
import type {Overview,Segment,Translations,Video} from '../models';
import {platformCaptions,biliPart,checkSource} from './platformCaptions';
import {ensure,externalVideo,hash,time,watchUrl } from '../utils';
import { getSettings,provider } from './providers';
import { handleFetchTranscript, handleAnalyzeTranscript, handleTranslateContent } from './digest/upstream';
import { groupTranscriptEntries } from './digest/grouping';
import { DIGEST_VERSION } from './digest/version';
async function contentLock<T>(key:string,work:()=>Promise<T>){
  return await (navigator.locks?.request('tubejot-content:'+key,work)??work());
}
function cached<T>(key:string,refresh:boolean,load:()=>Promise<T>,valid=(_value:T)=>true){
  return contentLock(key,async()=>{
    const hit=await get<T>(key);
    if(!refresh&&hit&&valid(hit))return hit;
    const value=await load();
    await put(key,value);return value;
  });
}
function serviceError({message,error=''}:{success:boolean;message?:string;error?:string},fallback:string){
  const messages:Record<string,string>={NO_AI_KEY:'Add your AI API key in Settings → API services.',INVALID_AI_KEY:'The AI provider rejected your API key. Check API services.'};
  return new Error(messages[error]||(message||error||fallback).replaceAll('YouTube Digest','TubeJot'));
}
export function metadata(id:string) {
  return cached<Video>('video:'+id,false,async()=>{
    ensure(!externalVideo(id),'请在原视频页面打开 TubeJot。');
    const response = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl(id))}&format=json`, {signal:AbortSignal.timeout(15000)});
    ensure(response.ok,'Cannot load this video. Check the link and your connection.');
    const {title,author_name:author}=await response.json();
    return {id,title,author,description:'',duration:0};
  });
}
export async function transcript(id:string,refresh=false,sourceTab?:number,ocr?:{signal:AbortSignal;progress:(n:number)=>void}){
  const part=id.startsWith("bili-")?await biliPart(id):undefined;
  const scope=part?`${id}:${part.bvid}:digest4:cid:${part.cid}`:id;
  if(part)await checkSource(id,sourceTab);
  const value=await cached(`transcript:${scope}:en:native:${DIGEST_VERSION}`,refresh,async()=>{
    const native=ocr&&part&&sourceTab?await (await import("./biliOcr")).scan(id,sourceTab,part.duration,ocr.signal,ocr.progress):externalVideo(id)?await platformCaptions(id,sourceTab,part):null;
    const result=native?{success:true,transcript:native.raw,language:native.language}:await handleFetchTranscript(id);
    if (!result.success||!('transcript' in result)) throw serviceError(result,'Transcript could not be loaded.');
    const raw:{text:string;start:number;duration:number;language?:string}[]=result.transcript,segments=groupTranscriptEntries(raw) as Segment[];
    segments.forEach((s, i) => {s.end = segments[i+1]?.start ?? Math.max(s.start, ...raw.map(r => r.start + r.duration));});
    return {raw, segments, ...(ocr?{ocr:true}:{}),language:String(result.language||'en'), version:await hash(JSON.stringify(part?[scope,raw]:raw)), fetchedAt:Date.now()};
  });
  if(part)await checkSource(id,sourceTab);
  return value;
}
export async function overview({id,title,author,description,duration,nativeChapters:native}:Video,t:Awaited<ReturnType<typeof transcript>>,refresh=false) {
  const {base,model}=provider(await getSettings());
  const fingerprint=await hash([t.version,DIGEST_VERSION,base,model,title,description,duration].join(':'));
  return cached('overview:'+id,refresh,async()=>{
    const text = t.raw.map(seg => `[${time(seg.start,true)}] ${seg.text}`).join('\n');
    const result = await handleAnalyzeTranscript(text, title,author,description,duration);
    if (!result.success) throw serviceError(result,'Overview could not be generated.');
    const data = result.analysis as Overview;
    if(native?.length)data.chapters=native.map(c => ({...c, summary:data.chapters.find(a => a.timestampSeconds >= c.timestampSeconds)?.summary || c.summary}));
    return {data, fingerprint, generatedAt:Date.now(), source:native?.length ? 'native' : 'ai'};
  },entry=>entry.fingerprint===fingerprint);
}
type Item=Pick<Segment,'id'|'text'>;
export async function translate(id:string,version:string,items:Item[],title:string,progress:(values:Translations)=>void,type='transcriptBatch'){
  const {base,model}=provider(await getSettings(),true);
  const fingerprint=await hash([version,base,model,DIGEST_VERSION].join(':'));
  const key=`translation:${id}:${type}:zh:${fingerprint}`;
  const read=async()=>(await get<{values:Translations}>(key))?.values??{};

  let values:Translations=await read();
  progress(values);
  const missing=({id}:Item)=>!values[id];
  const pending=items.filter(missing);
  while(pending.length)await contentLock(key,async()=>{
    values=await read();
    const segments=pending.splice(0,4).filter(missing);
    if(segments.length){
      const result=await handleTranslateContent({segments},type,'zh',title);
      ensure(result.success&&'translatedContent' in result&&result.translatedContent,result.error||'Translation failed.');
      for(const {id,text} of result.translatedContent.segments)if(text)values[id]=text;
      await put(key,{fingerprint,values});
    }
    progress(values);
  });
  return values;
}





