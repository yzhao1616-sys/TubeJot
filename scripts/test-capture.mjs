import { chromium } from '@playwright/test';
import { build } from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const output=path.resolve('test-results/capture');await fs.mkdir(output,{recursive:true});
const fixture=path.join(output,'extension-fixture');await fs.cp(path.resolve('dist'),fixture,{recursive:true});
const manifest=JSON.parse(await fs.readFile(path.join(fixture,'manifest.json'),'utf8'));
// Test-only pregrant for Chrome's screenshot permission. Production still asks
// on the user's screenshot gesture; consent cancellation is recorded separately.
manifest.host_permissions.push('<all_urls>');await fs.writeFile(path.join(fixture,'manifest.json'),JSON.stringify(manifest));
await fs.writeFile(path.join(fixture,'capture-harness.html'),'<!doctype html><title>Capture test harness</title><script type="module" src="capture-harness.js"></script>');
await build({stdin:{contents:"import {capture} from './src/services/screenshot.ts'; globalThis.runCapture=async (...args)=>{const asset=await capture(args[0],()=>args[1],...args.slice(2));return {name:asset.name,time:asset.time,bytes:Array.from(new Uint8Array(await asset.blob.arrayBuffer()))};};",resolveDir:path.resolve('.')},outfile:path.join(fixture,'capture-harness.js'),bundle:true,format:'esm',target:'chrome120'});
const profile=await fs.mkdtemp(path.join(output,'profile-'));
const context=await chromium.launchPersistentContext(profile,{headless:true,channel:'chromium',executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,viewport:{width:1440,height:1000},args:[`--disable-extensions-except=${fixture}`,`--load-extension=${fixture}`]});
context.setDefaultTimeout(15000);
const result={environment:'Real Chromium MV3 extension + production capture code. Synthetic player surfaces; screenshot permission pregranted in test fixture only.',checks:[],manual:['Native permission UI cancellation','Live YouTube video frame and actual device scaling','Actual native side-panel presentation']};
try{
  const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');const id=new URL(worker.url()).host;const page=await context.newPage();
  await context.route('https://www.youtube.com/embed/**',route=>route.fulfill({contentType:'text/html',body:`<!doctype html><body style="margin:0;height:100vh;display:grid;place-items:center;background:#3498af;color:white;font:32px sans-serif">Capture test frame<script>addEventListener('message',e=>{let d;try{d=JSON.parse(e.data)}catch{return}if(d.event==='listening')parent.postMessage(JSON.stringify({event:'initialDelivery',info:{currentTime:5,duration:100,playerState:2}}),'*');});</script>`}));
  await page.goto(`chrome-extension://${id}/index.html`,{waitUntil:'domcontentloaded'});
  await page.evaluate(async()=>{const r=indexedDB.open('tubejot');const d=await new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});await new Promise(resolve=>{const tx=d.transaction('data','readwrite');tx.objectStore('data').put({id:'aircAruvnKk',title:'Capture verification',author:'Test fixture',description:'Synthetic test content',duration:100},'video:aircAruvnKk');tx.oncomplete=resolve;});d.close();});
  await page.goto(`chrome-extension://${id}/index.html?v=aircAruvnKk`,{waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'Start with timestamps',exact:true}).click();
  await page.getByRole('textbox',{name:'Note editor'}).waitFor();await page.waitForFunction(()=>document.querySelector('.cm-content')?.getAttribute('contenteditable')==='true');
  await page.frameLocator('iframe[title="YouTube video player"]').getByText('Capture test frame').waitFor();
  const rules=await worker.evaluate(()=>chrome.declarativeNetRequest.getSessionRules());assert.ok(rules.some(rule=>rule.action.requestHeaders?.some(h=>h.header==='referer'&&h.value===`https://${id}/`)));result.checks.push('YouTube identity header session rule installed and scoped to the workspace tab embed request.');
  const rect=await page.locator('iframe[title="YouTube video player"]').boundingBox();
  await page.getByRole('button',{name:'Screenshot',exact:true}).click();await page.getByText('Screenshot inserted',{exact:true}).waitFor();
  const shot=page.locator('.cm-content .note-image img').last();
  await shot.evaluate(img=>img.decode());
  const gap=await shot.evaluate(img=>{
    const stamp=img.closest('.cm-line').nextElementSibling.querySelector('a.timestamp-chip');
    return stamp?.getBoundingClientRect().top-img.getBoundingClientRect().bottom;
  });
  assert.ok(gap>=2&&gap<=8,'Expected a timestamp beside the screenshot bottom, got '+gap+'px');
  result.checks.push('Newly captured screenshot and linked timestamp have a '+gap+'px gap.');
  const bytes=await page.evaluate(async()=>{const r=indexedDB.open('tubejot');const d=await new Promise(resolve=>{r.onsuccess=()=>resolve(r.result);});const assets=await new Promise(resolve=>{const q=d.transaction('assets').objectStore('assets').getAll();q.onsuccess=()=>resolve(q.result);});d.close();return Array.from(new Uint8Array(await assets[0].blob.arrayBuffer()));});
  const png=Buffer.from(bytes);assert.equal(png.readUInt32BE(16),Math.round(rect.width));assert.equal(png.readUInt32BE(20),Math.round(rect.height));await fs.writeFile(path.join(output,'newtab-cropped.png'),png);result.checks.push('New Tab: production Screenshot button captured, cropped, stored a real PNG, and inserted Markdown + timestamp. Pixel dimensions match the player.');
  console.log('New-tab capture passed');
  await page.evaluate(()=>{
    window.showDirectoryPicker=async()=> (await navigator.storage.getDirectory()).getDirectoryHandle('test-vault',{create:true});
  });
  const button=name=>page.getByRole('button',{name,exact:true});
  await button('Settings').click();
  await button('Note storage settings').click();
  await button('Sync to Obsidian').click();
  await page.getByText('Vault connected. You are editing the Markdown file directly.').waitFor();
  await button('Close dialog').click();
  const name=await page.evaluate(async()=>{
    const root=await (await navigator.storage.getDirectory()).getDirectoryHandle('test-vault');
    for await(const [key,entry] of root.entries()){
      if(!key.endsWith('.md'))continue;
      const text=await (await entry.getFile()).text();
      if(text.includes('Synthetic test content')||!text.includes('[0:05]('))throw Error('Invalid Vault export: '+text);
      const name=text.match(/tubejot-assets\/([\w.-]+\.png)/)[1];
      const dir=await root.getDirectoryHandle('tubejot-assets');
      await dir.removeEntry(name);
      return name;
    }
    throw Error('Missing test file');
  });
  await button('Save to Vault').click();
  await page.getByText('Saved to your Vault',{exact:true}).waitFor();
  const repaired=await page.evaluate(async name=>{
    const root=await (await navigator.storage.getDirectory()).getDirectoryHandle('test-vault');
    const dir=await root.getDirectoryHandle('tubejot-assets');
    const file=await (await dir.getFileHandle(name)).getFile();
    return Array.from(new Uint8Array(await file.arrayBuffer()));
  },name);
  assert.ok(Buffer.from(repaired).equals(png));
  result.checks.push('Missing Vault screenshot restored byte-for-byte from the local copy.');

  await page.locator('iframe[title="YouTube video player"]').evaluate(el=>el.style.transform='translateY(-2000px)');await page.getByRole('button',{name:'Screenshot',exact:true}).click();await page.getByText('Bring the entire video player into view before taking a screenshot.',{exact:true}).waitFor();result.checks.push('Invisible player: explicit error; no screenshot is inserted.');await page.locator('iframe[title="YouTube video player"]').evaluate(el=>el.style.transform='');
  const harness=await context.newPage();await harness.goto(`chrome-extension://${id}/capture-harness.html`);
  await context.route('https://www.youtube.com/watch?v=aircAruvnKk',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Source fixture</title><style>body{margin:0;background:#eee}video{display:block;margin:80px 0 0 110px;width:800px;height:450px;background:#3498af}</style><h1 class="ytd-watch-metadata">Source fixture</h1><video></video>'}));
  const source=await context.newPage();await source.goto('https://www.youtube.com/watch?v=aircAruvnKk');
  const sourceTab=await worker.evaluate(async()=>{const tabs=await chrome.tabs.query({active:true,currentWindow:true});return tabs[0].id;});
  await new Promise(r=>setTimeout(r,1100));const sidebarImage=await harness.evaluate(async(tabId)=>await globalThis.runCapture('aircAruvnKk',5,true,null,tabId),sourceTab);
  const sidebarPNG=Buffer.from(sidebarImage.bytes);assert.equal(sidebarPNG.readUInt32BE(16),800);assert.equal(sidebarPNG.readUInt32BE(20),450);await fs.writeFile(path.join(output,'sidebar-cropped.png'),sidebarPNG);result.checks.push('Sidebar adapter: production capture code read the source player geometry and cropped an 800×450 PNG from the active source tab.');
  await page.bringToFront();await assert.rejects(harness.evaluate(async(tabId)=>await globalThis.runCapture('aircAruvnKk',5,true,null,tabId),sourceTab),/Return to the connected video tab/);result.checks.push('Wrong active source tab: capture rejected with a return-to-source message.');
  // Race an actual capture with tab activation by delaying only the API return.
  await worker.evaluate(()=>{const original=chrome.tabs.captureVisibleTab;chrome.tabs.captureVisibleTab=async(...args)=>{const png=await original(...args);await new Promise(r=>setTimeout(r,700));return png;};});
  await new Promise(r=>setTimeout(r,1100));await source.bringToFront();const pending=harness.evaluate(async(tabId)=>await globalThis.runCapture('aircAruvnKk',5,true,null,tabId),sourceTab).then(()=>null,e=>e);await new Promise(r=>setTimeout(r,200));await page.bringToFront();const switched=await pending;assert.match(switched?.message||'',/tab changed during capture/);result.checks.push('Mid-capture tab switch: active tab rechecked after the real API capture; image discarded.');
  await fs.writeFile(path.join(output,'report.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}finally{await context.close();if(path.dirname(profile)===output)await fs.rm(profile,{recursive:true,force:true});}
