import { clamp, lonFactor, type Location, type Projection } from './atlasProjection';

export interface AtlasMark {
  id:string;
  name:string;
  x:number;
  y:number;
  color:string;
  caption:string;
  focus:boolean;
  site:boolean;
  group?:number;
}
export type Box = {x:number;y:number;w:number;h:number};
export type Label = AtlasMark & {box:Box};
export const shortName=(s:string)=>s
  .replace(/^重庆(?=磁器口|湖广会馆|忠县|丰都|人民大礼堂)/,'')
  .replace(/^中国三峡/,'三峡')
  .replace(/民俗风貌区|风景名胜区|风景区|景区/g,'');
const intersects=(a:Box,b:Box)=>Math.abs(a.x-b.x)<(a.w+b.w)*.5+6&&Math.abs(a.y-b.y)<(a.h+b.h)*.5+5;
const angles=[0,Math.PI,-Math.PI*.5,Math.PI*.5,-.23*Math.PI,-.77*Math.PI,.23*Math.PI,.77*Math.PI];

export function placeLabels(
  marks:AtlasMark[],occupied:Box[],font:number,w:number,h:number,limit:number,
) {
  const labels:Label[]=[];
  for(const m of marks) {
    if(labels.length>=limit&&!m.focus&&!m.group)continue;
    if(!m.group&&!m.focus&&labels.some(l=>Math.hypot(l.x-m.x,l.y-m.y)<Math.min(w,h)*.19))continue;
    const width=(m.name.length+(m.group?2.05:0))*font+font*.88;
    const height=font*1.64;
    const rad=Math.atan2((m.y-h*.5)/h,(m.x-w*.5)/w);
    const dirs=[...angles].sort((a,b)=>Math.cos(b-rad)-Math.cos(a-rad));
    // Displace only the text. In particular, closely spaced sites must still
    // share their measured origins even when they belong to different teams.
    const offsets=m.focus||m.group?[0,18,38,62,88,115]:[0,20,40,62];
    locate: for(const shift of offsets)for(const a of dirs) {
      const x=m.x+Math.cos(a)*(width/2+font+shift);
      const y=m.y+Math.sin(a)*(height/2+font+shift);
      const box={x:clamp(x,width/2+6,w-width/2-6),y:clamp(y,height/2+5,h-height/2-5),w:width,h:height};
      if(occupied.some(o=>intersects(box,o)))continue;
      occupied.push(box);
      labels.push({...m,box});
      break locate;
    }
  }
  return labels;
}

export type RoutePoint = {lon:number;lat:number;z:number};
export function patrolArc(p:Projection,a:RoutePoint,b:RoutePoint,proposed:boolean) {
  // Orthographic projection commutes with quadratic Bézier evaluation. This
  // control point is above the ground in z, not an offset in the SVG plane.
  const length=Math.hypot((a.lon-b.lon)*lonFactor,a.lat-b.lat)*p.scale;
  const peak=clamp(length*(proposed?.34:.21),proposed?28:16,p.h*(proposed?.32:.22));
  const arc=(rise:number)=>{
    const u=p.project(a.lon,a.lat,a.z);
    const v=p.project(b.lon,b.lat,b.z);
    const mid:Location=[(a.lon+b.lon)*.5,(a.lat+b.lat)*.5];
    const t=p.project(...mid,(a.z+b.z)*.5+rise*2);
    return 'M'+u+'Q'+t+' '+v;
  };
  return {d:arc(peak),base:arc(0)};
}
