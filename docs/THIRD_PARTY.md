# 第三方实现与复用记录

## YouTube Digest

- Repository: <https://github.com/zarazhangrui/youtube-digest>
- 固定提交：`bb2f7b1aedb6b50c261c0cf35b0acc7ed631d833`
- 上游 Manifest version：`1.2.0`
- 完整的 [MIT 许可证](../public/youtube-digest-LICENSE.txt) 随扩展打包至 `dist/youtube-digest-LICENSE.txt`。
- `scripts/vendor-digest.mjs` 从上述固定提交下载并提取所需函数，`src/services/digest/upstream.js` 与 `grouping.js` 的业务函数保留上游原文；配置读取、网络服务和 Prompt 文件加载由 TubeJot 宿主适配。
- 0.2.21 移除不参与构建或运行的完整参考扩展副本，保留许可证、实际使用的函数和 Prompt。普通构建直接使用已保存的代码；只有显式运行 `node scripts/vendor-digest.mjs` 重新生成时才下载固定版本的四个上游文件。

复用函数：`handleFetchTranscript`、`pollTranscriptJob`、`parseLooseJson`、`handleAnalyzeTranscript`、`validateAndFixTimestamps`、`getTranslationBaseRules`、`validateTranscriptBatchRequest`、`looksLikeChineseTranslation`、`normalizeTranslatedSegmentBatch`、`handleTranslateContent`、`callAiTranslation`、`groupTranscriptEntries` 及其分组辅助函数。

2026-12-10 补充：认真对照 `sidepanel.js` 的 `checkCurrentTab`、`startDigest` 和后台 `getPlayerVideoDetails`。`src/services/youtube.ts` 按上游主世界读取 `#movie_player.getPlayerResponse().videoDetails` 的方法适配，优先使用真实频道与完整介绍；启动和视频切换按“字幕先显示，Overview 随后自动生成”组织。已有标签页无接收器时的幂等注入、旧连接清理和 React 请求代际保护由 TubeJot 实现。默认 DeepSeek 模型和 non-thinking 设置与该上游版本对齐，已保存的自定义配置不会自动改写。

配套 Prompt：`prompts/analysis.md` 和 `prompts/translation.md` 完整复制。Overview 原结构为 `chapters`、`keyQuotes`、`keyMoments`；章节字段保留 `title`、`summary`、`timestamp`、`timestampSeconds`。缓存版本、语言、来源、配置指纹属于应用缓存元数据，不写入 Overview Schema。

**锁定版本与旧设计措辞的差异：** 该提交在字幕请求中明确使用 `mode=native`，并注明不自动回退到付费 AI 转录。TubeJot 原样沿用这个实际策略；没有自行开启额外付费转录。字幕 206/404 时明确显示无原生字幕，笔记仍可使用。

宿主适配包括 React 呈现、双播放器接口、OpenAI-compatible 服务配置、缓存、中文翻译缓存、原生章节优先、Markdown 笔记、编辑权、Vault 与截图。未复制上游 DOM 操作、笔记产品模型或完整扩展入口。

## Bilibili Digest

B 站字幕读取复用了 [Bilibili Digest](https://github.com/biuworks/bilibili-digest) 的 [API 与 WBI 模块](../src/services/biliDigest/)。完整的 [MIT 许可证](../public/bilibili-digest-LICENSE.txt) 随扩展打包至 `dist/bilibili-digest-LICENSE.txt`。

## 平台实现参考

- [Chrome Side Panel API](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)：原生侧边栏与点击手势入口。
- [YouTube IFrame Player API](https://developers.google.com/youtube/iframe_api_reference)：0.2.7 使用打包的本地控制器，通过 `postMessage` 与跨域 YouTube iframe 通信；校验来源窗口、YouTube origin 和父页面 token。扩展页仅执行本地脚本，不加载远端 SDK。移除会传递到 YouTube 子框架的祖先 sandbox，以恢复其必需的缓存 API。
- [YouTube Embedded Player 身份要求](https://developers.google.com/youtube/terms/required-minimum-functionality#youtube-embedded-player-and-video-playback)：扩展页默认不发送 HTTP Referer，因此对当前工作区标签页内的 YouTube embed 子框架配置会话规则，使用扩展 app ID 的 HTTPS 形式提供客户端身份。规则不修改用户正常浏览的 YouTube 视频请求，标签页关闭即移除。
- [Chromium 扩展错误 153 讨论及 DNR 示例](https://groups.google.com/a/chromium.org/g/chromium-extensions/c/OUJad0q-d_g)：身份标识适配的实现参考；真实网络下的播放仍需验收。

其他依赖的版本固定于 `package-lock.json`，许可证遵循各包自身声明。TubeJot 未引入后端账号系统或云端笔记数据库。
