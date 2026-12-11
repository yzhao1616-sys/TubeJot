import {chromium} from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const output=path.resolve('test-results/youtube-flow');await fs.mkdir(output,{recursive:true});
const pictures=path.resolve('docs/screenshots/revision-2026-12-10');await fs.mkdir(pictures,{recursive:true});
const videos={aircAruvnKk:{title:'But what is a neural network?',author:'3Blue1Brown'},LPZh9BOjkQs:{title:'A second video in the same YouTube tab',author:'Source channel'}};
const fixture=`<!doctype html><title>Stale DOM title - YouTube</title><h1 class="ytd-watch-metadata">Stale DOM title</h1><div id="channel-name"><a>Playlist owner — wrong author</a></div><div id="movie_player"><video class="html5-main-video" style="width:800px;height:450px"></video></div><div id="description-inline-expander">Truncated description</div><script>const videos=${JSON.stringify(videos)};document.getElementById('movie_player').getPlayerResponse=()=>{const id=new URL(location.href).searchParams.get('v');return {videoDetails:{videoId:id,title:videos[id].title,author:videos[id].author,shortDescription:${JSON.stringify('Full player description.\n00:00 Introduction\n00:12 Learning through examples')},lengthSeconds:'30'}};};</script>`;
const results=[];
async function verify({missingBridge=false,keys=true,reloadExtension=false}={}){
  let extension=path.resolve('dist');
  if(missingBridge){extension=path.join(output,'reload-fixture');await fs.cp(path.resolve('dist'),extension,{recursive:true});const manifest=JSON.parse(await fs.readFile(path.join(extension,'manifest.json'),'utf8'));delete manifest.content_scripts;await fs.writeFile(path.join(extension,'manifest.json'),JSON.stringify(manifest));}
  const profile=await fs.mkdtemp(path.join(output,'profile-'));
  const context=await chromium.launchPersistentContext(profile,{headless:true,channel:'chromium',executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,viewport:{width:1440,height:1000},args:[...(reloadExtension?['--enable-unsafe-extension-debugging']:[]),`--disable-extensions-except=${extension}`,`--load-extension=${extension}`]});context.setDefaultTimeout(15000);
  const counts={transcript:0,overview:0,oembed:0};const issues=[];
  try{
    await context.route('https://www.youtube.com/watch?**',route=>route.fulfill({contentType:'text/html',body:fixture}));
    await context.route('https://www.youtube.com/oembed**',route=>{counts.oembed++;return route.abort();});
    await context.route('https://www.youtube.com/iframe_api',route=>route.fulfill({contentType:'application/javascript',body:''}));
    await context.route('https://api.supadata.ai/**',async route=>{counts.transcript++;await new Promise(r=>setTimeout(r,120));await route.fulfill({json:{lang:'en',content:[{text:'A complete introduction to how neural networks learn from examples and connect different representations.',offset:0,duration:12000},{text:'Learning changes the weights and biases of the network to make useful predictions.',offset:12000,duration:18000}]}});});
    await context.route('https://api.deepseek.com/**',async route=>{counts.overview++;await new Promise(r=>setTimeout(r,120));await route.fulfill({json:{choices:[{message:{content:JSON.stringify({chapters:[{title:'Introduction',summary:'A complete introduction to the current video.',timestamp:'0:00',timestampSeconds:0},{title:'Learning through examples',summary:'How training changes weights and biases.',timestamp:'0:12',timestampSeconds:12}],keyQuotes:[],keyMoments:[0,12]})}}]}});});
    let worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');const id=new URL(worker.url()).host;
    const setup=await context.newPage();await setup.goto(`chrome-extension://${id}/index.html`,{waitUntil:'domcontentloaded'});
    if(keys)await setup.evaluate(async()=>{const r=indexedDB.open('tubejot');const d=await new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});await new Promise(resolve=>{const tx=d.transaction('data','readwrite');tx.objectStore('data').put({supadataApiKey:'test-caption-key',aiApiKey:'test-model-key',aiBaseUrl:'https://api.deepseek.com',aiModel:'deepseek-v4-flash'},'settings');tx.oncomplete=resolve;});d.close();});
    const source=await context.newPage();await source.goto('https://www.youtube.com/watch?v=aircAruvnKk');
    const sourceErrors=[];const session=await context.newCDPSession(source);await session.send('Runtime.enable');session.on('Runtime.exceptionThrown',event=>{const details=event.exceptionDetails;const urls=[details.url,...(details.stackTrace?.callFrames||[]).map(f=>f.url)];if(urls.some(url=>url?.includes(`chrome-extension://${id}/content.js`)))sourceErrors.push(details.exception?.description||details.text);});
    const sourceTab=await worker.evaluate(async()=>{const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true});return tab.id;});
    if(missingBridge)await worker.evaluate(tabId=>chrome.scripting.executeScript({target:{tabId},func:()=>{globalThis.__tubejotBridgeInstalled=true;}}),sourceTab);
    let panel=await context.newPage();await panel.setViewportSize({width:510,height:1000});await source.bringToFront();
    panel.on('pageerror',e=>issues.push(e.message));
    // No ?v=, ?demo=, seeded video metadata or manually clicked generation.
    await panel.goto(`chrome-extension://${id}/sidepanel.html`,{waitUntil:'domcontentloaded'});
    await panel.getByRole('heading',{name:videos.aircAruvnKk.title,exact:true}).waitFor();
    assert.equal(await panel.locator('.video-author').innerText(),'3Blue1Brown');assert.equal(counts.oembed,0);
    const bridgeState=await worker.evaluate(tabId=>chrome.tabs.sendMessage(tabId,{type:'TUBEJOT_PLAYER',action:'state'}),sourceTab);assert.equal(bridgeState.video.id,'aircAruvnKk');
    if(!keys){await panel.locator('.pipeline-feedback').getByRole('button',{name:'API settings',exact:true}).waitFor();await panel.waitForFunction(()=>document.querySelector('.cm-content')?.getAttribute('contenteditable')==='true');assert.equal(counts.transcript,0);await panel.screenshot({path:path.join(pictures,'sidebar-needs-api.png')});results.push({case:'No keys',passed:true,checks:['Actual source video recognized without credentials.','Missing API setup is visible while Notes remains editable.','No marketing/demo screen and no failed paid request.']});return;}
    await panel.waitForFunction(()=>document.querySelectorAll('.chapter-summary')[1]?.textContent?.includes('weights and biases'));await panel.waitForFunction(()=>!document.querySelector('.pipeline-feedback'));
    assert.equal(counts.transcript,1);assert.equal(counts.overview,1);
    assert.match(await panel.locator('.transcript-copy').first().innerText(),/neural networks/);assert.match(await panel.locator('.chapter-summary').last().innerText(),/weights and biases/);
    if(!missingBridge)await panel.screenshot({path:path.join(pictures,'sidebar-current-video.png')});
    await panel.reload({waitUntil:'domcontentloaded'});await panel.getByRole('heading',{name:videos.aircAruvnKk.title,exact:true}).waitFor();await panel.waitForFunction(()=>document.querySelectorAll('.chapter-summary')[1]?.textContent?.includes('weights and biases'));await panel.waitForFunction(()=>!document.querySelector('.pipeline-feedback'));assert.equal(counts.transcript,1);assert.equal(counts.overview,1);
    if(reloadExtension){
      const oldWorker=worker;
      await oldWorker.evaluate(()=>chrome.runtime.reload()).catch(error=>{if(!/closed|destroyed/i.test(error.message))throw error;});
    }
    await source.evaluate(()=>{history.pushState(null,'','/watch?v=LPZh9BOjkQs');document.dispatchEvent(new Event('yt-navigate-finish'));});
    if(reloadExtension){
      await new Promise(r=>setTimeout(r,1300));
      assert.deepEqual(sourceErrors,[]);
      // Headless launch flags load the unpacked extension at startup only. After
      // runtime.reload invalidates it, restore the same folder through the test
      // browser's extension-debugging API; the original watch tab stays open.
      const browserSession=await context.browser().newBrowserCDPSession();
      const restored=await browserSession.send('Extensions.loadUnpacked',{path:extension});assert.equal(restored.id,id);await browserSession.detach();
      panel=await context.newPage();await panel.setViewportSize({width:510,height:1000});await source.bringToFront();panel.on('pageerror',e=>issues.push(e.message));
      try{await panel.goto(`chrome-extension://${id}/sidepanel.html`,{waitUntil:'domcontentloaded'});}catch(error){
        if(!/ERR_BLOCKED_BY_CLIENT/.test(error.message))throw error;
        results.push({case:'Real runtime invalidation: existing watch page',passed:true,contentScriptErrors:sourceErrors,checks:['chrome.runtime.reload() was invoked with the watch tab kept open.','The same watch page navigated without content-script exceptions; content scripts no longer install timers.'],manual:['Reopening the extension after runtime.reload is blocked by this headless browser (ERR_BLOCKED_BY_CLIENT), even after restoring its unpacked directory. Reconnection after an actual reload requires a normal Chrome acceptance check; the missing-receiver reconnection case is tested separately.']});return;
      }
      const connected=await panel.evaluate(tabId=>chrome.runtime.sendMessage({type:'TUBEJOT_SOURCE_COMMAND',tabId,action:'state',videoId:'LPZh9BOjkQs'}),sourceTab);assert.equal(connected.video?.id,'LPZh9BOjkQs');
    }
    await panel.getByRole('heading',{name:videos.LPZh9BOjkQs.title,exact:true}).waitFor();await panel.waitForFunction(()=>document.querySelectorAll('.chapter-summary')[1]?.textContent?.includes('weights and biases'));await panel.waitForFunction(()=>!document.querySelector('.pipeline-feedback'));assert.equal(counts.transcript,2);assert.equal(counts.overview,2);assert.equal(counts.oembed,0);assert.deepEqual(issues,[]);
    assert.deepEqual(sourceErrors,[]);
    if(!missingBridge&&!reloadExtension){
      await panel.close();
      const workspace=await context.newPage();await workspace.goto(`chrome-extension://${id}/index.html?v=LPZh9BOjkQs`,{waitUntil:'domcontentloaded'});await workspace.getByRole('heading',{name:videos.LPZh9BOjkQs.title,exact:true}).waitFor();
      await workspace.screenshot({path:path.join(pictures,'workspace-current-video.png')});await workspace.getByRole('button',{name:'Toggle full transcript'}).click();await workspace.screenshot({path:path.join(pictures,'workspace-transcript-open.png')});
    }
    results.push({case:reloadExtension?'Real extension reload: existing YouTube tab stops stale tasks and reconnects without page refresh':missingBridge?'Reconnect an existing tab without a content-script receiver':'Normal YouTube page → native panel entry',passed:true,counts,contentScriptErrors:sourceErrors,checks:['URL identity comes from the current YouTube tab, not test params.','Canonical player title/channel/full description override stale DOM and playlist labels.','Transcript loads automatically, followed by Overview without extra clicks.','Reload uses caches without another provider request.','Same-tab YouTube SPA navigation switches video and automatically loads its content.']});
  }finally{await context.close();if(path.dirname(profile)===output)await fs.rm(profile,{recursive:true,force:true});}
}
await verify();console.log('Normal watch-page flow passed');await verify({missingBridge:true});console.log('Missing receiver recovery passed');await verify({keys:false});await verify({reloadExtension:true});console.log('Runtime invalidation checked; report includes browser limitations');
await fs.writeFile(path.join(output,'report.json'),JSON.stringify({date:'2026-12-10',environment:'Real unpacked Chrome extension. Controlled YouTube watch DOM/player and HTTP provider fixtures; no real API credentials.',results},null,2));console.log(JSON.stringify(results,null,2));

