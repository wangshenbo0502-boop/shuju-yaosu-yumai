import {useId,useLayoutEffect,useRef,useState} from 'react';
import type {InsightsBundle} from '../types';
import {formatNum,formatSignedNum} from '../dataLoader';
import './revisionWaterfall.css';

type Revision=InsightsBundle['revisions18'][number];
type Props={
  rows:Revision[];level:'景区'|'辖区';first:number;last:number;
  focus:string;choose:(id:string)=>void;
};
const jade='#71f1cc',coral='#ffac88',gold='#ffde9a',ink='#d6eeef';
const compact=(name:string)=>name.replace('民俗风貌区','').replace('大足区棠香人家景区','棠香人家').replace('大足大有田园','大有田园').replace('重庆园博园','园博园');
const fmt=(v:number)=>v===0?'0':formatSignedNum(v).replace('-','−');

// The two banks share the same scale: a cumulative change of zero is the first
// publication. Only the independently reconciled rows of ONE level are used.
export function RevisionWaterfall({rows,level,first,last,focus,choose}:Props){
  const id='rw'+useId().replace(/[^a-zA-Z0-9]/g,'');
  const root=useRef<HTMLDivElement>(null);
  const [{w,h},resize]=useState({w:1200,h:440});
  const [hover,setHover]=useState('');
  useLayoutEffect(()=>{
    const node=root.current!;
    const measure=()=>resize({w:Math.max(node.clientWidth,1),h:Math.max(node.clientHeight,1)});
    measure();const observer=new ResizeObserver(measure);observer.observe(node);
    return ()=>observer.disconnect();
  },[]);
  const name=(r:Revision)=>level==='景区'?r.公示名称:r.区县;
  const label=(r:Revision)=>name(r)+' · 首见 '+formatNum(r.首见人次)+' 人次 · 修订 '+formatNum(r.人次)+' 人次 · '+fmt(r.变化)+' 人次';
  const current=rows.find(r=>r.序列===(hover||focus))??rows[0];
  const totals=[0];
  for(const r of rows)totals.push(totals.at(-1)!+r.变化);
  if(!current||last-first!==totals.at(-1)||rows.some(r=>r.人次-r.首见人次!==r.变化))
    return <p>暂时无法核对全市修订合计，请查看公示修订记录。</p>;
  const small=w<710,tiny=w<530;
  const f=Math.max(tiny?12:small?14:16,Math.min(26,w/64,h/17.5));
  const left=tiny?3:4.05*f,right=tiny?3:.8*f;
  const dx=(w-left-right)/(rows.length+2);
  const tx=Math.min(dx*.23,h*.14),ty=-Math.min(dx*.205,h*.106);
  const x=(i:number)=>left+dx*(i+.5);
  const top=f*2.21-ty,bottom=h-f*(tiny?3.05:2.63);
  const high=Math.max(0,...totals),low=Math.min(0,...totals);
  const y=(v:number)=>top+(high-v)*(bottom-top)/Math.max(1,high-low);
  const base=h-f*(tiny?2.38:1.68);
  const url=(key:string)=>'url(#'+id+key+')';
  // Smooth folds are guides between cumulative levels. They have no readout
  // of their own. Each interactive column is a single published revision.
  const folds=rows.map((r,i)=>{
    const cx=x(i+1)-tx*.5,span=dx*.42;
    const a=cx-span,b=cx+span,v=y(totals[i]),u=y(totals[i+1]);
    const rise=r.变化>0;
    const edge=(t:number,reverse=false)=>{
      const start=reverse?b:a,end=reverse?a:b;
      const from=reverse?u:v,to=reverse?v:u;
      return (start+t*tx)+' '+(from+t*ty)+' C '+(cx+t*tx)+' '+(from+t*ty)+' '+(cx+t*tx)+' '+(to+t*ty)+' '+(end+t*tx)+' '+(to+t*ty);
    };
    return {cx,a,b,v,u,rise,edge,r,color:rise?jade:coral};
  });
  const start=x(0)-dx*.32-tx*.5,end=x(rows.length+1)+dx*.32-tx*.5;
  const profile=(t:number)=>'M '+(start+t*tx)+' '+(y(0)+ty*t)+' '+folds.map(p=>'L '+p.edge(t)).join(' ')+' L '+(end+t*tx)+' '+(y(last-first)+ty*t);
  const step=1000;
  const ticks=Array.from({length:1+Math.floor(-low/step)},(_,i)=>-step*i);
  const totalSize=tiny?Math.min(14,dx/3.8):Math.min(f*1.25,dx/3.8);
  return <div className="insight-comparison rw-chart">
    <div className="insight-plot-title">
      <b>12 月 18 日 · 累计修订（人次）</b>
      <div className="rw-key"><span style={{color:jade}}>上调</span><span style={{color:coral}}>下调</span></div>
    </div>
    <div ref={root} className="rw-plane">
      <svg width={w} height={h} viewBox={'0 0 '+w+' '+h} fill={ink} fontSize={f} textAnchor="middle" role="group"
        aria-label={'12 月 18 日'+level+'公示修订瀑布图。全市由 '+formatNum(first)+' 人次变为 '+formatNum(last)+' 人次。'}>
        <defs>
          <linearGradient id={id+'wall'} x1="0" y1="0" x2=".05" y2="1">
            <stop stopColor="#407d9a" stopOpacity=".63"/><stop offset=".48" stopColor="#174d65" stopOpacity=".5"/>
            <stop offset="1" stopColor="#112d40" stopOpacity=".09"/>
          </linearGradient>
          <linearGradient id={id+'ledge'} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#afdcdb"/><stop offset=".35" stopColor="#4e96a5"/><stop offset="1" stopColor="#337487"/>
          </linearGradient>
          {(['gain','loss'] as const).map((k,i)=><linearGradient key={k} id={id+k}>
            <stop stopColor={i?coral:jade}/><stop offset=".18" stopColor={i?'#e78560':'#31d1b6'}/>
            <stop offset=".48" stopColor={i?'#a33e46':'#157680'}/><stop offset=".77" stopColor={i?'#e57657':'#1fc6a2'}/>
            <stop offset="1" stopColor={i?'#ffcd95':'#a4f4d0'}/>
          </linearGradient>)}
          <clipPath id={id+'mask'}><path d={profile(0)+' V '+base+' H '+start+' Z'}/></clipPath>
        </defs>
        {ticks.map((v,i)=><g key={i}>
          <path d={'M '+left+' '+y(v)+' h '+(w-left-right)} stroke={i?'#bedde13b':'#c2e0d875'} strokeDasharray={i?'4 7':undefined}/>
          {!tiny&&<text x={left-f*.46} y={y(v)+f*.32} textAnchor="end" fill="#b7d1d6" fontSize={f*.92}>{fmt(v)}</text>}
        </g>)}
        {folds.map(({r},i)=><line key={r.序列} x1={x(i+1)} x2={x(i+1)} y1={y(0)+ty} y2={base}
          stroke={r===current?'#ffe0a175':'#b5dfe81d'} strokeDasharray="3 6"/>)}
        <g key={level} className="rw-surface">
          <g clipPath={url('mask')}>
            <rect x={start} y={y(high)} width={end-start} height={base-y(high)} fill={url('wall')}/>
            {Array.from({length:17},(_,i)=><path key={i} d={profile(0)}
              transform={'translate(0 '+base*(i+1)/18+') scale(1 '+(1-(i+1)/18)+')'} fill="none"
              stroke={i%3===2?'#b1e7ef3a':'#c3edee1c'}/>)}
            {folds.map(({a,b,r,color})=><rect key={r.序列} x={a} width={b-a} y={0} height={base}
              fill={color} opacity={r===current?.12:.042}/>)}
          </g>
          {totals.map((v,i)=>{
            const a=folds[i-1]?.b??start,b=folds[i]?.a??end;
            return <path key={i} d={'M '+a+' '+y(v)+' h '+(b-a)+' l '+tx+' '+ty+' h '+(a-b)+' Z'}
              fill={url('ledge')} stroke="#bfdde7" strokeWidth={.85}/>;
          })}
          {folds.map(({r,edge,rise,color})=><path key={r.序列} d={'M '+edge(0)+' L '+edge(1,true)+' Z'}
            fill={url(rise?'gain':'loss')} stroke={color} strokeWidth={1.3}/>)}
          {Array.from({length:13},(_,i)=><path key={i} d={profile(i/12)} strokeWidth={i===0||i===12?1.65:.85}
            stroke={i===0?'#fff3d8':i===12?'#d5fbf2':i%3?'#ffeed75c':'#fff0d798'} fill="none"/>)}
          <path d={'M '+start+' '+base+' H '+end+' l '+tx+' '+ty} stroke="#91c1c77a" fill="none"/>
        </g>
        {[0,rows.length+1].map((k,index)=>{
          const value=index?last:first,cy=y(value-first);
          return <g key={k}>
            <text className="rw-measure" x={x(k)} y={cy+ty-.52*f} fontWeight="700" fontSize={totalSize} fill={gold}>{formatNum(value)}</text>
            <path d={'M '+(x(k)-tx*.5)+' '+cy+' V '+base} stroke="#f5d392a8" strokeDasharray="5 4"/>
            <circle cx={x(k)-tx*.5} cy={cy} r={f*.22} fill={gold} stroke="#56482a" strokeWidth={1.4}/>
            <text x={x(k)} y={base+f*1.31} fontSize={f} fill={gold} fontWeight={620}>{tiny?(index?'修订':'首见'):(index?'修订总量':'首见总量')}</text>
          </g>;
        })}
        {folds.map(({v,u,r,color,cx},i)=>{
          const k=i+1,selected=focus===r.序列,lit=current===r;
          const p=(v+u+ty)/2;
          const cy=Math.min(v,u)+ty-.56*f;
          const text=name(r).length*1.12*f>dx||tiny?compact(name(r)):name(r);
          const lines=tiny&&text.length>3?[text.slice(0,2),text.slice(2)]:[text];
          const size=Math.min(f*1.02,(dx*.956)/Math.max(...lines.map(l=>l.length)));
          return <g key={r.序列} className="rw-step" role="button" tabIndex={0} aria-label={label(r)} aria-pressed={selected}
              onPointerEnter={()=>setHover(r.序列)} onPointerLeave={()=>setHover('')}
              onClick={()=>choose(r.序列)} onFocus={()=>setHover(r.序列)} onBlur={()=>setHover('')}
              onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose(r.序列)}}}>
            <rect className="rw-hit" x={x(k)-dx/2} y={0} width={dx} height={h} fill="transparent"/>
            <line x1={x(k)} x2={x(k)} y1={cy+f*.4} y2={p} stroke={color} strokeWidth={1.4}/>
            <text className="rw-measure" x={x(k)} y={cy} fill={color} fontWeight={700} fontSize={Math.min(f*1.34,dx/3.38)}>{fmt(r.变化)}</text>
            <circle cx={cx+tx*.5} cy={p} r={f*(lit?.29:.185)} stroke="#092733" strokeWidth={2} fill={lit?gold:'#fcf3dc'}/>
            {lit&&<circle cx={x(k)} cy={p} r={f*.49} stroke={gold} strokeWidth={1.5} fill="none"/>}
            {lines.map((line,j)=><text key={j} x={x(k)} y={base+f*(1.28-(lines.length-1)*.25)+j*size*1.06}
              fontSize={size} fontWeight={selected||lit?690:520} fill={selected||lit?gold:ink}>{line}</text>)}
          </g>;
        })}
      </svg>
    </div>
    <div className="insight-plot-caption" aria-live="polite">{label(current)}</div>
  </div>;
}
