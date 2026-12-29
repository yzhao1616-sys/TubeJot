// Player metadata adapter based on YouTube Digest getPlayerVideoDetails (MIT).
// The pinned implementation lives in ./digest; its MIT license is retained in vendor/youtube-digest.
import type {Video} from '../models';
import {ensure,externalVideo,videoId,seconds} from '../utils';
export function nativeChapters(description:string){
  return [...description.matchAll(/(?:^|\n)\s*((?:\d+:)?\d+:[0-5]\d)\s+([^\n]+)/g)].map(m=>({title:m[2].trim().replace(/^[-–—|:]\s*/,''),timestamp:m[1],timestampSeconds:seconds(m[1]),summary:''}));
}

export const SOURCE_LOADING='The source video is loading.';

// Serialized by Chrome. Never keep listeners or references to the extension in a watch document.
export function pageCommand(url:string,id:string,action:string,time:number|null){
  if(location.href!==url)return null;
  const bili=id.startsWith('bili-'),red=id.startsWith('xhs-');
  const scope=red?document.querySelector('#noteContainer,.note-detail-mask,.note-container'):
    bili?document.querySelector('#bilibili-player,.bpx-player-container,#bilibiliPlayer'):null;
  const video=bili||red?[...(scope||document).querySelectorAll('video')]
    .filter(v=>v.clientWidth&&v.clientHeight&&(!red||scope||v.closest('.xgplayer')))
    .sort((a,b)=>Number(a.paused)-Number(b.paused)||b.clientWidth*b.clientHeight-a.clientWidth*a.clientHeight)[0]:
    document.querySelector<HTMLVideoElement>('video.html5-main-video')||document.querySelector('video');
  if((bili||red)&&!video)return null;
  if(action==='captions'&&video){
    const track=Array.from(video.textTracks).find(t=>['captions','subtitles'].includes(t.kind)&&t.cues?.length);
    const cues=Array.from(track?.cues||[]).map(c=>({
      text:(c as VTTCue).text,start:c.startTime,duration:c.endTime-c.startTime
    }));
    return {cues,language:track?.language||'zh'};
  }
  if(action==='sample'){
    if(!video?.videoWidth||video.paused||video.seeking||video.readyState<2)return {pixels:[]};
    const canvas=document.createElement('canvas');
    canvas.width=40;canvas.height=24;
    const ctx=canvas.getContext('2d')!;
    ctx.drawImage(video,0,0,40,24);
    const rgba=ctx.getImageData(0,0,40,24).data;
    const pixels=[];
    for(let i=0;i<rgba.length;i+=4)pixels.push((rgba[i]+2*rgba[i+1]+rgba[i+2])>>2);
    return {pixels,time:video.currentTime};
  }
  if(action==='frame'&&video?.videoWidth&&video.readyState>=2){
    try{
      const canvas=document.createElement('canvas');
      canvas.width=video.videoWidth;
      canvas.height=video.videoHeight;
      canvas.getContext('2d')!.drawImage(video,0,0);
      const data=canvas.toDataURL('image/png');
      if(data.startsWith('data:image/png;base64,'))return {data,time:video.currentTime};
    }catch{/* Cross-origin media may require visible-tab capture. */}
  }
  if(action==='restore'&&(!video||video.readyState<1||document.querySelector('#movie_player.ad-showing')))return null;
  if(video){
    if(['restore','skip','seek'].includes(action)&&time!==null&&Number.isFinite(time)){
      video.currentTime=Math.max(0,time+(action==='skip'?video.currentTime:0));
    }
    if(action==='play')void video.play().catch(()=>{});
    if(action==='pause')video.pause();
  }
  const duration=video?.duration||0;
  const state={time:video?.currentTime||0,playing:!!video&&!video.paused,duration,
    rect:video?.getBoundingClientRect().toJSON()??null,viewport:{width:innerWidth,height:innerHeight}};
  if(action!=='identify')return {...state,video:{id,duration}};
  if(bili||red){
    const read=(selector:string)=>(red?scope||document:document).querySelector(selector)?.textContent?.trim()||'';
    const title=read(bili?'h1.video-title,h1':'#detail-title,.note-content .title')||document.title.split(/ - 小红书|_哔哩哔哩/)[0];
    const author=read(bili?'.up-name,.up-detail-top .username':'.author .name,.user .username,.author-wrapper .username');
    const description=read(bili?'#v_desc .basic-desc-info,.desc-info-text':'#detail-desc,.note-content .desc');
    const part=bili?read('.video-pod__item.active .title,.list-box li.on .part'):'';
    return {...state,video:{id,title:part&&title!==part?title+' · '+part:title,author,description,duration}};
  }
  const player=document.getElementById('movie_player') as HTMLElement&{getPlayerResponse?():{videoDetails?:Record<string,string>}};
  const text=(selector:string)=>document.querySelector(selector)?.textContent?.trim();
  let details;
  try{details=player?.getPlayerResponse?.()?.videoDetails;}catch{/* DOM fallback during navigation */}
  if(details?.videoId!==id)details=undefined;
  return {...state,video:{id,duration:Number(details?.lengthSeconds)||duration,title:details?.title||text('h1.ytd-watch-metadata')||document.title.replace(/ - YouTube$/,''),
    author:details?.author||text('#channel-name a')||'',
    description:details?.shortDescription||document.querySelector<HTMLElement>('#description-inline-expander')?.innerText?.trim()||''}};
}

async function execute(tabId:number,url:string,id:string,action:string,time?:number){
  const [response]=await chrome.scripting.executeScript({
    target:{tabId},world:action==='identify'?'MAIN':'ISOLATED',func:pageCommand,args:[url,id,action,time??null]
  });
  ensure(response?.result,SOURCE_LOADING);
  return response.result;
}
export async function sourceCommand(tabId:number,action:string,expectedId?:string,time?:number){
  const {url='',status}=await chrome.tabs.get(tabId);
  ensure(status!=='loading'&&!url.startsWith(chrome.runtime.getURL('index.html')),SOURCE_LOADING);
  const id=videoId(url);
  ensure(id,'Open a supported video to connect the player.');
  ensure(!expectedId||expectedId===id,'The source tab is showing a different video. Reopen TubeJot from that video.');
  return execute(tabId,url,id,action,time);
}
export async function identifySource({id:tabId,url='',status}:Partial<chrome.tabs.Tab>){
  const id=videoId(url);
  if(!id||!tabId)return null;
  const state=status==='loading'?null:await execute(tabId,url,id,'identify').catch(()=>null);
  if(!state&&externalVideo(id)||state&&!('video' in state))return null;
  const video:Video={id,title:'',author:'',description:'',duration:0,...state?.video};
  video.title||='Loading video…';
  video.nativeChapters=nativeChapters(video.description);
  return {time:0,playing:false,viewport:{width:0,height:0},rect:null,...state,video,url};
}
