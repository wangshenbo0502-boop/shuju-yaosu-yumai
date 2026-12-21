import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { GeoBundle } from '../types';

export type Location = [number, number];
export type CameraState = { lon:number; lat:number; zoom:number; yaw:number; tilt:number };
type Size = {w:number; h:number};
export const clamp = (x:number, min:number, max:number) => Math.max(min,Math.min(max,x));
export const inside = (b:GeoBundle['bounds'], lon:number, lat:number) =>
  lon>=b.minLon && lon<=b.maxLon && lat>=b.minLat && lat<=b.maxLat;
const center = (b:GeoBundle['bounds']):Location=>[(b.minLon+b.maxLon)*.5,(b.minLat+b.maxLat)*.5];
export const degrees = Math.PI/180;
export const lonFactor = Math.cos(30*degrees);

// The same local east/north plane, camera rotation and z scale are used for the
// WebGL terrain, the selectable vector layer and the projected patrol arcs.
export function projection(size:Size, view:CameraState, unit:number) {
  const {w,h}=size;
  const {lon,lat,yaw,tilt,zoom}=view;
  const scale=zoom*unit;
  const [ca,sa,ce,se]=[Math.cos(yaw),Math.sin(yaw),Math.cos(tilt),Math.sin(tilt)];
  const block=clamp(unit*.079,8,23);
  const close=clamp((zoom-1)/14,0,1);
  const relief=clamp(unit*.116,11,35)*(1+close*5.8);
  // Use screen-space vertical exaggeration, so zooming into the urban area
  // never lifts adjacent districts out of reach.
  const cy=h/2+ce*(block+relief*(.28-.19*close));
  const project=(x:number,y:number,z=0):Location=>{
    const e=(x-lon)*lonFactor*scale,n=(y-lat)*scale;
    return [w/2+e*ca+n*sa,cy-(n*ca-e*sa)*se-z*ce];
  };
  const shift=(dx:number,dy:number):Location=>[
    (dx*ca+dy*sa/se)/(scale*lonFactor),(dx*sa-dy*ca/se)/scale,
  ];
  return {w,h,view,scale,ca,sa,ce,se,cy,block,relief,project,shift};
}
export type Projection = ReturnType<typeof projection>;

function framing(geo:GeoBundle,size:Size,patrol:boolean) {
  const {w,h}=size;
  const [lon,lat]=center(geo.bounds);
  const small=w<540;
  const yaw=(small?9:17)*degrees;
  const [ca,sa]=[Math.cos(yaw),Math.sin(yaw)];
  const area=geo.outerRings.flat();
  const x=area.map(([a,b])=>(a-lon)*lonFactor*ca+(b-lat)*sa);
  const y=area.map(([a,b])=>(b-lat)*ca-(a-lon)*lonFactor*sa);
  const [l,r,t,b]=[Math.min(...x),Math.max(...x),Math.max(...y),Math.min(...y)];
  const width=w*(small?.94:.85);
  const height=h*(small?.75:.79);
  const tilt=Math.asin(clamp((height*(r-l))/(width*(t-b)),.39,.90));
  const unit=Math.min(width/(r-l),height/((t-b)*Math.sin(tilt)));
  const home:CameraState={
    lon:lon+((l+r)*ca-(t+b)*sa)*.5/lonFactor,
    lat:lat+((l+r)*sa+(t+b)*ca)*.5, zoom:1, yaw, tilt,
  };
  // These bounds only frame a camera. Site positions are never inferred.
  const bounds=patrol?
    { minLon:106.41,maxLon:106.62,minLat:29.464,maxLat:29.638 }:
    { minLon:106.41,maxLon:106.65,minLat:29.455,maxLat:29.635 };
  const [a,c]=center(bounds);
  const core:CameraState={
    lon:a,lat:c, yaw:(patrol?-11:8)*degrees,tilt:(small?54:patrol?38:43)*degrees,
    zoom:Math.min(w/((bounds.maxLon-bounds.minLon)*lonFactor),h/((bounds.maxLat-bounds.minLat)*.61))/unit,
  };
  return {unit,home,core,bounds};
}
const ease=(t:number)=>1-(1-t)**3;
export const reduceMotion=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;

type Pointer = {x:number; y:number};
type Gesture = { origin:Pointer; view:CameraState; pan:boolean; distance:number };
const midpoint=(points:Pointer[])=>points.reduce(({x,y},pt)=>({
  x:x+pt.x/points.length,y:y+pt.y/points.length,
}),{x:0,y:0});
const span=(pts:Pointer[])=>pts.length<2?0:Math.hypot(pts[1].x-pts[0].x,pts[1].y-pts[0].y);

export function useAtlasCamera(geo:GeoBundle,patrol:boolean,defaultCore:boolean,focus?:Location) {
  const shell=useRef<HTMLDivElement>(null);
  const [size,setSize]=useState<Size>({w:1080,h:480});
  const frame=useMemo(()=>framing(geo,size,patrol),[geo,size,patrol]);
  const {home,core,unit,bounds}=frame;
  const initial=defaultCore&&(!focus||inside(bounds,...focus))?core:home;
  const [view,setView]=useState(initial);
  const [dragging,setDragging]=useState(false);
  const current=useRef(view),target=useRef(view);
  const frameId=useRef(0);
  const pressed=useRef(new Map<number,Pointer>());
  const drag=useRef<Gesture|null>(null);
  const moved=useRef(false);
  const proj=useMemo(()=>projection(size,view,unit),[size,view,unit]);
  const limit=(v:CameraState):CameraState=>({
    ...v,lon:clamp(v.lon,geo.bounds.minLon,geo.bounds.maxLon),
    lat:clamp(v.lat,geo.bounds.minLat,geo.bounds.maxLat),
    tilt:clamp(v.tilt,18*degrees,83*degrees), zoom:clamp(v.zoom,1,120),
  });
  const place=(v:CameraState,duration=510)=>{
    cancelAnimationFrame(frameId.current);
    const end=limit(v),start=current.current;
    target.current=end;
    const begin=performance.now();
    const angle=Math.atan2(Math.sin(end.yaw-start.yaw),Math.cos(end.yaw-start.yaw));
    const animate=(now:number)=>{
      const f=duration?ease(clamp((now-begin)/duration,0,1)):1;
      const zoom=start.zoom*(end.zoom/start.zoom)**f;
      // A linear lon/lat tween coupled with exponential zoom produces a
      // distracting overshoot. Interpolate in projected space instead.
      const p=f*end.zoom/((1-f)*start.zoom+f*end.zoom);
      const next=f===1?end:{
        lon:start.lon+(end.lon-start.lon)*p,lat:start.lat+(end.lat-start.lat)*p,
        yaw:start.yaw+angle*f,tilt:start.tilt+(end.tilt-start.tilt)*f,zoom,
      };
      setView(next);current.current=next;
      if(f<1)frameId.current=requestAnimationFrame(animate);
    };
    if(duration&&!reduceMotion())frameId.current=requestAnimationFrame(animate);
    else {duration=0; animate(begin)}
  };
  const zoomBy=(by:number,x=0,y=0,duration=280)=>{
    const v=target.current;
    const zoom=clamp(v.zoom*by,1,120);
    if(zoom<=1){place(home,duration);return;}
    const [dx,dy]=projection(size,v,unit).shift(x,y);
    place({...v,lon:v.lon+dx*(1-v.zoom/zoom),lat:v.lat+dy*(1-v.zoom/zoom),zoom},duration);
  };
  const moveTo=(region:boolean)=>place(region?core:home);
  const reset=()=>place(initial);
  const reveal=(xy:Location)=>{
    const [x,y]=proj.project(...xy,proj.block);
    const visible=x>25&&y>30&&x<size.w-25&&y<size.h-25;
    if(!visible||(patrol&&defaultCore&&view.zoom<4&&inside(bounds,...xy)))moveTo(inside(bounds,...xy));
  };

  useLayoutEffect(()=>{
    const el=shell.current!;
    const observe=()=>{
      const w=el.clientWidth,h=el.clientHeight;
      if(w>0&&h>0)setSize(prev=>prev.w===w&&prev.h===h?prev:{w,h});
    };
    observe();
    const observer=new ResizeObserver(observe);observer.observe(el);
    return ()=>{observer.disconnect();cancelAnimationFrame(frameId.current)};
  },[]);
  useLayoutEffect(()=>{
    if(target.current.zoom<=1)place(home,0);
    else if(inside(bounds,target.current.lon,target.current.lat))place(core,0);
  },[frame]);
  useEffect(()=>{
    const el=shell.current!;
    const wheel=(e:WheelEvent)=>{
      if((e.target as Element)?.closest('select,button') || e.deltaY===0)return;
      e.preventDefault();
      const r=el.getBoundingClientRect();
      zoomBy(Math.exp(clamp(-e.deltaY*(e.deltaMode===1?.037:.0018),-.35,.35)),e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2,145);
    };
    el.addEventListener('wheel',wheel,{passive:false});
    return ()=>el.removeEventListener('wheel',wheel);
  },[frame]);

  const startDrag=(pan:boolean)=>{
    const points=[...pressed.current.values()];
    drag.current={origin:midpoint(points),distance:span(points),view:current.current,pan};
  };
  const gestures={
    onPointerDown(e:React.PointerEvent<SVGSVGElement>){
      if(e.button!==0&&e.button!==2)return;
      cancelAnimationFrame(frameId.current);
      target.current=current.current;
      pressed.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
      moved.current=pressed.current.size>1;
      startDrag(e.button===2||e.shiftKey||pressed.current.size>1);
    },
    onPointerMove(e:React.PointerEvent<SVGSVGElement>){
      if(!pressed.current.has(e.pointerId)||!drag.current)return;
      const d=drag.current;
      pressed.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
      const points=[...pressed.current.values()];
      const mid=midpoint(points);
      const dx=mid.x-d.origin.x,dy=mid.y-d.origin.y;
      if(!moved.current&&Math.hypot(dx,dy)<4)return;
      e.currentTarget.setPointerCapture(e.pointerId);
      moved.current=true;setDragging(true);
      if(d.pan){
        const [a,b]=projection(size,d.view,unit).shift(dx,dy);
        const zoom=d.distance?d.view.zoom*span(points)/d.distance:d.view.zoom;
        place({...d.view,lon:d.view.lon-a,lat:d.view.lat-b,zoom},0);
      }else{
        place({...d.view,yaw:d.view.yaw+dx*.005,tilt:d.view.tilt+dy*.004},0);
      }
    },
    onPointerUp(e:React.PointerEvent<SVGSVGElement>){
      pressed.current.delete(e.pointerId);
      if(pressed.current.size)startDrag(false);else {drag.current=null;setDragging(false)}
    },
    onPointerCancel(){pressed.current.clear();drag.current=null;setDragging(false)},
    onPointerLeave(e:React.PointerEvent<SVGSVGElement>){
      if(!e.currentTarget.hasPointerCapture(e.pointerId))gestures.onPointerUp(e);
    },
    onClickCapture(e:React.MouseEvent<SVGSVGElement>){
      if(moved.current&&e.detail!==0){e.preventDefault();e.stopPropagation()}
      moved.current=false;
    },
    onContextMenu(e:React.MouseEvent<SVGSVGElement>){e.preventDefault()},
    onKeyDown(e:React.KeyboardEvent<SVGSVGElement>){
      const v=target.current;
      switch(e.key){
        case 'ArrowLeft': case 'ArrowRight': place({...v,yaw:v.yaw+(e.key==='ArrowRight'?.21:-.21)},240);break;
        case 'ArrowUp': case 'ArrowDown': place({...v,tilt:v.tilt+(e.key==='ArrowUp'?.12:-.12)},240);break;
        case '+': case '=': zoomBy(1.5);break;
        case '-':zoomBy(1/1.5);break;
        case 'Home':reset();break;
        default:return;
      }
      e.preventDefault();
    },
  };
  return {shell,proj,gestures,dragging,moveTo,zoomBy,reveal,reset,home,core};
}
