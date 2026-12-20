import {chromium} from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
const output=path.resolve('test-results/player-diagnosis');await fs.mkdir(output,{recursive:true});
const extension=path.resolve('dist'),profile=await fs.mkdtemp(path.join(output,'profile-'));
const context=await chromium.launchPersistentContext(profile,{headless:process.env.PLAYER_HEADED!=='1',channel:'chromium',executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,viewport:{width:1440,height:1000},args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,'--disable-features=DisableLoadExtensionCommandLineSwitch']});
const messages=[],failures=[],responses=[];
try{
  const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker'),id=new URL(worker.url()).host;
  const page=await context.newPage();page.on('console',m=>{if(['error','warning'].includes(m.type()))messages.push({type:m.type(),text:m.text()});});page.on('pageerror',e=>messages.push({type:'exception',text:e.message}));
  page.on('request',r=>{if(r.url().includes('googlevideo.com'))console.log('media request',r.url().split('?')[0]);});page.on('response',r=>{if(r.url().includes('googlevideo.com'))console.log('media response',r.status(),r.url().split('?')[0]);});page.on('requestfailed',r=>failures.push({url:r.url(),reason:r.failure()?.errorText}));page.on('response',r=>{if(/iframe_api|player\.js|embed\//.test(r.url()))responses.push({url:r.url(),status:r.status()});});
  await page.goto(`chrome-extension://${id}/index.html`);
  await page.evaluate(async()=>{const q=indexedDB.open('tubejot');const d=await new Promise(resolve=>q.onsuccess=()=>resolve(q.result));await new Promise(resolve=>{const t=d.transaction('data','readwrite');t.objectStore('data').put({id:'7xTGNNLPyMI',title:'Deep Dive into LLMs like ChatGPT',author:'Andrej Karpathy',description:'',duration:12600},'video:7xTGNNLPyMI');t.oncomplete=resolve;});d.close();});
  await page.goto(`chrome-extension://${id}/index.html?v=7xTGNNLPyMI&t=483`);await page.waitForTimeout(5000);
  const youtube=page.frames().find(f=>f.url().startsWith('https://www.youtube.com/embed/7xTGNNLPyMI'));
  if(!youtube)throw new Error('YouTube iframe missing');
  await youtube.locator('video').waitFor();
  console.log('player buttons',await youtube.locator('button').evaluateAll(bs=>bs.map(b=>({label:b.getAttribute('aria-label'),title:b.title,class:b.className}))),await page.locator('.watch-meta').innerText());
  await youtube.getByRole('button',{name:'播放视频',exact:true}).click();
  await page.waitForTimeout(3000);
  console.log('videos',await youtube.locator('video').evaluateAll(vs=>vs.map(v=>({src:v.currentSrc,time:v.currentTime,duration:v.duration,paused:v.paused,readyState:v.readyState,error:v.error?.message}))), 'messages',messages,'failures',failures);
  await page.screenshot({path:path.join(output,'before-play-wait.png')});
  await youtube.waitForFunction(()=>document.querySelector('video')?.currentTime>485,null,{timeout:60000});
  const playing=await youtube.locator('video').evaluate(v=>({time:v.currentTime,paused:v.paused,readyState:v.readyState}));
  await page.getByRole('button',{name:'Pause',exact:true}).click();
  await youtube.waitForFunction(()=>document.querySelector('video')?.paused);
  await page.locator('iframe[title="YouTube video player"]').evaluate(el=>el.contentWindow.postMessage(JSON.stringify({event:'command',func:'seekTo',args:[600,true],channel:'widget',id:'tubejot-player'}),'https://www.youtube.com'));
  await youtube.waitForFunction(()=>Math.abs(document.querySelector('video').currentTime-600)<2);
  console.log(JSON.stringify({livePlayback:playing,pauseAndSeek:await youtube.locator('video').evaluate(v=>({time:v.currentTime,paused:v.paused}))}));
  const frames=[];
  for(const frame of page.frames())try{frames.push(await frame.evaluate(()=>({url:location.href,origin:location.origin,text:document.body?.innerText.slice(0,350),scripts:[...document.scripts].map(s=>s.src),hasYT:typeof window.YT,readyState:document.readyState})));}catch(error){frames.push({url:frame.url(),error:error.message});}
  const report={messages,failures,responses,frames};await fs.writeFile(path.join(output,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
  await page.screenshot({path:path.join(output,'player.png')});
}finally{await context.close();if(path.dirname(profile)===output)await fs.rm(profile,{recursive:true,force:true});}
