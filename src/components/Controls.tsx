import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { X } from 'lucide-react';
export function IconButton({label,children,active,...props}:ButtonHTMLAttributes<HTMLButtonElement>&{label:string;children:ReactNode;active?:boolean}){
  return <button type="button" className={`icon-button ${active?'active':''}`} title={label} aria-label={label} aria-pressed={active} {...props}>{children}</button>;
}
export function Switch({checked,onChange,label,disabled=false}:{checked:boolean;onChange:()=>void;label:string;disabled?:boolean}){
  return <button className="switch-control" type="button" role="switch" aria-checked={checked} aria-label={label} onClick={onChange} disabled={disabled}><span className="switch-track"><span/></span><span>{label}</span></button>;
}
export function Brand(){return <span className="brand" aria-label="TubeJot"><img className="brand-mark" src="/logo.svg" alt=""/><span>Tube<span className="brand-jot">Jot</span></span></span>;}
export function Dialog({title,children,onClose,wide=false}:{title:string;children:ReactNode;onClose:()=>void;wide?:boolean}){
  return <div className="dialog-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><section role="dialog" aria-modal="true" aria-label={title} className={`dialog ${wide?'wide':''}`} onKeyDown={e=>{if(e.key==='Escape')onClose();if(e.key==='Tab'){const els=e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href],textarea');const first=els[0],last=els[els.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}}}><header><h2>{title}</h2><IconButton label="Close dialog" onClick={onClose} autoFocus><X size={18}/></IconButton></header>{children}</section></div>;
}
