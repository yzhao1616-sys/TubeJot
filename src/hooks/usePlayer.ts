import {useRef,useEffect} from 'react';
import {useInterval,useTimeout,useReactive,useMount,useEventListener} from 'ahooks';
import type {Video,Language} from '../models';
import {SOURCE_LOADING} from '../services/youtube';

const origin='https://www.youtube.com';
export const params=new URLSearchParams(location.search);
export const sidebar=location.pathname.endsWith('sidepanel.html')||params.get('view')==='sidebar';
export const extension=!!globalThis.chrome?.runtime?.id;
export const panel=extension&&sidebar;
export const activeTab=async()=>(await chrome.tabs.query({active:true,currentWindow:true}))[0];
export type Source={video:Video;tabId?:number;language?:Language};
export async function request(type:string,params:object={}){
  const result=await chrome.runtime.sendMessage({type:'TUBEJOT_'+type,...params});
  if(result?.error)throw new Error(result.error);
  return result;
}
export function usePlayer({video,tabId}:Source,demo:boolean){
  const iframe=useRef<HTMLIFrameElement>(null),embed=!demo&&!sidebar;
  const player=useReactive({time:Number(params.get('t'))||0,playing:false,ready:demo,error:'',src:'',tabId,connecting:false});
  useEffect(()=>{player.tabId=tabId;},[tabId]);
  const fail=(e:Error)=>Object.assign(player,{ready:false,error:e.message===SOURCE_LOADING?'':e.message});
  const post=(func?:string,args:unknown[]=[])=>iframe.current?.contentWindow?.postMessage(
    JSON.stringify({id:'tubejot-player',channel:'widget',event:func?'command':'listening',func,args}),origin);
  async function command(action:string,time?:number){
    if(demo){
      if(time!==undefined)player.time=time;
      else player.playing=action==='play';
    }else if(embed)post(time===undefined?action+'Video':'seekTo',time===undefined?[]:[time,true]);
    else if(panel){
      player.tabId??=(await activeTab())?.id;
      if(!player.tabId)throw new Error('Open a YouTube video to connect the player.');
      const {time:now,playing}=await request('SOURCE_COMMAND',{tabId:player.tabId,action,time,videoId:video.id});
      Object.assign(player,{time:now,playing,ready:true,error:''});
    }
  }
  useInterval(()=>{
    if(panel&&!demo)void command('state').catch(fail);
    else if(demo&&player.playing){
      player.time=Math.min(player.time+.5,video.duration);
      if(player.time===video.duration)player.playing=false;
    }
  },embed?undefined:500,{immediate:!demo});
  useMount(async()=>{
    if(!embed)return;
    try{
      if(extension)await request('PLAYER_SETUP');
      const query=new URLSearchParams({enablejsapi:'1',origin:location.origin,start:String(Math.max(0,Math.floor(player.time))),
        playsinline:'1',rel:'0',widget_referrer:'https://'+location.host+'/'});
      player.src=origin+'/embed/'+video.id+'?'+query;
    }catch(e){fail(e as Error);}
  });
  useTimeout(()=>{
    if(!player.ready)player.error='The YouTube player has not connected. Check your connection, or open the video in Sidebar View.';
  },embed?20000:undefined);
  useInterval(()=>post(),player.connecting?250:undefined,{immediate:true});
  useEventListener('message',e=>{
    if(e.source!==iframe.current?.contentWindow||e.origin!==origin)return;
    let data=e.data;
    try{if(typeof data==='string')data=JSON.parse(data);}catch{return;}
    const {event,info}=data??{};
    if(event==='onError')return fail(new Error('YouTube player error '+info+'.'));
    if(event==='onReady'||event==='initialDelivery'){
      if(player.connecting)for(const name of ['onStateChange','onError'])post('addEventListener',[name]);
      player.connecting=false;
      player.ready=true;
    }
    if(event==='onStateChange')Object.assign(player,{playing:info===1,error:''});
    if(!player.ready||!info||!['infoDelivery','initialDelivery'].includes(event))return;
    player.error='';
    if(Number.isFinite(info.currentTime))player.time=info.currentTime;
    if(Number.isFinite(info.playerState))player.playing=info.playerState===1;
  },{enable:embed});
  return { ...player,iframe,onLoad:()=>{if(iframe.current?.src)player.connecting=true;},command,
    seek:(time:number)=>command('seek',Math.max(0,time)),toggle:()=>command(player.playing?'pause':'play'),clock:()=>player.time};
}
