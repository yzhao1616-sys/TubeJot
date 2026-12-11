import {chromium} from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
const output=path.resolve('test-results/youtube-live');await fs.mkdir(output,{recursive:true});const profile=await fs.mkdtemp(path.join(output,'profile-'));
const extension=path.resolve('dist');const context=await chromium.launchPersistentContext(profile,{headless:true,channel:'chromium',executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`]});
let report={network:'unverified',videoIdentified:false,details:'',apiCalls:'Not attempted: no user API credentials.'};
try{
  const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker',{timeout:15000});const source=await context.newPage();
  await source.goto('https://www.youtube.com/watch?v=aircAruvnKk',{waitUntil:'domcontentloaded',timeout:20000});
  await source.waitForFunction(()=>!!document.getElementById('movie_player')?.getPlayerResponse?.()?.videoDetails?.videoId,{},{timeout:15000});
  const result=await worker.evaluate(async()=>{const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true});return {tabId:tab.id};});
  const diagnostic=await context.newPage();await diagnostic.goto(`chrome-extension://${new URL(worker.url()).host}/index.html`,{waitUntil:'domcontentloaded'});await source.bringToFront();
  const identified=await diagnostic.evaluate(()=>chrome.runtime.sendMessage({type:'TUBEJOT_ACTIVE_SOURCE'}));
  report={...report,network:'reachable',videoIdentified:identified?.video?.id==='aircAruvnKk'&&!!identified.video.author,details:JSON.stringify({title:identified?.video?.title,author:identified?.video?.author,duration:identified?.video?.duration,descriptionCharacters:identified?.video?.description?.length,nativeChapters:identified?.video?.nativeChapters?.length})};
  const panel=await context.newPage();await panel.setViewportSize({width:510,height:1000});await source.bringToFront();await panel.goto(`chrome-extension://${new URL(worker.url()).host}/sidepanel.html`,{waitUntil:'domcontentloaded'});
  await panel.getByRole('heading',{name:identified.video.title,exact:true}).waitFor({timeout:10000});await panel.locator('.pipeline-feedback.needs-attention').waitFor({timeout:10000});await panel.screenshot({path:path.resolve('docs/screenshots/revision-2026-12-10/live-youtube-sidebar.png')});
}catch(error){report.details=error.message;}
finally{await fs.writeFile(path.join(output,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));await context.close();if(path.dirname(profile)===output)await fs.rm(profile,{recursive:true,force:true});}
