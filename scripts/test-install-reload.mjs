import {chromium} from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const output=path.resolve('test-results/install-reload');await fs.mkdir(output,{recursive:true});
const extension=path.resolve('dist'),profile=await fs.mkdtemp(path.join(output,'profile-'));
const context=await chromium.launchPersistentContext(profile,{headless:true,channel:'chromium',executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`]});context.setDefaultTimeout(15000);
const version=JSON.parse(await fs.readFile(path.join(extension,'manifest.json'),'utf8')).version;
const report={version,checks:[],limitations:[]};
try{
  await context.route('https://www.youtube.com/watch?**',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Runtime lifecycle test - YouTube</title><h1 class="ytd-watch-metadata">Runtime lifecycle test</h1><video class="html5-main-video"></video>'}));
  let worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');const id=new URL(worker.url()).host;
  const manager=await context.newPage();await manager.goto('chrome://extensions/');
  const read=()=>manager.evaluate(id=>new Promise((resolve,reject)=>chrome.developerPrivate.getExtensionInfo(id,info=>{if(chrome.runtime.lastError)reject(new Error(chrome.runtime.lastError.message));else resolve({version:info.version,state:info.state,runtimeErrors:info.runtimeErrors,manifestErrors:info.manifestErrors});})),id);
  const installed=await read();assert.equal(installed.version,version);assert.deepEqual(installed.manifestErrors,[]);assert.deepEqual(installed.runtimeErrors,[]);
  report.checks.push('Fresh import: Chrome extension manager reports no manifest or runtime errors.');
  const source=await context.newPage();await source.goto('https://www.youtube.com/watch?v=aircAruvnKk');await source.bringToFront();
  let panel=await context.newPage();await source.bringToFront();await panel.goto(`chrome-extension://${id}/sidepanel.html`);await panel.getByRole('heading',{name:'Runtime lifecycle test',exact:true}).waitFor();
  await panel.waitForFunction(()=>document.querySelector('.cm-content')?.getAttribute('contenteditable')==='true');
  const before=await read();assert.deepEqual(before.runtimeErrors,[]);
  // Reload through Chrome's extension manager, as the user's Reload button
  // does, rather than runtime.reload() from a worker that is being destroyed.
  await manager.evaluate(id=>new Promise((resolve,reject)=>chrome.developerPrivate.reload(id,{},()=>{if(chrome.runtime.lastError)reject(new Error(chrome.runtime.lastError.message));else resolve();})),id);
  await source.evaluate(()=>{history.pushState(null,'','/watch?v=LPZh9BOjkQs');document.dispatchEvent(new Event('yt-navigate-finish'));});
  await source.waitForTimeout(1500);
  const after=await read();assert.deepEqual(after.manifestErrors,[]);assert.deepEqual(after.runtimeErrors,[]);
  report.checks.push('Chrome manager Reload with the watch tab kept open, followed by SPA navigation: no registered runtime errors.');
  await source.bringToFront();panel=await context.newPage();await source.bringToFront();
  try{
    await panel.goto(`chrome-extension://${id}/sidepanel.html`);await panel.getByRole('heading',{name:'Runtime lifecycle test',exact:true}).waitFor();
    const recovered=await read();assert.deepEqual(recovered.runtimeErrors,[]);
    report.checks.push('After manager Reload, the panel reopens and reconnects the same existing watch tab.');
  }catch(error){if(!/ERR_BLOCKED_BY_CLIENT/.test(error.message))throw error;report.limitations.push('Reopening the extension after Reload is blocked by this headless browser (ERR_BLOCKED_BY_CLIENT); real Chrome reconnection must be checked separately.');}
  await fs.writeFile(path.join(output,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}finally{await context.close();if(path.dirname(profile)===output)await fs.rm(profile,{recursive:true,force:true});}
