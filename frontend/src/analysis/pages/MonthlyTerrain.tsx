import {useLayoutEffect,useRef,useState} from 'react';
import {Maximize,Minimize,Orbit} from 'lucide-react';
import type {Field,Sample} from './demandData';
import {mountTerrain} from './demandCanvas';

export type TerrainProps={field:Field;selected:Sample;onSelect:(row:Sample)=>void;hidden:number[];toggle:(year:number)=>void;
  floor:boolean;points:boolean;reset:number;toggleFloor:()=>void;togglePoints:()=>void};
export function MonthlyTerrain(props:TerrainProps){
  const {field,hidden,toggle,floor,points,toggleFloor,togglePoints}=props;
  const [overhead,setOverhead]=useState(false);
  const [full,expand]=useState(false);
  const holder=useRef<HTMLDivElement>(null),dialog=useRef<HTMLDialogElement>(null);
  const live=useRef(props),orientation=useRef(overhead);
  live.current=props;orientation.current=overhead;
  const controller=useRef<ReturnType<typeof mountTerrain>|null>(null);
  useLayoutEffect(()=>{setOverhead(false)},[props.reset]);
  useLayoutEffect(()=>{
    const sheet=dialog.current;
    if(full)sheet?.showModal();
    const instance=mountTerrain(holder.current!,()=>live.current,()=>orientation.current);
    controller.current=instance;
    return ()=>{instance.destroy();sheet?.close()};
  },[full]);
  useLayoutEffect(()=>{controller.current?.change()},[props.field,props.selected,props.hidden,floor,points,props.reset,overhead]);
  const graphic=<div className="dm-visual">
    <div className="dm-controls">
      <div className="dm-years" role="group" aria-label="按年份显示曲面">
        {field.years.map(y=><button type="button" key={y} aria-pressed={!hidden.includes(y)}
          disabled={!hidden.includes(y)&&hidden.length===field.years.length-1}
          onClick={()=>toggle(y)}>{y}</button>)}
      </div>
      <div className="dm-tools">
        <button className="dm-toggle" aria-pressed={points} onClick={togglePoints}>观测点</button>
        <button className="dm-toggle" aria-pressed={floor} onClick={toggleFloor}>等值投影</button>
        <button aria-pressed={overhead} onClick={()=>setOverhead(v=>!v)} title="切换视角"><Orbit/>{overhead?'立体':'俯视'}</button>
        <button aria-label={full?'还原月度曲面':'放大月度曲面'} onClick={()=>expand(v=>!v)}>{full?<Minimize/>:<Maximize/>}</button>
      </div>
    </div>
    <div className="dm-graph">
      <div className="dm-scene" ref={holder} role="application" tabIndex={0}
        aria-label={field.metric+'三维分布。拖动旋转，滚轮缩放，点选锁定，左右键选月份，上下键选年份，Home 键复位。'}>
        <canvas aria-hidden="true"/><canvas aria-hidden="true"/><canvas aria-hidden="true"/>
      </div>
      <div className="dm-scale" aria-label={'颜色刻度，单位'+field.unit}>
        <div>{field.unit}</div>
        <div className="dm-scale-steps">
          {Array.from({length:Math.round(field.max/field.step)+1},(_,i)=>
            <span key={i}>{Number((field.max-field.step*i).toFixed(3))}</span>)}
        </div>
      </div>
    </div>
  </div>;
  return full?<dialog className="dm-full" aria-label="万盛经开区月度曲面" ref={dialog} onCancel={e=>{e.preventDefault();expand(false)}}>
    {graphic}
  </dialog>:graphic;
}
