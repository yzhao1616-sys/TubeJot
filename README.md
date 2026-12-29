<h1 align="center">
  <img src="assets/readme/tubejot.svg" width="100%" alt="TubeJot">
</h1>

<p align="center">
  <strong>Take Markdown notes while you watch.</strong><br>
  Click a timestamp to replay that bit.
</p>

<p align="center">
  <a href="#install">Install</a> · <a href="#captions">Captions</a> · <a href="#ai-notes">AI notes</a> · <a href="#obsidian">Obsidian</a> · <a href="#development">Dev</a>
</p>

TubeJot opens a notebook in Chrome's sidebar while you watch YouTube, Bilibili, or Xiaohongshu. You can start writing without a TubeJot account or an API key.

Ever written “watch this part again” and then spent five minutes trying to find it? That's what the little clock is for.

- **Timestamp** adds a link to the exact spot in the video.
- **Screenshot** puts the current frame in your notes. You can include the timestamp, too.
- **Transcript Range** inserts a few lines of nearby dialogue. If you're reading bilingual captions, you keep both languages.

You can search the transcript for a phrase or browse chapters in **Overview**. If you have a second monitor, use **Open Notes View** to move your notes there. Leave the video tab open.

## Install

You'll need **Chrome 141+** and **Node.js 22.12+** to build and load the extension.

```bash
git clone https://github.com/yzhao1616-sys/TubeJot.git
cd TubeJot
npm ci
npm run build
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select the `dist` folder you just built.
3. Open a video, click TubeJot in the Chrome toolbar, and open **Notes**. Choose [**Generate AI Notes**](#ai-notes) for a first draft or **Start with timestamps** to write from scratch.

On YouTube, **Watch in new tab** puts the player, chapters, notes, and transcript on one page. If the video doesn't allow embedding, stick with the sidebar.

<details>
<summary>Updating an existing install</summary>

Pull the latest changes, run `npm ci` and `npm run build`, then click **Reload** on the TubeJot card at `chrome://extensions`. Avoid uninstalling the extension if you have notes saved only in Chrome.

</details>

## Captions

### YouTube

[Get a Supadata API key](https://dash.supadata.ai/), paste it under **Settings → API services → Transcript · Supadata**, and click **Save settings**.

[Supadata's free plan](https://supadata.ai/pricing) gives you **100 credits a month**. At one credit per existing transcript, that's enough to fetch captions for **100 YouTube videos**. TubeJot [only requests existing captions](https://docs.supadata.ai/get-transcript). If a video has none, it won't start a paid transcription.

**Watching the same lecture over three evenings?** One credit covers all three. TubeJot caches the transcript by YouTube video ID in your Chrome profile. While it's cached, reopening the video, switching views, and changing the display language won't use any more Supadata credits.

Clicking **Refresh transcript** asks Supadata for a fresh copy and can cost another credit. The same goes if you clear the extension's data or open the video in a profile that doesn't have a copy yet.

### Bilibili and Xiaohongshu

Neither site needs a Supadata key.

- On **Bilibili**, TubeJot checks the current part of the video for captions. Some tracks require you to sign in. If English subtitles are baked into the top of the picture, you can scan them locally from **Transcript**.
- On **Xiaohongshu**, TubeJot reads caption tracks available in the web player. It can't extract text from the picture here.

## AI notes

Let TubeJot write the first draft. As you watch, add your own thoughts right where they belong.

1. Once the transcript loads, choose **Notes → Generate AI Notes** and pick a language. The finished draft opens in the editor.
2. Click a timestamp in the draft to replay the explanation.
3. Write your own example or question under the point it relates to. If the speaker draws a diagram, drop a screenshot right there too.

You can edit every line. To compare your notes with the latest AI draft, open **… → View AI original**.

<details>
<summary>What if I've already written notes?</summary>

Click **AI Notes** above the editor to generate a separate draft. It uses the video transcript and leaves out your comments. Close the preview to keep your notes, or choose **Replace notes → Replace** to use the draft instead. You can undo the last replacement with **… → Restore previous notes**.

If you already have an AI draft, TubeJot asks before replacing it. To keep a copy, choose **… → View AI original → Download** before regenerating.

</details>

<details>
<summary>Which service gets my data?</summary>

For translations, chapter summaries, and AI notes, set up an OpenAI-compatible provider in **Settings → API services**. Your provider may charge for requests.

When you generate notes, TubeJot sends the video title, description, available chapter markers, and transcript directly to that provider. Your own writing and screenshots stay out of the request. Chrome stores your API keys in your browser profile.

</details>

## Obsidian

By default, Chrome saves your notes and screenshots in your current profile. Use **Export Markdown** for a one-time export.

To keep working on the same file in Obsidian, go to **Settings**, click the gear beside **Note storage**, and choose **Sync to Obsidian**. Pick a folder in your vault. If TubeJot finds an existing note for the video, check the filename before opening it.

Your edits go into the Markdown file. The AI draft and the backup stay in Chrome. If you move the file, take the `tubejot-assets/` folder with it so the images still work.

<details>
<summary>Why does Obsidian still show an older version?</summary>

If you see `Saved in browser · Vault sync pending`, Chrome has your edits but the file on disk hasn't caught up.

Click **Restore access → Restore folder permission**, check the folder name, and allow access. If the file still hasn't updated, look for a missing screenshot or a conflicting edit. Keep your browser data intact until you've checked the file in Obsidian.

</details>

## Development

Run `npm run dev` to try the [sample workspace](http://127.0.0.1:5173/?demo=1) or [sample sidebar](http://127.0.0.1:5173/sidepanel.html?demo=1). Load the built extension to test Chrome's side panel, screenshots, and folder access.

<details>
<summary>Run the checks and tests</summary>

```bash
npm run check
npm test
npx playwright install chromium
npm run test:e2e
```

The Playwright config starts Vite with `npm.cmd` on Windows. On macOS or Linux, start `npm run dev` in a separate terminal before running the browser tests.

</details>

[User guide in Chinese](docs/PRODUCT.md) · [Third-party code and credits in Chinese](docs/THIRD_PARTY.md)

## Credits

TubeJot uses parts of [YouTube Digest](https://github.com/zarazhangrui/youtube-digest) for captions, translation, and analysis ([MIT license](public/youtube-digest-LICENSE.txt)), and [Bilibili Digest](https://github.com/biuworks/bilibili-digest) for Bilibili's caption API ([MIT license](public/bilibili-digest-LICENSE.txt)). [Tesseract.js](https://github.com/naptha/tesseract.js) reads English subtitles from video frames on your device.
