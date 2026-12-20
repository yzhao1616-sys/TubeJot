import {createElement,type ReactNode} from 'react';
import {X} from 'lucide-react';

export const group=(className:string,...items:ReactNode[])=>createElement('div',{className},...items);

export function icon(label:string,onClick:()=>void,graphic:ReactNode,{key,...props}:React.ComponentProps<'button'>={}){
  return <button key={key} type="button" className={props['aria-pressed']?'icon-button active':'icon-button'} title={label} aria-label={label} onClick={onClick} {...props}>{graphic}</button>;
}
export function action(label:ReactNode,onClick:()=>void,className='text-button',disabled=false){
  return <button className={className} onClick={onClick} disabled={disabled}>{label}</button>;
}
export function toggle(label:string,checked:boolean,onClick:()=>void){
  return <button className="switch-control" type="button" role="switch" aria-checked={checked} aria-label={label} onClick={onClick}><span className="switch-track"><span/></span><span>{label}</span></button>;
}
export function Brand(){return <span className="brand" aria-label="TubeJot"><img className="brand-mark" src="/logo.svg" alt=""/><span>Tube<span className="brand-jot">Jot</span></span></span>;}
export function Dialog({title,children,onClose,wide=false}:{title:string;children:ReactNode;onClose:()=>void;wide?:boolean}){
  return <div className="dialog-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><section role="dialog" aria-modal="true" aria-label={title} className={`dialog ${wide?'wide':''}`} onKeyDown={e=>{if(e.key==='Escape')onClose();if(e.key==='Tab'){const list=e.currentTarget.querySelectorAll<HTMLElement>(':is(button,input,select,textarea):enabled,a[href]');
    const first=list[0],last=list[list.length-1];
    if(e.target===(e.shiftKey?first:last)){e.preventDefault();(e.shiftKey?last:first)?.focus();}}}}><header><h2>{title}</h2>{icon('Close dialog',onClose,<X size={18}/>,{autoFocus:true})}</header>{children}</section></div>;
}
