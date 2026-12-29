import {chromium} from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const output=path.resolve('test-results/newtab');await fs.mkdir(output,{recursive:true});
const extension=path.resolve('dist'),profile=await fs.mkdtemp(path.join(output,'profile-'));
const context=await chromium.launchPersistentContext(profile,{headless:true,channel:'chromium',executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,viewport:{width:1440,height:1000},args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`]});
context.setDefaultTimeout(15000);
const results=[],errors=[],fullscreenWarnings=[];
const title='Ordinary Chrome tabs stay ordinary';
const fixture=`<!doctype html><title>${title} - YouTube</title><h1 class="ytd-watch-metadata">${title}</h1><div id="channel-name"><a>Source channel</a></div><video class="html5-main-video"></video>`;
try{
  await context.route('https://www.youtube.com/watch?**',route=>route.fulfill({contentType:'text/html',body:fixture}));
  await context.route('https://www.youtube.com/iframe_api',route=>route.fulfill({contentType:'application/javascript',body:''}));
  const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');const id=new URL(worker.url()).host;
  assert.equal(await worker.evaluate(()=>chrome.runtime.getManifest().chrome_url_overrides?.newtab),undefined);
  async function ordinaryTab(){
    const created=context.waitForEvent('page');await worker.evaluate(()=>chrome.tabs.create({url:'chrome://newtab/',active:true}));const page=await created;
    await page.waitForLoadState('domcontentloaded');
    assert.match(page.url(),/^chrome:\/\/(?:newtab|new-tab-page)\/?$/);
    assert.equal(await page.locator('.app,.welcome,#root').count(),0);
    assert.match(await page.evaluate(()=>location.href),/^chrome:\/\/(?:newtab|new-tab-page)\/?$/);
    return page;
  }
  await ordinaryTab();results.push('With no sidebar, chrome://newtab/ stays the native Chrome new tab and renders no TubeJot workspace.');
  const source=await context.newPage();await source.goto('https://www.youtube.com/watch?v=aircAruvnKk');
  source.on('console',message=>{if(message.type()==='warning'&&/Allow attribute will take precedence/i.test(message.text()))fullscreenWarnings.push(message.text());});
  const sourceTab=await worker.evaluate(async()=>(await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0].id);
  const panel=await context.newPage();await source.bringToFront();await panel.goto(`chrome-extension://${id}/sidepanel.html`);panel.on('pageerror',e=>errors.push(e.message));
  await panel.getByRole('heading',{name:title,exact:true}).waitFor();await panel.waitForFunction(()=>document.querySelector('.cm-content')?.getAttribute('contenteditable')==='true');
  const positioned=await panel.evaluate(tabId=>chrome.runtime.sendMessage({tabId,type:'TUBEJOT_SOURCE_COMMAND',action:'seek',time:137.25,videoId:'aircAruvnKk'}),sourceTab);assert.equal(positioned.time,137.25);
  await panel.getByRole('button',{name:'双语',exact:true}).click();
  await panel.getByRole('button',{name:'Start with timestamps',exact:true}).click();
  const editor=panel.getByRole('textbox',{name:'Note editor'});await editor.click();await panel.keyboard.press('Control+End');await panel.keyboard.insertText('\nKeep this note in the sidebar.');
  await panel.getByRole('button',{name:'Settings',exact:true}).click();
  await panel.getByRole('dialog',{name:'Settings',exact:true}).waitFor();
  await ordinaryTab();
  assert.equal(await panel.locator('.cm-content').getAttribute('contenteditable'),'true');
  assert.equal(await panel.getByRole('dialog',{name:'Settings',exact:true}).count(),1);
  assert.equal((await worker.evaluate(id=>chrome.tabs.get(id),sourceTab)).url,'https://www.youtube.com/watch?v=aircAruvnKk');
  assert.match(await editor.innerText(),/Keep this note in the sidebar/);
  results.push('With a real sidebar entry loaded, a normal new tab does not navigate the source, close Settings or transfer note ownership.');
  await ordinaryTab();
  assert.equal(await panel.locator('.cm-content').getAttribute('contenteditable'),'true');
  results.push('Repeated ordinary new tabs remain native and do not steal editing.');
  // Only the extension's explicit view-switch control enters its workspace.
  await panel.getByRole('dialog',{name:'Settings',exact:true}).getByRole('button',{name:'Close dialog',exact:true}).click();
  await source.bringToFront();
  const tabCount=await worker.evaluate(async()=>(await chrome.tabs.query({})).length);
  await panel.getByRole('button',{name:'Watch in new tab',exact:true}).click();
  await source.waitForURL(`chrome-extension://${id}/index.html?**`);
  const params=new URL(source.url()).searchParams;
  assert.equal(params.get('v'),'aircAruvnKk');assert.equal(Math.floor(Number(params.get('t'))),137);assert.equal(params.get('lang'),'bilingual');
  await source.getByRole('heading',{name:title,exact:true}).waitFor();await source.waitForFunction(()=>document.querySelector('.cm-content')?.getAttribute('contenteditable')==='true');
  assert.match(await source.getByRole('textbox',{name:'Note editor'}).innerText(),/Keep this note in the sidebar/);
  assert.equal(await worker.evaluate(async()=>(await chrome.tabs.query({})).length),tabCount);
  results.push('Explicit Watch in new tab still switches the original video tab to the workspace with the same video, time, language and saved note, without creating extra tabs.');
  await ordinaryTab();results.push('After an explicit workspace switch, Chrome new tabs still remain native.');
  assert.deepEqual(errors,[]);
  assert.deepEqual(fullscreenWarnings,[]);
  const version=JSON.parse(await fs.readFile(path.join(extension,'manifest.json'),'utf8')).version;
  await fs.writeFile(path.join(output,'report.json'),JSON.stringify({version,environment:'Production unpacked extension; native chrome://newtab/ and real sidepanel.html entry; controlled YouTube page, no paid API requests.',results,fullscreenWarnings,limitations:['The browser toolbar + button is represented by chrome.tabs.create({url:"chrome://newtab/"}); native panel visual behavior is a separate desktop check.']},null,2));
  console.log(JSON.stringify(results,null,2));
}finally{await context.close();if(path.dirname(profile)===output)await fs.rm(profile,{recursive:true,force:true});}
