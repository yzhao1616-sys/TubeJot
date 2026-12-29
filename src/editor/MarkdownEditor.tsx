import {useLayoutEffect,useEffect,useRef,useState} from 'react';
import {useLatest,useReactive} from 'ahooks';
import type {useNotebook} from '../hooks/useNotebook';
import {EditorState,Transaction,StateField,Compartment,type Range} from '@codemirror/state';
import {EditorView,Decoration,WidgetType,keymap,placeholder,type DecorationSet} from '@codemirror/view';
import {markdown} from '@codemirror/lang-markdown';
import {GFM} from '@lezer/markdown';
import {languages} from '@codemirror/language-data';
import {defaultKeymap,history,historyKeymap,indentWithTab} from '@codemirror/commands';
import {getAsset} from '../storage/notes';
import {parseTime,timestampLink,videoId} from '../utils';
import './MarkdownEditor.css';

function element<K extends keyof HTMLElementTagNameMap>(tag:K,className:string,text=''){
  return Object.assign(document.createElement(tag),{className,textContent:text});
}
const heading=/^(#{1,6})\s+/;
const excerpt=/^>\s*\[!quote\]\s+Transcript\s*·/;
const inline:Record<string,string>={'==':'highlight','**':'bold','~~':'strike','`':'code','*':'italic'};
const links=/!\[([^\]]*)\]\(tubejot-assets\/([^\s)]+)\)|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
function seekTime(href:string,id:string){
  if(videoId(href)===id)return parseFloat(new URL(href).searchParams.get('t')||'0')||0;
}

// The source span is the identity of a preview. Selecting it only updates the outline.
class Preview extends WidgetType {
  constructor(readonly source:string,readonly from:number,readonly selected:boolean,readonly build:(view:EditorView)=>HTMLElement){super();}
  ignoreEvent(){return false;}
  updateDOM(root:HTMLElement,_:EditorView,old:Preview){
    if(this.source!==old.source)return false;
    if(this.from!==old.from){
      const delta=this.from-old.from;
      for(const el of [root,...root.querySelectorAll<HTMLElement>('[data-from]')]){
        el.dataset.from=String(Number(el.dataset.from)+delta);
        el.dataset.to=String(Number(el.dataset.to)+delta);
      }
    }
    root.dataset.selected=String(this.selected);
    return true;
  }
  toDOM(view:EditorView){
    const root=this.build(view);
    Object.assign(root.dataset,{from:this.from,to:this.from+this.source.length,selected:this.selected});
    return root;
  }
  destroy(root:HTMLElement){
    const url=root.querySelector('img')?.src;
    if(url)URL.revokeObjectURL(url);
  }
}
function media(alt:string,label:string){
  const root=element('span','note-image');
  Object.assign(root,{role:'img',ariaLabel:alt||'Video screenshot'});
  const img=Object.assign(new Image(),{alt,draggable:false});
  const zoom=element('button','image-zoom','⤢');
  Object.assign(zoom,{type:'button',title:label,ariaLabel:label});
  root.append(img,zoom);
  return {root,img};
}
function diagram(view:EditorView,source:string){
  const {root,img}=media('Knowledge diagram','Enlarge diagram');
  img.style.maxWidth='100%';
  const fallback=()=>{
    URL.revokeObjectURL(img.src);
    root.replaceChildren(element('pre','md-code-line',source));
    view.requestMeasure();
  };
  import('beautiful-mermaid').then(({renderMermaidSVG})=>{
    if(!root.isConnected)return;
    if(!/^(?:flowchart|graph)\s+(?:TD|TB|LR|BT|RL)\b/.test(source)||source.length>6000)return fallback();
    const svg=renderMermaidSVG(source,{font:'Arial',padding:12,fg:'#232528',bg:'#ffffff'})
      .replace(/@import[^\n]+/g,'');
    img.onload=()=>view.requestMeasure();
    img.onerror=fallback;
    img.src=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
  }).catch(fallback);
  return root;
}
function picture(view:EditorView,id:string,name:string,alt:string){
  const {root,img}=media(alt,'Enlarge screenshot');
  getAsset(id,name).then(blob=>{
    if(!root.isConnected)return;
    if(!blob){img.alt='Screenshot file is missing. Reconnect your Vault or restore the attachment.';return;}
    img.onload=()=>view.requestMeasure();
    img.src=URL.createObjectURL(blob);
  }).catch(()=>img.alt='Screenshot unavailable. Reconnect your Vault.');
  return root;
}
function anchor(label:string,href:string){
  return Object.assign(element('a',parseTime(label)===null?'note-link':'timestamp-chip',label),{href,target:'_blank',rel:'noopener noreferrer'});
}
export function StudyPreview({id,text,seek}:{id:string;text:string;seek:(at:number)=>void}){
  const root=useRef<HTMLDivElement>(null);
  const latestSeek=useLatest(seek);
  useLayoutEffect(()=>{
    const view=new EditorView({parent:root.current!,doc:text,extensions:[
      ...permissions(true),EditorView.lineWrapping,livePreview(id),
      EditorView.domEventHandlers({click({target}){
        const link=(target as HTMLElement).closest<HTMLAnchorElement>('a.timestamp-chip');
        const at=link&&seekTime(link.href,id);
        if(at==null)return false;
        latestSeek.current(at);
        return true;
      }})
    ]});
    return()=>view.destroy();
  },[id,text]);
  return <div className="study-preview" ref={root}/>;
}

function livePreview(id:string){
  function render(state:EditorState){
    const ranges:Range<Decoration>[]=[],{doc}=state,selection=state.selection.main;
    const first=1;
    function replace(from:number,to:number,build?:Preview['build'],block=false){
      const widget=build&&new Preview(state.sliceDoc(from,to),from,selection.from===from&&selection.to===to,build);
      ranges.push(Decoration.replace({widget,block,atomic:true}).range(from,to));
    }
    let fenced=false;
    for(let n=first;n<=doc.lines;n++){
      const {text,from,to}=doc.line(n);
      const style=(name:string,attributes?:Record<string,string>,pos=n===first?0:from)=>
        ranges.push(Decoration.line({class:name,attributes}).range(pos));
      const hide=(length:number,name?:string,label='')=>replace(from,from+length,name?()=>element('span',name,label):undefined);
      if(n===1&&text==='---'){
        let end=2;
        while(end<=doc.lines&&doc.line(end).text!=='---')end++;
        if(end<=doc.lines){hide(doc.line(end).to,'note-properties','Video properties');n=end;continue;}
      }
      if(!fenced&&text.trim()==='```mermaid'){
        let end=n+1;
        while(end<=doc.lines&&doc.line(end).text.trim()!=='```')end++;
        if(end<=doc.lines&&end>n+1){
          const source=state.sliceDoc(to+1,doc.line(end).from).trim();
          replace(from,doc.line(end).to,view=>diagram(view,source),true);
          n=end;
          continue;
        }
      }
      if(/^\s*(```|~~~)/.test(text)){fenced=!fenced;style('md-fence');continue;}
      if(fenced){style('md-code-line');continue;}
      if(/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(text)){hide(text.length,'note-rule');continue;}
      const matches=[...text.matchAll(links)],link=matches.find(m=>m[4]);
      if(link&&videoId(link[4])&&text.replace(excerpt,'').trim()===link[0]&&excerpt.test(text)){
        const lines:string[]=[];
        while(n<doc.lines){
          const next=doc.line(n+1).text;
          if(!next.startsWith('>')||excerpt.test(next))break;
          lines.push(next.slice(next[1]===' '?2:1)||'\u00a0');
          n++;
        }
        replace(from,doc.line(n).to,()=>{
          const root=element('div','note-excerpt'),title=element('div','md-quote md-callout','Transcript · ');
          Object.assign(root,{role:'group',ariaLabel:'Transcript range'});
          const a=anchor(link[3],link[4]),pos=from+link.index;
          Object.assign(a.dataset,{from:pos,to:pos+link[0].length});
          title.append(a);
          root.append(title,...lines.map(line=>element('div','md-quote',line)));
          return root;
        },true);
        continue;
      }
      const title=text.match(heading),quote=text.match(/^>\s*(?:\[!quote\]\s*)?/),bullet=text.match(/^\s*[-*+]\s+/);
      if(title){
        const seek=link&&seekTime(link[4],id);
        style('md-heading md-h'+title[1].length,seek===undefined?{}:{'data-seek':String(seek)});
        hide(title[0].length);
        if(link&&seek!==undefined){
          const pos=from+link.index+link[0].length;
          if(pos<to)ranges.push(Decoration.mark({tagName:'a',class:'chapter-note-link',attributes:{href:link[4]}}).range(pos,to));
        }
      }else if(quote){
        style(text.includes('[!quote]')?'md-quote md-callout':'md-quote');
        hide(quote[0].length);
      }else if(bullet)hide(bullet[0].length,'note-bullet','•');
      for(const match of matches){
        const [raw,alt,name,label,href]=match,pos=from+match.index;
        replace(pos,pos+raw.length,name?view=>picture(view,id,name,alt):()=>anchor(label,href));
        if(!name||raw!==text||n===doc.lines||!alt.startsWith('Video frame at '))continue;
        const seconds=parseTime(alt.slice(15)),next=doc.line(n+1),stamp=n+(next.text?1:2);
        if(seconds!==null&&stamp<=doc.lines&&doc.line(stamp).text===timestampLink(id,seconds)){
          style('screenshot-with-time');
          if(!next.text)style('screenshot-spacer',{},next.from);
        }
      }
      for(const m of text.matchAll(/(==|\*\*|~~|`|\*)(.+?)\1/g)){
        const i=m.index,end=i+m[0].length;
        if(matches.some(x=>i<x.index+x[0].length&&end>x.index))continue;
        const token=m[1],a=from+i+token.length,b=from+end-token.length;
        replace(from+i,a);
        ranges.push(Decoration.mark({class:'md-'+inline[token]}).range(a,b));
        replace(b,from+end);
      }
    }
    return Decoration.set(ranges,true);
  }
  return StateField.define<DecorationSet>({create:render,update:(old,tr)=>tr.docChanged||tr.selection?render(tr.state):old,
    provide:field=>[EditorView.decorations.from(field),EditorView.atomicRanges.of(view=>view.state.field(field).update({filter:(_,__,d)=>d.spec.atomic}))]});
}
const permissions=(readOnly:boolean)=>[EditorView.editable.of(!readOnly),EditorState.readOnly.of(readOnly)];
function safePosition(view:EditorView,position:number){
  const {state}=view;
  let pos=Math.max(0,Math.min(position,state.doc.length));
  for(const ranges of state.facet(EditorView.atomicRanges))ranges(view).between(pos,pos,(a,b)=>{if(a<pos&&pos<b)pos=b;});
  return pos;
}
function selectedExcerpt({selection,doc}:EditorState){
  const {from,to}=selection.main;
  return from<to&&from===doc.lineAt(from).from&&excerpt.test(doc.sliceString(from,to))&&to===doc.lineAt(to).to;
}
function selectBlock(view:EditorView,{dataset}:HTMLElement){
  view.dispatch({selection:{anchor:Number(dataset.from),head:Number(dataset.to)}});
  view.focus();
}
export function useEditor(id:string,note:ReturnType<typeof useNotebook>,seek:(n:number)=>void){
  const mount=useRef<HTMLDivElement>(null),latest=useLatest({seek,edit:note.edit});
  const [reading,setReading]=useState(0);
  const [image,setImage]=useState<HTMLImageElement>();
  const lightbox=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{if(image)lightbox.current?.showModal();},[image]);
  const readOnly=!note.editable||note.conflict!==null;
  const {markdown:insert}=note;
  const [session]=useState(()=>({view:null! as EditorView,cursor:false,access:new Compartment()}));
  const popup=useReactive({link:null as HTMLAnchorElement|null,left:0,top:0,editing:false,error:''});
  const {link,left,top,editing,error}=popup;
  const close=()=>{popup.link=null;};
  useLayoutEffect(()=>{
    const view=session.view=new EditorView({parent:mount.current!,doc:insert,selection:{anchor:0},extensions:[
      markdown({extensions:[GFM],codeLanguages:languages}),history(),EditorView.lineWrapping,
      keymap.of([{key:'Enter',run:e=>{
        const {state}=e,line=state.doc.lineAt(state.selection.main.to);
        if(state.readOnly||!selectedExcerpt(state)&&!heading.test(line.text)&&!/^!\[.*\]\(tubejot-assets\//.test(line.text))return false;
        change(line.to,line.to,'\n\n');
        return true;
      }},...defaultKeymap,...historyKeymap,indentWithTab]),
      placeholder('Write a thought…'),livePreview(id),session.access.of(permissions(readOnly)),
      EditorView.contentAttributes.of({'aria-label':'Note editor',role:'textbox','aria-multiline':'true',spellcheck:'true'}),
      EditorView.updateListener.of(update=>{
        if(update.docChanged&&!update.transactions.some(tr=>tr.isUserEvent('sync'))){
          latest.current.edit(update.state.doc.toString());
          close();
        }
        if(update.selectionSet)session.cursor=true;
        if(update.viewportChanged||update.selectionSet)setReading(update.view.viewport.from);
      }),
      EditorView.domEventHandlers({
        keydown(){close();return false;},
        mousedown({target},view){
          const el=target as HTMLElement;
          if(el.closest('a'))return true;
          close();
          const block=el.closest<HTMLElement>('.note-image,.note-excerpt');
          if(!block)return false;
          selectBlock(view,block);
          return true;
        },
        dblclick({target}){
          const img=(target as HTMLElement).closest('.note-image')?.querySelector('img');
          if(!img?.naturalWidth)return false;
          setImage(img);
          return true;
        },
        click({target},view){
          const zoom=(target as HTMLElement).closest('.image-zoom');
          if(zoom){
            const img=zoom.parentElement?.querySelector('img');
            if(img?.naturalWidth)setImage(img);
            return true;
          }
          const link=(target as HTMLElement).closest('a');
          if(!link)return false;
          const {href,dataset}=link,block=link.closest<HTMLElement>('.note-excerpt');
          const to=dataset.to?+dataset.to:view.posAtDOM(link);
          if(block)selectBlock(view,block);
          else{
            const line=view.state.doc.lineAt(to);
            view.dispatch({selection:{anchor:heading.test(line.text)?line.to:to}});
            view.focus();
          }
          const at=seekTime(href,id);
          if(at!==undefined)latest.current.seek(at);
          if(dataset.from){
            const {left,bottom}=link.getBoundingClientRect();
            Object.assign(popup,{link,editing:false,error:'',
              left:Math.max(12,Math.min(left,innerWidth-332)),top:Math.min(bottom+6,innerHeight-150)});
          }else close();
          return true;
        }
      })
    ]});
    return()=>view.destroy();
  },[]);
  useLayoutEffect(()=>{
    const view=session.view;
    if(note.currentBody()!==insert)return;
    if(view.state.doc.toString()!==insert)view.dispatch({changes:{from:0,to:view.state.doc.length,insert},
      selection:{anchor:0},annotations:Transaction.addToHistory.of(false),userEvent:'sync'});
  },[insert]);
  useEffect(()=>session.view?.dispatch({effects:session.access.reconfigure(permissions(readOnly))}),[readOnly]);
  function change(from:number,to:number,insert:string,anchor=from+insert.length,head=anchor){
    const view=session.view;
    view.dispatch({changes:{from,to,insert},selection:{anchor,head},scrollIntoView:true});
    view.focus();
  }
  function insertText(text:string,fallback:number){
    const view=session.view;
    const {state}=view,{doc}=state;
    if(state.readOnly)return;
    let pos=safePosition(view,session.cursor?state.selection.main.to:fallback);
    if(text.includes('\n')||selectedExcerpt(state)){
      const line=doc.lineAt(pos);
      if(heading.test(line.text)||line.text.startsWith('!['))pos=line.to;
      const before=doc.sliceString(0,pos),after=doc.sliceString(pos);
      const pad='\n\n';
      text=(pos?pad.slice(before.match(/\n*$/)![0].length):'')+text.trim()+pad.slice(after.match(/^\n*/)![0].length);
    }
    change(pos,pos,text);
  }
  function highlight(){
    const {state}=session.view,{from,to,empty}=state.selection.main;
    if(state.readOnly||empty)return false;
    const text=state.sliceDoc(from,to);
    if(state.sliceDoc(Math.max(0,from-2),to+2)==='=='+text+'==')change(from-2,to+2,text,from-2,to-2);
    else if(/^==[\s\S]*==$/.test(text))change(from,to,text.slice(2,-2),from,to-4);
    else change(from,to,'=='+text+'==',from+2,to+2);
    return true;
  }
  function scrollTo(position:number){
    const view=session.view;
    const anchor=safePosition(view,position);
    view.dispatch({selection:{anchor},effects:EditorView.scrollIntoView(anchor,{y:'start',yMargin:24})});
    view.focus();
  }
  function saveLink(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!link||readOnly)return;
    const from=Number(link.dataset.from),to=Number(link.dataset.to),form=new FormData(event.currentTarget);
    const label=String(form.get('label')).trim(),href=String(form.get('href')).trim();
    if(!label||!/^https?:$/.test(URL.parse(href)?.protocol??''))return popup.error='Enter link text and a valid http or https URL.';
    const text=`[${label.replace(/[\[\]\n]/g,'')}](${href.replace(/\)/g,'%29')})`;
    const {state}=session.view,{main}=state.selection;
    if(selectedExcerpt(state))change(from,to,text,main.from,main.to+text.length-to+from);
    else change(from,to,text);
  }
  const element=<div className="markdown-editor"><div className="editor-mount" ref={mount}/>
    {image&&<dialog className="screenshot-preview" ref={lightbox} aria-label={image.alt==='Knowledge diagram'?'Diagram preview':'Screenshot preview'}
      onClose={()=>{setImage(undefined);session.view.focus();}}
      onClick={e=>{if(e.target===e.currentTarget)e.currentTarget.close();}}>
      <button aria-label="Close preview" onClick={()=>lightbox.current?.close()}>×</button>
      <img src={image.src} alt={image.alt} onClick={e=>e.currentTarget.classList.toggle('actual-size')}/>
    </dialog>}{link&&<div className="note-link-popover" role="dialog" aria-label="Link" style={{left,top}}>
    {editing?<form onSubmit={saveLink}><label>Text<input name="label" defaultValue={link.textContent??''}/></label><label>URL<input name="href" defaultValue={link.href}/></label>{error&&<p role="alert">{error}</p>}<div><button type="button" onClick={close}>Cancel</button><button type="submit">Save</button></div></form>:<><a href={link.href} target="_blank" rel="noopener noreferrer">{link.href}</a><button aria-label="Copy link" onClick={()=>void navigator.clipboard.writeText(link.href).catch(()=>popup.error='Could not copy this link.')}>Copy</button>{!readOnly&&<button onClick={()=>popup.editing=true}>Edit</button>}<button aria-label="Close link" onClick={close}>×</button>{error&&<p role="alert">{error}</p>}</>}
  </div>}</div>;
  function append(text:string){
    const view=session.view;
    if(!view.dom.isConnected||view.state.readOnly)return false;
    const end=view.state.doc.length;
    view.dispatch({changes:{from:end,insert:(end?'\n\n':'')+text+'\n'}});
    return true;
  }
  return {element,append,hasFocus:()=>session.view.hasFocus,cursor:()=>session.cursor?session.view.state.selection.main.head:undefined,insert:insertText,highlight,scrollTo,reading};
}
