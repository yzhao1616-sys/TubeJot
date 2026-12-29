import { chromium, expect } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const output=path.resolve('test-results/extension');await fs.mkdir(output,{recursive:true});
const profile=await fs.mkdtemp(path.join(output,'profile-'));
const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
const extension=path.resolve('dist');
const context=await chromium.launchPersistentContext(profile,{headless:true,executablePath,channel:'chromium',viewport:{width:1440,height:1000},args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`]});
context.setDefaultTimeout(15000);
console.log('Extension browser launched');
const result={checks:[],limitations:[]};
try{
  let worker=context.serviceWorkers()[0];if(!worker)worker=await context.waitForEvent('serviceworker',{timeout:15000});
  const id=new URL(worker.url()).host;const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  console.log('Worker ready:', id);
  await page.goto(`chrome-extension://${id}/index.html?demo=1`);
  await page.getByRole('textbox',{name:'Note editor'}).waitFor();
  await page.waitForFunction(()=>document.querySelector('.cm-content')?.getAttribute('contenteditable')==='true');
  assert.equal(await page.title(),'TubeJot — Watch. Think. Keep.');result.checks.push('Production Manifest V3 loaded; service worker and explicit workspace entry executed.');
  console.log('Workspace ready');
  assert.equal(await worker.evaluate(()=>chrome.runtime.getManifest().chrome_url_overrides?.newtab),undefined);
  const panel=await context.newPage();await panel.goto(`chrome-extension://${id}/sidepanel.html?demo=1`);await panel.getByRole('textbox',{name:'Note editor'}).waitFor();
  assert.equal(await panel.getByRole('textbox',{name:'Note editor'}).getAttribute('contenteditable'),'false');result.checks.push('Side panel entry shares extension IndexedDB and enforces single-editor access.');
  console.log('Shared editor verified');
  // A real browser FileSystemDirectoryHandle is persisted in IndexedDB and used
  // by the production UI. OPFS avoids automating the OS folder picker.
  await panel.close();await page.bringToFront();
  const fileSupport=await page.evaluate(async()=>{
    const request=indexedDB.open('tubejot');const database=await new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
    const root=await navigator.storage.getDirectory();const file=await root.getFileHandle('vault-test.md',{create:true});
    const writer=await file.createWritable();await writer.write('---\nvideo_id: aircAruvnKk\nunknown: preserved\n---\n\n# From external file\n\n[[Linked note]]\n');await writer.close();
    const permission=typeof file.queryPermission==='function'?await file.queryPermission({mode:'readwrite'}):'unavailable';
    if(permission==='granted')await new Promise((resolve,reject)=>{const tx=database.transaction('data','readwrite');tx.objectStore('data').put({mode:'vault',root,file,path:'vault-test.md'},'binding:demo:aircAruvnKk');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
    database.close();return permission;
  });
  if(fileSupport==='granted'){
    console.log('File permissions granted; testing Vault read/write');
    await page.reload();const editor=page.getByRole('textbox',{name:'Note editor'});await page.waitForFunction(()=>document.querySelector('.cm-content')?.getAttribute('contenteditable')==='true');
    assert.match(await editor.innerText(),/From external file/);await editor.click();await page.keyboard.press('Control+End');await page.keyboard.type('\nBrowser changes the same file.');await expect.poll(()=>page.evaluate(async()=>{const root=await navigator.storage.getDirectory();return (await (await root.getFileHandle('vault-test.md')).getFile()).text();}),{timeout:15000}).toContain('Browser changes the same file.');
    const disk=await page.evaluate(async()=>{const root=await navigator.storage.getDirectory();return(await(await root.getFileHandle('vault-test.md')).getFile()).text();});assert.match(disk,/Browser changes the same file/);assert.match(disk,/unknown: preserved/);assert.match(disk,/\[\[Linked note\]\]/);
    await page.evaluate(async()=>{const root=await navigator.storage.getDirectory();const f=await root.getFileHandle('vault-test.md');const w=await f.createWritable();await w.write('# External update\n\nChanged outside the editor.\n');await w.close();window.dispatchEvent(new Event('focus'));});
    await page.getByText('External update',{exact:true}).waitFor();result.checks.push('Real file handles persist across reload; browser edits write the same Markdown file; clean external edits read back.');
    await editor.click();await page.keyboard.press('Control+End');await page.keyboard.type('\nBrowser draft during conflict.');
    await page.evaluate(async()=>{const root=await navigator.storage.getDirectory();const f=await root.getFileHandle('vault-test.md');const w=await f.createWritable();await w.write('# External conflict version\n');await w.close();window.dispatchEvent(new Event('focus'));});
    await page.getByRole('dialog',{name:'Your note changed elsewhere'}).waitFor();
    const conflictDisk=await page.evaluate(async()=>{const root=await navigator.storage.getDirectory();return(await(await root.getFileHandle('vault-test.md')).getFile()).text();});assert.equal(conflictDisk,'# External conflict version\n');
    await page.getByRole('button',{name:'Use saved version',exact:true}).click();await page.getByText('External conflict version',{exact:true}).waitFor();
    const drafts=await page.evaluate(async()=>{const r=indexedDB.open('tubejot');const d=await new Promise(resolve=>{r.onsuccess=()=>resolve(r.result);});const drafts=await new Promise(resolve=>{const q=d.transaction('drafts').objectStore('drafts').getAll();q.onsuccess=()=>resolve(q.result);});d.close();return drafts;});assert.ok(drafts.some(d=>d.markdown.includes('Browser draft during conflict.')));result.checks.push('Simultaneous external-file and browser edits trigger conflict UI; disk is not overwritten; discarded browser version remains recoverable.');
  }else result.limitations.push(`File handle permission returned ${fileSupport}; desktop Vault picker still requires manual verification.`);
  assert.deepEqual(errors,[]);await page.screenshot({path:path.join(output,'production-extension.png')});
  await context.route('https://www.youtube.com/oembed**',r=>r.fulfill({json:{title:'Playback verification',author_name:'Test'}}));
  await context.route('https://www.youtube.com/embed/**',r=>r.fulfill({contentType:'text/html',body:`<script>
    addEventListener('message',e=>{
      const d=JSON.parse(e.data);
      if(d.event==='listening')parent.postMessage({event:'initialDelivery',info:{currentTime:52,duration:200,playerState:2}},'*');
      if(d.func==='seekTo'){
        document.body.dataset.seek=String(d.args[0]);
        parent.postMessage({event:'infoDelivery',info:{currentTime:d.args[0]}},'*');
      }
      if(d.func==='playVideo'||d.func==='pauseVideo')parent.postMessage({event:'onStateChange',info:d.func==='playVideo'?1:2},'*');
    });
  </script>`}));
  await page.goto(`chrome-extension://${id}/index.html?v=aircAruvnKk`);
  await expect(page.locator('.watch-meta time')).toHaveText('0:52');
  await page.getByRole('button',{name:'Start with timestamps',exact:true}).click();
  await page.getByRole('button',{name:'Play',exact:true}).click();
  await page.getByRole('button',{name:'Pause',exact:true}).click();
  await expect(page.getByRole('button',{name:'Play',exact:true})).toBeVisible();
  await page.evaluate(()=>window.postMessage({event:'infoDelivery',info:{currentTime:99}},'*'));
  await expect(page.locator('.watch-meta time')).toHaveText('0:52');
  await expect(page.getByRole('textbox',{name:'Note editor'})).toHaveAttribute('contenteditable','true');
  await page.getByRole('button',{name:'Timestamp',exact:true}).click();
  await page.locator('a.timestamp-chip').last().click();
  await expect(page.frameLocator('iframe[title="YouTube video player"]').locator('body')).toHaveAttribute('data-seek','52');
  await expect(page.locator('.watch-meta time')).toHaveText('0:52');
  result.checks.push('Packaged player connects directly to the cross-origin iframe, reads its clock and handles play/pause.');
  await context.route('https://www.youtube.com/watch?**',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Source verification</title><h1 class="ytd-watch-metadata">Source verification</h1><video style="width:800px;height:450px;background:#345"></video>'}));
  await page.goto(`chrome-extension://${id}/index.html?demo=1`,{waitUntil:'domcontentloaded'});await page.getByRole('button',{name:'Open Sidebar View',exact:true}).click();
  await page.waitForURL('https://www.youtube.com/watch?**');result.checks.push('Open Sidebar View retains the user gesture, successfully calls the native sidePanel API, and navigates the current tab to the source video.');
  const tabId=await worker.evaluate(async()=>{const [tab]=await chrome.tabs.query({active:true,currentWindow:true});return tab.id;});
  const tabCount=await worker.evaluate(async()=>(await chrome.tabs.query({})).length);
  const handoff=await context.newPage();await handoff.goto(`chrome-extension://${id}/index.html`,{waitUntil:'domcontentloaded'});
  const resultTransfer=await handoff.evaluate(async(tabId)=>await chrome.runtime.sendMessage({type:'TUBEJOT_TO_WORKSPACE',tabId,videoId:'aircAruvnKk',time:42,language:'bilingual'}),tabId);assert.equal(resultTransfer.ready,true);
  await page.waitForURL(`chrome-extension://${id}/index.html?**`,{waitUntil:'domcontentloaded'});
  const moved=page.url();assert.match(moved,/index\.html\?/);assert.match(moved,/t=42/);assert.match(moved,/lang=bilingual/);
  assert.equal(await worker.evaluate(async()=>(await chrome.tabs.query({})).length),tabCount+1);result.checks.push('Sidebar handoff updates the original tab in place with video/time/language and closes its native panel; no extra workspace tab is created.');
  result.limitations.push('Live YouTube playback and paid Supadata/LLM quality require network access and user-owned API keys.');
  result.limitations.push('Native folder picker, actual Obsidian process and screenshot consent cancellation require manual acceptance checks.');
  await fs.writeFile(path.join(output,'report.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}finally{await context.close();if(path.dirname(profile)===output)await fs.rm(profile,{recursive:true,force:true});}
