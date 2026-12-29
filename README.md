<h1 align="center">
  <img src="assets/readme/tubejot.svg" width="100%" alt="TubeJot">
</h1>

<p align="center">
  <strong>给笔记加个播放键。</strong><br>
  边看视频边写 Markdown，点时间戳回到原片。<br>
  <sub>Chrome 扩展　·　YouTube　·　B 站　·　小红书</sub>
</p>

<p align="center">
  <a href="#构建与安装">安装</a> · <a href="#边看边记">侧栏</a> · <a href="#ai-笔记">AI 笔记</a> · <a href="#obsidian">Obsidian</a> · <a href="#常见问题">常见问题</a>
</p>

## 边看边记

写下「这儿没看懂，回头再看」只要三秒。回头找那一段，倒要五分钟。下次写这句话时，顺手点一下笔记旁边的小钟。

- **Timestamp** 记下当前进度。下次点这个时间，就能跳回原视频。
- **Screenshot** 截下眼前这张图，也可以顺带记下截图时间。
- **Transcript Range** 摘一段原话。摘录时开着双语字幕，笔记里就会留下两种语言。

视频照常在原网页播放。打开 Chrome 侧栏，去 **Overview** 挑一章，在 **Transcript** 搜一句话，切回 **Notes** 接着写。

想把笔记拖到第二块屏幕上？点 **Open Notes View**，保留原视频标签页就行。YouTube 视频如果允许嵌入，点 **Watch in new tab** 就能把章节、视频和双语字幕并排放在同一页。

## 构建与安装

需要 **Chrome 141+** 和 **Node.js 22.12+**。

```bash
git clone https://github.com/yzhao1616-sys/TubeJot.git
cd TubeJot
npm ci
npm run build
```

1. 打开 `chrome://extensions`，开启「开发者模式」。
2. 点击「加载已解压的扩展程序」，选择刚生成的 `dist` 文件夹。
3. 打开视频，点工具栏里的 TubeJot 图标，选 **Notes → Start with timestamps**。

自己写笔记不用注册，也不用填 API Key。要读 YouTube 字幕或用 AI，打开 **Settings → API services**。

## AI 笔记

第一次选 **Generate AI Notes**，TubeJot 会把字幕整理成一份带时间戳的笔记。遇到讲得快的地方，点知识点旁的时间，听一遍原话再改。已经有笔记了，入口在标题栏的 **AI Notes**。

**重新生成不会盖掉你的批注。** TubeJot 把 AI 原稿和你正在编辑的正文分开保存。重新生成前会问你是否覆盖原稿，成功后才换掉它。想留一份旧稿，可以先到 **… → View AI original** 下载。

生成时你可以继续写。新稿不会合并手写批注，只有选了 **Replace notes → Replace** 才会替换正文。换完又想改回去，点 **… → Restore previous notes**。本机只保留上一次替换前的正文。

## Obsidian

笔记默认保存在浏览器里。偶尔带走一份，用 **Export Markdown** 就行。

平时用 Obsidian 的话，打开 **Settings**，点 **Note storage** 旁的齿轮，选 **Sync to Obsidian**，再选库里放视频笔记的文件夹。找到同一视频的旧笔记时，先核对文件名再打开。

同步到库里的是你正在编辑的那一份。AI 原稿和替换备份留在浏览器里。截图放在 Markdown 文件旁边的 `tubejot-assets/` 目录，搬笔记时记得一起带走。

## 常见问题

<details>
<summary><strong>浏览器里已经改了，为什么 Obsidian 里还是旧的？</strong></summary>

如果底部显示 `Saved in browser · Vault sync pending`，说明改动已经存进浏览器，还没写到磁盘。

点 **Restore access → Restore folder permission**，在 Chrome 弹窗里核对文件夹并允许访问。仍然没有更新时，看看有没有截图缺失或文件冲突的提示。同步完成前，先别卸载扩展或清除浏览器数据。

</details>

<details>
<summary><strong>明明看得见字幕，为什么 Transcript 是空的？</strong></summary>

画面里的字和播放器提供的字幕轨是两回事。

- **YouTube** 需要 Supadata API Key。TubeJot 只请求已有字幕，找不到时不会自动启用付费转录。
- **B 站** 按分 P 读取字幕，有些视频需要登录。如果英文字幕印在画面顶部，可以在 Transcript 里手动扫描。识别在本机运行，可能漏字。
- **小红书** 只能读取网页播放器提供的字幕轨。

没有字幕时仍然可以手写笔记。

</details>

<details>
<summary><strong>用 AI 时，哪些内容会发出去？</strong></summary>

翻译、AI 章节概览和学习笔记使用你配置的兼容 OpenAI API 的服务，调用可能产生费用。生成学习笔记时，扩展会直接发送视频标题、简介、章节和字幕，手写正文和截图不会随这次请求发送。API Key 保存在当前 Chrome 配置里。

</details>

<details>
<summary><strong>怎么更新扩展？</strong></summary>

更新源码后运行 `npm ci` 和 `npm run build`，再到 `chrome://extensions` 点 TubeJot 的重新加载按钮。无需卸载。

</details>

## 开发

运行 `npm run dev`，打开[示例工作区](http://127.0.0.1:5173/?demo=1)或[示例侧栏](http://127.0.0.1:5173/sidepanel.html?demo=1)。测试 Chrome 侧栏、截图和文件夹授权时，请加载构建后的扩展。

<details>
<summary>类型检查和测试命令</summary>

```bash
npm run check
npm test
npx playwright install chromium
npm run test:e2e
```

</details>

更多使用细节见[产品说明](docs/PRODUCT.md)。

## 致谢

字幕分段、翻译和分析沿用了 [YouTube Digest](https://github.com/zarazhangrui/youtube-digest) 的部分实现，详见[复用记录](docs/THIRD_PARTY.md)和 [MIT 许可证](vendor/youtube-digest/LICENSE)。

B 站字幕接口来自 [Bilibili Digest](https://github.com/biuworks/bilibili-digest) 的 [API 和 WBI 模块](src/services/biliDigest/)，保留了原项目的 [MIT 许可证](public/bilibili-digest-LICENSE.txt)。画面中的英文字幕由 [Tesseract.js](https://github.com/naptha/tesseract.js) 识别。
