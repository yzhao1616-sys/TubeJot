import {test,expect,type Page} from '@playwright/test';
const id='aircAruvnKk';
const chapters=`## [0:00](https://www.youtube.com/watch?v=${id}) Introduction\n\n\n## [7:47](https://www.youtube.com/watch?v=${id}&t=467s) Tokenization\n\n\n## [14:27](https://www.youtube.com/watch?v=${id}&t=867s) Neural network I/O\n\n`;
async function seed(page:Page,text=chapters,sidebar=false){
 await page.goto('/');await page.evaluate(async({id,text})=>{const r=indexedDB.open('tubejot');const d=await new Promise<IDBDatabase>(resolve=>r.onsuccess=()=>resolve(r.result));await new Promise<void>(resolve=>{const tx=d.transaction(['notes','assets'],'readwrite');tx.objectStore('notes').put({markdown:text,revision:1,updatedAt:Date.now()},`demo:${id}`);tx.objectStore('assets').put({name:'fixture.svg',time:5,blob:new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="480" height="270"><rect width="480" height="270" fill="#c9dce9"/><text x="40" y="140" font-size="30">Video screenshot</text></svg>'],{type:'image/svg+xml'})},`${id}:fixture.svg`);tx.oncomplete=()=>resolve();});d.close();},{id,text});
 await page.goto(`${sidebar?'/sidepanel.html':'/'}?demo=1`);await expect(page.getByRole('textbox',{name:'Note editor'})).toHaveAttribute('contenteditable','true');
}
async function saved(page:Page){return page.evaluate(async id=>{const r=indexedDB.open('tubejot');const d=await new Promise<IDBDatabase>(resolve=>r.onsuccess=()=>resolve(r.result));return await new Promise<string>(resolve=>{const q=d.transaction('notes').objectStore('notes').get(`demo:${id}`);q.onsuccess=()=>{d.close();resolve(q.result?.markdown||'');};});},id);}
test('chapter text accepts a caret and Enter creates ordinary notes between chapters without exposing source',async({page})=>{
 await seed(page);const editor=page.getByRole('textbox',{name:'Note editor'}),chapter=editor.locator('.md-heading').first();
 await chapter.click({position:{x:220,y:12}});await page.keyboard.press('End');await page.keyboard.press('Enter');await page.keyboard.type('My note between chapters.');
 await expect(editor).toContainText('My note between chapters.');await expect(editor).not.toContainText('##');await expect(editor).not.toContainText('https://');
 await expect.poll(()=>saved(page)).toContain('Introduction\n\nMy note between chapters.');
 expect((await saved(page)).indexOf('My note between chapters.')).toBeLessThan((await saved(page)).indexOf('Tokenization'));
 await page.keyboard.press('Control+z');await expect(editor).not.toContainText('My note between chapters.');await page.keyboard.press('Control+y');await expect(editor).toContainText('My note between chapters.');
 await expect.poll(()=>saved(page)).toContain('My note between chapters.');await page.reload();await expect(editor).toContainText('My note between chapters.');
});
test('timestamp remains rendered when clicked, can be edited using its popover, and Enter inserts after the chapter',async({page})=>{
 await seed(page);const editor=page.getByRole('textbox',{name:'Note editor'});await editor.getByRole('link',{name:'0:00',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'Link',exact:true})).toBeVisible();await expect(editor).not.toContainText('https://');
 await page.getByRole('button',{name:'Edit',exact:true}).click();await page.getByRole('textbox',{name:'Text',exact:true}).fill('0:01');await page.getByRole('textbox',{name:'URL',exact:true}).fill(`https://www.youtube.com/watch?v=${id}&t=1s`);await page.getByRole('button',{name:'Save',exact:true}).click();
 await expect(editor.getByRole('link',{name:'0:01',exact:true})).toBeVisible();await page.keyboard.press('End');await page.keyboard.press('Enter');await page.keyboard.type('After linked chapter');await expect.poll(()=>saved(page)).toContain('Introduction\n\nAfter linked chapter');
 await expect(editor).not.toContainText('##');await expect(editor).not.toContainText('https://');
});
test('image has a stable selected rectangle, remains rendered, supports Enter, delete and undo',async({page})=>{
 await seed(page,chapters.replace('\n\n\n','\n\n![Frame at 0:05](tubejot-assets/fixture.svg)\n\n'));
 const editor=page.getByRole('textbox',{name:'Note editor'}),image=editor.locator('.note-image');await expect(image.locator('img')).toHaveJSProperty('naturalWidth',480);
 const before=await image.boundingBox();await image.click();await expect(image).toHaveAttribute('data-selected','true');expect(await image.boundingBox()).toEqual(before);await expect(editor).not.toContainText('![');await expect(editor).not.toContainText('tubejot-assets');
 await page.keyboard.press('Enter');await page.keyboard.type('Below image');await expect(editor.locator('.note-image')).toHaveCount(1);await expect.poll(()=>saved(page)).toContain('fixture.svg)\n\nBelow image');
 await image.click();await page.keyboard.press('Backspace');await expect(image).toHaveCount(0);await page.keyboard.press('Control+z');await expect(image).toHaveCount(1);await expect(editor).not.toContainText('tubejot-assets');await page.screenshot({path:'test-results/editor-image-selected.png'});
});
test('Transcript Range inserts immediately at the caret, without a second panel or Insert step',async({page})=>{
 await seed(page);const editor=page.getByRole('textbox',{name:'Note editor'});await editor.locator('.md-heading').first().click();await page.keyboard.press('End');await page.keyboard.press('Enter');
 await page.getByRole('button',{name:'Transcript Range',exact:true}).click();await expect(editor).toContainText('Imagine you have a handwritten number');await expect(page.locator('.excerpt-panel')).toHaveCount(0);await expect(page.getByRole('button',{name:'Insert excerpt',exact:true})).toHaveCount(0);
 await expect.poll(()=>saved(page)).toContain('Transcript ·');await expect(editor).not.toContainText('[!quote]');await expect(editor).not.toContainText('https://');
 await expect(editor.locator('.note-excerpt')).toHaveCount(1);await editor.locator('.note-excerpt').click();await page.keyboard.press('Delete');await expect(editor.locator('.note-excerpt')).toHaveCount(0);await expect.poll(()=>saved(page)).not.toContain('Transcript ·');await page.keyboard.press('Control+z');await expect(editor.locator('.note-excerpt')).toHaveCount(1);
});

const excerpt=`> [!quote] Transcript · [0:05–0:15](https://www.youtube.com/watch?v=${id}&t=5s)\n> Original caption first.\n> \n> 第一段字幕。\n> Another caption.\n> \n> 另一段字幕。`;
const secondExcerpt=`> [!quote] Transcript · [0:20–0:25](https://www.youtube.com/watch?v=${id}&t=20s)\n> Keep this second excerpt.`;
for(const sidebar of [false,true])for(const key of ['Backspace','Delete'])test(`${sidebar?'sidebar':'workspace'}: transcript range selects as one stable block and ${key} deletes only that block`,async({page})=>{
 if(sidebar)await page.setViewportSize({width:510,height:900});const source=`Before the excerpt.\n\n${excerpt}\n\nBetween the excerpts.\n\n${secondExcerpt}\n\n> A normal quote stays editable.\n\nAfter the excerpt.\n`;
 await seed(page,source,sidebar);const editor=page.getByRole('textbox',{name:'Note editor'}),blocks=editor.locator('.note-excerpt'),first=blocks.first();await expect(blocks).toHaveCount(2);
 const bounds=await first.boundingBox();await first.getByText('第一段字幕。',{exact:true}).click();await expect(first).toHaveAttribute('data-selected','true');expect(await first.boundingBox()).toEqual(bounds);await expect(first).toHaveCSS('outline-color','rgb(124, 173, 223)');
 if(sidebar&&key==='Delete')await page.screenshot({path:'test-results/excerpt-block-selected.png'});
 await expect(editor).not.toContainText('[!quote]');await expect(editor).not.toContainText('https://');await page.keyboard.press(key);await expect(blocks).toHaveCount(1);await expect.poll(()=>saved(page)).toBe(source.replace(excerpt,''));await expect(blocks.first()).toContainText('Keep this second excerpt.');
 await page.keyboard.press('Control+z');await expect(blocks).toHaveCount(2);await expect.poll(()=>saved(page)).toBe(source);await page.keyboard.press('Control+y');await expect(blocks).toHaveCount(1);await expect.poll(()=>saved(page)).toBe(source.replace(excerpt,''));await page.reload();await expect(editor.locator('.note-excerpt')).toHaveCount(1);await expect(editor).toContainText('Before the excerpt.');await expect(editor).toContainText('After the excerpt.');
});
test('a selected transcript range retains timestamp seeking and Enter creates an editable paragraph after it',async({page})=>{
 await seed(page,`${excerpt}\n\nAfter the excerpt.\n`);const editor=page.getByRole('textbox',{name:'Note editor'}),block=editor.locator('.note-excerpt');await block.getByRole('link',{name:'0:05–0:15',exact:true}).click();await expect(page.getByRole('slider',{name:'Sample video timeline'})).toHaveValue('5');await expect(block).toHaveAttribute('data-selected','true');
 await page.keyboard.press('Enter');await page.keyboard.type('An editable note below.');await expect.poll(()=>saved(page)).toContain(`${excerpt}\n\nAn editable note below.`);await expect(block).toHaveCount(1);await expect(block).toHaveAttribute('data-selected','false');await expect(editor).not.toContainText('[!quote]');
});
test('read-only transcript ranges can be selected but cannot be deleted',async({page,context})=>{
 const source=`${excerpt}\n\nKeep this note.\n`;await seed(page,source);const other=await context.newPage();await other.goto('/?demo=1');const editor=other.getByRole('textbox',{name:'Note editor'});await expect(editor).toHaveAttribute('contenteditable','false');await editor.locator('.note-excerpt').getByText('Original caption first.',{exact:true}).click();await expect(editor.locator('.note-excerpt')).toHaveAttribute('data-selected','true');await other.keyboard.press('Backspace');await other.keyboard.press('Delete');await expect(editor.locator('.note-excerpt')).toHaveCount(1);expect(await saved(page)).toBe(source);await other.close();
});
test('toolbar insertion and link editing preserve the selected excerpt boundaries',async({page})=>{
 await seed(page,`${excerpt}\n\nAfter the excerpt.\n`);const editor=page.getByRole('textbox',{name:'Note editor'}),block=editor.locator('.note-excerpt');await block.getByText('Original caption first.',{exact:true}).click();await page.getByRole('button',{name:'Timestamp',exact:true}).click();await expect.poll(()=>saved(page)).toContain(`${excerpt}\n\n[0:00]`);await expect(block).not.toContainText('0:00');
 await block.getByRole('link',{name:'0:05–0:15',exact:true}).click();await page.getByRole('button',{name:'Edit',exact:true}).click();await page.getByRole('textbox',{name:'Text',exact:true}).fill('0:05–0:16');await page.getByRole('button',{name:'Save',exact:true}).click();await expect(block).toHaveAttribute('data-selected','true');await expect(block).toContainText('0:05–0:16');await page.keyboard.press('Delete');await expect(block).toHaveCount(0);await expect.poll(()=>saved(page)).not.toContain('Original caption first.');await expect(editor.getByRole('link',{name:'0:00',exact:true})).toBeVisible();
});

test('an expired Vault permission exposes the original Restore access flow and reloads the saved note after permission is restored',async({page})=>{
 await page.addInitScript(()=>{let restored=false;FileSystemHandle.prototype.queryPermission=async()=>restored?'granted':'prompt';FileSystemHandle.prototype.requestPermission=async()=>{restored=true;return 'granted';};});
 await page.goto('/');await page.evaluate(async()=>{const root=await navigator.storage.getDirectory(),file=await root.getFileHandle('permission-note.md',{create:true}),w=await file.createWritable();await w.write('## Existing Vault note\n\nKeep the saved content.');await w.close();const r=indexedDB.open('tubejot'),d=await new Promise<IDBDatabase>(resolve=>r.onsuccess=()=>resolve(r.result));await new Promise<void>(resolve=>{const tx=d.transaction('data','readwrite');tx.objectStore('data').put({mode:'vault',root,file,path:'permission-note.md'},'binding:demo:aircAruvnKk');tx.oncomplete=()=>resolve();});d.close();});
 await page.goto('/?demo=1');await page.getByRole('button',{name:'Restore access',exact:true}).click();await expect(page.getByRole('dialog',{name:'Note storage',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Restore folder permission',exact:true}).click();await expect(page.getByText('Vault permission restored',{exact:true})).toBeVisible();await page.getByRole('button',{name:'Close dialog',exact:true}).click();await expect(page.getByRole('textbox',{name:'Note editor'})).toContainText('Keep the saved content.');await expect(page.getByRole('button',{name:'Restore access',exact:true})).toHaveCount(0);
});


test('clicking a chapter title seeks the video and still permits Enter after the chapter',async({page})=>{
 await seed(page);const title=page.locator('.chapter-note-link').filter({hasText:'Tokenization'});await title.click();await expect(page.getByRole('slider',{name:'Sample video timeline'})).toHaveValue('467');await page.keyboard.press('Enter');await page.keyboard.type('A note after chapter navigation.');await expect.poll(()=>saved(page)).toContain('Tokenization\n\nA note after chapter navigation.');
});

test('opening reading panes follows the current video time without scrolling the page',async({page})=>{
 await page.setViewportSize({width:510,height:900});await page.goto('/sidepanel.html?demo=1&t=876');await page.getByRole('button',{name:'Transcript',exact:true}).click();await expect(page.locator('.transcript-row.current')).toHaveCSS('background-color','rgb(237, 246, 253)');await expect.poll(()=>page.locator('.transcript-scroll').evaluate(e=>e.scrollTop)).toBeGreaterThan(0);await page.getByRole('button',{name:'Overview',exact:true}).click();await expect(page.locator('.chapter-item[aria-current=true]')).toContainText('What does the network learn?');await expect.poll(()=>page.locator('.chapter-list').evaluate(e=>e.scrollTop)).toBeGreaterThan(0);expect(await page.evaluate(()=>scrollY)).toBe(0);
});

test('a draft from an older failed Vault save remains recoverable and can be saved locally without directory permission',async({page})=>{
 await page.addInitScript(()=>{FileSystemHandle.prototype.queryPermission=async()=> 'prompt';});
 await page.goto('/');await page.evaluate(async()=>{const root=await navigator.storage.getDirectory(),file=await root.getFileHandle('legacy-note.md',{create:true}),writer=await file.createWritable();await writer.write('Existing remote note.');await writer.close();const r=indexedDB.open('tubejot'),db=await new Promise<IDBDatabase>(resolve=>r.onsuccess=()=>resolve(r.result));await new Promise<void>(resolve=>{const tx=db.transaction(['data','drafts'],'readwrite');tx.objectStore('data').put({mode:'vault',root,file,path:'legacy-note.md'},'binding:demo:aircAruvnKk');tx.objectStore('drafts').put({markdown:'## Recovered chapter\n\nMy earlier unsaved work.',owner:'demo:aircAruvnKk:legacy',savedAt:Date.now(),reason:'Vault access denied'},'legacy-draft');tx.oncomplete=()=>resolve();});db.close();});
 await page.goto('/?demo=1');await page.getByRole('button',{name:'Restore draft',exact:true}).click();await expect.poll(()=>saved(page)).toContain('My earlier unsaved work.');await page.reload();await expect(page.getByRole('textbox',{name:'Note editor'})).toContainText('My earlier unsaved work.');
 const remote=await page.evaluate(async()=>{const root=await navigator.storage.getDirectory();return(await(await root.getFileHandle('legacy-note.md')).getFile()).text();});expect(remote).toBe('Existing remote note.');
});

for(const sidebar of [false,true])for(const legacy of [false,true]){
 test(`screenshot timestamp stays close and clickable in ${sidebar?'sidebar':'workspace'} (${legacy?'legacy':'new'})`,async({page})=>{
  if(sidebar)await page.setViewportSize({width:430,height:900});
  const image='![Video frame at 0:05](tubejot-assets/fixture.svg)';
  const link=`[0:05](https://www.youtube.com/watch?v=${id}&t=5s)`;
  const markdown=image+(legacy?'\n\n':'\n')+link+'\n\nFollowing paragraph';
  await seed(page,markdown,sidebar);
  const editor=page.getByRole('textbox',{name:'Note editor'});
  const stamp=editor.getByRole('link',{name:'0:05',exact:true});
  await expect(editor.locator('.note-image img')).toHaveJSProperty('naturalWidth',480);
  const gap=await editor.evaluate(root=>root.querySelector('.timestamp-chip')!.getBoundingClientRect().top-root.querySelector('.note-image img')!.getBoundingClientRect().bottom);
  console.log('Screenshot gap:',gap);
  expect(gap).toBeGreaterThanOrEqual(2);
  expect(gap).toBeLessThanOrEqual(8);
  await stamp.click();
  await expect(page.getByRole('dialog',{name:'Link'})).toBeVisible();
  expect(await saved(page)).toBe(markdown);
 });
}

test('sidebar keeps the same line, picture and cursor through repeated edits, focus and autosave',async({page})=>{
 await page.setViewportSize({width:480,height:840});
 await seed(page,'First line\n\n![Frame](tubejot-assets/fixture.svg)\n\nLast line',true);
 const editor=page.locator('.cm-content'),image=editor.locator('.note-image img');
 await expect(image).toHaveJSProperty('naturalWidth',480);
 const src=await image.getAttribute('src');
 await editor.locator('.cm-line').first().click();
 await page.keyboard.press('End');
 for(const chunk of [' 中文',' and English',' 再次输入']){
   await page.keyboard.insertText(chunk);
   await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
   await expect.poll(()=>saved(page)).toContain(chunk);
 }
 await expect(editor).toContainText('First line 中文 and English 再次输入');
 await expect(image).toHaveAttribute('src',src!);
 await image.dblclick();
 const dialog=page.getByRole('dialog',{name:'Screenshot preview'});
 await expect(dialog).toBeVisible();
 await dialog.locator('img').click();
 await expect(dialog.locator('img')).toHaveClass('actual-size');
 await page.keyboard.press('Escape');
 await expect(dialog).toHaveCount(0);
 await editor.getByRole('button',{name:'Enlarge screenshot'}).click();
 await dialog.getByRole('button',{name:'Close preview'}).click();
 await page.reload();
 await expect(editor).toContainText('First line 中文 and English 再次输入');
});

test('sidebar retains committed Chinese IME text on the same line across autosave',async({page,context})=>{
 await seed(page,'- 原有内容\n\n'+chapters,true);
 const ime=await context.newCDPSession(page);
 const line=page.locator('.cm-line').first();
 await line.click();
 await page.keyboard.press('End');
 let expected='原有内容';
 for(const [pinyin,word] of [['biji','笔记'],['jixu','继续'],['shuru','输入']]){
   for(let i=1;i<=pinyin.length;i++){
     await ime.send('Input.imeSetComposition',{text:pinyin.slice(0,i),selectionStart:i,selectionEnd:i});
   }
   await ime.send('Input.insertText',{text:word});
   expected+=word;
   await expect(line).toContainText(expected);
   await expect.poll(()=>saved(page)).toContain(expected);
 }
 await page.reload();
 await expect(line).toContainText(expected);
});

test('an older focus read returning after autosave cannot rewind the line being edited',async({page})=>{
 await seed(page,'Original line',true);
 const line=page.locator('.cm-line').first();
 await line.click();
 await page.keyboard.press('End');
 await page.evaluate(async()=>{
   const request=navigator.locks.request.bind(navigator.locks);
   const gate=new Promise<void>(done=>{(window as any).resumeRead=done;});
   await new Promise<void>(started=>{
     Object.defineProperty(navigator.locks,'request',{configurable:true,value:async(name:string,callback:LockGrantedCallback<unknown>)=>{
       if(!name.startsWith('tubejot:'))return request(name,callback);
       Reflect.deleteProperty(navigator.locks,'request');
       const result=await request(name,callback);
       started();
       await gate;
       return result;
     }});
     window.dispatchEvent(new Event('focus'));
   });
 });
 await page.keyboard.insertText(' first');
 await expect.poll(()=>saved(page)).toBe('Original line first');
 await page.evaluate(()=>{(window as any).resumeRead();});
 await page.waitForTimeout(100);
 await page.keyboard.insertText(' second');
 await expect.poll(()=>saved(page)).toBe('Original line first second');
});
