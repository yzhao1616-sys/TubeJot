# TubeJot

A Chrome extension for taking timestamped notes on YouTube, with bilingual transcripts, AI chapter summaries, screenshots, and Markdown sync to your Obsidian Vault.

当前版本：**0.2.22**。本轮业务去重与验证见 [修改记录](docs/REFACTOR-0.2.22.md)。

## 功能

- 在 YouTube 侧栏自动识别当前视频，查看字幕与章节概览。
- 支持原文、中文及双语字幕，随播放进度定位当前字幕和章节。
- 在章节之间编写 Markdown 笔记，点击时间戳跳转到对应视频位置。
- 插入视频截图与 Transcript Range；图片和字幕摘录支持整块选择、删除与撤销。
- 在侧栏和完整工作区之间切换，保留笔记、视频和播放位置。
- 笔记保存在浏览器，可导出 Markdown，或同步到授权的 Obsidian Vault 文件夹。
- 自行配置 Supadata 与兼容 OpenAI API 的 AI 服务；无须 TubeJot 账号。

## 构建与安装

需要 Node.js 22.12+ 与 Chrome 141+。

```bash
git clone https://github.com/yzhao1616-sys/TubeJot.git
cd TubeJot
npm ci
npm run build
```

1. 在 Chrome 打开 `chrome://extensions`，开启开发者模式。
2. 点击“加载已解压的扩展程序”，选择构建生成的 `dist` 文件夹。
3. 打开 YouTube 视频，点击 TubeJot 图标使用侧栏。
4. 在 **Settings → API services** 配置 Supadata API Key 和 AI 服务，再自动获取字幕、翻译与概览。
5. 如需同步 Markdown 文件，在 **Note storage** 中选择并授权自己的 Vault 文件夹。

更新源码后重新构建，再在扩展管理页重载 TubeJot。Chrome 的普通新标签页保持原有行为；TubeJot 的完整工作区由 **Watch in new tab** 打开。

## 开发与验证

```bash
npm run dev
npm run check
npm test
npx playwright install chromium
npm run test:e2e
```

开发服务：`http://127.0.0.1:5173`。示例工作区：`/?demo=1`；示例侧栏：`/sidepanel.html?demo=1`。示例内容用于本地验证。

0.2.21 已完成 TypeScript 与生产构建、51 项逻辑测试、40 项浏览器回归，以及截图、Vault、编辑权和侧栏返回等生产扩展验证；28 种页面状态的样式、布局与截图和精简前一致。真实字幕、翻译与 AI 概览需要有效的个人服务密钥；自动回归使用受控数据。

## 数据与服务

API Key 保存在当前浏览器配置中，字幕与 AI 请求直接发送到你配置的服务商。笔记与附件默认保存在浏览器；选择 Vault 后通过浏览器授权读写本地文件。TubeJot 不提供云端笔记账号或服务器。

字幕使用 Supadata 的原生字幕模式，不自动回退到付费 AI 转录。网络、字幕可用性、模型上下文与服务商限制会影响内容获取和生成。

## 项目结构

```text
src/components/       工作区、字幕、章节与设置
src/editor/           Markdown 编辑器与块交互
src/extension/        Chrome 后台与 YouTube 内容脚本
src/hooks/            笔记会话与播放器适配
src/services/         字幕、翻译、AI 与截图
src/storage/          浏览器存储、Vault 与附件
public/               Manifest、图标与播放器
scripts/              构建与扩展验证
tests/                逻辑和浏览器测试
vendor/youtube-digest/ 上游 MIT 许可证
```

## 第三方来源

部分字幕、翻译与分析逻辑基于 [YouTube Digest](https://github.com/zarazhangrui/youtube-digest) 的固定提交 `bb2f7b1aedb6b50c261c0cf35b0acc7ed631d833`，遵循上游 MIT 许可证。完整声明见 [第三方复用记录](docs/THIRD_PARTY.md) 和 [上游许可证](vendor/youtube-digest/LICENSE)；构建产物附带该许可证。其他依赖遵循各自许可证。
