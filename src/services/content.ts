import { get, put } from '../storage/db';
import type { Overview, OverviewCache, RawSegment, Segment, TranscriptCache, TranslationCache, Video } from '../models';
import { hash, watchUrl } from '../utils';
import { getSettings } from './providers';
import { handleFetchTranscript, handleAnalyzeTranscript, handleTranslateContent } from './digest/upstream';
import { groupTranscriptEntries } from './digest/grouping';
import { DIGEST_VERSION } from './digest/version';
async function contentLock<T>(key:string,work:()=>Promise<T>):Promise<T>{return globalThis.navigator?.locks?await navigator.locks.request(`tubejot-content:${key}`,work):await work();}
function serviceError(result:{message?:string;error?:string},fallback:string):Error{
  const messages:Record<string,string>={NO_AI_KEY:'Add your AI API key in Settings → API services.',INVALID_AI_KEY:'The AI provider rejected your API key. Check API services.'};
  return new Error(messages[result.error||'']||(result.message||result.error||fallback).replaceAll('YouTube Digest','TubeJot'));
}
export async function metadata(id: string): Promise<Video> {
  const saved = await get<Video>(`video:${id}`); if (saved) return saved;
  const response = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl(id))}&format=json`, {signal:AbortSignal.timeout(15000)});
  if (!response.ok) throw new Error('Cannot load this video. Check the link and your connection.');
  const data = await response.json(); const video = {id, title:data.title, author:data.author_name, description:'', duration:0}; await put(`video:${id}`, video); return video;
}
export async function transcript(id: string, refresh = false): Promise<TranscriptCache> {
  const key = `transcript:${id}:en:native:${DIGEST_VERSION}`;
  return contentLock(key,async()=>{
  const cached = await get<TranscriptCache>(key); if (cached && !refresh) return cached;
  const result = await handleFetchTranscript(id) as {success:boolean;message?:string;error?:string;transcript?:RawSegment[];language?:string};
  if (!result.success) throw serviceError(result,'Transcript could not be loaded.');
  const raw = result.transcript as RawSegment[]; const segments = groupTranscriptEntries(raw) as Segment[];
  segments.forEach((s, i) => {s.end = segments[i+1]?.start ?? Math.max(s.start, ...raw.map(r => r.start + r.duration));});
  const value = {raw, segments, language:result.language || 'en', version:await hash(JSON.stringify(raw)), fetchedAt:Date.now()};
  await put(key, value); return value;});
}
export async function overview(video: Video, t: TranscriptCache, refresh = false): Promise<OverviewCache> {
  const s = await getSettings(); const fingerprint = await hash(`${t.version}:${DIGEST_VERSION}:${s.aiBaseUrl}:${s.aiModel}:${video.title}:${video.description}:${video.duration}`);
  const key = `overview:${video.id}`;
  return contentLock(key,async()=>{
  const cached = await get<OverviewCache>(key); if (cached?.fingerprint === fingerprint && !refresh) return cached;
  const text = t.raw.map(seg => `[${Math.floor(seg.start/60)}:${String(Math.floor(seg.start%60)).padStart(2,'0')}] ${seg.text}`).join('\n');
  const result = await handleAnalyzeTranscript(text, video.title, video.author, video.description, video.duration);
  if (!result.success) throw serviceError(result,'Overview could not be generated.');
  const data = result.analysis as Overview;
  // Keep the complete upstream Schema. Native chapters only supply preferred chapter boundaries.
  if (video.nativeChapters?.length) data.chapters = video.nativeChapters.map(c => ({...c, summary:data.chapters.find(a => a.timestampSeconds >= c.timestampSeconds)?.summary || c.summary}));
  const value: OverviewCache = {data, fingerprint, generatedAt:Date.now(), source:video.nativeChapters?.length ? 'native' : 'ai'}; await put(key, value); return value;});
}
export async function translate(id: string, fingerprint: string, items: {id: string; text: string}[], title: string, progress: (values: Record<string,string>)=>void, type = 'transcriptBatch'): Promise<Record<string,string>> {
  const settings = await getSettings();
  const cacheFingerprint = await hash(`${fingerprint}:${settings.translationBaseUrl || settings.aiBaseUrl}:${settings.translationModel || settings.aiModel}:${DIGEST_VERSION}`);
  const key = `translation:${id}:${type}:zh:${cacheFingerprint}`; const cached = await get<TranslationCache>(key);
  let values: Record<string,string> = cached?.fingerprint === cacheFingerprint ? {...cached.values} : {};
  progress({...values}); const pending = items.filter(i => !values[i.id]);
  for (let i=0; i<pending.length; i+=4) {
    await contentLock(key,async()=>{
    const latest=await get<TranslationCache>(key);if(latest)values={...latest.values};
    const batch=pending.slice(i,i+4).filter(item=>!values[item.id]);if(!batch.length){progress({...values});return;}
    const result = await handleTranslateContent({segments:batch}, type, 'zh', title) as {success:boolean;error?:string;translatedContent?:{segments:{id:string;text:string}[]}};
    if (!result.success || !result.translatedContent) throw new Error(result.error || 'Translation failed.');
    for (const segment of result.translatedContent.segments) if (segment.text) values[segment.id] = segment.text;
    await put<TranslationCache>(key,{fingerprint:cacheFingerprint, values:{...values}}); progress({...values});});
  }
  return values;
}
