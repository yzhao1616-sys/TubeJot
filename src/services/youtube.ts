// Player metadata adapter based on YouTube Digest getPlayerVideoDetails (MIT).
// The pinned implementation lives in ./digest; its MIT license is retained in vendor/youtube-digest.
import type {Chapter,Video} from '../models';
import {videoId} from '../utils';
export interface PlayerSnapshot {video:Video;time:number;playing:boolean;rect:{x:number;y:number;width:number;height:number}|null;viewport:{width:number;height:number};url:string;error?:string}
export function nativeChapters(description:string):Chapter[]{
  return [...description.matchAll(/(?:^|\n)\s*((?:\d+:)?\d+:[0-5]\d)\s+([^\n]+)/g)].map(m=>({title:m[2].trim().replace(/^[-–—|:]\s*/,''),timestamp:m[1],timestampSeconds:m[1].split(':').reduce((a,n)=>a*60+Number(n),0),summary:''}));
}
const connecting=new Map<number,Promise<void>>();
export const SOURCE_LOADING='The source video is loading.';
export async function sourceCommand(tabId:number,action:string,expectedId?:string,time?:number):Promise<PlayerSnapshot>{
  const tab=await chrome.tabs.get(tabId);
  if(!videoId(tab.url||''))throw new Error(tab.status==='loading'||tab.url?.startsWith(chrome.runtime.getURL('index.html'))?SOURCE_LOADING:'Open a YouTube video to connect the player.');
  const message={type:'TUBEJOT_PLAYER',action,videoId:expectedId,time};
  const send=async()=>{const response=await chrome.tabs.sendMessage(tabId,message);if(!response)throw new Error('Could not establish connection. Receiving end does not exist.');return response;};
  try{return await send();}catch(error){
    if(tab.status==='loading')throw new Error(SOURCE_LOADING);
    if(!/Receiving end does not exist|Could not establish connection|message port closed/i.test((error as Error).message))throw error;
    // Existing YouTube tabs have no content script after installing/reloading an
    // unpacked extension. Reconnect them without making the user reload the page.
    let pending=connecting.get(tabId);
    if(!pending){pending=(async()=>{
      await chrome.scripting.executeScript({target:{tabId},func:()=>{const bridge=globalThis as typeof globalThis&{__tubejotBridgeInstalled?:boolean;__tubejotDisposeBridge?:()=>void};try{bridge.__tubejotDisposeBridge?.();}finally{bridge.__tubejotBridgeInstalled=false;}}});
      await chrome.scripting.executeScript({target:{tabId},files:['content.js']});
    })().finally(()=>connecting.delete(tabId));connecting.set(tabId,pending);}
    await pending;return send();
  }
}
export async function identifySource(tabId:number):Promise<PlayerSnapshot|null>{
  const tab=await chrome.tabs.get(tabId);const id=tab.url?videoId(tab.url):null;if(!id)return null;
  let snapshot:PlayerSnapshot|undefined;
  try{snapshot=await sourceCommand(tabId,'state',id);}catch{/* URL identity still lets Notes and captions load while the player renders. */}
  const fallback:Video={id,title:snapshot?.video.title||'Loading video…',author:snapshot?.video.author||'',description:snapshot?.video.description||'',duration:snapshot?.video.duration||0};
  // Adapted from Digest getPlayerVideoDetails: canonical player data takes
  // precedence over truncated descriptions / playlist-owner DOM labels.
  try{
    const results=await chrome.scripting.executeScript({target:{tabId},world:'MAIN',func:()=>{
      const player=document.getElementById('movie_player') as HTMLElement&{getPlayerResponse?:()=>{videoDetails?:{videoId?:string;title?:string;author?:string;shortDescription?:string;lengthSeconds?:string}}};
      const details=player?.getPlayerResponse?.()?.videoDetails;
      return details?{id:details.videoId,title:details.title,author:details.author,description:details.shortDescription,duration:Number(details.lengthSeconds)||0}:null;
    }});
    const details=results[0]?.result;
    if(details?.id===id){fallback.title=details.title||fallback.title;fallback.author=details.author||fallback.author;fallback.description=details.description||fallback.description;fallback.duration=details.duration||fallback.duration;}
  }catch{/* A page in navigation can deny MAIN access; the next detection retries. */}
  fallback.nativeChapters=nativeChapters(fallback.description);
  return {...snapshot,video:fallback,time:snapshot?.time||0,playing:snapshot?.playing||false,rect:snapshot?.rect||null,viewport:snapshot?.viewport||{width:0,height:0},url:tab.url!};
}
