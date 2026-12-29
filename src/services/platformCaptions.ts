import {ensure,videoId} from '../utils';
import {sourceCommand} from './youtube';
import API from './biliDigest/bili-api.js';

type Track={url:string;lang:string};
type Page={page:number;cid:number;duration:number};
type Cue={text:string;start:number;duration:number};

export async function biliPart(id:string){
  const [,code,part]=id.split('-');
  const view=new URL(API.VIEW_URL);
  const bv=code.startsWith('BV');
  view.searchParams.set(bv?'bvid':'aid',bv?code:code.slice(2));
  const {data,code:status}=await (await fetch(view,{credentials:'include',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)})).json();
  ensure(status===0&&data?.aid&&data.bvid&&(bv?data.bvid:'av'+data.aid)===code,'无法确认 B 站视频。');
  const page:Page=data.pages?.find((p:Page)=>p.page===Number(part.slice(1)));
  ensure(Number.isSafeInteger(page?.cid)&&page.cid>0,'无法确认当前分 P，未加载其他分 P 的字幕。');
  return {aid:Number(data.aid),bvid:String(data.bvid),cid:page.cid,duration:page.duration,owner:data.owner?.mid};
}
type Part=Awaited<ReturnType<typeof biliPart>>;

export async function checkSource(id:string,tabId?:number){
  if(tabId)ensure(videoId((await chrome.tabs.get(tabId)).url||'')===id,'视频已切换，请重新加载字幕。');
}

async function biliCaptions(part:Part){
  const fetchImpl:typeof fetch=async(input,options)=>{
    const url=new URL(input instanceof Request?input.url:String(input));
    const player=url.origin==='https://api.bilibili.com';
    ensure(player||['https://aisubtitle.hdslb.com','https://i0.hdslb.com','https://subtitle.bilibili.com'].includes(url.origin),'不支持的字幕地址。');
    const response=await fetch(url,{...options,credentials:player?'include':'omit',redirect:'error',signal:AbortSignal.timeout(12000)});
    if(player&&response.ok){
      const bytes=new Uint8Array(await response.clone().arrayBuffer());
      if(bytes[0]===123){
        const {data}=JSON.parse(new TextDecoder().decode(bytes));
        for(const key of ['aid','bvid','cid'] as const){
          ensure(data?.[key]==null||String(data[key])===String(part[key]),'B 站返回了其他视频或分 P 的字幕。');
        }
      }
    }
    return response;
  };
  let failure:unknown;
  for(let attempt=0;attempt<2;attempt++){
    const {tracks,needLogin}=await API.fetchSubtitleTracks(part,{fetchImpl});
    const selected=API.pickSubtitleTrack(tracks,undefined,{ownerMid:part.owner});
    if(!selected)throw new Error(needLogin?'请登录 B 站后重试当前分 P 的字幕。':'当前分 P 没有可读取的字幕，请检查登录状态或字幕轨。');
    const base=(lang:string)=>lang.replace(/^ai[-_]/i,'').split(/[-_]/)[0].toLowerCase();
    const priority=(t:Track)=>t===selected?0:base(t.lang)===base(selected.lang)?1:2;
    const seen=new Set<string>();
    for(const track of (tracks as Track[]).sort((a,b)=>priority(a)-priority(b))){
      if(seen.has(track.url))continue;
      seen.add(track.url);
      try{
        const raw:Cue[]=await API.fetchSubtitleTrackContent(track.url,{fetchImpl});
        if(raw.length&&raw.every(c=>Number.isFinite(c.start)&&c.start<=part.duration+3&&Number.isFinite(c.duration))){
          return {raw,language:track.lang};
        }
      }catch(error){failure=error;}
    }
  }
  throw failure??new Error('当前分 P 字幕内容为空或时间轴不匹配。');
}
export async function platformCaptions(id:string,tabId?:number,part?:Part){
  if(id.startsWith('bili-')){
    const result=await biliCaptions(part??await biliPart(id));
    await checkSource(id,tabId);
    return result;
  }
  ensure(tabId,'请在视频播放页打开 TubeJot。');
  const result=await sourceCommand(tabId,'captions',id);
  if('cues' in result&&result.cues?.length)return {raw:result.cues,language:result.language};
  throw new Error('当前视频没有可读取的字幕。');
}


