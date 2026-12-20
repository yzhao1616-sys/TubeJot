import {chromium,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
const output=path.resolve('test-results/translation-error');await fs.mkdir(output,{recursive:true});
const extension=path.resolve('dist'),profile=await fs.mkdtemp(path.join(output,'profile-'));
const context=await chromium.launchPersistentContext(profile,{headless:true,channel:'chromium',executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,viewport:{width:1440,height:1000},args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`]});
let invalidResponses=0,translationRequests=0;const errors=[];
try{
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker'),id=new URL(worker.url()).host;
 await context.route('https://www.youtube.com/embed/**',route=>route.fulfill({contentType:'text/html',body:`<script>addEventListener('message',e=>{try{if(JSON.parse(e.data).event==='listening')parent.postMessage(JSON.stringify({event:'initialDelivery',info:{currentTime:0,duration:120,playerState:2}}),'*')}catch{}});</script>`}));
 await context.route('https://api.supadata.ai/**',route=>route.fulfill({json:{lang:'en',content:[{text:'A full paragraph explaining how language models learn from examples and represent meaningful concepts.',offset:0,duration:120000}]}}));
 await context.route('https://api.deepseek.com/**',route=>{
  const request=route.request().postDataJSON(),text=request.messages[1].content;
  let content;
  if(text.startsWith('{')){
   translationRequests++;
   if(!invalidResponses){invalidResponses++;content='{"segments":[{"id":"broken","text":"invalid "quote" inside string"}]}';}
   else content=JSON.stringify({segments:JSON.parse(text).segments.map(s=>({id:s.id,text:s.id.startsWith('chapter-')?'语言模型学习章节':'语言模型通过样本学习并形成有意义的概念表示。'}))});
  }else content=JSON.stringify({chapters:[{title:'Language models',summary:'Learning through examples.',timestamp:'0:00',timestampSeconds:0}],keyQuotes:[],keyMoments:[0]});
  return route.fulfill({json:{choices:[{finish_reason:'stop',message:{content}}]}});
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.goto(`chrome-extension://${id}/index.html`);
 await page.evaluate(async()=>{const r=indexedDB.open('tubejot'),d=await new Promise(resolve=>r.onsuccess=()=>resolve(r.result));await new Promise(resolve=>{const t=d.transaction('data','readwrite');t.objectStore('data').put({supadataApiKey:'fixture-only',aiApiKey:'fixture-only',aiBaseUrl:'https://api.deepseek.com',aiModel:'fixture'},'settings');t.objectStore('data').put({id:'aircAruvnKk',title:'Translation JSON regression',author:'Fixture',description:'',duration:120},'video:aircAruvnKk');t.oncomplete=resolve;});d.close();});
 await page.goto(`chrome-extension://${id}/index.html?v=aircAruvnKk&lang=bilingual`);
 await page.getByRole('button',{name:'Toggle full transcript'}).click();
 await expect(page.locator('.transcript-copy .translated-text')).toContainText('语言模型通过样本学习');
 await expect(page.locator('.chapter-title .translated-text')).toContainText('语言模型学习章节');
 assert.equal(invalidResponses,1);assert.equal(translationRequests,3);assert.deepEqual(errors,[]);
 const requestsAfterSuccess=translationRequests;
 await page.getByRole('button',{name:'Original',exact:true}).click();await page.getByRole('button',{name:'Bilingual',exact:true}).click();
 await expect(page.locator('.transcript-copy .translated-text')).toContainText('语言模型通过样本学习');assert.equal(translationRequests,requestsAfterSuccess);
 const manager=await context.newPage();await manager.goto('chrome://extensions');
 const info=await manager.evaluate(id=>new Promise((resolve,reject)=>chrome.developerPrivate.getExtensionInfo(id,info=>{if(chrome.runtime.lastError)reject(new Error(chrome.runtime.lastError.message));else resolve({version:info.version,runtimeErrors:info.runtimeErrors,manifestErrors:info.manifestErrors});})),id);
 assert.equal(info.version,JSON.parse(await fs.readFile('package.json','utf8')).version);assert.deepEqual(info.runtimeErrors,[]);assert.deepEqual(info.manifestErrors,[]);
 const report={version:info.version,scenario:'Production unpacked extension; first translation response has unescaped quotes, retry succeeds; no real API keys or paid requests.',translationRequests,invalidResponses,consoleErrors:errors,runtimeErrors:info.runtimeErrors,manifestErrors:info.manifestErrors,cacheReused:true,checks:['Malformed JSON retried before the upstream parser.','Transcript and chapter Chinese translations appear in the real extension UI.','Language toggle reuses successful translation cache.','Chrome extension manager reports no runtime or manifest errors.']};
 await fs.writeFile(path.join(output,'report.json'),JSON.stringify(report,null,2));await page.screenshot({path:path.join(output,'recovered.png')});console.log(JSON.stringify(report,null,2));
}finally{await context.close();if(path.dirname(profile)===output)await fs.rm(profile,{recursive:true,force:true});}
