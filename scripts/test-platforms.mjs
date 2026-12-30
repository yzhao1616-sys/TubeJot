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
 const sidebar='chrome-extension://'+base+'/sidepanel.html';
 const unsupported='https://www.xiaohongshu.com/explore/123456789012345678abcdef';
 expect(await worker.evaluate(()=>chrome.runtime.getManifest().host_permissions)).not.toContain('https://www.xiaohongshu.com/*');
 await context.route(unsupported,r=>r.fulfill({contentType:'text/html',body:'<video></video>'}));
 await source.bringToFront();
 await source.goto(unsupported);
 await panel.goto(sidebar);
 await expect(panel.locator('h1')).toHaveText('Open a video');
 await expect(panel.locator('main p')).toHaveText('YouTube · Bilibili');
 console.log('PASS unsupported page stays disconnected');

 const youtube='https://www.youtube.com/watch?v=aircAruvnKk';
 await context.route(youtube,r=>r.fulfill({contentType:'text/html',body:'<h1 class="ytd-watch-metadata">Video lesson</h1><video class="html5-main-video"></video>'}));
 await source.goto(youtube);
 await expect(panel.locator('h1')).toHaveText('Video lesson');
 await panel.getByRole('button',{name:'Notes',exact:true}).click();
 await panel.getByRole('button',{name:'Start with timestamps',exact:true}).click();
 const editor=panel.getByRole('textbox',{name:'Note editor'});
 await editor.click();
 await panel.keyboard.press('Control+End');
 await panel.keyboard.insertText('YouTube lesson notes');
 await panel.getByRole('button',{name:'Timestamp',exact:true}).click();
 await expect(editor.locator('a.timestamp-chip').last()).toHaveAttribute('href',/^https:\/\/www\.youtube\.com\/watch\?v=aircAruvnKk/);
 console.log('PASS YouTube connects on navigation and accepts notes and timestamps without API keys');

 const url='https://www.bilibili.com/video/BV1xx411c7mD/?p=2',title='B站课堂';
 await context.route('https://api.bilibili.com/**',route=>{
   const api=new URL(route.request().url());
   switch(api.pathname){
     case '/x/web-interface/view':
       return route.fulfill({json:{code:0,data:{aid:4,bvid:'BV1xx411c7mD',pages:[{page:2,cid:22,duration:60}]}}});
     case '/x/web-interface/nav':
       return route.fulfill({json:{data:{wbi_img:{img_url:'a'.repeat(32)+'.png',sub_url:'b'.repeat(32)+'.png'}}}});
     case '/x/player/wbi/v2':
       expect(api.searchParams.get('cid')).toBe('22');
       return route.fulfill({json:{code:0,data:{cid:22,subtitle:{subtitles:[{lan:'zh',subtitle_url:'//aisubtitle.hdslb.com/test'}]}}}});
     default:return route.abort();
   }
 });
 await context.route('https://aisubtitle.hdslb.com/test',route=>route.fulfill({json:{body:[{from:0,to:20,content:'测试字幕内容。'}]}}));
 await context.route(url,r=>r.fulfill({contentType:'text/html',body:`<!doctype html><meta charset="utf-8">
  <video></video><div id="bilibili-player"><h1 class="video-title">${title}</h1><video muted></video></div>
  <script>
  const v=document.querySelector('div video'),c=document.createElement('canvas');
  c.width=320;c.height=180;
  v.srcObject=c.captureStream(10);
  const ctx=c.getContext('2d');
  setInterval(()=>{ctx.fillStyle='white';ctx.fillRect(0,0,320,180);ctx.fillStyle='black';ctx.fillRect(0,0,160,180)},100);
  v.play();
  </script>`}));
 await source.bringToFront();
 await source.goto(url);
 await source.waitForFunction(()=>document.querySelector('div video').videoWidth>0);
 await expect(panel.locator('h1')).toHaveText(title);
 await panel.getByRole('button',{name:'Transcript',exact:true}).click();
 await expect(panel.locator('.transcript-copy')).toContainText('测试字幕');
 await panel.getByRole('button',{name:'Notes',exact:true}).click();
 await panel.getByRole('button',{name:'Start with timestamps',exact:true}).click();
 await expect(editor).not.toContainText('YouTube lesson notes');
 await panel.getByRole('button',{name:'Screenshot',exact:true}).click();
 await expect(panel.locator('.note-image')).toHaveCount(1);
 const auto=panel.getByRole('button',{name:/自动截图/});
 await auto.click();
 await expect(panel.locator('.note-image')).toHaveCount(2,{timeout:11000});
 await auto.click();
 await panel.getByRole('button',{name:'Pause',exact:true}).click();
 await source.waitForFunction(()=>document.querySelector('div video').paused);
 await expect(panel.locator('a.timestamp-chip').first()).toHaveAttribute('href',/www\.bilibili\.com\/video\/BV1xx411c7mD\/\?p=2/);
 console.log('PASS',title,'captions, player selection, manual/automatic screenshots and links');
 await source.bringToFront();
 await source.goto(unsupported);
 await expect.poll(()=>panel.evaluate(()=>chrome.runtime.sendMessage({type:'TUBEJOT_ACTIVE_SOURCE'}))).toBeNull();
 await source.goto(youtube);
 await expect(panel.locator('h1')).toHaveText('Video lesson');
 await expect(editor).toContainText('YouTube lesson notes');
 await expect(editor.locator('.note-image')).toHaveCount(0);
 await source.goto(url);
 await expect(panel.locator('h1')).toHaveText(title);
 await expect(editor.locator('.note-image')).toHaveCount(2);
 await expect(editor).not.toContainText('YouTube lesson notes');
 console.log('PASS switching sites keeps each video’s text and screenshots separate');
}finally{await context.close()}
