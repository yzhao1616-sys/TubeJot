import { chromium } from '@playwright/test';
import fs from 'node:fs/promises';
const folder='docs/screenshots';await fs.mkdir(folder,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  await page.goto('http://127.0.0.1:5173/');await page.getByRole('heading',{name:/Watch with intention/}).waitFor();await page.screenshot({path:`${folder}/welcome.png`});
  await page.goto('http://127.0.0.1:5173/?demo=1');await page.waitForFunction(()=>document.querySelector('.cm-content')?.getAttribute('contenteditable')==='true');await page.screenshot({path:`${folder}/workspace.png`});
  await page.setViewportSize({width:430,height:900});await page.screenshot({path:`${folder}/narrow-workspace.png`});
  await page.setViewportSize({width:510,height:900});await page.goto('http://127.0.0.1:5173/sidepanel.html?demo=1');await page.getByRole('textbox',{name:'Note editor'}).waitFor();await page.screenshot({path:`${folder}/sidebar.png`});
  console.log('Preview screenshots saved to docs/screenshots/');
}finally{await browser.close();}
