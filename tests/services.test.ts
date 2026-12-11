import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, get, put } from '../src/storage/db';
import { defaultSettings } from '../src/models';
import { overview, transcript, translate } from '../src/services/content';
import { demoTranscript, demoVideo } from '../src/demo';
import { handleFetchTranscript } from '../src/services/digest/upstream';
beforeEach(async()=>{await (await db()).clear('data');await put('settings',{...defaultSettings,supadataApiKey:'test-caption-key',aiApiKey:'test-model-key'});});
afterEach(()=>vi.unstubAllGlobals());
describe('provider requests and cache boundaries',()=>{
  it('fetches native captions once, caches by video/track, and only refetches on explicit refresh',async()=>{
    const fetch=vi.fn(async(_url:unknown)=>new Response(JSON.stringify({lang:'en',content:[{text:'>> A complete caption with useful learning context.',offset:12000,duration:10000}]}),{status:200}));vi.stubGlobal('fetch',fetch);
    const first=await transcript(demoVideo.id);expect(first.raw[0].start).toBe(12);expect(first.raw[0].text).not.toContain('>>');expect(first.segments[0].start).toBe(12);
    expect(new URL(String(fetch.mock.calls[0]?.[0])).searchParams.get('mode')).toBe('native');
    expect(await transcript(demoVideo.id)).toEqual(first);expect(fetch).toHaveBeenCalledTimes(1);
    await transcript(demoVideo.id,true);expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('surfaces missing native captions without inventing a transcript or paying for fallback transcription',async()=>{
    const fetch=vi.fn(async()=>new Response('{}',{status:206}));vi.stubGlobal('fetch',fetch);await expect(transcript(demoVideo.id)).rejects.toThrow('native subtitle');expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('handles Supadata async completion using upstream polling and response parsing',async()=>{
    const fetch=vi.fn(async(url:unknown)=>String(url).includes('/job-1')?new Response(JSON.stringify({status:'completed',lang:'en',content:[{text:'The async result.',offset:9000,duration:3000}]})):new Response(JSON.stringify({jobId:'job-1'}),{status:202}));vi.stubGlobal('fetch',fetch);
    const result=await handleFetchTranscript(demoVideo.id) as {success:boolean;transcript:{start:number;text:string}[]};expect(result.success).toBe(true);expect(result.transcript[0].start).toBe(9);expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('reuses full Overview schema and cache without fetching the transcript again',async()=>{
    const data={chapters:[{title:'Learn',timestamp:'0:00',timestampSeconds:0,summary:'A useful introduction.'}],keyQuotes:[{quote:'An idea.',timestamp:'0:26',timestampSeconds:26}],keyMoments:[0,26]};
    const fetch=vi.fn(async()=>new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(data)}}]})));vi.stubGlobal('fetch',fetch);
    const result=await overview(demoVideo,demoTranscript);expect(result.data).toEqual(data);expect((await overview(demoVideo,demoTranscript)).data).toEqual(data);expect(fetch).toHaveBeenCalledTimes(1);
    await overview(demoVideo,{...demoTranscript,version:'changed'});expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('translates stable IDs in upstream batches of four and reuses the translation cache',async()=>{
    const fetch=vi.fn(async(_url:unknown,init?:RequestInit)=>{const body=JSON.parse(String(init?.body));const segments=JSON.parse(body.messages[1].content).segments;return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({segments:segments.map((s:{id:string})=>({id:s.id,text:'这是完整的中文翻译。'}))})}}]}));});vi.stubGlobal('fetch',fetch);
    const items=demoTranscript.segments.slice(0,5).map(s=>({id:s.id,text:s.text}));const result=await translate(demoVideo.id,'v1',items,demoVideo.title,()=>{});expect(Object.keys(result)).toHaveLength(5);expect(fetch).toHaveBeenCalledTimes(2);
    await translate(demoVideo.id,'v1',items,demoVideo.title,()=>{});expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe('structured AI response recovery',()=>{
  it('retries malformed translation JSON before it reaches the Digest parser',async()=>{
    let calls=0;
    const fetch=vi.fn(async(_url:unknown,init?:RequestInit)=>{calls++;const request=JSON.parse(String(init?.body));const segments=JSON.parse(request.messages[1].content).segments;return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:calls===1?'{"segments":[{"id":"broken","text":"unescaped "quote""}]}':JSON.stringify({segments:segments.map((s:{id:string})=>({id:s.id,text:'这是一段有效的中文翻译。'}))})}}]}));});vi.stubGlobal('fetch',fetch);
    const progress=vi.fn(),items=demoTranscript.segments.slice(0,1).map(s=>({id:s.id,text:s.text}));
    const result=await translate(demoVideo.id,'retry-json',items,demoVideo.title,progress);expect(result[items[0].id]).toContain('有效');expect(fetch).toHaveBeenCalledTimes(2);
    await translate(demoVideo.id,'retry-json',items,demoVideo.title,progress);expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('does not retry invalid API credentials',async()=>{
    const fetch=vi.fn(async()=>new Response('{}',{status:401}));vi.stubGlobal('fetch',fetch);
    const {requestAiCompletion}=await import('../src/services/providers');await expect(requestAiCompletion({temperature:.2,responseFormat:{type:'json_object'},messages:[]})).rejects.toThrow('401');expect(fetch).toHaveBeenCalledTimes(1);
  });
});
