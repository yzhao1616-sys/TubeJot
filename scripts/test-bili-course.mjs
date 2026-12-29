import {chromium} from '@playwright/test';
import path from 'node:path';
import assert from 'node:assert/strict';
const ext=path.resolve('dist');
const c=await chromium.launchPersistentContext('',{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--disable-extensions-except='+ext,'--load-extension='+ext]});
try{
 const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');
 const page=await c.newPage(),panel=await c.newPage();
 const calls=[];
 panel.on('request',r=>{
   const u=new URL(r.url());
   if(u.hostname==='api.bilibili.com')calls.push([u.pathname,u.searchParams.get('cid')||u.searchParams.get('oid')]);
 });
 panel.on('pageerror',e=>console.log(e.message));
 for(const [p,cid] of [[41,1316621580],[1,1316618098],[2,1316618520],[41,1316621580]]){
   calls.length=0;
   await page.bringToFront();
   await page.goto('https://www.bilibili.com/video/BV1Cw411q7wm/?p='+p,{waitUntil:'domcontentloaded',timeout:30000});
   await page.waitForTimeout(2400);
   if(panel.url()==='about:blank')await panel.goto(new URL('/sidepanel.html',worker.url()).href);
   await panel.waitForLoadState('domcontentloaded');
   for(let i=0;i<150&&!calls.some(([,id])=>id===String(cid));i++)await panel.waitForTimeout(100);
   await panel.locator('.workspace-tabs button').last().evaluate(e=>e.click(),undefined,{timeout:5000}).catch(()=>{});
   await panel.waitForFunction(()=>/当前分 P|登录 B 站|\d+:\d\d/.test(document.querySelector('.transcript-panel')?.innerText||''),undefined,{timeout:20000});
   const body=await panel.locator('body').innerText();
   console.log(p,(await page.title()).slice(0,25),calls,body.slice(-150));
   assert(!/惠普|破音/.test(body));
   assert(calls.some(([,id])=>id===String(cid))&&calls.every(([,id])=>!id||id===String(cid)));
 }
}finally{await c.close()}


