import {ensure,externalVideo} from '../utils';
import {activeTab,extension,request,detached} from '../hooks/usePlayer';
export async function capture(id:string,clock:()=>number,sidebar:boolean,frame:HTMLIFrameElement|null,sourceTab?:number,automatic=false){
  ensure(extension,'Screenshots require the installed Chrome extension. Load dist/ from chrome://extensions.');
  const asset=(blob:Blob,time:number)=>({name:`${id}-${Math.floor(time)}-${crypto.randomUUID().slice(0,8)}.png`,blob,time});
  if(detached||externalVideo(id)){
    ensure(sourceTab,'Reconnect the video before capturing.');
    const frame=await request('SOURCE_COMMAND',{tabId:sourceTab,videoId:id,action:'frame'});
    ensure(!automatic||frame.data,'无法读取视频帧，自动截图已停止。');
    if(frame.data)return asset(await (await fetch(frame.data)).blob(),frame.time);
  }
  ensure(await chrome.permissions.request({origins:['<all_urls>']}),'Screenshot permission was cancelled. No image was saved.');
  const tabId=detached?sourceTab:(await activeTab())?.id;
  ensure(tabId,'No active video tab.');
  const snapshot=async()=>{
    if(sidebar||detached){
      ensure(tabId===sourceTab,'Return to the connected video tab before taking a screenshot.');
      return request('SOURCE_COMMAND',{tabId,action:'state',videoId:id});
    }
    ensure((await chrome.tabs.getCurrent())?.id===tabId,'Keep the TubeJot workspace active during capture.');
    return {rect:frame?.getBoundingClientRect(),viewport:{width:innerWidth,height:innerHeight},time:clock()};
  };
  const {rect,viewport,time}=await snapshot();
  ensure(rect,'The video player is unavailable.');
  const {x,y,width,height}=rect;
  ensure(width>=10&&height>=10&&x>=0&&y>=0&&x+width<=viewport.width+1&&y+height<=viewport.height+1,'Bring the entire video player into view before taking a screenshot.');
  const result=await request('CAPTURE',{tabId,videoId:detached||sidebar?id:undefined});
  const after=(await snapshot()).rect;
  ensure(after&&['x','y','width','height'].every(k=>Math.abs(after[k]-rect[k])<=1),'The player moved during capture. Please try again.');
  const img=new Image();img.src=result.data;await img.decode();
  const sx=img.width/viewport.width,sy=img.height/viewport.height;
  const canvas=new OffscreenCanvas(Math.round(width*sx),Math.round(height*sy));
  canvas.getContext('2d')!.drawImage(img,x*sx,y*sy,width*sx,height*sy,0,0,canvas.width,canvas.height);
  const blob=await canvas.convertToBlob().catch(()=>{throw new Error('Could not encode screenshot.');});
  return asset(blob,time);
}
