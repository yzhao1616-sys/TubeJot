import { isExtension } from '../hooks/usePlayer';
import type { Asset } from '../models';
type Rect={x:number;y:number;width:number;height:number};
export async function capture(id:string,time:number,sidebar:boolean,frame:HTMLIFrameElement|null,sourceTab?:number):Promise<Asset>{
  if(!isExtension())throw new Error('Screenshots require the installed Chrome extension. Load dist/ from chrome://extensions.');
  if(!await chrome.permissions.request({origins:['<all_urls>']}))throw new Error('Screenshot permission was cancelled. No image was saved.');
  const [active]=await chrome.tabs.query({active:true,currentWindow:true});if(!active?.id)throw new Error('No active video tab.');
  let rect:Rect,viewport:{width:number;height:number};
  if(sidebar){
    if(active.id!==sourceTab)throw new Error('Return to the connected video tab before taking a screenshot.');
    const res=await chrome.tabs.sendMessage(active.id,{type:'TUBEJOT_PLAYER',action:'state',videoId:id});
    if(res?.error)throw new Error(res.error);if(!res?.rect)throw new Error('The video player is unavailable.');rect=res.rect;viewport=res.viewport;time=res.time;
  }else{
    const current=await chrome.tabs.getCurrent();if(current?.id!==active.id)throw new Error('Keep the TubeJot workspace active during capture.');
    if(!frame)throw new Error('The video player is unavailable.');rect=frame.getBoundingClientRect();viewport={width:innerWidth,height:innerHeight};
    // Read time after the permission dialog, which may have stayed open while
    // the video kept playing. The inserted timestamp belongs to this frame.
    const token=new URL(frame.src).searchParams.get('token'),captureId=crypto.randomUUID();
    time=await new Promise<number>((resolve,reject)=>{
      const finish=(error?:Error,value?:number)=>{clearTimeout(timeout);window.removeEventListener('message',receive);if(error)reject(error);else resolve(value!);};
      const receive=(event:MessageEvent)=>{if(event.source===frame.contentWindow&&event.data?.tubejot===token&&event.data.captureId===captureId&&Number.isFinite(event.data.time))finish(undefined,event.data.time);};
      const timeout=setTimeout(()=>finish(new Error('The video player is not ready. Start the video, then try again.')),2000);
      window.addEventListener('message',receive);frame.contentWindow?.postMessage({tubejot:token,action:'capture-state',captureId},'*');
    });
  }
  if(rect.width<10||rect.height<10||rect.x<0||rect.y<0||rect.x+rect.width>viewport.width+1||rect.y+rect.height>viewport.height+1)throw new Error('Bring the entire video player into view before taking a screenshot.');
  // Chrome requires activeTab or all_urls for visible-tab capture. Request the
  // optional capture grant only on the user's screenshot gesture.
  const result=await chrome.runtime.sendMessage({type:'TUBEJOT_CAPTURE',tabId:active.id});
  if(result.error)throw new Error(result.error);
  if(sidebar){const after=await chrome.tabs.sendMessage(active.id,{type:'TUBEJOT_PLAYER',action:'state',videoId:id});if(after.error||!after.rect||['x','y','width','height'].some(k=>Math.abs(after.rect[k]-rect[k as keyof Rect])>1))throw new Error('The player moved during capture. Please try again.');}
  else {const after=frame!.getBoundingClientRect();if(['x','y','width','height'].some(k=>Math.abs(after[k as keyof Rect]-rect[k as keyof Rect])>1))throw new Error('The player moved during capture. Please try again.');}
  const img=new Image();img.src=result.data;await img.decode();
  const sx=img.width/viewport.width,sy=img.height/viewport.height;
  const canvas=document.createElement('canvas');canvas.width=Math.round(rect.width*sx);canvas.height=Math.round(rect.height*sy);
  canvas.getContext('2d')!.drawImage(img,rect.x*sx,rect.y*sy,rect.width*sx,rect.height*sy,0,0,canvas.width,canvas.height);
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Could not encode screenshot.')),'image/png'));
  return {name:`${id}-${Math.floor(time)}-${crypto.randomUUID().slice(0,8)}.png`,blob,time};
}
