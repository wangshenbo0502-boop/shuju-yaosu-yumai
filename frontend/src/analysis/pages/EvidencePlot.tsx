import React, { useLayoutEffect, useRef, useState } from 'react';
import { formatNum } from '../dataLoader';

export type ComparisonRow = {id:string; label:string; values:number[]; description:string};
interface EvidencePlotProps {
  rows:ComparisonRow[];
  focus:string;
  choose:(id:string)=>void;
  title:string;
  unit:string;
  digits:number;
  labels?:string[];
  hidden?:number|null;
  onHidden?:(i:number|null)=>void;
}

const ink='#d6eeed',jade='#83e6d6',gold='#ffda92',coral='#ffa88d';
const bounds=(rows:ComparisonRow[])=>{
  const raw=rows.flatMap(r=>r.values);
  const low=Math.min(0,...raw),high=Math.max(0,...raw);
  const rough=(high-low||1)/5;
  const order=10**Math.floor(Math.log10(rough));
  const step=([1,1.5,2,2.5,3,4,5,6,8,10].find(s=>s*order>=rough)??10)*order;
  const start=Math.floor(low/step)*step,end=Math.ceil(high/step)*step;
  const ticks=Array.from({length:Math.round((end-start)/step)+1},(_,i)=>start+i*step);
  return {start,end,ticks};
};

// A position scale supports signed differences as well as paired samples.
// The two precipitation groups are compared within a method, never summed.
export function EvidencePlot({rows,focus,choose,title,unit,digits,labels,hidden=null,onHidden}:EvidencePlotProps){
  const ref=useRef<HTMLDivElement>(null);
  const [size,setSize]=useState({w:1080,h:430});
  const [hover,setHover]=useState('');
  const {w,h}=size;
  const small=w<650;
  const font=Math.max(small?14:17,Math.min(25,w/66,h/(rows.length*1.6)));
  const maxLength=Math.max(...rows.map(r=>r.label.length));
  const left=small?Math.min(w*.34,(maxLength+1)*font):(maxLength+1.9)*font;
  const right=small?24:font*4;
  const base=h-font*2.08,top=font*.82;
  const {start,end,ticks}=bounds(rows);
  const x=(n:number)=>left+(n-start)/(end-start||1)*(w-left-right);
  const y=(i:number)=>top+(base-top)*(i+.5)/rows.length;
  const highlighted=rows.find(row=>row.id===(hover||focus));
  useLayoutEffect(()=>{
    const el=ref.current!;
    const change=()=>{if(el.clientWidth&&el.clientHeight)setSize({w:el.clientWidth,h:el.clientHeight})};
    const observer=new ResizeObserver(change);observer.observe(el);change();
    return ()=>observer.disconnect();
  },[]);
  return <div className="insight-comparison">
    <div className="insight-plot-title">
      <b>{title}</b>
      {labels&&<div className="insight-series">
        {labels.map((label,i)=><button key={label} aria-pressed={hidden!==i} onClick={()=>onHidden?.(hidden===i?null:i)}>
          <i style={{background:i?gold:jade}}/>{label}
        </button>)}
      </div>}
    </div>
    <div className="insight-dotplane" ref={ref}>
      <svg viewBox={'0 0 '+w+' '+h} role="group" aria-label={title} fontSize={font} fill={ink}>
        {ticks.map((t,i)=><g key={i}>
          <line x1={x(t)} x2={x(t)} y1={top} y2={base}
            stroke={t===0?'#d6edeabe':'#c8ecec3b'} strokeWidth={t===0?1.5:1} strokeDasharray={t===0?undefined:'4 7'}/>
          {(!small||ticks.length<7||i%2===0||t===0)&&<text x={x(t)} y={base+font*1.48} textAnchor="middle">
            {formatNum(t,Number.isInteger(t)?0:1)}
          </text>}
        </g>)}
        {rows.map((r,i)=>{
          const pointY=y(i),active=highlighted?.id===r.id;
          const vv=r.values;
          const short=r.label.replace('国庆节、中秋节','国庆与中秋').replace('民俗风貌区','').replace('大足区棠香人家景区','棠香人家');
          const label=small?short:r.label;
          return <g key={r.id} role="button" tabIndex={0} aria-label={r.description} aria-pressed={focus===r.id}
            onPointerEnter={()=>setHover(r.id)} onPointerLeave={()=>setHover('')}
            onFocus={()=>setHover(r.id)} onBlur={()=>setHover('')}
            onClick={()=>choose(r.id)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose(r.id)}}}>
            <rect x="0" y={pointY-(base-top)/rows.length/2} width={w} height={(base-top)/rows.length} fill="transparent"/>
            <text x={left-font*.8} y={pointY+font*.35} textAnchor="end"
              fontWeight={active?660:500} fill={active?gold:ink}>{label}</text>
            <line x1={left} y1={pointY} x2={w-right} y2={pointY} stroke="#bddcd835" strokeWidth={1}/>
            {vv.length===2&&hidden===null&&<line x1={x(vv[0])} x2={x(vv[1])} y1={pointY} y2={pointY}
              stroke="#c9eae6d0" strokeWidth={1.7}/>}
            {vv.map((v,j)=>{
              const color=vv.length===2?j?gold:jade:v<0?coral:jade;
              const cx=x(v);
              const leftLabel=vv.length===2?v<vv[1-j]:cx>w-font*5;
              const text=(v>0&&vv.length===1?'+':'')+formatNum(v,digits)+unit;
              const shift=small&&vv.length===2?(j?-1:1)*font*1.7:0;
              return hidden!==j&&<g key={j} className="insight-dot" style={{transform:'translate('+cx+'px,'+pointY+'px)'}}>
                {active&&<circle r={font*.75} stroke={color} fill={color} fillOpacity=".15"/>}
                <circle r={font*(active?.43:.34)} stroke="#0a2b34" strokeWidth={1.25} fill={color}/>
                {(!small||vv.length===2)&&<text x={shift?0:(leftLabel?-1:1)*font*1.05}
                  y={shift+font*.35} textAnchor={shift?'middle':leftLabel?'end':'start'}
                  fontSize={font*.97} fill={active?color:ink} fontWeight={active?650:500}>{text}</text>}
              </g>;
            })}
          </g>;
        })}
      </svg>
    </div>
    <div className="insight-plot-caption" role="status">{highlighted?.description}</div>
  </div>;
}
