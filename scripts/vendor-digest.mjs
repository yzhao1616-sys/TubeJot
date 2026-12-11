import fs from 'node:fs';
const root = 'vendor/youtube-digest';
const bg = fs.readFileSync(`${root}/background.js`, 'utf8');
const panel = fs.readFileSync(`${root}/sidepanel.js`, 'utf8');
const names = ['handleFetchTranscript', 'pollTranscriptJob', 'parseLooseJson', 'handleAnalyzeTranscript', 'validateAndFixTimestamps', 'getTranslationBaseRules', 'validateTranscriptBatchRequest', 'looksLikeChineseTranslation', 'normalizeTranslatedSegmentBatch', 'handleTranslateContent', 'callAiTranslation'];
function extract(source, name) {
  const start = source.search(new RegExp(`(?:async )?function ${name}\\(`));
  if (start < 0) throw new Error(`Missing upstream function ${name}`);
  const end = source.indexOf('\n}', start) + 2;
  return source.slice(start, end);
}
fs.mkdirSync('src/services/digest', {recursive: true});
const head = fs.readFileSync(`${root}/.git/HEAD`, 'utf8').trim();
const revision = head.startsWith('ref: ') ? fs.readFileSync(`${root}/.git/${head.slice(5)}`, 'utf8').trim() : head;
const preamble = `// Adapted from YouTube Digest (${revision}), MIT. See vendor/youtube-digest/LICENSE.\n// The functions below are verbatim upstream. Only the host adapters are supplied by TubeJot.\nimport { getSettings, loadPromptSection, requestAiCompletion } from '../providers';\nconst YTD_SETTINGS = { canonicalYouTubeUrl: id => 'https://www.youtube.com/watch?v=' + id };\nconst debugLog = () => {};\n`;
fs.writeFileSync('src/services/digest/upstream.js', preamble + names.map(n => extract(bg,n)).join('\n\n') + '\nexport { ' + names.join(', ') + ' };\n');
const grouping = panel.slice(panel.indexOf('const TRANSCRIPT_SEGMENT_LIMITS'), panel.indexOf('\n}', panel.indexOf('function groupTranscriptEntries')) + 2);
fs.writeFileSync('src/services/digest/grouping.js', `// YouTube Digest ${revision}, MIT. Verbatim grouping implementation.\n` + grouping + '\nexport { groupTranscriptEntries };\n');
fs.writeFileSync('src/services/digest/version.ts', `export const DIGEST_VERSION = '${revision}';\n`);
fs.copyFileSync(`${root}/prompts/analysis.md`, 'src/services/digest/analysis.md');
fs.copyFileSync(`${root}/prompts/translation.md`, 'src/services/digest/translation.md');
console.log(`Vendored YouTube Digest ${revision}`);
