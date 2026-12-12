import {test,expect} from '@playwright/test';

const chapters=[
  {title:'Introduction and Pretraining Data',timestamp:'0:00',timestampSeconds:0,summary:"Karpathy introduces the video's goal: to explain LLMs like ChatGPT to a general audience. He begins with the first stage of building an LLM, pretraining, which starts with downloading and filtering the internet. He discusses the FineWeb dataset and the processing steps like URL filtering, text extraction, language filtering, and deduplication."},
  {title:'Tokenization',timestamp:'7:47',timestampSeconds:467,summary:'Explains how text is converted into tokens. Covers UTF-8 encoding, byte-pair encoding (BPE), and how GPT-4 uses about 100,000 tokens. Demonstrates tokenization with the Tiktokenizer tool.'},
  {title:'Neural Network I/O and Internals',timestamp:'14:27',timestampSeconds:867,summary:'Describes the input and output of a neural network and how its internal structure processes a sequence of tokens.'},
];
const translations:Record<string,string>={
  'chapter-0-title':'简介与预训练数据',
  'chapter-0-summary':'Karpathy 介绍了本视频的目标：向普通观众解释像 ChatGPT 这样的 LLM。他构建 LLM 的第一个阶段——预训练讲起，而预训练始于下载并过滤互联网数据。他讨论了 FineWeb 数据集以及 URL 过滤、文本提取、语言过滤和去重等处理步骤。',
  'chapter-1-title':'分词',
  'chapter-1-summary':'讲解文本如何被转换成 token。涵盖 UTF-8 编码、字节对编码（BPE），以及 GPT-4 如何使用约 100,000 个 token。并用 Tiktokenizer 工具演示分词过程。',
  'chapter-2-title':'神经网络的输入输出与内部结构',
  'chapter-2-summary':'介绍神经网络的输入和输出，以及内部结构如何处理一串 token。',
};
test('chapter cards keep long bilingual titles and summaries separate at sidebar widths',async({page,context})=>{
  await context.route('https://api.supadata.ai/**',route=>route.fulfill({json:{lang:'en',content:[{text:'An introduction to pretraining data, text tokenization and neural network internals.',offset:0,duration:1200000}]}}));
  await context.route('https://api.deepseek.com/**',route=>{
    const content=route.request().postDataJSON().messages[1].content;
    const response=content.startsWith('{')?{segments:JSON.parse(content).segments.map((s:{id:string})=>({id:s.id,text:translations[s.id]||'这是一段完整的中文内容。'}))}:{chapters,keyQuotes:[],keyMoments:[0,467,867]};
    return route.fulfill({json:{choices:[{message:{content:JSON.stringify(response)}}]}});
  });
  await page.goto('/');await page.evaluate(async()=>{
    const request=indexedDB.open('tubejot');const database=await new Promise<IDBDatabase>(resolve=>request.onsuccess=()=>resolve(request.result));
    await new Promise<void>(resolve=>{const tx=database.transaction('data','readwrite');tx.objectStore('data').put({supadataApiKey:'fixture-only',aiApiKey:'fixture-only',aiBaseUrl:'https://api.deepseek.com',aiModel:'fixture'},'settings');tx.objectStore('data').put({id:'aircAruvnKk',title:'Deep Dive into LLMs like ChatGPT',author:'Andrej Karpathy',description:'',duration:3600},'video:aircAruvnKk');tx.oncomplete=()=>resolve();});database.close();
  });
  await page.setViewportSize({width:721,height:1400});await page.goto('/sidepanel.html?v=aircAruvnKk');
  await page.getByRole('button',{name:'双语',exact:true}).click();await page.getByRole('button',{name:'Overview',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Chapters',exact:true})).toBeVisible();await expect(page.locator('.chapter-item')).toHaveCount(3);
  const first=page.locator('.chapter-item').first();await expect(first.locator('.chapter-title .translated-text')).toHaveText('简介与预训练数据');
  await expect(first.locator('.chapter-summary .translated-text')).toHaveText(translations['chapter-0-summary']);
  for(const width of [721,510,360]){
    await page.setViewportSize({width,height:1400});
    await page.locator(".video-heading-row").screenshot({path:`test-results/sidebar-header-${width}.png`});
    const layout=await first.evaluate(card=>{
      const rect=(selector:string)=>{const r=card.querySelector(selector)!.getBoundingClientRect();return{x:r.x,y:r.y,right:r.right,bottom:r.bottom};};
      return {badge:rect('time'),content:rect('.chapter-content'),title:rect('.chapter-title'),summary:rect('.chapter-summary'),original:rect('.chapter-summary .original-text'),translated:rect('.chapter-summary .translated-text'),overflows:document.documentElement.scrollWidth>innerWidth};
    });
    expect(layout.content.x-layout.badge.right).toBeGreaterThanOrEqual(10);expect(layout.summary.y-layout.title.bottom).toBeGreaterThanOrEqual(7);expect(layout.translated.y-layout.original.bottom).toBeGreaterThanOrEqual(8);expect(layout.overflows).toBe(false);
    await expect(page.locator('.chapter-summary').nth(1)).toBeVisible();
    await page.locator('.overview-panel').screenshot({path:`test-results/overview-${width}.png`});
  }
  await page.getByRole('button',{name:'Original',exact:true}).click();await expect(first.locator('.translated-text')).toHaveCount(0);
  await page.getByRole('button',{name:'中文',exact:true}).click();await expect(first.locator('.original-text')).toHaveCount(0);await expect(first.locator('.chapter-title')).toHaveText('简介与预训练数据');
});

test('chapter cards retain click-to-seek and the current chapter indicator',async({page})=>{
  await page.setViewportSize({width:510,height:1000});await page.goto('/sidepanel.html?demo=1');
  await page.getByRole('button',{name:'Overview',exact:true}).click();const chapters=page.locator('.chapter-item');
  await expect(chapters.first()).toHaveAttribute('aria-current','true');await chapters.nth(1).click();await expect(chapters.nth(1)).toHaveAttribute('aria-current','true');await expect(chapters.first()).toHaveAttribute('aria-current','false');
});

test('New Tab keeps both titles together and separates adjacent bilingual chapters', async ({page}) => {
  await page.goto('/?demo=1&lang=bilingual');
  const overview = page.locator('.left-column .overview-panel');
  const rows = overview.locator('.chapter-item');
  const second = rows.nth(1);
  const third = rows.nth(2);
  await expect(second.locator('.chapter-title .translated-text')).toHaveText('神经网络的层');
  // Long videos use HH:MM:SS even for early chapters.
  await rows.locator('time').evaluateAll(times => {
    for (const time of times) time.textContent = '00:' + time.textContent!.padStart(5, '0');
  });
  for (const width of [1240, 1440, 1700]) {
    await page.setViewportSize({width, height: 900});
    const layout = await second.evaluate(row => {
      const original = row.querySelector('.chapter-title .original-text')!;
      const translation = row.querySelector('.chapter-title .translated-text')!;
      const time = row.querySelector('time')!;
      return {
        pairGap: translation.getBoundingClientRect().top - original.getBoundingClientRect().bottom,
        chapterGap: row.nextElementSibling!.querySelector('.chapter-title')!.getBoundingClientRect().top - translation.getBoundingClientRect().bottom,
        emphasis: Number(getComputedStyle(original).fontWeight) > Number(getComputedStyle(translation).fontWeight),
        timeFits: time.scrollWidth <= time.clientWidth && row.scrollWidth <= row.clientWidth,
      };
    });
    expect(layout.pairGap).toBeGreaterThanOrEqual(0);
    expect(layout.pairGap).toBeLessThanOrEqual(3);
    expect(layout.chapterGap).toBeGreaterThanOrEqual(16);
    expect(layout.emphasis).toBe(true);
    expect(layout.timeFits).toBe(true);
    await expect(second.locator('.chapter-title .translated-text')).toHaveCSS('border-top-width','0px');
    await expect(third).toHaveCSS('border-top-width','1px');
  }
  await third.click();
  await expect(third).toHaveAttribute('aria-current','true');
  await expect(third.locator('.chapter-summary .translated-text')).toBeVisible();
  await expect(rows.first().locator('.chapter-summary')).toBeHidden();
  await overview.screenshot({path:'test-results/newtab-bilingual.png'});
  await page.getByRole('button',{name:'Original',exact:true}).click();
  await expect(overview.locator('.translated-text')).toHaveCount(0);
  await page.getByRole('button',{name:'Chinese',exact:true}).click();
  await expect(overview.locator('.original-text')).toHaveCount(0);
  await expect(second.locator('.chapter-title')).toHaveText('神经网络的层');
});
