import {it,expect,vi,afterEach} from 'vitest';
import {videoId,watchUrl,initialNote} from '../src/utils';
import {slideDetector} from '../src/services/slides';
import {platformCaptions} from '../src/services/platformCaptions';
import WBI from '../src/services/biliDigest/wbi.js';
afterEach(()=>{WBI.clearKeyCache();vi.unstubAllGlobals()});
it('separates Bilibili parts and keeps links on their source',()=>{
  const url='https://www.bilibili.com/video/BV1xx411c7mD/';
  const id=videoId(url+'?p=2')!;
  expect(id).toBe('bili-BV1xx411c7mD-p2');
  expect(videoId(url)).not.toBe(id);
  expect(videoId(watchUrl(id,31))).toBe(id);
  expect(watchUrl(id,31)).toContain('?p=2&t=31');
  const note=initialNote({id,title:'test',author:'',duration:60,description:''},[],'original');
  expect(note).toContain('[打开原视频]('+watchUrl(id)+')');
  expect(note).not.toContain('youtube.com');
  expect(videoId('https://www.bilibili.com.evil.com/video/BV1xx411c7mD')).toBeNull();
});
it('rejects retired platform URLs and IDs before opening a notebook',()=>{
  const code='123456789012345678abcdef';
  expect(videoId('https://www.xiaohongshu.com/discovery/item/'+code)).toBeNull();
  expect(videoId('https://www.xiaohongshu.com/explore/'+code)).toBeNull();
  expect(videoId('xhs-'+code)).toBeNull();
});
it('rejects blank, transitioning, repeated and closely spaced frames',()=>{
  const detect=slideDetector();
  const test=(time:number,n:number)=>detect({time,pixels:[n,255-n,n,255-n]});
  expect(test(1,128)).toBe(false);
  expect(test(2,128)).toBe(false);
  expect(test(3,5)).toBe(false);
  expect(test(4,6)).toBe(true);
  expect(test(5,230)).toBe(false);
  expect(test(6,231)).toBe(false);
  expect(test(20,231)).toBe(false);
  expect(test(21,232)).toBe(true);
  expect(test(40,5)).toBe(false);
  expect(test(41,5)).toBe(false);
});

const bv='BV1Cw411q7wm';
const id='bili-'+bv+'-p2';
const nav={data:{wbi_img:{img_url:'a'.repeat(32)+'.png',sub_url:'b'.repeat(32)+'.png'}}};
const view=(cid=22)=>({code:0,data:{aid:4,bvid:bv,pages:[{page:2,cid,duration:316},{page:1,cid:11,duration:410}]}});
const tracks=(cid:number)=>({code:0,data:{cid,subtitle:{subtitles:[
  {lan:'ai-zh',subtitle_url:'//aisubtitle.hdslb.com/ai'},
  {lan:'zh',subtitle_url:'//i0.hdslb.com/zh'}
]}}});
const body={body:[{from:1,to:3,content:'你好'}]};
function replies(...values:unknown[]){
  const mock=vi.fn();
  for(const v of values)mock.mockResolvedValueOnce(Response.json(v));
  vi.stubGlobal('fetch',mock);
  return mock;
}
it('matches page numbers even if out of order and prefers human subtitles',async()=>{
  const mock=replies(view(),nav,tracks(22),body);
  const result=await platformCaptions(id);
  const url=mock.mock.calls[2][0];
  expect(url.searchParams.get('cid')).toBe('22');
  expect(url.searchParams.get('w_rid')).toMatch(/^[a-f0-9]{32}$/);
  expect(mock.mock.calls[3][0].pathname).toBe('/zh');
  expect(result.raw).toEqual([{start:1,duration:2,text:'你好'}]);
});
it('refuses missing pages and mismatched player results',async()=>{
  replies(view(),view(),nav,tracks(11));
  await expect(platformCaptions(id+'0')).rejects.toThrow('分 P');
  await expect(platformCaptions(id)).rejects.toThrow('其他视频');
});
it('uses the same cid on fallback, and rejects late results after navigation',async()=>{
  vi.stubGlobal('chrome',{tabs:{get:async()=>({url:watchUrl(id.replace('p2','p1'))})}});
  const mock=replies(view(),nav,{code:0,data:{}},tracks(22),body);
  await expect(platformCaptions(id,3)).rejects.toThrow('已切换');
  expect(mock.mock.calls[3][0].searchParams.get('oid')).toBe('22');
});
it('does not reuse a transcript when the same page has a replacement cid',async()=>{
  const data=new Map<string,unknown>();
  const {DIGEST_VERSION}=await import("../src/services/digest/version");
  data.set("transcript:"+id+":en:native:"+DIGEST_VERSION,{raw:[{text:"惠普笔记本"}]});
  vi.doMock('../src/storage/db',()=>({get:(key:string)=>data.get(key),put:(key:string,value:unknown)=>data.set(key,value)}));
  vi.doMock('../src/services/digest/upstream',()=>({}));
  const {transcript}=await import('../src/services/content');
  const mock=replies(view(),nav,tracks(22),body,view(),view(33),tracks(33),body);
  const a=await transcript(id);
  expect(a.raw[0].text).toBe("你好");
  expect(await transcript(id)).toBe(a);
  expect((await transcript(id)).version).not.toBe(a.version);
  expect(mock).toHaveBeenCalledTimes(8);
});

it('reads nested binary subtitle tracks and rejects empty fallback results',async()=>{
  const field=(s:string)=>[10,s.length,...new TextEncoder().encode(s)];
  const bytes=[...field('zh'),...field('//aisubtitle.hdslb.com/sub')];
  const mock=replies(view(),nav,{code:0,data:{}});
  mock.mockResolvedValueOnce(new Response(new Uint8Array([10,bytes.length,...bytes])))
    .mockResolvedValueOnce(Response.json(body));
  expect((await platformCaptions(id)).raw[0].text).toBe('你好');
  replies(view(),{code:0,data:{subtitle:{subtitles:[]}}},{code:0,data:{}});
  await expect(platformCaptions(id)).rejects.toThrow('没有可读取');
});

