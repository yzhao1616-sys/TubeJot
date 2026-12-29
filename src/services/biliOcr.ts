import {createWorker,PSM} from 'tesseract.js';
import {ensure,videoId} from '../utils';
import {checkSource} from './platformCaptions';
import {sourceCommand} from './youtube';

// Executed in the video tab. Only a cropped, binarized subtitle band leaves the page.
async function sample(url:string,at:number,duration:number){
  const v=document.querySelector<HTMLVideoElement>('#bilibili-player video,.bpx-player-container video');
  if(!v||!v.videoWidth||Math.abs(v.duration-duration)>2||location.href!==url||!v.paused)return null;
  const ok=await new Promise<boolean>(resolve=>{
    const end=(value:boolean)=>{clearTimeout(timer);v.removeEventListener('seeked',done);resolve(value)};
    const done=()=>end(true);
    const timer=setTimeout(()=>end(false),10000);
    v.addEventListener('seeked',done);
    v.currentTime=at;
  });
  if(!ok||!v.paused||location.href!==url||Math.abs(v.currentTime-at)>.5)return null;
  const canvas=document.createElement('canvas');
  const width=canvas.width=1280,height=canvas.height=120;
  const ctx=canvas.getContext('2d')!;
  ctx.drawImage(v,0,0,width,720);
  const frame=ctx.getImageData(0,0,width,height),pixels=frame.data;
  // The black outline isolates white glyphs even against a light slide.
  // Keep whole connected components, including the junctions of thick strokes.
  const mask=new Uint8Array(width*height),light=new Uint8Array(mask.length);
  const queue=new Int32Array(mask.length);
  for(let i=0;i<mask.length;i++)light[i]=Number(pixels[4*i+1]>=142);
  let count=0;
  const glyphs:{top:number;bottom:number;points:Int32Array}[]=[];
  const baseline=new Uint16Array(height);
  for(let origin=0;origin<mask.length;origin++){
    if(!light[origin])continue;
    let n=1,left=width,right=0,top=height,bottom=0;
    light[origin]=0;
    queue[0]=origin;
    for(let i=0;i<n;i++){
      const p=queue[i],x=p%width,y=Math.floor(p/width);
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
      for(const next of [p-1,p+1,p-width,p+width]){
        if(light[next]){light[next]=0;queue[n++]=next;}
      }
    }
    if(top<17||bottom>115||left<60||right>1220||right-left>60||bottom-top>39||n<4)continue;
    // Counters inside black slide titles are white too, but much thicker
    // than the narrow strokes of outlined captions.
    let white=0,thick=0;
    for(let i=0;i<n;i++){
      const p=queue[i];
      if(pixels[4*p+1]>212)white++;
      if(pixels[4*(p-2)+1]>150&&pixels[4*(p+2)+1]>150&&
        pixels[4*(p-2*width)+1]>150&&pixels[4*(p+2*width)+1]>150)thick++;
    }
    if(white<n*.35||thick>n*.085)continue;
    glyphs.push({top,bottom,points:queue.slice(0,n)});
    if(bottom-top>=12)baseline[bottom]++;
  }
  for(const {top,bottom,points} of glyphs){
    // Only retain glyphs sharing a baseline with other letters in this frame.
    let aligned=false;
    for(let y=bottom-9;y<=bottom+2;y++){
      if(baseline[y]+baseline[y-1]+baseline[y+1]>=3&&bottom-y<=Math.max(2,(bottom-top)*.36)){
        aligned=true;break;
      }
    }
    if(!aligned&&bottom-top>8)continue;
    if(!aligned&&(!baseline[bottom+16]&&!baseline[bottom+17]&&!baseline[bottom+18]&&!baseline[bottom+19]))continue;
    for(const p of points)mask[p]=1;
    count+=points.length;
  }
  if(count<120)return '';
  for(let i=0;i<mask.length;i++)pixels[i*4]=pixels[i*4+1]=pixels[i*4+2]=mask[i]?0:255;
  ctx.putImageData(frame,0,0);
  const large=document.createElement("canvas");
  large.width=width*2;large.height=height*2;
  large.getContext("2d")!.drawImage(canvas,0,0,large.width,large.height);
  return large.toDataURL();
}

export async function scan(id:string,tabId:number,duration:number,signal:AbortSignal,progress:(percent:number)=>void){
  const {url}=await chrome.tabs.get(tabId);
  ensure(url&&videoId(url)===id,'视频已切换。');
  const root=chrome.runtime.getURL('ocr');
  const worker=await createWorker('eng',1,{workerPath:root+'/worker.min.js',workerBlobURL:false,
    corePath:root+'/tesseract-core-simd-lstm.wasm.js',langPath:root,cacheMethod:'none'});
  const raw:{start:number;text:string;duration:number}[]=[];
  let restore:undefined|{time:number;playing:boolean};
  let last=-1;
  try{
    await worker.setParameters({tessedit_pageseg_mode:PSM.SINGLE_BLOCK});
    signal.throwIfAborted();
    const state=await sourceCommand(tabId,'identify',id);
    ensure('playing' in state&&Math.abs(state.duration-duration)<2,'请等待当前分 P 加载完成。');
    restore=state;
    await sourceCommand(tabId,'pause',id);
    let best=0;
    for(let at=.45;at<duration;at+=1){
      signal.throwIfAborted();
      const [{result}]=await chrome.scripting.executeScript({target:{tabId},func:sample,args:[url,at,duration]});
      ensure(result!=null,'识别已停止，请保持当前视频暂停并等待画面加载。');
      last=at;
      progress(Math.floor(at/duration*100));
      if(!result)continue;
      const {data}=await worker.recognize(result);
      const text=data.text.replace(/\s+/g,' ').trim();
      if(data.confidence<60||!/[A-Za-z]{2}/.test(text))continue;
      const previous=raw.at(-1);
      if(previous&&similar(previous.text,text)&&at-previous.start-previous.duration<1.6){
        previous.duration=at+.55-previous.start;
        if(data.confidence>best){previous.text=text;best=data.confidence}
      }else{
        best=data.confidence;
        raw.push({start:Math.round(at-.45),text,duration:1});
      }
    }
    await checkSource(id,tabId);
    ensure(raw.length&&raw.at(-1)!.start+raw.at(-1)!.duration>duration*.65,'未识别到足够的英文画面字幕。');
    return {raw,language:'en'};
  }finally{
    await worker.terminate();
    if(restore){
      const now=await sourceCommand(tabId,'identify',id).catch(()=>null);
      if(now&&'playing' in now&&!now.playing&&(last<0||Math.abs(now.time-last)<.6)){
        await sourceCommand(tabId,'seek',id,restore.time);
        if(restore.playing)await sourceCommand(tabId,'play',id);
      }
    }
  }
}

function similar(a:string,b:string){
  const clean=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
  const x=clean(a),y=clean(b);
  if(x===y)return true;
  if(Math.min(x.length,y.length)<8)return false;
  const row=Array.from({length:y.length+1},(_,i)=>i);
  for(let i=1;i<=x.length;i++){
    let diagonal=row[0];
    row[0]=i;
    for(let j=1;j<=y.length;j++){
      const prev=row[j];
      row[j]=Math.min(row[j]+1,row[j-1]+1,diagonal+Number(x[i-1]!==y[j-1]));
      diagonal=prev;
    }
  }
  return row[y.length]<=Math.max(x.length,y.length)*.16;
}

