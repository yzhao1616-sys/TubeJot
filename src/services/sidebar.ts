import type {Video} from '../models';
import {videoId} from '../utils';
import {identifySource} from './youtube';

type Handoff={tabId:number;videoId:string;video:Video;language:string;time:number;createdAt:number}
export async function sidebarSource(tab:Partial<chrome.tabs.Tab>){
  const {id:tabId,url='',pendingUrl='',status}=tab;
  if(!tabId)return null;
  const key='tubejot:handoff',handoff=(await chrome.storage.session.get(key))[key] as Handoff|undefined;
  const id=handoff?.videoId;
  const same=handoff?.tabId===tabId&&handoff.video?.id===id&&Date.now()-handoff.createdAt<60000;
  const workspace=url.startsWith(chrome.runtime.getURL('index.html')+'?')&&new URL(url).searchParams.get('v')===id;
  const fallback=same&&(workspace||(!url&&!pendingUrl)||[url,pendingUrl].some(u=>videoId(u)===id))?handoff:null;
  if(fallback&&(workspace||!url||status==='loading'))return fallback;
  const current=await identifySource(tab).catch(()=>null);
  if(!current)return fallback;
  const match=same&&current.video.id===id;
  if(match&&current.video.title==='Loading video…')current.video=handoff.video;
  return {...current,tabId,language:match?handoff.language:undefined};
}
