import type { Chapter, Language, Segment, Video } from './models';
export function time(seconds: number): string {
  const n = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds || 0)) : 0;
  return n >= 3600 ? `${Math.floor(n / 3600)}:${String(Math.floor(n / 60) % 60).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}` : `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
}
export function parseTime(value: string): number | null {
  if (!/^\d+(?::[0-5]\d){1,2}$/.test(value.trim())) return null;
  return value.trim().split(':').reduce((a, n) => a * 60 + Number(n), 0);
}
export function videoId(input: string): string | null {
  if (/^[\w-]{11}$/.test(input.trim())) return input.trim();
  try { const url = new URL(input); if (!['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'].includes(url.hostname)) return null;
    const id = url.hostname === 'youtu.be' ? url.pathname.slice(1).split('/')[0] : url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/)?.[1];
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch { return null; }
}
export const watchUrl = (id: string, seconds = 0) => `https://www.youtube.com/watch?v=${id}${seconds ? `&t=${Math.floor(seconds)}s` : ''}`;
export const timestampLink = (id: string, seconds: number) => `[${time(seconds)}](${watchUrl(id, seconds)})`;
export function initialNote(video: Video, chapters: Chapter[], language: Language, translated: Record<string, string> = {}): string {
  return `---\ntitle: ${JSON.stringify(video.title)}\nsource: ${watchUrl(video.id)}\nvideo_id: ${video.id}\ndescription: ${JSON.stringify(video.description)}\ntags: [tubejot]\n---\n\n<!-- tubejot:video-info -->\n# ${video.title}\n\n![](${watchUrl(video.id)})\n\n${video.description ? video.description + '\n\n' : ''}<!-- /tubejot:video-info -->\n\n` +
    (chapters.length ? chapters.map((c, i) => `## ${timestampLink(video.id, c.timestampSeconds)} ${language === 'zh' ? translated[`chapter-${i}-title`] || c.title : c.title}\n\n\n`).join('') : '## My notes\n\n');
}
// The selected language is resolved at insertion, never again at save/export time.
export function excerptMarkdown(id: string, segments: Segment[], language: Language, translations: Record<string, string>): string {
  if (!segments.length) return '';
  if (language !== 'original' && segments.some(s => !translations[s.id])) throw new Error('Translate the selected paragraphs before inserting this excerpt.');
  const start = segments[0].start, end = segments.at(-1)!.end ?? segments.at(-1)!.start;
  const body = segments.flatMap(s => language === 'original' ? [s.text] : language === 'zh' ? [translations[s.id]] : [s.text, '', translations[s.id]]);
  return `\n> [!quote] Transcript · [${time(start)}–${time(end)}](${watchUrl(id, start)})\n${body.map(line => `> ${line}`).join('\n')}\n\n`;
}
export function filename(video: Video) { return `${video.title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').slice(0, 100).trim() || 'Video'} [${video.id.replace(/[^\w-]/g,'-')}].md`; }
export async function hash(value: string): Promise<string> { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))].map(n => n.toString(16).padStart(2, '0')).join(''); }
export function download(blob: Blob, name: string) { const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000); }
export function headings(markdown: string) {
  const found: {title: string; from: number}[] = []; let fenced = false; let offset = 0;let videoInfo=false;
  for (const line of markdown.split('\n')) { if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if(line==='<!-- tubejot:video-info -->')videoInfo=true;
    if(line==='<!-- /tubejot:video-info -->')videoInfo=false;
    if (!fenced && !videoInfo && /^#{1,3}\s/.test(line)) found.push({title: line.replace(/^#+\s*/, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'), from: offset}); offset += line.length + 1;
  } return found;
}
