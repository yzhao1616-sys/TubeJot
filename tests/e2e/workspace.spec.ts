import { test, expect } from '@playwright/test';

test('welcome validates input and offers an explicit sample workspace',async({page})=>{
  await page.goto('/');await expect(page.getByRole('heading',{name:/Watch with intention/})).toBeVisible();
  const input=page.getByRole('textbox',{name:'YouTube or Bilibili video URL'});
  await expect(input).toHaveAttribute('placeholder','YouTube · Bilibili');
  await input.fill('https://www.xiaohongshu.com/explore/123456789012345678abcdef');
  await page.getByRole('button',{name:'Open video',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('YouTube or Bilibili');
  await page.getByRole('button',{name:/Take a look around/}).click();await expect(page.getByRole('textbox',{name:'Note editor'})).toHaveAttribute('contenteditable','true');
});

test('writes, saves, reloads and exports exactly the edited Markdown',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/?demo=1');
  const editor=page.getByRole('textbox',{name:'Note editor'});await expect(editor).toHaveAttribute('contenteditable','true');await editor.click();await page.keyboard.press('Control+End');await page.keyboard.type('\nMy persistent observation.');
  await expect.poll(()=>page.evaluate(async()=>{const r=indexedDB.open('tubejot');const d=await new Promise<IDBDatabase>(resolve=>r.onsuccess=()=>resolve(r.result));return await new Promise<string>(resolve=>{const q=d.transaction('notes').objectStore('notes').getAll();q.onsuccess=()=>{d.close();resolve(q.result.map(n=>n.markdown).join('\n'));};});})).toContain("My persistent observation.");await page.reload();await expect(editor).toContainText('My persistent observation.');
  const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:'Export Markdown',exact:true}).click();const file=await downloadPromise;const stream=await file.createReadStream();const chunks:Buffer[]=[];for await(const chunk of stream!)chunks.push(chunk);expect(Buffer.concat(chunks).toString()).toContain('My persistent observation.');expect(errors).toEqual([]);
});

test('bilingual excerpt snapshots survive global language changes and reload',async({page})=>{
  await page.goto('/?demo=1');await expect(page.getByRole('textbox',{name:'Note editor'})).toHaveAttribute('contenteditable','true');
  await page.getByRole('button',{name:'Bilingual',exact:true}).click();await page.getByRole('button',{name:'Transcript Range',exact:true}).click();
  await page.getByRole('button',{name:'Original',exact:true}).click();await expect.poll(()=>page.evaluate(async()=>{const r=indexedDB.open('tubejot');const d=await new Promise<IDBDatabase>(resolve=>r.onsuccess=()=>resolve(r.result));return await new Promise<string>(resolve=>{const q=d.transaction('notes').objectStore('notes').getAll();q.onsuccess=()=>{d.close();resolve(q.result.map(n=>n.markdown).join('\n'));};});})).toContain("想象一个手写数字");await page.reload();
  await expect(page.getByRole('textbox',{name:'Note editor'})).toContainText('想象一个手写数字');await expect(page.getByRole('textbox',{name:'Note editor'})).toContainText('Imagine you have a handwritten number');
});

test('timestamp and chapter navigation control the same player',async({page})=>{
  await page.goto('/?demo=1');await expect(page.getByRole('textbox',{name:'Note editor'})).toHaveAttribute('contenteditable','true');
  await page.locator('.chapter-item').filter({hasText:'Weights and connections'}).click();await expect(page.getByRole('slider',{name:'Sample video timeline'})).toHaveValue('342');
  await page.getByRole('button',{name:'Timestamp',exact:true}).click();await expect(page.getByRole('textbox',{name:'Note editor'})).toContainText('5:42');
  await page.getByRole('button',{name:'Chapter index',exact:true}).click();await expect(page.locator('.chapter-index')).toBeVisible();
});

test('settings change tool visibility and preserve it after reload',async({page})=>{
  await page.goto('/?demo=1');await page.getByRole('button',{name:'Settings',exact:true}).click();await page.getByRole('switch',{name:'Show Screenshot',exact:true}).click();await page.getByRole('button',{name:'Save settings',exact:true}).click();
  await expect(page.getByRole('button',{name:'Screenshot',exact:true})).toHaveCount(0);await page.reload();await expect(page.getByRole('button',{name:'Screenshot',exact:true})).toHaveCount(0);
});

test('transcript search pauses follow and supports time navigation',async({page})=>{
  await page.goto('/?demo=1');await page.getByRole('button',{name:'Toggle full transcript'}).click();await page.getByRole('textbox',{name:'Search transcript'}).fill('9:48');await expect(page.locator('.focused-match')).toContainText('Learning is about');await expect(page.locator('.player-underbar').getByRole('switch',{name:'Auto-follow'})).toHaveAttribute('aria-checked','false');
  await page.locator('.focused-match .transcript-time').click();await expect(page.getByRole('slider',{name:'Sample video timeline'})).toHaveValue('588');
  await page.locator('.player-underbar').getByRole('switch',{name:'Auto-follow'}).click();await expect(page.getByRole('textbox',{name:'Search transcript'})).toHaveValue('');
});

test('two views transfer editing and old delayed saves cannot replace new notes',async({page,context})=>{
  await page.goto('/?demo=1');const first=page.getByRole('textbox',{name:'Note editor'});await expect(first).toHaveAttribute('contenteditable','true');
  const second=await context.newPage();await second.goto('/sidepanel.html?demo=1');const next=second.getByRole('textbox',{name:'Note editor'});await expect(next).toHaveAttribute('contenteditable','false');
  await first.click();await page.keyboard.press('Control+End');await page.keyboard.type('\nDraft before takeover');
  await second.getByRole('button',{name:'Take over editing'}).click();await expect(next).toHaveAttribute('contenteditable','true');await expect(first).toHaveAttribute('contenteditable','false');
  await next.click();await second.keyboard.press('Control+End');await second.keyboard.type('\nNew editor owns this note.');await expect.poll(()=>second.evaluate(async()=>{const r=indexedDB.open('tubejot');const d=await new Promise<IDBDatabase>(resolve=>r.onsuccess=()=>resolve(r.result));return await new Promise<string>(resolve=>{const q=d.transaction('notes').objectStore('notes').getAll();q.onsuccess=()=>{d.close();resolve(q.result.map(n=>n.markdown).join('\n'));};});})).toContain("New editor owns this note.");
  // The old view keeps its unsaved draft visible and read-only; the new owner's
  // saved note is the source loaded by a subsequent open.
  await expect(first).toContainText('Draft before takeover');await second.reload();await expect(next).toContainText('New editor owns this note.');
});

test('taking over permits editing while a slow recovery query is still pending',async({page,context})=>{
  await page.goto('/?demo=1');await expect(page.getByRole('textbox',{name:'Note editor'})).toHaveAttribute('contenteditable','true');
  const second=await context.newPage();await second.goto('/sidepanel.html?demo=1');const editor=second.getByRole('textbox',{name:'Note editor'});await expect(editor).toHaveAttribute('contenteditable','false');
  // Wait for the initial draft read before stalling only the takeover read.
  await expect(second.getByRole('button',{name:'Take over editing'})).toBeVisible();
  await second.evaluate(()=>{
    const getAll=IDBObjectStore.prototype.getAll;
    (window as any).pendingRecovery=[];
    IDBObjectStore.prototype.getAll=function(...args:any[]){
      const request=getAll.apply(this,args as []);
      if(this.name==='drafts'){
        const add=request.addEventListener.bind(request);
        request.addEventListener=((type:string,listener:EventListener,...rest:any[])=>add(type,type==='success'?(event:Event)=>(window as any).pendingRecovery.push(()=>listener.call(request,event)):listener,...rest)) as typeof request.addEventListener;
      }
      return request;
    };
  });
  await second.getByRole('button',{name:'Take over editing'}).click();
  await expect.poll(()=>second.evaluate(()=>(window as any).pendingRecovery.length)).toBeGreaterThan(0);
  await expect(editor).toHaveAttribute('contenteditable','true');
  await editor.click();await second.keyboard.press('Control+End');await second.keyboard.type('\nWritten while recovery is loading.');
  await second.evaluate(()=>{for(const resume of (window as any).pendingRecovery.splice(0))resume();});
  await expect.poll(()=>second.evaluate(async()=>{const request=indexedDB.open('tubejot'),database=await new Promise<IDBDatabase>(resolve=>request.onsuccess=()=>resolve(request.result));return new Promise<string>(resolve=>{const q=database.transaction('notes').objectStore('notes').get('demo:aircAruvnKk');q.onsuccess=()=>{database.close();resolve(q.result?.markdown||'');};});})).toContain('Written while recovery is loading.');
  await second.reload();await expect(editor).toContainText('Written while recovery is loading.');
});

test('transcript visibility keeps center width fixed and narrow layouts remain usable',async({page})=>{
  await page.goto('/?demo=1');const before=await page.locator('.center-column').boundingBox();await page.getByRole('button',{name:'Toggle full transcript'}).click();const after=await page.locator('.center-column').boundingBox();expect(after).toEqual(before);
  await page.screenshot({path:'test-results/workspace-desktop.png'});
  await page.setViewportSize({width:430,height:900});await page.getByRole('button',{name:'Notes',exact:true}).click();await expect(page.getByRole('textbox',{name:'Note editor'})).toBeVisible();await page.getByRole('button',{name:'Transcript',exact:true}).click();await expect(page.getByRole('textbox',{name:'Search transcript'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:'test-results/workspace-mobile-transcript.png'});
});

test('sidebar supports independent overview, notes and full transcript tabs',async({page})=>{
  await page.setViewportSize({width:510,height:900});await page.goto('/sidepanel.html?demo=1');await expect(page.getByRole('textbox',{name:'Note editor'})).toBeVisible();
  await page.getByRole('button',{name:'Overview',exact:true}).click();await expect(page.locator('.chapter-item')).toHaveCount(5);await page.getByRole('button',{name:'Transcript',exact:true}).click();await expect(page.getByRole('textbox',{name:'Search transcript'})).toBeVisible();await page.getByRole('button',{name:'Notes',exact:true}).click();
  await page.screenshot({path:'test-results/sidebar.png'});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('sidebar outline opens on hover, stays open while choosing chapters and has no extra title',async({page})=>{
  await page.setViewportSize({width:510,height:900});await page.goto('/sidepanel.html?demo=1');
  const trigger=page.getByRole('button',{name:'Chapter index',exact:true}),outline=page.locator('.chapter-index');
  await trigger.hover();await expect(outline).toBeVisible();await expect(page.getByText('In this note',{exact:true})).toHaveCount(0);
  const chapter=outline.locator('button[aria-current]').last();const title=await chapter.innerText();await chapter.hover();await expect(outline).toBeVisible();await chapter.click();await expect(outline).toHaveCount(0);await expect(page.getByRole('textbox',{name:'Note editor'})).toContainText(title.replace(/^\d+:\d+\s*/,''));
  await trigger.hover();await expect(outline).toBeVisible();await page.locator('.video-heading-row h1').hover();await expect(outline).toHaveCount(0);
  await trigger.focus();await expect(outline).toBeVisible();await trigger.press('Escape');await expect(outline).toHaveCount(0);
});

test('workspace follows the supplied prototype geometry and title order',async({page})=>{
  await page.goto('/?demo=1');const stage=await page.locator('.video-player').boundingBox();const title=await page.locator('.video-heading-row').boundingBox();expect(stage?.x).toBeCloseTo(400.32,0);expect(stage?.y).toBeCloseTo(18,0);expect(stage?.width).toBeCloseTo(639.36,0);expect(title!.y).toBeGreaterThan(stage!.y+stage!.height);await expect(page.locator('.right-column')).toHaveCSS('visibility','hidden');await expect(page.locator('.full-view .brand')).toHaveCount(0);
});
