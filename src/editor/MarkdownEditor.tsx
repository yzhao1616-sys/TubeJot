import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { EditorState, EditorSelection, Transaction, StateField, Compartment, type Range } from '@codemirror/state';
import { EditorView, Decoration, WidgetType, keymap, placeholder, type DecorationSet } from '@codemirror/view';
import { markdown } from '@codemirror/lang-markdown';
import { GFM } from '@lezer/markdown';
import { languages } from '@codemirror/language-data';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { getAsset } from '../storage/notes';
import { parseTime, timestampLink, videoId } from '../utils';
import './MarkdownEditor.css';

export interface EditorHandle { insert(text:string, fallback?:number):void; highlight():void; scrollTo(position:number):void; selection():string }
interface Props {value:string;onChange:(text:string)=>void;readOnly:boolean;videoId:string;onSeek:(time:number)=>void;onReading?:(position:number)=>void}
interface LinkSelection {from:number;to:number;label:string;href:string;left:number;top:number}
function element<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text=''){
  const node=document.createElement(tag);node.className=className;node.textContent=text;return node;
}
function blockAttributes(dom:HTMLElement,from:number,to:number,selected:boolean){Object.assign(dom.dataset,{from:String(from),to:String(to),selected:String(selected)});}
function scaffoldEnd(source:string){
  const marker='<!-- /tubejot:video-info -->',end=source.indexOf(marker);
  if(source.includes('<!-- tubejot:video-info -->')&&end>=0)return end+marker.length+(source.slice(end+marker.length).match(/^\n*/)?.[0].length||0);
  return 0;
}
class LinkWidget extends WidgetType {
  constructor(readonly label:string,readonly href:string,readonly from:number,readonly to:number){super();}
  eq(other:LinkWidget){return this.label===other.label&&this.href===other.href&&this.from===other.from&&this.to===other.to;}
  toDOM(){const a=element('a',parseTime(this.label)!==null?'timestamp-chip':'note-link',this.label);Object.assign(a,{href:this.href,target:'_blank',rel:'noopener noreferrer'});Object.assign(a.dataset,{from:String(this.from),to:String(this.to)});return a;}
  ignoreEvent(){return false;}
}
class ImageWidget extends WidgetType {
  constructor(readonly name:string,readonly id:string,readonly alt:string,readonly from:number,readonly to:number,readonly selected:boolean){super();}
  eq(other:ImageWidget){return this.name===other.name&&this.id===other.id&&this.alt===other.alt&&this.from===other.from&&this.to===other.to&&this.selected===other.selected;}
  toDOM(view:EditorView){
    const figure=element('span','note-image');figure.dataset.asset=this.name;figure.dataset.note=this.id;blockAttributes(figure,this.from,this.to,this.selected);figure.contentEditable='false';figure.setAttribute('role','img');figure.setAttribute('aria-label',this.alt||'Video screenshot');
    const img=document.createElement('img');img.alt=this.alt;img.draggable=false;figure.append(img);
    void getAsset(this.id,this.name).then(blob=>{if(!figure.isConnected)return;if(blob){img.onload=()=>view.requestMeasure();img.src=URL.createObjectURL(blob);img.dataset.objectUrl=img.src;}else img.alt='Screenshot file is missing. Reconnect your Vault or restore the attachment.';}).catch(()=>{img.alt='Screenshot unavailable. Reconnect your Vault.';});return figure;
  }
  updateDOM(dom:HTMLElement){if(dom.dataset.asset!==this.name||dom.dataset.note!==this.id)return false;blockAttributes(dom,this.from,this.to,this.selected);const img=dom.querySelector('img');if(img)img.alt=this.alt;return true;}
  ignoreEvent(){return false;}
  destroy(dom:HTMLElement){const url=dom.querySelector('img')?.dataset.objectUrl;if(url)URL.revokeObjectURL(url);}
}
function transcriptBlock(state:EditorState,lineNumber:number){
  const line=state.doc.line(lineNumber),link=line.text.match(/^>\s*\[!quote\]\s+Transcript\s*·\s*(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))\s*$/);
  if(!link||!videoId(link[3]))return null;
  let end=lineNumber;
  while(end<state.doc.lines&&/^>/.test(state.doc.line(end+1).text)&&!/^>\s*\[!quote\]\s+Transcript\s*·/.test(state.doc.line(end+1).text))end++;
  const to=state.doc.line(end).to,from=line.from,linkFrom=from+line.text.indexOf(link[1]);
  return{from,to,source:state.doc.sliceString(from,to),label:link[2],href:link[3],linkFrom,linkTo:linkFrom+link[1].length,end};
}
class TranscriptWidget extends WidgetType {
  constructor(readonly block:NonNullable<ReturnType<typeof transcriptBlock>>,readonly selected:boolean){super();}
  eq(other:TranscriptWidget){return this.block.from===other.block.from&&this.block.to===other.block.to&&this.block.source===other.block.source&&this.selected===other.selected;}
  toDOM(){
    const root=element('div','note-excerpt');blockAttributes(root,this.block.from,this.block.to,this.selected);root.contentEditable='false';root.setAttribute('role','group');root.setAttribute('aria-label','Transcript range');
    const header=element('div','md-quote md-callout','Transcript · ');header.append(new LinkWidget(this.block.label,this.block.href,this.block.linkFrom,this.block.linkTo).toDOM());root.append(header);
    for(const text of this.block.source.split('\n').slice(1))root.append(element('div','md-quote',text.replace(/^>\s?/,'')||'\u00a0'));
    return root;
  }
  updateDOM(dom:HTMLElement,_view:EditorView,previous:TranscriptWidget){if(this.block.from!==previous.block.from||this.block.to!==previous.block.to||this.block.source!==previous.block.source)return false;dom.dataset.selected=String(this.selected);return true;}
  ignoreEvent(){return false;}
}
class TextWidget extends WidgetType {
  constructor(readonly className:string,readonly text=''){super();}
  toDOM(){return element('span',this.className,this.text);}
}
function livePreview(id:string){
  const decorations=(state:EditorState)=>{
    const ranges:Range<Decoration>[]=[],source=state.doc.toString(),prefixEnd=scaffoldEnd(source),selection=state.selection.main;
    const replace=(from:number,to:number,widget?:WidgetType,block=false)=>ranges.push(Decoration.replace({widget,block,atomic:true}).range(from,to));
    const lineStyle=(from:number,className:string,attributes?:Record<string,string>)=>ranges.push(Decoration.line({class:className,attributes}).range(from));
    let firstVisible=1,fenced=false;
    if(prefixEnd){replace(0,prefixEnd);firstVisible=state.doc.lineAt(prefixEnd).number;}
    for(let n=firstVisible;n<=state.doc.lines;n++){
      const line=state.doc.line(n),text=line.text,lineFrom=n===firstVisible&&prefixEnd?0:line.from;
      if(n===1&&text==='---'){
        let end=2;while(end<=state.doc.lines&&state.doc.line(end).text!=='---')end++;
        if(end<=state.doc.lines){replace(0,state.doc.line(end).to,new TextWidget('note-properties','Video properties'));n=end;continue;}
      }
      if(/^\s*(```|~~~)/.test(text)){fenced=!fenced;lineStyle(lineFrom,'md-fence');continue;}
      if(fenced){lineStyle(lineFrom,'md-code-line');continue;}
      // Older captures put a blank line before the timestamp. Keep its source editable.
      const frame=text.match(/^!\[Video frame at ([\d:]+)\]\(tubejot-assets\/[\w.-]+\)$/);
      if(frame&&n<state.doc.lines){
        const next=state.doc.line(n+1),stamp=next.text?n+1:n+2;
        const seconds=parseTime(frame[1]);
        if(seconds!==null&&stamp<=state.doc.lines&&state.doc.line(stamp).text===timestampLink(id,seconds)){
          lineStyle(lineFrom,'screenshot-with-time');
          if(!next.text)lineStyle(next.from,'screenshot-spacer');
        }
      }
      const excerpt=transcriptBlock(state,n);
      if(excerpt){replace(excerpt.from,excerpt.to,new TranscriptWidget(excerpt,selection.from===excerpt.from&&selection.to===excerpt.to),true);n=excerpt.end;continue;}
      const heading=text.match(/^(#{1,6})\s+/);
      if(heading){
        const link=text.match(/\]\((https?:\/\/[^\s)]+)\)/)?.[1],seekTime=link&&videoId(link)===id?Number.parseFloat(new URL(link).searchParams.get('t')||'0'):NaN;
        lineStyle(lineFrom,`md-heading md-h${heading[1].length}`,Number.isFinite(seekTime)?{'data-seek':String(seekTime)}:{});
        replace(line.from,line.from+heading[0].length);
        if(Number.isFinite(seekTime)){
          const linked=text.match(/\[[^\]]+\]\(https?:\/\/[^\s)]+\)/),start=linked?line.from+linked.index!+linked[0].length:line.to;
          if(start<line.to)ranges.push(Decoration.mark({tagName:'a',class:'chapter-note-link',attributes:{href:link!,'data-chapter-time':String(seekTime)}}).range(start,line.to));
        }
      }
      const quote=text.match(/^>\s*(?:\[!quote\]\s*)?/);
      if(quote){lineStyle(lineFrom,/\[!quote\]/.test(text)?'md-quote md-callout':'md-quote');replace(line.from,line.from+quote[0].length);}
      const bullet=text.match(/^\s*[-*+]\s+/);
      if(bullet)replace(line.from,line.from+bullet[0].length,new TextWidget('note-bullet','•'));
      if(/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(text)){replace(line.from,line.to,new TextWidget('note-rule'));continue;}
      const covered:{from:number;to:number}[]=[];
      for(const match of text.matchAll(/!\[([^\]]*)\]\(tubejot-assets\/([^\s)]+)\)|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g)){
        const from=line.from+match.index!,to=from+match[0].length;
        if(match[2])replace(from,to,new ImageWidget(match[2],id,match[1],from,to,selection.from===from&&selection.to===to));
        else replace(from,to,new LinkWidget(match[3],match[4],from,to));
        covered.push({from,to});
      }
      for(const match of text.matchAll(/(==|\*\*|~~|`|\*)([^\n]+?)\1/g)){
        const from=line.from+match.index!,to=from+match[0].length;if(covered.some(c=>from<c.to&&to>c.from))continue;
        const token=match[1],cls=token==='=='?'md-highlight':token==='**'?'md-bold':token==='~~'?'md-strike':token==='`'?'md-code':'md-italic';
        ranges.push(Decoration.replace({atomic:true}).range(from,from+token.length),Decoration.mark({class:cls}).range(from+token.length,to-token.length),Decoration.replace({atomic:true}).range(to-token.length,to));
      }
    }
    return Decoration.set(ranges,true);
  };
  return StateField.define<DecorationSet>({create:decorations,update:(old,tr)=>tr.docChanged||tr.selection?decorations(tr.state):old,
    provide:field=>[EditorView.decorations.from(field),EditorView.atomicRanges.of(view=>view.state.field(field).update({filter:(_from,_to,value)=>value.spec.atomic===true}))]});
}
function safePosition(editor:EditorView,position:number){
  let pos=Math.max(scaffoldEnd(editor.state.doc.toString()),Math.min(position,editor.state.doc.length));
  for(const getRanges of editor.state.facet(EditorView.atomicRanges))getRanges(editor).between(pos,pos,(from,to)=>{if(from<pos&&pos<to)pos=to;});
  return pos;
}
export const MarkdownEditor=forwardRef<EditorHandle,Props>(function MarkdownEditor(props,ref){
  const mount=useRef<HTMLDivElement>(null),view=useRef<EditorView|null>(null),current=useRef(props),hasCursor=useRef(false),editable=useRef(new Compartment()),syncing=useRef(false);
  const [link,setLink]=useState<LinkSelection|null>(null),[editingLink,setEditingLink]=useState(false),[linkError,setLinkError]=useState('');current.current=props;
  useEffect(()=>{
    const editor=new EditorView({parent:mount.current!,state:EditorState.create({doc:current.current.value,selection:{anchor:scaffoldEnd(current.current.value)},extensions:[
      markdown({extensions:[GFM],codeLanguages:languages}),history(),keymap.of([{key:'Enter',run:e=>{
        if(current.current.readOnly)return false;
        const selection=e.state.selection.main,line=e.state.doc.lineAt(selection.to);
        const excerpt=transcriptBlock(e.state,e.state.doc.lineAt(selection.from).number);
        if((excerpt&&selection.from===excerpt.from&&selection.to===excerpt.to)||(/^#{1,6}\s/.test(line.text)||/^!\[.*\]\(tubejot-assets\//.test(line.text))){
          const pos=excerpt&&selection.from===excerpt.from&&selection.to===excerpt.to?excerpt.to:line.to;e.dispatch({changes:{from:pos,insert:'\n\n'},selection:{anchor:pos+2},scrollIntoView:true});return true;
        }
        return false;
      }},...defaultKeymap,...historyKeymap,indentWithTab]),EditorView.lineWrapping,
      placeholder('Write a thought…'),livePreview(props.videoId),
      editable.current.of([EditorView.editable.of(!props.readOnly),EditorState.readOnly.of(props.readOnly)]),
      EditorView.contentAttributes.of({'aria-label':'Note editor',role:'textbox','aria-multiline':'true',spellcheck:'true'}),
      EditorView.updateListener.of(update=>{
        if(update.docChanged&&!syncing.current){current.current.onChange(update.state.doc.toString());setLink(null);}
        if(update.selectionSet)hasCursor.current=true;
        if(update.viewportChanged||update.selectionSet)current.current.onReading?.(update.view.viewport.from);
      }),
      EditorView.domEventHandlers({mousedown:(event,e)=>{
        const target=event.target as HTMLElement,node=target.closest<HTMLElement>('.note-image,.note-excerpt');
        if(target.closest('.note-excerpt a[data-from]')){event.preventDefault();return true;}
        if(node){event.preventDefault();e.dispatch({selection:EditorSelection.single(Number(node.dataset.from),Number(node.dataset.to))});e.focus();setLink(null);return true;}
        if(target.closest('a[data-from],a[data-chapter-time]')){event.preventDefault();return true;}
        setLink(null);return false;
      },click:(event,e)=>{
        const chapter=(event.target as HTMLElement).closest<HTMLAnchorElement>('a[data-chapter-time]');
        if(chapter){event.preventDefault();const pos=e.posAtDOM(chapter),line=e.state.doc.lineAt(pos);e.dispatch({selection:{anchor:line.to}});e.focus();setLink(null);current.current.onSeek(Number(chapter.dataset.chapterTime));return true;}
        const anchor=(event.target as HTMLElement).closest<HTMLAnchorElement>('a[data-from]');if(!anchor)return false;
        event.preventDefault();const from=Number(anchor.dataset.from),to=Number(anchor.dataset.to),rect=anchor.getBoundingClientRect(),line=e.state.doc.lineAt(to);
        const excerpt=anchor.closest<HTMLElement>('.note-excerpt');
        e.dispatch({selection:excerpt?EditorSelection.single(Number(excerpt.dataset.from),Number(excerpt.dataset.to)):{anchor:/^#{1,6}\s/.test(line.text)?line.to:to}});e.focus();
        setLink({from,to,label:anchor.textContent||'',href:anchor.href,left:Math.max(12,Math.min(rect.left,innerWidth-332)),top:Math.min(rect.bottom+6,innerHeight-150)});setEditingLink(false);setLinkError('');
        if(videoId(anchor.href)===props.videoId)current.current.onSeek(Number.parseFloat(new URL(anchor.href).searchParams.get('t')||'0')||0);
        return true;
      },keydown:()=>{setLink(null);return false;}}),
    ]})});view.current=editor;return()=>{editor.destroy();view.current=null;};
  },[props.videoId]);
  useEffect(()=>{const e=view.current;if(e&&e.state.doc.toString()!==props.value){syncing.current=true;try{e.dispatch({changes:{from:0,to:e.state.doc.length,insert:props.value},selection:{anchor:scaffoldEnd(props.value)},annotations:Transaction.addToHistory.of(false)});}finally{syncing.current=false;}}},[props.value]);
  useEffect(()=>{view.current?.dispatch({effects:editable.current.reconfigure([EditorView.editable.of(!props.readOnly),EditorState.readOnly.of(props.readOnly)])});},[props.readOnly]);
  useImperativeHandle(ref,()=>({
    insert(text,fallback){
      const e=view.current;if(!e||current.current.readOnly)return;
      let from=safePosition(e,hasCursor.current?e.state.selection.main.to:fallback??e.state.doc.length),insert=text;
      const selection=e.state.selection.main,excerpt=transcriptBlock(e.state,e.state.doc.lineAt(selection.from).number),selectedExcerpt=excerpt&&selection.from===excerpt.from&&selection.to===excerpt.to;
      if(text.includes('\n')||selectedExcerpt){
        const line=e.state.doc.lineAt(from);if(/^#{1,6}\s|^!\[/.test(line.text))from=line.to;
        const before=e.state.doc.sliceString(0,from),after=e.state.doc.sliceString(from);
        insert=(before.endsWith('\n\n')||!before?'':before.endsWith('\n')?'\n':'\n\n')+text.trim()+(after.startsWith('\n\n')?'':after.startsWith('\n')?'\n':'\n\n');
      }
      e.dispatch({changes:{from,insert},selection:{anchor:from+insert.length},scrollIntoView:true});e.focus();
    },
    highlight(){const e=view.current;if(!e||current.current.readOnly)return;const {from,to}=e.state.selection.main;if(from===to)return;const before=e.state.doc.sliceString(Math.max(0,from-2),from),after=e.state.doc.sliceString(to,to+2),selected=e.state.sliceDoc(from,to);
      if(before==='=='&&after==='==')e.dispatch({changes:[{from:from-2,to:from},{from:to,to:to+2}],selection:{anchor:from-2,head:to-2}});
      else if(selected.startsWith('==')&&selected.endsWith('=='))e.dispatch({changes:{from,to,insert:selected.slice(2,-2)},selection:{anchor:from,head:to-4}});
      else e.dispatch({changes:[{from,insert:'=='},{from:to,insert:'=='}],selection:{anchor:from+2,head:to+2}});e.focus();},
    scrollTo(position){const e=view.current;if(e){const pos=safePosition(e,position);e.dispatch({selection:{anchor:pos},effects:EditorView.scrollIntoView(pos,{y:'start',yMargin:24})});e.focus();}},
    selection(){const e=view.current;return e?e.state.sliceDoc(e.state.selection.main.from,e.state.selection.main.to):'';},
  }),[]);
  const saveLink=(event:React.FormEvent<HTMLFormElement>)=>{
    event.preventDefault();if(!link||!view.current||props.readOnly)return;
    const fields=new FormData(event.currentTarget),label=String(fields.get('label')||'').trim(),href=String(fields.get('href')||'').trim();
    try{if(!/^https?:$/.test(new URL(href).protocol)||!label)throw new Error();}catch{setLinkError('Enter link text and a valid http or https URL.');return;}
    const insert=`[${label.replace(/[\[\]\n]/g,'')}](${href.replace(/\)/g,'%29')})`;
    const excerpt=transcriptBlock(view.current.state,view.current.state.doc.lineAt(link.from).number);
    view.current.dispatch({changes:{from:link.from,to:link.to,insert},selection:excerpt?EditorSelection.single(excerpt.from,excerpt.to+insert.length-(link.to-link.from)):{anchor:link.from+insert.length}});view.current.focus();setLink(null);
  };
  return <div className="markdown-editor"><div className="editor-mount" ref={mount}/>{link&&<div className="note-link-popover" role="dialog" aria-label="Link" style={{left:link.left,top:link.top}}>
    {editingLink?<form onSubmit={saveLink}><label>Text<input name="label" defaultValue={link.label}/></label><label>URL<input name="href" defaultValue={link.href}/></label>{linkError&&<p role="alert">{linkError}</p>}<div><button type="button" onClick={()=>setLink(null)}>Cancel</button><button type="submit">Save</button></div></form>:<><a href={link.href} target="_blank" rel="noopener noreferrer">{link.href}</a><button type="button" aria-label="Copy link" onClick={()=>void navigator.clipboard.writeText(link.href).catch(()=>setLinkError('Could not copy this link.'))}>Copy</button>{!props.readOnly&&<button type="button" onClick={()=>setEditingLink(true)}>Edit</button>}<button type="button" aria-label="Close link" onClick={()=>setLink(null)}>×</button>{linkError&&<p role="alert">{linkError}</p>}</>}
  </div>}</div>;
});
