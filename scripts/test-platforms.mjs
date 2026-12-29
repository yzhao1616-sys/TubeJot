import {chromium,expect} from '@playwright/test';
import path from 'node:path';
const ext=path.resolve('dist');
const context=await chromium.launchPersistentContext('',{
  headless:true,channel:'chromium',executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args:[`--disable-extensions-except=${ext}`,`--load-extension=${ext}`]
});
context.setDefaultTimeout(8000);
try{
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');
 const base=new URL(worker.url()).host;
 const source=await context.newPage();
 const panel=await context.newPage();
 for(const [url,container,title] of [
  ['https://www.bilibili.com/video/BV1xx411c7mD/?p=2','bilibili-player','B站课堂'],
  ['https://www.xiaohongshu.com/explore/123456789012345678abcdef','noteContainer','小红书讲解']
 ]){
  await context.route(url,r=>r.fulfill({contentType:'text/html',body:`<!doctype html><meta charset="utf-8">
   <video></video><div id="${container}"><h1 id="detail-title">${title}</h1><video muted></video></div>
   <script>
   const v=document.querySelector('div video'),c=document.createElement('canvas');
   c.width=320;c.height=180;
   v.srcObject=c.captureStream(10);
   const ctx=c.getContext('2d');
   setInterval(()=>{ctx.fillStyle='white';ctx.fillRect(0,0,320,180);ctx.fillStyle='black';ctx.fillRect(0,0,160,180)},100);
   const track=v.addTextTrack('subtitles','Chinese','zh');track.mode='hidden';
   track.addCue(new VTTCue(0,20,'测试字幕内容。'));
   v.play();
   </script>`}));
  await source.bringToFront();
  await source.goto(url);
  await source.waitForFunction(()=>document.querySelector('div video').videoWidth>0);
  await panel.goto('chrome-extension://'+base+'/sidepanel.html');
  await expect(panel.locator('h1')).toHaveText(title);
  await panel.getByRole('button',{name:'Transcript',exact:true}).click();
  await expect(panel.locator('.transcript-copy')).toContainText('测试字幕');
  await panel.getByRole('button',{name:'Notes',exact:true}).click();
  await panel.getByRole('button',{name:'Start with timestamps',exact:true}).click();
  await panel.getByRole('button',{name:'Screenshot',exact:true}).click();
  await expect(panel.locator('.note-image')).toHaveCount(1);
  const auto=panel.getByRole('button',{name:/自动截图/});
  await auto.click();
  await expect(panel.locator('.note-image')).toHaveCount(2,{timeout:11000});
  await auto.click();
  await panel.getByRole('button',{name:'Pause',exact:true}).click();
  await source.waitForFunction(()=>document.querySelector('div video').paused);
  await expect(panel.locator('a.timestamp-chip').first()).toHaveAttribute('href',new RegExp(new URL(url).host));
  console.log('PASS',title,'captions, player selection, manual/automatic screenshots and links');
  await panel.goto('about:blank');
 }
}finally{await context.close()}
