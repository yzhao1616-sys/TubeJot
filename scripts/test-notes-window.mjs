import {chromium} from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const fixture=path.resolve('test-results/notes-extension');
await fs.cp('dist',fixture,{recursive:true});
const manifest=JSON.parse(await fs.readFile(path.join(fixture,'manifest.json')));
manifest.host_permissions.push('<all_urls>');
await fs.writeFile(path.join(fixture,'manifest.json'),JSON.stringify(manifest));
const context=await chromium.launchPersistentContext('',{
  headless:true,channel:'chromium',executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args:[`--disable-extensions-except=${fixture}`,`--load-extension=${fixture}`]
});
context.setDefaultTimeout(9000);
const button=(page,name)=>page.getByRole('button',{name,exact:true});
let notes;
try{
  const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');
  const base=new URL(worker.url()).host;
  const page=await context.newPage();
  await context.route('https://www.youtube.com/embed/**',route=>route.fulfill({contentType:'text/html',body:`<script>
  onmessage=e=>{if(JSON.parse(e.data).event==='listening')parent.postMessage(JSON.stringify({event:'initialDelivery',info:{currentTime:5,playerState:2}}),'*')};
  </script>`}));
  await context.route('https://www.youtube.com/watch?**',route=>route.fulfill({contentType:'text/html',body:`<!doctype html>
  <video muted style="width:480px;height:270px;background:#3498af"></video>
  <script>
  const wav=new Uint8Array(44+320000),v=new DataView(wav.buffer);
  const put=(i,str)=>wav.set(new TextEncoder().encode(str),i);
  put(0,'RIFF');put(8,'WAVEfmt ');put(36,'data');
  for(const [i,n] of [[4,wav.length-8],[16,16],[24,8000],[28,8000],[40,320000]])v.setUint32(i,n,true);
  for(const [i,n] of [[20,1],[22,1],[32,1],[34,8]])v.setUint16(i,n,true);
  document.querySelector('video').src=URL.createObjectURL(new Blob([wav],{type:'audio/wav'}));
  </script>`}));
  const home='chrome-extension://'+base+'/index.html';
  await page.goto(home);
  await page.evaluate(async()=>{
    const r=indexedDB.open('tubejot');
    const db=await new Promise(ok=>r.onsuccess=()=>ok(r.result));
    const tx=db.transaction('data','readwrite');
    tx.objectStore('data').put({id:'aircAruvnKk',title:'Window test',author:'Fixture',description:'',duration:40,
      nativeChapters:[{timestampSeconds:0,title:'Start',timestamp:'0:00'},{timestampSeconds:12,title:'Learning',timestamp:'0:12'}]},'video:aircAruvnKk');
    await new Promise(ok=>tx.oncomplete=ok);
    db.close();
  });
  await page.goto(home+'?v=aircAruvnKk&t=5');
  await page.getByRole('button',{name:'Start with timestamps',exact:true}).click();
  const editor='.cm-content[contenteditable=true]';
  await page.locator(editor).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.insertText('first draft');
  page.on('pageerror',e=>console.log(e.message));
  const opened=context.waitForEvent('page').catch(()=>null);
  await button(page,'Open Notes View').click();
  notes=await opened;
  if(!notes)throw Error(page.url()+' '+await page.locator('body').innerText());
  await notes.waitForURL('**/index.html?view=notes**');
  await notes.setViewportSize({width:1000,height:820});
  await notes.locator(editor).waitFor();
  assert.match(await notes.locator(editor).innerText(),/first draft/);
  assert.equal(await notes.locator('iframe,#full-transcript').count(),0);
  for(const width of [1707,2560,1000]){
    await notes.setViewportSize({width,height:820});
    assert.ok(await button(notes,'AI Notes').isVisible(),`Missing AI Notes at width ${width}`);
    const nav=await notes.locator('.left-column').boundingBox();
    const body=await notes.locator('.center-column').boundingBox();
    assert.ok(nav.x>=16&&nav.x<=34&&nav.x+nav.width<body.x);
    assert.ok(body.width<=1040&&body.x+body.width<=width);
    console.log({width,left:nav.x,body:body.width});
  }
  const box=await notes.locator('.left-column').boundingBox();
  assert.ok(box.width>200&&box.x+box.width<=(await notes.locator('.center-column').boundingBox()).x);
  await page.waitForFunction(()=>document.querySelector('video')?.currentTime===5);
  const at=n=>page.waitForFunction(n=>Math.abs(document.querySelector('video').currentTime-n)<.15,n);
  await button(notes,'Forward 10 seconds').click();await at(15);
  await button(notes,'Back 10 seconds').click();await at(5);
  await button(notes,'Play').click();await page.waitForFunction(()=>!document.querySelector('video').paused);
  await button(notes,'Pause').click();await page.waitForFunction(()=>document.querySelector('video').paused);
  await notes.locator('.chapter-item').last().click();await at(12);
  await notes.locator('.chapter-item[aria-current=true]').filter({hasText:'Learning'}).waitFor();
  console.log('PASS separate window, draft transfer, pause/play, +/-10s and chapter seek');
  await button(notes,'Screenshot').click();
  const images=notes.locator('.note-image img');
  await images.first().evaluate(img=>img.decode());
  assert.equal(await images.first().evaluate(img=>img.naturalWidth),480);
  const red=await context.newPage();
  await red.setContent('<body style="background:red">');
  await red.setViewportSize({width:320,height:180});
  const jpeg=await red.screenshot({type:'jpeg'});
  await red.close();
  const {spawnSync}=await import('node:child_process');
  const {stdout:bytes,status,stderr}=spawnSync(process.env.FFMPEG||'ffmpeg',['-f','image2pipe','-vcodec','mjpeg','-i','pipe:0','-c:v','libvpx','-f','webm','pipe:1'],{input:Buffer.concat(Array(40).fill(jpeg))});
  assert.equal(status,0,stderr?.toString());
  await page.evaluate(data=>{
    const v=document.querySelector('video');
    v.src='data:video/webm;base64,'+data;
    v.load();
  },bytes.toString('base64'));
  await page.waitForFunction(()=>document.querySelector('video').videoWidth===320&&document.querySelector('video').readyState>=2);
  await notes.bringToFront();
  await button(notes,'Screenshot').click();
  await notes.waitForFunction(()=>document.querySelectorAll('.note-image img').length===2);
  await images.evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
  assert.ok((await images.evaluateAll(imgs=>imgs.map(i=>i.naturalWidth))).includes(320));
  console.log('PASS source window crop and direct video frame');
  await notes.locator(editor).click();
  await notes.keyboard.press('Control+End');
  await notes.keyboard.insertText('second draft');
  await page.evaluate(()=>history.pushState(null,'','/watch?v=LPZh9BOjkQs'));
  await notes.getByText(/source tab is showing a different video/i).waitFor();
  assert.ok(await button(notes,'Screenshot').isDisabled());
  await page.evaluate(()=>history.back());
  await notes.waitForFunction(()=>!document.querySelector('[aria-label="Screenshot"]').disabled);
  await notes.setViewportSize({width:540,height:760});
  await button(notes,'Overview').click();
  await notes.locator('.chapter-item').first().waitFor();
  await button(notes,'Notes').click();
  assert.ok(await button(notes,'AI Notes').isVisible(),'Missing AI Notes in compact layout');
  console.log('PASS wrong video blocked, original reconnected, compact layout');
  await button(notes,'Return to Watch View').click();
  await page.waitForURL(home+'?v=**');
  await page.locator(editor).waitFor();
  assert.match(await page.locator(editor).innerText(),/second draft/);
  assert.equal(await page.locator('.note-image img').count(),2);
  console.log('PASS Watch View regained editing with both screenshots and unsaved edits');
  await page.goto('https://www.youtube.com/watch?v=aircAruvnKk');
  const panel=await context.newPage();
  await page.bringToFront();
  await panel.goto('chrome-extension://'+base+'/sidepanel.html');
  notes=panel;
  await panel.locator(editor).waitFor({timeout:16000});
  await panel.locator(editor).click();
  await panel.keyboard.press('Control+End');
  await panel.keyboard.insertText('sidebar edit');
  const fromPanel=context.waitForEvent('page');
  await button(panel,'Open Notes View').click();
  notes=await fromPanel;
  await notes.waitForURL('**/index.html?view=notes**');
  await notes.locator(editor).waitFor();
  assert.match(await notes.locator(editor).innerText(),/sidebar edit/);
  await button(notes,'AI Notes').click();
  await notes.getByRole('dialog',{name:'API services'}).waitFor();
  assert.match(page.url(),/youtube.com\/watch/);
  console.log('PASS sidebar entry, latest draft preserved, YouTube source retained');
}catch(error){
  if(notes&&!notes.isClosed())console.log(await notes.locator('body').innerText().catch(()=>''));
  throw error;
}finally{await context.close();}
