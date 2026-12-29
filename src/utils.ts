import type {Chapter,Language,Segment,Video,Translations} from './models';
export function ensure(condition:unknown,message:string):asserts condition{
  if(!condition)throw new Error(message);
}
export function time(seconds:number,totalMinutes=false) {
  const n = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds || 0)) : 0;
  const pad=(value:number)=>String(value%60).padStart(2,'0');
  const minutes=Math.floor(n/60);
  return (totalMinutes||minutes<60?minutes:Math.floor(minutes/60)+':'+pad(minutes))+':'+pad(n);
}
export const seconds=(stamp:string)=>stamp.split(':').reduce((a,n)=>a*60+Number(n),0);
export const parseTime=(value:string)=>/^\d+(?::[0-5]\d){1,2}$/.test(value.trim())?seconds(value):null;
const bili=/^bili-(BV[a-zA-Z0-9]{10}|av\d+)-p([1-9]\d*)$/;
const red=/^xhs-([a-f0-9]{24})$/;
export const externalVideo=(id:string)=>bili.test(id)||red.test(id);
export function videoId(input:string){
  const url=URL.parse(input);
  let id=input.trim();
  if(externalVideo(id))return id;
  if(url){
    if(url.protocol==='https:'&&url.hostname==='www.bilibili.com'){
      const code=url.pathname.match(/^\/video\/(BV[a-zA-Z0-9]{10}|av\d+)(?:\/|$)/)?.[1];
      const part=url.searchParams.get('p')||'1';
      return code&&/^[1-9]\d*$/.test(part)?'bili-'+code+'-p'+part:null;
    }
    if(url.protocol==='https:'&&url.hostname==='www.xiaohongshu.com'){
      const code=url.pathname.match(/^\/(?:explore|discovery\/item|search_result|user\/profile\/[^/]+)\/([a-f0-9]{24})\/?$/i)?.[1];
      return code?'xhs-'+code.toLowerCase():null;
    }
    if(url.hostname==='youtu.be')id=url.pathname.split('/')[1];
    else if(/^(?:www\.|m\.)?youtube\.com$/.test(url.hostname))
      id=url.searchParams.get('v')||url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/)?.[1]||'';
    else return null;
  }
  return /^[\w-]{11}$/.test(id)?id:null;
}
export function watchUrl(id:string,seconds=0){
  const b=bili.exec(id),x=red.exec(id),t=Math.floor(seconds);
  if(b)return 'https://www.bilibili.com/video/'+b[1]+'/?p='+b[2]+(t?'&t='+t:'');
  if(x)return 'https://www.xiaohongshu.com/explore/'+x[1]+(t?'?t='+t:'');
  return 'https://www.youtube.com/watch?v='+id+(t?'&t='+t+'s':'');
}
export const timestampLink = (id: string, seconds: number) => `[${time(seconds)}](${watchUrl(id, seconds)})`;
export function initialNote({id,title}:Video,chapters:Chapter[],language:Language,translated:Translations={}){
  const url=watchUrl(id);
  return `---\ntitle: ${JSON.stringify(title)}\nsource: ${url}\nvideo_id: ${id}\ntags: [tubejot]\n---\n\n<!-- tubejot:video-info -->\n${externalVideo(id)?'[打开原视频]':'![]'}(${url})\n\n<!-- /tubejot:video-info -->\n\n` +
    (chapters.length ? chapters.map((c, i) => `## ${timestampLink(id, c.timestampSeconds)} ${language === 'zh' ? translated[`chapter-${i}-title`] || c.title : c.title}\n\n\n`).join('') : '## My notes\n\n');
}
// The selected language is resolved at insertion, never again at save/export time.
export function excerptMarkdown(id: string, segments: Segment[], language: Language, translations: Translations): string {
  if (!segments.length) return '';
  ensure(language==='original'||segments.every(s=>translations[s.id]),'Translate the selected paragraphs before inserting this excerpt.');
  const {start}=segments[0],last=segments.at(-1)!;
  const body = segments.flatMap(s => language === 'original' ? [s.text] : language === 'zh' ? [translations[s.id]] : [s.text, '', translations[s.id]]);
  return `\n> [!quote] Transcript · [${time(start)}–${time(last.end??last.start)}](${watchUrl(id, start)})\n${body.map(line => `> ${line}`).join('\n')}\n\n`;
}
export function filename({title,id}:Video) { return `${title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').slice(0, 100).trim() || 'Video'} [${id.replace(/[^\w-]/g,'-')}].md`; }
export async function hash(value:string){
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}
export function download(text:string,name:string){
  const url=URL.createObjectURL(new Blob([text],{type:'text/markdown;charset=utf-8'})); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000); }
export function headings(markdown: string) {
  const found=[];let fenced=false,videoInfo=false;
  for(const {0:line,index:from} of markdown.matchAll(/^.*$/gm)) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if(/^<!-- \/?tubejot:video-info -->$/.test(line))videoInfo=!line.includes('/');
    if (!fenced && !videoInfo && /^#{1,3}\s/.test(line)) found.push({title: line.replace(/^#+\s*/, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'), from});
  } return found;
}
