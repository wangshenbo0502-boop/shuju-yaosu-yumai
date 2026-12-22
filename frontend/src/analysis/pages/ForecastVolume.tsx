import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {ArrowRight,Maximize2,Minimize2,Pin,RotateCcw,X} from 'lucide-react';
import {formatNum,formatSignedNum} from '../dataLoader';
import type {ForecastFigure,Tone} from './forecastCharts';
import {
  chartLayout,drawForecast,defaultOrbit,limit,materials,nearest,tweenLayout,visibleLayers,
  type Hit,type Layout,type Orbit,
} from './forecastProjection';

interface Props {
  figure:ForecastFigure;
  onSelect?:(key:string)=>void;
  legendExtra?:React.ReactNode;
  hidden:Tone[];
  onHide:(hidden:Tone[])=>void;
  showBand?:boolean;
  onBand?:(value:boolean)=>void;
}
interface Probe {
  point:Hit;
  w:number;
  h:number;
  pinned:boolean;
}

function Readout({figure,probe,shown,band,release,onSelect}:{
  figure:ForecastFigure;probe:Probe;shown:boolean[];band:boolean;release:()=>void;onSelect?:Props['onSelect'];
}){
  const {point:{x,y,column:i},w,h,pinned}=probe;
  const column=figure.columns[i];
  if(!column)return null;
  const {active,focusLayer,layers,kind,unit}=figure;
  const left=x>w*.53,below=y<h*.48;
  const city=kind==='city',comparison=kind==='scores';
  const actual=city?column.actual:!comparison&&shown[0]?layers[0].values[i]:null;
  const predicted=shown[focusLayer]?layers[focusLayer].values[i]:null;
  const offset=22;
  return <div className="fc-tooltip" role="status" data-pinned={pinned} data-below={below} style={{
    ...(left?{right:Math.min(w*.46,w-x+offset)}:{left:Math.min(w*.46,x+offset)}),
    ...(below?{top:Math.min(y+offset,h*.25)}:{bottom:Math.min(h-y+offset,h*.25)})}}>
    <header>
      <b>{pinned&&<Pin aria-hidden/>}{column.title}</b>
      {pinned&&<button type="button" aria-label="解除锁定" title="解除锁定" onClick={release}><X/></button>}
    </header>
    {city&&<div><span>首见接待</span><strong>{formatNum(actual)} 人次</strong></div>}
    {!layers.some((layer,j)=>shown[j]&&layer.values[i]!=null)&&<small>所选图层在本期没有记录</small>}
    {layers.map((layer,j)=>shown[j]&&layer.values[i]!=null&&<div key={j}>
      <span style={{color:materials[layer.tone].edge}}>{layer.title}</span>
      <strong>{formatNum(layer.values[i],layer.digits)}{unit==='%'?'':' '}{unit}</strong>
    </div>)}
    {band&&figure.band&&i===active&&<div><span>90% 经验带</span><strong>{figure.band.map(v=>formatNum(v)).join('–')} 人次</strong></div>}
    {actual!=null&&predicted!=null&&<div><span>{kind==='experiment'?'试算偏差':'预测偏差'}</span>
      <strong>{formatSignedNum(predicted-actual,unit==='亿元'?3:2)} {unit}</strong></div>}
    {column.note&&<small>{column.note}</small>}
    {pinned&&onSelect&&column.action&&<button className="fc-jump" type="button" onClick={()=>{release();onSelect(column.key);}}>
      {column.action}<ArrowRight aria-hidden/>
    </button>}
    {!pinned&&<em>点击锁定{column.action?' · 可'+column.action:''}</em>}
  </div>;
}

export function ForecastVolume({figure,onSelect,legendExtra,hidden,onHide,showBand=false,onBand}:Props){
  const el=useRef<HTMLCanvasElement>(null);
  const homePose=figure.kind==='replay'?{yaw:10,pitch:47}:defaultOrbit;
  const orbit=useRef<Orbit>({...homePose});
  const previous=useRef<{figure:ForecastFigure;layout:Layout}|null>(null);
  const reset=useRef<()=>void>(()=>{});
  const release=useRef<()=>void>(()=>{});
  const dialog=useRef<HTMLDialogElement>(null);
  const select=useRef(onSelect);
  select.current=onSelect;
  const [full,setFull]=useState(false);
  const [probe,setProbe]=useState<Probe|null>(null);
  const shown=useMemo(()=>visibleLayers(figure,hidden),[figure,hidden]);
  const band=shown[figure.focusLayer]&&showBand;
  const enabled=shown.filter(Boolean).length;
  const filtered=figure.layers.some((l,i)=>!shown[i]&&l.values.some(v=>v!=null));
  const {layers}=figure;
  useLayoutEffect(()=>{
    if(!full)return;
    const panel=dialog.current!;
    const old=document.documentElement.style.overflow;
    panel.showModal();document.documentElement.style.overflow='hidden';
    return ()=>{panel.close();document.documentElement.style.overflow=old;};
  },[full]);
  useLayoutEffect(()=>{
    const canvas=el.current!,ctx=canvas.getContext('2d')!;
    let hits:Hit[]=[],pointer:{id:number;x:number;y:number;drag:boolean;origin:Orbit}|null=null;
    let current:Hit|null=null,pinned=false,raf=0;
    const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
    const target=chartLayout(figure,shown,band);
    // Never carry values between sites, disclosure states or cutoffs.
    const from=previous.current?.figure===figure&&!reduced?previous.current.layout:null;
    const start=performance.now();
    let flight:{from:Orbit;start:number}|null=null;
    const pose=orbit.current;
    const paint=()=>{
      raf=0;
      const now=performance.now();
      if(flight){
        const t=limit((now-flight.start)/380,0,1);
        const k=(1-t)**3;
        pose.pitch=homePose.pitch+k*(flight.from.pitch-homePose.pitch);
        pose.yaw=homePose.yaw+k*(flight.from.yaw-homePose.yaw);
        if(t===1)flight=null;
      }
      const w=canvas.clientWidth,h=canvas.clientHeight;
      if(w<16||h<16)return;
      const dpr=limit(window.devicePixelRatio||1,1.25,2);
      const px=Math.round(w*dpr),py=Math.round(h*dpr);
      if(canvas.width!==px||canvas.height!==py){canvas.width=px;canvas.height=py;}
      ctx.setTransform(px/w,0,0,py/h,0,0);
      const t=from?limit((now-start)/390,0,1):1;
      const layout=from&&t<1?tweenLayout(from,target,t*t*(3-2*t)):target;
      previous.current={figure,layout};
      hits=drawForecast(ctx,w,h,figure,pose,current?.column??-1,layout);
      canvas.dataset.orbit=pose.yaw.toFixed(1)+','+pose.pitch.toFixed(1);
      if(current){
        const {column,layer}=current;
        const anchor=hits.find(p=>p.column===column&&p.layer===layer&&!p.sample);
        if(anchor&&(anchor.x!==current.x||anchor.y!==current.y)){
          current=anchor;setProbe({point:anchor,w,h,pinned});
        }
      }
      if(flight||t<1)raf=requestAnimationFrame(paint);
    };
    const schedule=()=>{if(!raf)raf=requestAnimationFrame(paint);};
    const inspect=(next:Hit|null,lock=false)=>{
      if(current?.column===next?.column&&current?.layer===next?.layer&&lock===pinned)return;
      current=next;pinned=lock&&!!next;
      canvas.style.cursor=next?'pointer':'grab';
      setProbe(next?{point:next,w:canvas.clientWidth,h:canvas.clientHeight,pinned}:null);
      schedule();
    };
    const clear=()=>inspect(null);
    const leave=()=>{if(!pinned)clear();};
    const pick=(event:PointerEvent)=>{
      const box=canvas.getBoundingClientRect();
      return nearest(hits,(event.clientX-box.left)*canvas.clientWidth/box.width,(event.clientY-box.top)*canvas.clientHeight/box.height);
    };
    const apply=(p:Hit|null)=>{
      if(!p||pinned&&current?.column===p.column){clear();return;}
      inspect(p,true);
    };
    const down=(event:PointerEvent)=>{
      if(pointer||event.button!==0)return;
      flight=null;
      pointer={id:event.pointerId,x:event.clientX,y:event.clientY,origin:{...pose},drag:false};
      canvas.setPointerCapture(event.pointerId);canvas.focus({preventScroll:true});
    };
    const move=(event:PointerEvent)=>{
      if(!pointer){if(!pinned)inspect(pick(event));return;}
      if(pointer.id!==event.pointerId)return;
      const dx=event.clientX-pointer.x,dy=event.clientY-pointer.y;
      if(!pointer.drag&&Math.hypot(dx,dy)<4)return;
      leave();pointer.drag=true;canvas.style.cursor='grabbing';
      pose.yaw=limit(pointer.origin.yaw-dx*138/canvas.clientWidth,-63,63);
      pose.pitch=limit(pointer.origin.pitch+dy*88/canvas.clientHeight,9,59);
      schedule();
    };
    const finish=(event:PointerEvent)=>{
      if(!pointer||event.pointerId!==pointer.id)return;
      if(!pointer.drag&&event.type==='pointerup')apply(pick(event));
      if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);
      pointer=null;canvas.style.cursor=current?'pointer':'grab';
    };
    const home=()=>{
      clear();
      if(reduced)Object.assign(pose,homePose);
      else flight={from:{...pose},start:performance.now()};
      schedule();
    };
    reset.current=home;
    release.current=clear;
    const key=(event:KeyboardEvent)=>{
      if(event.altKey||event.ctrlKey||event.metaKey)return;
      if(event.key==='Home'){event.preventDefault();home();return;}
      if(event.key==='Escape'&&current){event.preventDefault();clear();return;}
      if(event.key==='Enter'||event.key===' '){
        event.preventDefault();
        if(event.key==='Enter'&&pinned&&current&&figure.columns[current.column].action){
          const id=figure.columns[current.column].key;clear();select.current?.(id);
        }else apply(current??hits.find(h=>h.column===Math.max(figure.active,0)&&h.layer>=0&&!h.sample)??null);
        return;
      }
      if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;
      event.preventDefault();
      const step=event.key==='ArrowRight'||event.key==='ArrowDown'?1:-1;
      if(event.shiftKey||event.key==='ArrowUp'||event.key==='ArrowDown'){
        flight=null;leave();
        if(event.key==='ArrowUp'||event.key==='ArrowDown')pose.pitch=limit(pose.pitch+step*5,9,59);
        else pose.yaw=limit(pose.yaw+step*7,-63,63);
        schedule();return;
      }
      const column=limit((current?.column??figure.active)+step,0,figure.columns.length-1);
      inspect(hits.find(h=>h.column===column&&h.layer===figure.focusLayer&&!h.sample)??
        hits.find(h=>h.column===column&&h.layer>=0&&!h.sample)??hits.find(h=>h.column===column)??null,pinned);
    };
    setProbe(null);paint();
    const observer=new ResizeObserver(()=>{leave();schedule();});
    observer.observe(canvas);
    canvas.addEventListener('pointerdown',down);
    canvas.addEventListener('pointermove',move);
    canvas.addEventListener('pointerup',finish);
    canvas.addEventListener('pointercancel',finish);
    canvas.addEventListener('pointerleave',leave);
    canvas.addEventListener('keydown',key);
    canvas.addEventListener('blur',leave);
    return ()=>{
      observer.disconnect();cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown',down);
      canvas.removeEventListener('pointermove',move);
      canvas.removeEventListener('pointerup',finish);
      canvas.removeEventListener('pointercancel',finish);
      canvas.removeEventListener('pointerleave',leave);
      canvas.removeEventListener('keydown',key);
      canvas.removeEventListener('blur',leave);
    };
  },[figure,shown,band,full]);

  const content=<div className="fc-volume" data-figure={figure.kind}>
    <div className="fc-viewbar">
      <div className="fc-layers" role="group" aria-label="筛选显示的数据">
        {layers.map((layer,j)=>{
          const exists=layer.values.some(v=>v!=null);
          const disabled=!exists||shown[j]&&enabled===1;
          const title=!exists?'该时段暂无记录':disabled?'至少保留一组数据':(shown[j]?'隐藏':'显示')+layer.title;
          return <button type="button" className="fc-switch" key={layer.tone} title={title}
            style={{'--tone':materials[layer.tone].edge} as React.CSSProperties}
            aria-pressed={shown[j]} disabled={disabled}
            onClick={()=>onHide(layers.filter((_,index)=>index===j?shown[index]:!shown[index]).map(l=>l.tone))}>
            <i aria-hidden/>{layer.title}
          </button>;
        })}
        {figure.band&&onBand&&<button type="button" className="fc-switch fc-band" aria-pressed={band}
          disabled={!shown[figure.focusLayer]} onClick={()=>onBand(!band)}
          title={shown[figure.focusLayer]?'显示或隐藏目标日的 90% 经验带（人次）':'请先显示预测模型'}>
          <i aria-hidden/>90% 经验带
          <span>{figure.band.map(v=>formatNum(v)).join(' – ')}</span>
        </button>}
        {legendExtra}
      </div>
      <div className="fc-camera">
        <small>{probe?.pinned?'读数已锁定':'点选锁定 · 拖动旋转'}</small>
        <button aria-label="复位视角" title="恢复图例与默认视角" type="button" data-filtered={filtered||band} onClick={()=>{
          if(filtered)onHide([]);
          if(showBand)onBand?.(false);
          // Let the filter commit before starting the reset camera animation.
          if(filtered||showBand)requestAnimationFrame(()=>reset.current());
          else reset.current();
        }}><RotateCcw/></button>
        <button aria-label={full?'还原图表':'放大图表'} title={full?'还原图表':'放大图表'} type="button" onClick={()=>setFull(v=>!v)}>
          {full?<Minimize2/>:<Maximize2/>}
        </button>
      </div>
    </div>
    <div className="fc-projector">
      <canvas ref={el} tabIndex={0} aria-label={figure.title+'。拖动旋转，左右键读数，回车锁定，再按回车选择，Esc 解除，Home 复位。'}/>
      {probe&&<Readout figure={figure} probe={probe} shown={shown} band={band} release={()=>release.current()} onSelect={onSelect}/>}
    </div>
  </div>;
  return full?<dialog className="fc-theatre" ref={dialog} aria-label={figure.title+'放大视图'}
    onCancel={e=>{e.preventDefault();setFull(false);}}>{content}</dialog>:content;
}

