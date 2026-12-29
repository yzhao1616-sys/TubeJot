import type {Chapter,Video} from '../models';
import {externalVideo,initialNote,parseTime,time,timestampLink,videoId,watchUrl} from '../utils';

type Cue={start:number;text:string};
const info='<!-- tubejot:video-info -->';
const endInfo='<!-- /tubejot:video-info -->';
const appendix='\n\n<!-- tubejot:transcript -->\n';
const endTranscript='\n<!-- /tubejot:transcript -->';

// The editor only owns the body. Keep the original disk text for conflict checks.
export function parts(text:string){
  text=text.replaceAll('\r\n','\n');
  const end=text.indexOf(endInfo);
  if(end<0||!text.startsWith('---\n')||!text.slice(0,end).includes(info))
    return {header:'',body:text,footer:''};
  const start=end+endInfo.length+(text.startsWith('\n\n',end+endInfo.length)?2:0);
  const tail=text.lastIndexOf(appendix);
  const split=tail>=start&&text.trimEnd().endsWith(endTranscript)?tail:text.length;
  return {header:text.slice(0,start),body:text.slice(start,split),footer:text.slice(split)};
}

function chapterList(body:string,id:string,chapters:Chapter[]){
  const titles=new Map<number,string>();
  for(const [,stamp,url,title] of body.matchAll(/^## \[([:\d]+)\]\((https?:\/\/[^)]+)\)[ \t]+(.+)$/gm)){
    const at=parseTime(stamp);
    if(at!==null&&videoId(url)===id)titles.set(at,title.trim());
  }
  for(const c of chapters){
    const at=Math.floor(c.timestampSeconds);
    if(!titles.has(at))titles.set(at,c.title);
  }
  return [...titles].sort(([a],[b])=>a-b);
}

function transcript(id:string,chapters:[number,string][],cues:Cue[]){
  const lines=['## Transcript'];
  let index=-1;
  for(const cue of cues){
    const previous=index;
    while(index+1<chapters.length&&chapters[index+1][0]<=cue.start)index++;
    if(previous!==index){
      const [at,title]=chapters[index];
      lines.push('### '+timestampLink(id,at)+' '+title);
    }
    lines.push(timestampLink(id,cue.start)+' '+cue.text.replace(/\s+/g,' ').trim());
  }
  return appendix+'\n'+lines.join('\n\n')+'\n'+endTranscript+'\n';
}

export function vaultMarkdown(text:string,video:Video,chapters:Chapter[],cues:Cue[]){
  const {id}=video;
  const {header,body,footer}=parts(text);
  // A separately authored Vault file may have its own YAML and structure.
  if(!header&&body.startsWith('---\n'))return text;
  const front=header||parts(initialNote(video,[],'original')).header;
  const properties=front.slice(0,front.indexOf(info)).replace(/^description: "(?:[^"\\]|\\.)*"\n/m,'');
  const list=chapterList(body,id,chapters);
  if(!chapters.length&&!externalVideo(id)){
    for(const [,stamp,title] of header.matchAll(/^- \[([\d:]+) (.+)\]\(https:\/\/www\.youtube\.com\/watch\?v=/gm)){
      const at=parseTime(stamp);
      if(at!==null&&!list.some(([n])=>n===at))list.push([at,title.replace(/\\([\[\]])/g,'$1')]);
    }
    list.sort(([a],[b])=>a-b);
  }
  const links=list.map(([at,title])=>'- ['+time(at)+' '+title.replace(/([\[\]])/g,'\\$1')+']('+watchUrl(id,at)+')');
  const index=links.length?'## Chapters\n\n'+links.join('\n')+'\n\n':'';
  const top=properties+info+'\n\n'+(externalVideo(id)?'[打开原视频]':'![]')+'('+watchUrl(id)+')\n\n'+index+endInfo+'\n\n';
  return top+body+(cues.length?transcript(id,list,cues):footer);
}
