import {test,expect} from '@playwright/test';

test('manual study notes preserve prose and render flow, branches and loops locally',async({page})=>{
  const charts=['TD\nA[清洗] --> B[训练]','LR\nA[局限] --- B[幻觉]\nA --- C[计数]','TD\nA[生成] --> B[评价]\nB --> C[更新]\nC --> A'];
  const text='## 模型\n\n### 训练 [00:00:00]\n\n'+charts.map(c=>'```mermaid\nflowchart '+c+'\n```').join('\n\n');
  let calls=0;
  await page.route('https://api.deepseek.com/**',route=>{
    const [system,input]=route.request().postDataJSON().messages;
    expect(system.content).toContain('无箭头分叉图');
    expect(input.content).toContain('## Transcript');
    calls++;
    return route.fulfill({json:{choices:[{message:{content:text},finish_reason:'stop'}]}});
  });
  await page.goto('/');
  await page.evaluate(async()=>{
    const r=indexedDB.open('tubejot');
    const db=await new Promise<IDBDatabase>(ok=>r.onsuccess=()=>ok(r.result));
    const tx=db.transaction(['data','notes'],'readwrite');
    tx.objectStore('data').put({aiApiKey:'mock',aiBaseUrl:'https://api.deepseek.com'},'settings');
    tx.objectStore('notes').put({markdown:'我的笔记',revision:1,updatedAt:Date.now()},'demo:aircAruvnKk');
    await new Promise<void>(ok=>tx.oncomplete=()=>ok());
    db.close();
  });
  await page.setViewportSize({width:420,height:900});
  await page.goto('/sidepanel.html?demo=1');
  const editor=page.getByRole('textbox',{name:'Note editor'});
  await expect(editor).toContainText('我的笔记');
  await page.getByRole('button',{name:'More options'}).click();
  await page.getByRole('button',{name:'Generate AI Notes'}).click();
  await page.getByRole('dialog').getByText('中文').click();
  await expect(page.getByRole('dialog',{name:'AI Original'})).toBeVisible();
  await expect(editor).not.toContainText('训练');
  await click(page,'Replace notes');await click(page,'Replace');
  const images=editor.locator('img[alt="Knowledge diagram"]');
  await expect(images).toHaveCount(3);
  await expect.poll(()=>images.evaluateAll(list=>list.every(i=>(i as HTMLImageElement).naturalWidth>0))).toBe(true);
  expect(calls).toBe(1);
  await images.first().dblclick();
  await expect(page.locator('.screenshot-preview')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(editor).not.toContainText('我的笔记');
  await expect.poll(()=>page.evaluate(async()=>{
    const r=indexedDB.open('tubejot');
    const db=await new Promise<IDBDatabase>(ok=>r.onsuccess=()=>ok(r.result));
    const q=db.transaction('notes').objectStore('notes').get('demo:aircAruvnKk');
    return new Promise<string>(ok=>q.onsuccess=()=>{db.close();ok(q.result.markdown)});
  })).toContain('A --- C');
  await page.reload();
  await expect(images).toHaveCount(3);
  await click(page,'More options');await click(page,'Restore previous notes');await click(page,'Restore');
  await expect(editor).toContainText('我的笔记');
  await expect(images).toHaveCount(0);
});

import type {Page} from '@playwright/test';
async function openVideo(page:Page,existing?:string,hold?:Promise<void>){
  const id='aircAruvnKk';
  let calls=0;
  await page.route('https://api.supadata.ai/**',r=>r.fulfill({json:{lang:'en',content:[
    {text:'A short lecture about',offset:0,duration:4000},
    {text:'network inputs and',offset:4000,duration:4000},
    {text:'outputs of the model.',offset:8000,duration:22000}
  ]}}));
  await page.route('https://api.deepseek.com/**',async r=>{
    const study=r.request().postDataJSON().messages[0].content.includes('无箭头分叉图');
    const content=study?'## My lesson '+(++calls)+'\n\n### 神经网络 I/O [00:00:00]\n\n- 输入 [00:00:04]\n- 输出 [00:00:08]':JSON.stringify({chapters:[{title:'My chapter',summary:'Summary',timestamp:'0:00',timestampSeconds:0}],keyQuotes:[],keyMoments:[0]});
    if(study)await (hold??new Promise(ok=>setTimeout(ok,800)));
    await r.fulfill({json:{choices:[{message:{content},finish_reason:'stop'}]}});
  });
  await page.goto('/');
  await page.evaluate(async({id,existing})=>{
    const r=indexedDB.open('tubejot');
    const database=await new Promise<IDBDatabase>(ok=>r.onsuccess=()=>ok(r.result));
    const tx=database.transaction(['data','notes'],'readwrite');
    tx.objectStore('data').put({aiApiKey:'mock',supadataApiKey:'mock'},'settings');
    tx.objectStore('data').put({id,title:'Course',author:'Teacher',duration:30,description:'',nativeChapters:[{title:'My chapter',timestamp:'0:00',timestampSeconds:0}]},'video:'+id);
    if(existing!==undefined)tx.objectStore('notes').put({markdown:existing,updatedAt:Date.now(),revision:1},id);
    await new Promise(ok=>tx.oncomplete=()=>ok(null));
    database.close();
  },{id,existing});
  await page.goto('/sidepanel.html?v='+id);
  await expect(page.locator('.pipeline-feedback')).toHaveCount(0);
  await page.getByRole('button',{name:'Transcript',exact:true}).click();
  await expect(page.locator('.transcript-copy')).toContainText('lecture');
  await page.getByRole('button',{name:'Notes',exact:true}).click();
  return ()=>calls;
}
const click=(page:Page,name:string)=>(name==='中文'?page.getByRole('dialog'):page).getByRole('button',{name,exact:true}).click();

test('preview and editor both seek to an individual point without opening a tab',async({page})=>{
  await page.goto('/?demo=1');
  await page.evaluate(async()=>{
    const r=indexedDB.open('tubejot');
    const d=await new Promise<IDBDatabase>(ok=>r.onsuccess=()=>ok(r.result));
    const tx=d.transaction('data','readwrite');
    tx.objectStore('data').put({markdown:'### 神经网络 I/O\n- 输入 [00:00:26](https://www.youtube.com/watch?v=aircAruvnKk&t=26s)\n- 输出 [00:02:42](https://www.youtube.com/watch?v=aircAruvnKk&t=162s)',created:Date.now(),original:false,model:'mock',fingerprint:'old'},'study:v1:demo:aircAruvnKk:old');
    await new Promise<void>(ok=>tx.oncomplete=()=>ok());
    d.close();
  });
  await click(page,'More options');await click(page,'View AI original');
  const timeline=page.getByRole('slider',{name:'Sample video timeline'});
  await page.locator('.study-preview').getByText('00:00:26').click();
  await expect(timeline).toHaveValue('26');
  await click(page,'Replace notes');await click(page,'Replace');
  await page.getByRole('textbox',{name:'Note editor'}).getByText('00:02:42').click();
  await expect(timeline).toHaveValue('162');
  expect(page.context().pages()).toHaveLength(1);
});

test('first generation is editable; viewing, refreshing and reloading preserve edits',async({page})=>{
  await page.setViewportSize({width:420,height:820});
  const calls=await openVideo(page);
  const editor=page.getByRole('textbox',{name:'Note editor'});
  await expect(editor).toBeHidden();
  await expect(page.getByText('Start with timestamps')).toBeVisible();
  expect(calls()).toBe(0);
  await click(page,'Generate AI Notes');await click(page,'中文');
  await expect(editor).toContainText('My lesson 1');
  await expect(editor).not.toContainText('My chapter');
  await editor.click();await page.keyboard.press('Control+End');await page.keyboard.insertText(' handwritten');
  await click(page,'More options');await click(page,'View AI original');
  await expect(page.locator('.study-preview')).toContainText('My lesson 1');
  expect(calls()).toBe(1);
  await click(page,'Close dialog');await click(page,'More options');await click(page,'Regenerate AI Notes');
  await click(page,'Cancel');
  expect(calls()).toBe(1);
  await click(page,'More options');await click(page,'Regenerate AI Notes');await click(page,'覆盖 AI 原稿');
  await expect(page.locator('.study-preview')).toContainText('My lesson 2');
  expect(calls()).toBe(2);
  await expect(page.locator('.study-original select')).toHaveCount(0);
  await click(page,'Close dialog');
  await page.reload();
  await expect(editor).toContainText('handwritten');
  await expect(editor).not.toContainText('My lesson 2');
  await click(page,'More options');await click(page,'View AI original');
  await expect(page.locator('.study-preview')).toContainText('My lesson 2');
  expect(calls()).toBe(2);
});
test('starting a timestamp note while AI runs never replaces the draft',async({page})=>{
  let finish!:()=>void;
  await openVideo(page,undefined,new Promise<void>(resolve=>finish=resolve));
  await click(page,'Generate AI Notes');await click(page,'中文');
  await click(page,'Start with timestamps');
  const editor=page.getByRole('textbox',{name:'Note editor'});
  await expect(editor).toContainText('My chapter');
  await editor.click();await page.keyboard.press('Control+End');await page.keyboard.insertText('private draft');
  finish();
  await click(page,'预览');
  await expect(page.locator('.study-preview')).toContainText('My lesson 1');
  await expect(editor).toContainText('private draft');
  await expect(editor).not.toContainText('My lesson 1');
});
test('an intentionally empty existing note stays empty',async({page})=>{
  const calls=await openVideo(page,'');
  await expect(page.getByRole('textbox',{name:'Note editor'})).toBeVisible();
  await expect(page.getByText('Start with timestamps')).toHaveCount(0);
  expect(calls()).toBe(0);
});
test('reopening the unedited timestamp template remembers the choice without an AI request',async({page})=>{
  const calls=await openVideo(page);
  await click(page,'Start with timestamps');
  const editor=page.getByRole('textbox',{name:'Note editor'});
  await expect(editor).toContainText('My chapter');
  await page.reload();
  await expect(editor).toContainText('My chapter');
  await expect(page.getByText('Start with timestamps')).toHaveCount(0);
  expect(calls()).toBe(0);
});
test('inline progress keeps editing focused and backs up the latest body only on confirmation',async({page},testInfo)=>{
  let finish!:()=>void;
  await page.setViewportSize({width:360,height:760});
  await openVideo(page,'Original body',new Promise<void>(resolve=>finish=resolve));
  const editor=page.getByRole('textbox',{name:'Note editor'});
  const progress=page.locator('.paper > .study-progress');
  await click(page,'AI Notes');await click(page,'中文');
  await expect(progress.locator('time')).toBeVisible();
  await expect(editor).not.toContainText('Generating');
  await editor.click();await page.keyboard.press('Control+End');await page.keyboard.insertText(' + new edits');
  const top=(await editor.boundingBox())!.y;
  await page.screenshot({path:testInfo.outputPath('inline.png')});
  finish();
  await expect(progress).toContainText('修改已保留');
  expect((await editor.boundingBox())!.y).toBe(top);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(editor).toBeFocused();
  await page.keyboard.insertText(' + still typing');
  await expect(editor).toHaveText('Original body + new edits + still typing');
  await page.screenshot({path:testInfo.outputPath('ready.png')});
  await click(page,'预览');
  await expect(page.locator('.study-changed')).toContainText('新稿未合并');
  await click(page,'Replace notes');
  await expect(page.getByRole('dialog')).toContainText('生成开始后的修改');
  // Simulate a change behind the confirmation dialog, e.g. a delayed insertion.
  await editor.focus();await page.keyboard.press('Control+End');await page.keyboard.insertText(' + latest');
  await expect(page.getByRole('button',{name:'Replace',exact:true})).toBeDisabled();
  await click(page,'Cancel');await click(page,'Replace notes');await click(page,'Replace');
  await expect(editor).toContainText('My lesson 1');
  await page.reload();
  await click(page,'More options');await click(page,'Restore previous notes');await click(page,'Restore');
  await expect(editor).toHaveText('Original body + new edits + still typing + latest');
});

test('an existing legacy body stays byte-for-byte intact when a generated preview is closed',async({page})=>{
  const existing='## [0:00](https://www.youtube.com/watch?v=aircAruvnKk) My chapter\n\n- 旧笔记\n\n![Frame](tubejot-assets/existing.png)\n';
  await openVideo(page,existing);
  await click(page,'More options');await click(page,'Generate AI Notes');await click(page,'中文');
  await expect(page.locator('.study-preview')).toContainText('My lesson 1');
  await click(page,'Close dialog');
  await page.reload();
  await expect(page.getByRole('textbox',{name:'Note editor'})).toContainText('旧笔记');
  const saved=await page.evaluate(async()=>{
    const r=indexedDB.open('tubejot');
    const d=await new Promise<IDBDatabase>(ok=>r.onsuccess=()=>ok(r.result));
    const q=d.transaction('notes').objectStore('notes').get('aircAruvnKk');
    return new Promise<string>(ok=>q.onsuccess=()=>{d.close();ok(q.result.markdown)});
  });
  expect(saved).toBe(existing);
});
test('AI shortcut generates and regenerates previews without replacing existing notes',async({page})=>{
  await page.setViewportSize({width:420,height:820});
  const calls=await openVideo(page,'Keep my own notes');
  const editor=page.getByRole('textbox',{name:'Note editor'});
  for(const [i,title] of ['Generate AI Notes','Regenerate AI Notes'].entries()){
    const trigger=page.locator('.notes-heading .study-shortcut');
    await expect(trigger).toBeVisible();
    expect((await trigger.boundingBox())!.width).toBeGreaterThan(75);
    await click(page,'AI Notes');
    await expect(page.getByRole('dialog',{name:title})).toBeVisible();
    await click(page,i?'覆盖 AI 原稿':'中文');
    await expect(page.locator('.study-wait time')).toHaveText(/\d+:\d\d/);
    await expect(page.locator('.study-preview')).toContainText('My lesson '+(i+1));
    await expect(page.locator('.study-original select')).toHaveCount(0);
    await expect(page.locator('.study-preview .timestamp-chip')).toHaveCount(3);
    await expect(page.locator('.study-preview .timestamp-chip').last()).toHaveAttribute('href',/t=8s$/);
    await click(page,'Close dialog');
    await expect(editor).toContainText('Keep my own notes');
    await expect(editor).not.toContainText('My lesson');
  }
  expect(calls()).toBe(2);
  await click(page,'More options');await click(page,'View AI original');
  await click(page,'Replace notes');await click(page,'Replace');
  await expect(editor).toContainText('My lesson 2');
  await expect(editor).not.toContainText('My lesson 1');
  await expect(editor).not.toContainText('Keep my own notes');
  await expect(editor.locator('.timestamp-chip')).toHaveCount(3);
  await click(page,'More options');await click(page,'Restore previous notes');await click(page,'Restore');
  await expect(editor).toContainText('Keep my own notes');
  await expect(editor).not.toContainText('My lesson');
});


