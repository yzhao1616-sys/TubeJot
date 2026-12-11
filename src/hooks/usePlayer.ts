import { useCallback, useEffect, useRef, useState } from 'react';
import type { Video } from '../models';
import { put } from '../storage/db';
import {SOURCE_LOADING} from '../services/youtube';
export interface PlayerState {time:number;playing:boolean;duration:number;ready:boolean;error:string}
export const isExtension=()=>{try{return !!globalThis.chrome?.runtime?.id;}catch{return false;}};
export function usePlayer(video:Video,sidebar:boolean,demo:boolean,sourceTab?:number){
  const iframe=useRef<HTMLIFrameElement>(null);
  const [token]=useState(()=>crypto.randomUUID());
  const [state,setState]=useState<PlayerState>({time:Number(new URLSearchParams(location.search).get('t'))||0,playing:false,duration:video.duration,ready:demo,error:''});
  const tabId=useRef<number|undefined>(sourceTab);
  const [bridgeReady,setBridgeReady]=useState(!isExtension());
  const latest=useRef(state);latest.current=state;
  const command=useCallback(async(action:string,time?:number)=>{
    if(demo){setState(s=>({...s, time:time??s.time,playing:action==='play'?true:action==='pause'?false:s.playing}));return;}
    if(sidebar&&isExtension()){
      if(!tabId.current) {const [tab]=await chrome.tabs.query({active:true,currentWindow:true});tabId.current=tab?.id;}
      if(!tabId.current)throw new Error('Open a YouTube video to connect the player.');
      const res=await chrome.runtime.sendMessage({type:'TUBEJOT_SOURCE_COMMAND',tabId:tabId.current,action,time,videoId:video.id});
      if(res?.error)throw new Error(res.error);
      setState({time:res.time,playing:res.playing,duration:res.video.duration,ready:true,error:''});
    } else iframe.current?.contentWindow?.postMessage({tubejot:token,action,time},'*');
  },[demo,sidebar,video.id,token]);
  useEffect(()=>{
    if(demo){const interval=setInterval(()=>setState(s=>s.playing?{...s,time:Math.min(s.duration,s.time+.5),playing:s.time+.5<s.duration}:s),500);return()=>clearInterval(interval);}
    if(sidebar){const interval=setInterval(()=>void command('state').catch(e=>setState(s=>({...s,ready:false,error:e.message===SOURCE_LOADING?'':e.message}))),500);void command('state').catch(()=>{});return()=>clearInterval(interval);}
    if(isExtension())void(async()=>{try{const res=await chrome.runtime.sendMessage({type:'TUBEJOT_PLAYER_SETUP'});if(res?.error)setState(s=>({...s,error:res.error}));else setBridgeReady(true);}catch(error){setState(s=>({...s,ready:false,error:(error as Error).message}));}})();
    const timeout=setTimeout(()=>setState(s=>s.ready?s:{...s,error:'The YouTube player has not connected. Check your connection, or open the video in Sidebar View.'}),20000);
    const receive=(event:MessageEvent)=>{
      if(event.source!==iframe.current?.contentWindow||event.data?.tubejot!==token)return;
      const data=event.data;
      if(data.error){setState(s=>({...s,error:data.error}));return;}
      if(Number.isFinite(data.time)&&Number.isFinite(data.duration))setState({time:data.time,playing:!!data.playing,duration:data.duration,ready:true,error:''});
      else if(data.ready)setState(s=>({...s,ready:true}));
    };window.addEventListener('message',receive);return()=>{clearTimeout(timeout);window.removeEventListener('message',receive);};
  },[demo,sidebar,command,token]);
  const seek=(time:number)=>command('seek',Math.max(0,time));
  const toggle=()=>command(latest.current.playing?'pause':'play');
  return {...state,iframe,token,bridgeReady,sourceTab:tabId,seek,toggle,command};
}
export async function activeYouTubeVideo():Promise<{video:Video;tabId:number;language?:string}|null>{
  if(!isExtension())return null;
  const res=await chrome.runtime.sendMessage({type:'TUBEJOT_ACTIVE_SOURCE'});
  if(res?.error)throw new Error(res.error);
  if(!res?.video?.id)return null;await put(`video:${res.video.id}`,res.video);return {video:res.video,tabId:res.tabId,language:res.language};
}
