// Player metadata adapter based on YouTube Digest getPlayerVideoDetails (MIT).
// The pinned implementation lives in ./digest; its MIT license is retained in vendor/youtube-digest.
import type {Video} from '../models';
import {ensure,videoId,seconds} from '../utils';
export function nativeChapters(description:string){
  return [...description.matchAll(/(?:^|\n)\s*((?:\d+:)?\d+:[0-5]\d)\s+([^\n]+)/g)].map(m=>({title:m[2].trim().replace(/^[-–—|:]\s*/,''),timestamp:m[1],timestampSeconds:seconds(m[1]),summary:''}));
}

export const SOURCE_LOADING='The source video is loading.';

// Serialized by Chrome. Never keep listeners or references to the extension in a watch document.
export function pageCommand(url:string,id:string,action:string,time:number|null){
  if(location.href!==url)return null;
  const video=document.querySelector<HTMLVideoElement>('video.html5-main-video')||document.querySelector('video');
  if(video){
    if(action==='seek'&&time!==null&&Number.isFinite(time))video.currentTime=Math.max(0,time);
    if(action==='play')void video.play().catch(()=>{});
    if(action==='pause')video.pause();
  }
  const duration=video?.duration||0;
  const state={time:video?.currentTime||0,playing:!!video&&!video.paused,duration,
    rect:video?.getBoundingClientRect().toJSON()??null,viewport:{width:innerWidth,height:innerHeight}};
  if(action!=='identify')return {...state,video:{id,duration}};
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
  ensure(id,'Open a YouTube video to connect the player.');
  ensure(!expectedId||expectedId===id,'The source tab is showing a different video. Reopen TubeJot from that video.');
  return execute(tabId,url,id,action,time);
}
export async function identifySource({id:tabId,url='',status}:Partial<chrome.tabs.Tab>){
  const id=videoId(url);
  if(!id||!tabId)return null;
  const state=status==='loading'?null:await execute(tabId,url,id,'identify').catch(()=>null);
  const video:Video={id,title:'',author:'',description:'',duration:0,...state?.video};
  video.title||='Loading video…';
  video.nativeChapters=nativeChapters(video.description);
  return {time:0,playing:false,viewport:{width:0,height:0},rect:null,...state,video,url};
}
