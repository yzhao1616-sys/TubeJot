import { test, expect } from '@playwright/test';
test('two real browser views share network caches and do not refetch captions on language changes',async({page,context})=>{
  let captions=0,overviews=0,translations=0;
  await context.route('https://api.supadata.ai/**',async route=>{captions++;await new Promise(r=>setTimeout(r,150));await route.fulfill({json:{lang:'en',content:[{text:'A full paragraph about learning through examples and adjusting the weights of a neural network.',offset:0,duration:30000}]}});});
  await context.route('https://api.deepseek.com/**',async route=>{
    const body=route.request().postDataJSON();const user=body.messages[1].content;
    if(user.startsWith('{')){translations++;const data=JSON.parse(user);await route.fulfill({json:{choices:[{message:{content:JSON.stringify({segments:data.segments.map((s:{id:string})=>({id:s.id,text:'通过样本学习，并调整神经网络的权重。'}))})}}]}});}
    else{overviews++;await new Promise(r=>setTimeout(r,100));await route.fulfill({json:{choices:[{message:{content:JSON.stringify({chapters:[{title:'Learning',summary:'Learn through examples.',timestamp:'0:00',timestampSeconds:0}],keyQuotes:[],keyMoments:[0]})}}]}});}
  });
  await context.route('https://www.youtube.com/iframe_api',route=>route.fulfill({body:'',contentType:'application/javascript'}));
  await page.goto('/');await page.evaluate(async()=>{
    const r=indexedDB.open('tubejot');const d=await new Promise<IDBDatabase>((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    await new Promise<void>(resolve=>{const tx=d.transaction('data','readwrite');tx.objectStore('data').put({supadataApiKey:'test-caption-key',aiApiKey:'test-model-key',aiBaseUrl:'https://api.deepseek.com/v1',aiModel:'test-model'},'settings');tx.objectStore('data').put({id:'aircAruvnKk',title:'Cache verification',author:'Test author',description:'',duration:30},'video:aircAruvnKk');tx.oncomplete=()=>resolve();});d.close();
  });
  const second=await context.newPage();await Promise.all([page.goto('/?v=aircAruvnKk'),second.goto('/sidepanel.html?v=aircAruvnKk')]);
  await expect(page.locator('.chapter-item')).toHaveCount(1);await expect(second.locator('.chapter-item')).toHaveCount(1);expect(captions).toBe(1);expect(overviews).toBe(1);
  await Promise.all([page.getByRole('button',{name:'Bilingual',exact:true}).click(),second.getByRole('button',{name:'中文',exact:true}).click()]);
  await expect(page.locator('.transcript-copy .translated-text')).toContainText('通过样本');await expect(second.locator('.transcript-copy .translated-text')).toContainText('通过样本');expect(captions).toBe(1);expect(overviews).toBe(1);expect(translations).toBe(2);
});
