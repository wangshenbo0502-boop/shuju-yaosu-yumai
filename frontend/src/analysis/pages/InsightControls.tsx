import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Pause, Play, X } from 'lucide-react';
import { Pick } from '../Studio';
import { useTweenedNumber } from '../motionEngine';
import { formatNum } from '../dataLoader';
import { grades,gradeOf,type ScopeProps } from './insightData';

export function Animated({value,digits=0}:{value:number|null;digits?:number}){
  const n=useTweenedNumber(value??0,420);
  return <>{value===null?'—':formatNum(n,digits)}</>;
}

export function Scope({sites,district,grade,changeDistrict,changeGrade}:ScopeProps){
  const districts=[...new Set(sites.map(s=>s.district))].sort((a,b)=>a.localeCompare(b,'zh-CN'));
  return <>
    <Pick label="辖区" value={district} change={changeDistrict}>
      <option value="">重庆全市</option>
      {districts.map(d=><option key={d} disabled={!sites.some(s=>s.district===d&&(!grade||grade===gradeOf(s)))}>{d}</option>)}
    </Pick>
    <Pick label="级别" value={grade} change={changeGrade}>
      <option value="">全部</option>
      {grades.map(g=><option key={g} disabled={!sites.some(s=>gradeOf(s)===g&&(!district||district===s.district))}>{g}</option>)}
    </Pick>
  </>;
}

export function InsightDetail({children,close,label}:{
  children:React.ReactNode;close:()=>void;label:string;
}) {
  const ref=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const el=ref.current!;
    const before=document.body.style.overflow;
    el.showModal();document.body.style.overflow='hidden';
    return ()=>{el.close();document.body.style.overflow=before};
  },[]);
  return <dialog className="insight-detail" ref={ref} aria-label={label}
    onClick={e=>{if(e.target===e.currentTarget)close()}}
    onCancel={e=>{e.preventDefault();close()}}>
    <div className="insight-sheet">
      <button className="insight-close" aria-label="关闭明细" onClick={close}><X/></button>
      {children}
    </div>
  </dialog>;
}

interface DayTrackProps {
  dates:string[];
  start:string;
  end:string;
  single?:boolean;
  paused?:boolean;
  change:(start:string,end:string)=>void;
}
export function DayTrack({dates,start,end,single,paused,change}:DayTrackProps){
  const [playing,setPlaying]=useState(false);
  const first=dates[0],last=dates[dates.length-1];
  const full=first===start&&last===end;
  const dragging=useRef<{origin:string;last:string}|null>(null);
  const wasDrag=useRef(false);
  const setter=useRef(change);
  setter.current=change;
  useEffect(()=>{
    if(!playing)return;
    if(paused||start!==end||end===last){setPlaying(false);return}
    const timer=window.setTimeout(()=>{
      const next=dates[dates.indexOf(end)+1];
      if(next)setter.current(next,next);
    },1700);
    return ()=>clearTimeout(timer);
  },[playing,start,end,paused,dates,last]);
  const playback=()=>{
    if(!playing){
      const day=start!==end?start:end===last?first:end;
      change(day,day);
    }
    setPlaying(!playing);
  };
  const choose=(day:string,extend:boolean)=>{
    setPlaying(false);
    if(extend&&!single)change(day<start?day:start,day<start?start:day);
    else if(!single&&start===day&&end===day)change(first,last);
    else change(day,day);
  };
  return <div className="day-track" role="group" aria-label="2026 年 12 月统计日">
    <button className="day-play" onClick={playback} aria-pressed={playing}
      aria-label={playing?'暂停逐日播放':'逐日播放'} title={playing?'暂停':'逐日播放'}>
      {playing?<Pause/>:<Play/>}<span>{playing?'暂停':'播放'}</span>
    </button>
    {!single&&<button aria-pressed={full} onClick={()=>{setPlaying(false);change(first,last)}}>全期</button>}
    <div className="day-choices" title={single?'点选或滑动选择日期':'点选单日，拖动或按住 Shift 点选起止日期'}
      onPointerMove={e=>{
        const d=dragging.current;
        if(!d)return;
        const item=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLButtonElement>('[data-day]');
        const next=item?.dataset.day;
        if(!next||next===d.last)return;
        d.last=next;wasDrag.current=true;
        const a=single?next:d.origin;
        change(a<next?a:next,a<next?next:a);
      }}
      onPointerCancel={()=>dragging.current=null}
      onPointerUp={()=>dragging.current=null}>
      {dates.map(day=><button key={day} data-day={day} data-short={Number(day.slice(8))} aria-label={Number(day.slice(8))+'日'}
        aria-pressed={!full&&day>=start&&day<=end}
        onPointerDown={e=>{
          if(e.button!==0)return;
          setPlaying(false);wasDrag.current=false;
          dragging.current={origin:day,last:day};
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onClick={e=>{if(!wasDrag.current||e.detail===0)choose(day,e.shiftKey);wasDrag.current=false}}>
        {Number(day.slice(8))}日
      </button>)}
    </div>
  </div>;
}
