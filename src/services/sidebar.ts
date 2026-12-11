import type {Video} from '../models';
import {videoId} from '../utils';
import {identifySource} from './youtube';

export interface SidebarHandoff {tabId:number;videoId:string;video:Video;language:string;time:number;createdAt:number}
export async function sidebarSource(tab:Pick<chrome.tabs.Tab,'id'|'url'|'pendingUrl'|'status'>){
  if(!tab.id)return null;
  const stored=await chrome.storage.session.get('tubejot:handoff'),handoff=stored['tubejot:handoff'] as SidebarHandoff|undefined;
  const same=handoff?.tabId===tab.id&&handoff.video?.id===handoff.videoId&&Date.now()-handoff.createdAt<60000;
  let fallback:null|{video:Video;tabId:number;language:string;time:number}=null;
  let workspace=false;
  if(same){
    const url=new URL(tab.url||'about:blank'),extension=new URL(chrome.runtime.getURL('index.html'));
    workspace=url.protocol===extension.protocol&&url.host===extension.host&&url.pathname==='/index.html'&&url.searchParams.get('v')===handoff.videoId;
    if((!tab.url&&!tab.pendingUrl)||workspace||videoId(tab.url||'')===handoff.videoId||videoId(tab.pendingUrl||'')===handoff.videoId)fallback={video:handoff.video,tabId:tab.id,language:handoff.language,time:handoff.time};
  }
  // Injecting into a navigating document can wait for that navigation. Render
  // the handed-off notebook first; the normal player/broadcast reconnects later.
  if(fallback&&(workspace||!tab.url||tab.status==='loading'))return fallback;
  const current=await identifySource(tab.id).catch(()=>null);
  if(current)return {...current,video:same&&handoff.videoId===current.video.id&&current.video.title==='Loading video…'?handoff.video:current.video,tabId:tab.id,language:same&&handoff.videoId===current.video.id?handoff.language:undefined};
  return fallback;
}
