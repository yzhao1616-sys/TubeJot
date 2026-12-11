import {chromium,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
const output=path.resolve('test-results/sidebar-return');await fs.mkdir(output,{recursive:true});
const extension=path.resolve('dist'),profile=await fs.mkdtemp(path.join(output,'profile-'));
const context=await chromium.launchPersistentContext(profile,{headless:true,channel:'chromium',executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`]});
const checks=[],errors=[],id='aircAruvnKk',video={id,title:'Round-trip video',author:'Source author',description:'',duration:300};
try{
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker'),extensionId=new URL(worker.url()).host;
 // The native panel has no Playwright page. Test its document in an ordinary
 // extension tab; native sidePanel.open is checked by test-extension and desktop.
 await worker.evaluate(()=>{chrome.sidePanel.open=async()=>{};});
 let finishSource;const sourceGate=new Promise(resolve=>finishSource=resolve);
 await context.route('https://www.youtube.com/watch?**',async route=>{await sourceGate;await route.fulfill({contentType:'text/html',body:`<!doctype html><title>${video.title} - YouTube</title><h1 class="ytd-watch-metadata">${video.title}</h1><div id="channel-name"><a>${video.author}</a></div><video class="html5-main-video"></video><script>document.querySelector('video').currentTime=37;</script>`});});
 await context.route('https://www.youtube.com/embed/**',route=>route.fulfill({contentType:'text/html',body:`<script>addEventListener('message',e=>{try{const d=JSON.parse(e.data);if(d.event==='listening')parent.postMessage(JSON.stringify({event:'initialDelivery',info:{currentTime:37,duration:300,playerState:2}}),'*');}catch{}});</script>`}));
 const workspace=await context.newPage();workspace.on('pageerror',e=>errors.push(e.message));await workspace.goto(`chrome-extension://${extensionId}/index.html`);
 await workspace.evaluate(async video=>{const r=indexedDB.open('tubejot'),db=await new Promise(resolve=>r.onsuccess=()=>resolve(r.result));await new Promise(resolve=>{const tx=db.transaction(['data','notes'],'readwrite');tx.objectStore('data').put(video,`video:${video.id}`);tx.objectStore('notes').put({markdown:'## [0:00](https://www.youtube.com/watch?v='+video.id+') Start\n\nExisting notes.',revision:1,updatedAt:Date.now()},video.id);tx.oncomplete=resolve;});db.close();},video);
 await workspace.goto(`chrome-extension://${extensionId}/index.html?v=${id}&t=37&lang=bilingual`);
 const editor=workspace.getByRole('textbox',{name:'Note editor'});await expect(editor).toHaveAttribute('contenteditable','true');await editor.click();await workspace.keyboard.press('Control+End');await workspace.keyboard.insertText('\nEdited immediately before returning.');
 // Keep the source navigation uncommitted so the panel must use the handoff,
 // not a page refresh or a lucky video-loaded event.
 const navigation=workspace.waitForURL('https://www.youtube.com/watch?**',{waitUntil:'commit'}).catch(error=>({error:error.message}));
 await workspace.getByRole('button',{name:'Open Sidebar View',exact:true}).click({noWaitAfter:true});console.log('Return control clicked; loading panel while the source response is blocked.');
 const panel=await context.newPage();panel.on('pageerror',e=>errors.push(e.message));await workspace.bringToFront();await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
 try{await expect(panel.getByRole('heading',{name:video.title,exact:true})).toBeVisible({timeout:3000});}catch(error){console.log(JSON.stringify(await worker.evaluate(async()=>({tabs:(await chrome.tabs.query({})).map(t=>({id:t.id,url:t.url,pendingUrl:t.pendingUrl,active:t.active})),handoff:await chrome.storage.session.get('tubejot:handoff')})),null,2));throw error;}
 const note=panel.getByRole('textbox',{name:'Note editor'});await expect(note).toHaveAttribute('contenteditable','true',{timeout:3000});await expect(note).toContainText('Edited immediately before returning.');await expect(panel.getByRole('button',{name:'双语',exact:true})).toHaveAttribute('aria-pressed','true');await expect(panel.getByRole('heading',{name:'Open a YouTube video',exact:true})).toHaveCount(0);
 checks.push('Before YouTube navigation commits, the returned panel shows the right video, bilingual setting, latest notes and immediate editing access.');
 finishSource();await navigation;await workspace.waitForURL('https://www.youtube.com/watch?**',{waitUntil:'domcontentloaded'});
 await expect.poll(()=>panel.locator('.player-error').count(),{timeout:10000}).toBe(0);
 await note.click();await panel.keyboard.press('Control+End');await panel.keyboard.insertText('\nTyped in the returned sidebar.');
 await expect.poll(()=>panel.evaluate(async id=>{const r=indexedDB.open('tubejot'),db=await new Promise(resolve=>r.onsuccess=()=>resolve(r.result));return new Promise(resolve=>{const q=db.transaction('notes').objectStore('notes').get(id);q.onsuccess=()=>{db.close();resolve(q.result.markdown);};});},id)).toContain('Typed in the returned sidebar.');
 await panel.locator('.chapter-note-link').click();await expect.poll(()=>workspace.locator('video').evaluate(v=>v.currentTime)).toBe(0);
 checks.push('After the source loads, the existing panel reconnects, saves new typing and controls chapter seeking without refresh or reopening.');
 assert.deepEqual(errors,[]);const version=JSON.parse(await fs.readFile(path.join(extension,'manifest.json'),'utf8')).version;
 await fs.writeFile(path.join(output,'report.json'),JSON.stringify({version,checks,errors,harness:'sidePanel.open stubbed to avoid a second renderer; native API and desktop verified separately'},null,2));console.log(JSON.stringify({version,checks,errors},null,2));
}finally{await context.close();if(path.dirname(profile)===output)await fs.rm(profile,{recursive:true,force:true});}
