import { videoId } from '../utils';
const bridge=globalThis as typeof globalThis&{__tubejotBridgeInstalled?:boolean;__tubejotDisposeBridge?:()=>void};
if(!bridge.__tubejotBridgeInstalled){
bridge.__tubejotBridgeInstalled=true;
let disposed=false;
const dispose=()=>{
  if(disposed)return;disposed=true;
  try{chrome.runtime.onMessage.removeListener(receive);}catch{/* The old runtime may already be invalidated. */}
  if(bridge.__tubejotDisposeBridge===dispose){bridge.__tubejotBridgeInstalled=false;delete bridge.__tubejotDisposeBridge;}
};
const contextReady=()=>{
  if(disposed)return false;
  try{if(globalThis.chrome?.runtime?.id)return true;}catch{/* Invalidated Chrome API getters can throw synchronously. */}
  dispose();return false;
};
function snapshot() {
  const v = document.querySelector<HTMLVideoElement>('video.html5-main-video')||document.querySelector<HTMLVideoElement>('video');
  const id = videoId(location.href);
  const rect = v?.getBoundingClientRect();
  const title = document.querySelector('h1.ytd-watch-metadata')?.textContent?.trim() || document.title.replace(/ - YouTube$/, '');
  const description = document.querySelector<HTMLElement>('#description-inline-expander')?.innerText?.trim() || '';
  const nativeChapters = [...description.matchAll(/(?:^|\n)\s*((?:\d+:)?\d+:[0-5]\d)\s+([^\n]+)/g)].map(m=>({title:m[2].trim(), timestamp:m[1], timestampSeconds:m[1].split(':').reduce((a,n)=>a*60+Number(n),0),summary:''}));
  return { video:{id,title,author:document.querySelector('#channel-name a')?.textContent?.trim() || '',description,duration:v?.duration || 0,nativeChapters}, time:v?.currentTime || 0,playing:!!v && !v.paused,
    rect:rect ? {x:rect.x,y:rect.y,width:rect.width,height:rect.height}:null, viewport:{width:innerWidth,height:innerHeight}, url:location.href };
}
const receive:Parameters<typeof chrome.runtime.onMessage.addListener>[0]=(message, _sender, respond) => {
  if (message?.type !== 'TUBEJOT_PLAYER'||!contextReady()) return;
  const reply=(value:unknown)=>{try{respond(value);}catch{dispose();}};
  const state = snapshot();
  if (message.videoId && state.video.id !== message.videoId) {reply({error:'The source tab is showing a different video. Reopen TubeJot from that video.'});return;}
  const video = document.querySelector<HTMLVideoElement>('video.html5-main-video')||document.querySelector<HTMLVideoElement>('video');
  if (message.action === 'seek' && video && Number.isFinite(message.time)) video.currentTime = Math.max(0,message.time);
  if (message.action === 'play') void video?.play().catch(()=>{});
  if (message.action === 'pause') video?.pause();
  reply(snapshot());
};
// Navigation is observed by tabs.onUpdated in the service worker. This page
// has no timers or unsolicited runtime calls that could outlive an update.
bridge.__tubejotDisposeBridge=dispose;
if(contextReady()){
  try{
    chrome.runtime.onMessage.addListener(receive);
  }catch{dispose();}
}
}
