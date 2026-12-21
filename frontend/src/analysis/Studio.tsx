import React from 'react';
import { ArrowRight,ChevronDown } from 'lucide-react';

export function Heading<T extends string>({title, tabs, active, change, children}:{title:string;tabs:Record<T,string>;active:T;change:(t:T)=>void;children?:React.ReactNode}) {
 return <div className="folio-head">
   <h1>{title}</h1>
   <div className="folio-tabs">{(Object.keys(tabs) as T[]).map(k=>
     <button key={k} aria-pressed={active===k} onClick={()=>change(k)}>{tabs[k]}</button>)}</div>
   <div className="folio-acts">{children}</div>
 </div>
}
export function Pick({label,value,change,children}:{label:string;value:string;change:(v:string)=>void;children:React.ReactNode}){
 return <label className="folio-pick"><span>{label}</span><select aria-label={label} value={value} onChange={e=>change(e.currentTarget.value)}>{children}</select><ChevronDown size={17}/></label>
}
export function Steps<T extends string|number>({value,items,change,unit='',label}:{value:T;items:readonly T[];change:(n:T)=>void;unit?:string;label:string}){
 return <div className="folio-step" role="group" aria-label={label}>{items.map(n=><button key={n} aria-pressed={n===value} onClick={()=>change(n)}>{n}{unit}</button>)}</div>
}
export function Next({children,go}:{children:React.ReactNode;go:()=>void}){
 return <button className="folio-next" onClick={go}>{children}<ArrowRight size={21}/></button>
}
export function Metric({value,unit,caption}:{value:React.ReactNode;unit:string;caption:string}){
 return <div className="folio-metric"><span>{caption}</span><strong>{value}<small>{unit}</small></strong></div>
}

