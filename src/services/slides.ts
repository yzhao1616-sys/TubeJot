type Sample={pixels:number[];time:number};

// Compare small luminance grids locally. Wait for a changed frame to settle
// before saving it, skipping transient motion and repeated slides.
export function slideDetector(){
  let previous:Sample|undefined,last=-Infinity;
  const saved:number[][]=[];
  const difference=(a:number[],b:number[])=>a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)/a.length;
  return (sample:Sample)=>{
    const before=previous,{pixels,time}=sample;
    previous=sample;
    if(!pixels.length||!before?.pixels.length||time<=before.time||time-before.time>5)return false;
    if(difference(pixels,before.pixels)>6||Math.abs(time-last)<12)return false;
    const mean=pixels.reduce((s,x)=>s+x,0)/pixels.length;
    if(pixels.reduce((s,x)=>s+Math.abs(x-mean),0)/pixels.length<12)return false;
    if(saved.some(p=>difference(p,pixels)<17))return false;
    saved.push(pixels);
    if(saved.length>40)saved.shift();
    last=time;
    return true;
  };
}
