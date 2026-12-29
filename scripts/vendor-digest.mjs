import fs from 'node:fs';
const revision = fs.readFileSync('src/services/digest/version.ts', 'utf8').match(/DIGEST_VERSION = '([a-f0-9]{40})'/)?.[1];
if (!revision) throw new Error('Missing pinned YouTube Digest revision');
const sources = await Promise.all(['background.js','sidepanel.js','prompts/analysis.md','prompts/translation.md'].map(async file => {
  const response = await fetch(`https://raw.githubusercontent.com/zarazhangrui/youtube-digest/${revision}/${file}`);
  if (!response.ok) throw new Error(`Cannot fetch pinned ${file}: ${response.status}`);
  return response.text();
}));
const [bg, panel, analysis, translation] = sources;
const names = ['handleFetchTranscript', 'pollTranscriptJob', 'parseLooseJson', 'handleAnalyzeTranscript', 'validateAndFixTimestamps', 'getTranslationBaseRules', 'validateTranscriptBatchRequest', 'looksLikeChineseTranslation', 'normalizeTranslatedSegmentBatch', 'handleTranslateContent', 'callAiTranslation'];
function extract(source, name) {
  const start = source.search(new RegExp(`(?:async )?function ${name}\\(`));
  if (start < 0) throw new Error(`Missing upstream function ${name}`);
  const end = source.indexOf('\n}', start) + 2;
  return source.slice(start, end);
}
fs.mkdirSync('src/services/digest', {recursive: true});
const preamble = `// Adapted from YouTube Digest (${revision}), MIT. See public/youtube-digest-LICENSE.txt.\n// The functions below are verbatim upstream. Only the host adapters are supplied by TubeJot.\nimport { getSettings, loadPromptSection, requestAiCompletion } from '../providers';\nconst YTD_SETTINGS = { canonicalYouTubeUrl: id => 'https://www.youtube.com/watch?v=' + id };\nconst debugLog = () => {};\n`;
fs.writeFileSync('src/services/digest/upstream.js', preamble + names.map(n => extract(bg,n)).join('\n\n') + '\nexport { ' + names.join(', ') + ' };\n');
const grouping = panel.slice(panel.indexOf('const TRANSCRIPT_SEGMENT_LIMITS'), panel.indexOf('\n}', panel.indexOf('function groupTranscriptEntries')) + 2);
fs.writeFileSync('src/services/digest/grouping.js', `// YouTube Digest ${revision}, MIT. Verbatim grouping implementation.\n` + grouping + '\nexport { groupTranscriptEntries };\n');
fs.writeFileSync('src/services/digest/version.ts', `export const DIGEST_VERSION = '${revision}';\n`);
fs.writeFileSync('src/services/digest/analysis.md', analysis);
fs.writeFileSync('src/services/digest/translation.md', translation);
console.log(`Vendored YouTube Digest ${revision}`);
