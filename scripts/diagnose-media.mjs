import {chromium} from '@playwright/test';

const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
const page=await browser.newPage({viewport:{width:1440,height:1000}});
const media=[];
try{
 const cdp=await page.context().newCDPSession(page);await cdp.send('Media.enable');cdp.on('Media.playerErrorsRaised',e=>console.log('media errors',JSON.stringify(e)));cdp.on('Media.playerEventsAdded',e=>{for(const event of e.events)if(/error|pipeline|suspend/i.test(event.value))console.log('media event',event.value);});
 const {preview}=await import('vite');
 const server=await preview({preview:{host:'127.0.0.1',port:4173,strictPort:true}});
 browser.on('disconnected',()=>server.httpServer.close());
 await page.route('https://www.youtube.com/oembed**',r=>r.fulfill({json:{title:'Playback verification',author_name:'Test'}}));
 page.on('pageerror',e=>console.log('page error',e.message));page.on('response',r=>{if(r.url().includes('googlevideo.com'))media.push({status:r.status(),type:r.headers()['content-type'],length:r.headers()['content-length']});});
 await page.goto('http://127.0.0.1:4173/index.html?v=7xTGNNLPyMI&t=483');
 const f=await page.waitForEvent('framenavigated',{predicate:f=>f.url().startsWith('https://www.youtube.com/embed/')}).catch(()=>null);
 const yt=f||page.frames().find(f=>f.url().startsWith('https://www.youtube.com/embed/'));
 await yt.getByRole('button',{name:/播放视频|Play video/}).click();
 for(let i=0;i<12;i++){await page.waitForTimeout(2000);const state=await yt.locator('video').evaluate(v=>({time:v.currentTime,paused:v.paused,ready:v.readyState,network:v.networkState,error:v.error?.message,buffered:Array.from({length:v.buffered.length},(_,i)=>[v.buffered.start(i),v.buffered.end(i)])}));console.log('state',JSON.stringify(state));if(state.time>484){console.log('PLAYED',JSON.stringify(media));break;}}
 await page.screenshot({path:'media-test.png'});console.log('requests',JSON.stringify(media));
}finally{await browser.close();}
