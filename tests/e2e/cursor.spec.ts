import {test,expect,type Page} from '@playwright/test';
const id='aircAruvnKk';
const note=`## [0:00](https://www.youtube.com/watch?v=${id}) Introduction\n- lockdown the chatgpt function\n- \n\n## [1:00](https://www.youtube.com/watch?v=${id}&t=60s) pretraining data (internet)\n\n- download Fineweb\n- \n\nA plain paragraph.\n`;
async function seed(page:Page,text=note,sidebar=false){await page.goto('/');await page.evaluate(async({id,text})=>{const r=indexedDB.open('tubejot'),db=await new Promise<IDBDatabase>(resolve=>r.onsuccess=()=>resolve(r.result));await new Promise<void>(resolve=>{const t=db.transaction('notes','readwrite');t.objectStore('notes').put({markdown:text,revision:1,updatedAt:Date.now()},`demo:${id}`);t.oncomplete=()=>resolve();});db.close();},{id,text});await page.goto(`${sidebar?'/sidepanel.html':'/'}?demo=1`);await expect(page.getByRole('textbox',{name:'Note editor'})).toHaveAttribute('contenteditable','true');}
// Read the actual selection using CodeMirror's public API. Input is always sent
// through Playwright's mouse/keyboard, never by dispatching editor transactions.
async function cursor(page:Page){return page.evaluate(async()=>{const path='/node_modules/.vite/deps/@codemirror_view.js',m=await import(path),view=m.EditorView.findFromDOM(document.querySelector('.cm-editor'));const s=view.state.selection.main,l=view.state.doc.lineAt(s.head);return{line:l.number,text:l.text,column:s.head-l.from,from:s.from,to:s.to,selected:view.state.sliceDoc(s.from,s.to)};});}
async function rowPoint(page:Page,line:number){const r=await page.locator('.cm-line').nth(line-1).boundingBox();if(!r)throw new Error('Visible editor row missing');return{x:r.x+100,y:r.y+r.height/2};}
async function textPoint(page:Page,line:number,column:number){return page.evaluate(async({line,column})=>{const path='/node_modules/.vite/deps/@codemirror_view.js',m=await import(path),view=m.EditorView.findFromDOM(document.querySelector('.cm-editor')),l=view.state.doc.line(line),r=view.coordsAtPos(l.from+column);return{x:r.left+1,y:(r.top+r.bottom)/2};},{line,column});}
async function saved(page:Page){return page.evaluate(async id=>{const r=indexedDB.open('tubejot'),db=await new Promise<IDBDatabase>(resolve=>r.onsuccess=()=>resolve(r.result));return new Promise<string>(resolve=>{const q=db.transaction('notes').objectStore('notes').get(`demo:${id}`);q.onsuccess=()=>{db.close();resolve(q.result.markdown);};});},id);}
for(const sidebar of [false,true])test(`${sidebar?'sidebar':'workspace'}: mouse and all arrow keys reach empty bullets and blank rows after chapter headings`,async({page})=>{
 if(sidebar)await page.setViewportSize({width:510,height:900});await seed(page,note,sidebar);
 for(const line of [2,3,4,6,7,8,9,10]){const p=await rowPoint(page,line);await page.mouse.click(p.x,p.y);expect((await cursor(page)).line).toBe(line);}
 let p=await rowPoint(page,7);await page.mouse.click(p.x,p.y);await page.keyboard.press('End');
 for(const [key,line]of [['ArrowDown',8],['ArrowDown',9],['ArrowDown',10],['ArrowUp',9],['ArrowUp',8],['ArrowUp',7]] as const){await page.keyboard.press(key);expect((await cursor(page)).line).toBe(line);}
 await page.keyboard.press('End');for(const [key,line]of [['ArrowRight',8],['ArrowRight',8],['ArrowRight',9],['ArrowLeft',8],['ArrowLeft',8],['ArrowLeft',7]] as const){await page.keyboard.press(key);expect((await cursor(page)).line).toBe(line);}
 await page.screenshot({path:`test-results/cursor-${sidebar?'sidebar':'workspace'}.png`});
});
test('mouse drag and Shift-arrow select the intended list rows below a chapter',async({page})=>{
 await seed(page);const a=await textPoint(page,7,2),b=await textPoint(page,7,18);await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:12});await page.mouse.up();expect((await cursor(page)).selected).toBe('download Fineweb');
 const p=await rowPoint(page,7);await page.mouse.click(p.x,p.y);await page.keyboard.press('End');await page.keyboard.press('Shift+ArrowDown');expect((await cursor(page)).selected).toBe('\n- ');await page.keyboard.press('Shift+ArrowDown');expect((await cursor(page)).selected).toBe('\n- \n');
});
test('typing into a clicked empty bullet or blank row preserves the correct Markdown and reloads',async({page})=>{
 await seed(page);let p=await rowPoint(page,8);await page.mouse.click(p.x,p.y);await page.keyboard.insertText('A second list item');expect((await cursor(page)).text).toBe('- A second list item');
 p=await rowPoint(page,6);await page.mouse.click(p.x,p.y);await page.keyboard.insertText('A paragraph between heading and list');await expect.poll(()=>saved(page)).toContain('internet)\nA paragraph between heading and list\n- download Fineweb\n- A second list item');await page.reload();await expect(page.getByRole('textbox',{name:'Note editor'})).toContainText('A second list item');
});
test('wrapped list text keeps mouse hit testing and vertical cursor movement aligned at sidebar width',async({page})=>{
 await page.setViewportSize({width:430,height:1100});await seed(page,note.replace('- download Fineweb','- '+'Download Fineweb and filter useful training data. '.repeat(12)),true);
 for(const column of [60,120,180]){const p=await textPoint(page,7,column);await page.mouse.click(p.x,p.y);const start=await cursor(page);expect(start.line).toBe(7);expect(Math.abs(start.column-column)).toBeLessThanOrEqual(1);await page.keyboard.press('ArrowDown');const next=await cursor(page);expect(next.line).toBe(7);expect(next.column).toBeGreaterThan(start.column);await page.keyboard.press('ArrowUp');expect((await cursor(page)).column).toBe(start.column);}
});

test('a divider and collapsed file properties do not offset mouse targeting of later list rows',async({page})=>{
 await seed(page,'---\ncustom: preserved\n---\n\n'+note.replace('- download Fineweb','---\n\n- download Fineweb'));
 const row=page.locator('.cm-line').filter({hasText:/^•download Fineweb$/});const r=await row.boundingBox();if(!r)throw new Error('List row missing');await page.mouse.click(r.x+100,r.y+r.height/2);expect((await cursor(page)).text).toBe('- download Fineweb');await page.keyboard.press('End');await page.keyboard.press('ArrowDown');expect((await cursor(page)).text).toBe('- ');
});
