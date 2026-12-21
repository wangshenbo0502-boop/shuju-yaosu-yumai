import React, { useEffect, useMemo, useRef, useState } from 'react';
import './surface.css';
import { Maximize2, Minimize2, RotateCcw } from 'lucide-react';

export interface AxisTick {
  value: number;
  label: string;
}

export interface SurfaceIsoline {
  id: string;
  level: number;
  label: string;
  color?: string;
  paths: [number, number][][];
}

export interface SurfaceHighlightPoint {
  x: number;
  y: number;
  z: number;
  label: string;
  color?: string;
  shape?: 'diamond' | 'circle';
}

export interface SurfaceProbePoint {
  xIdx: number;
  yIdx: number;
  x: number;
  y: number;
  z: number;
}

interface AcademicSurface3DProps {
  /** Grid X coordinates (length nx) */
  xValues: number[];
  /** Grid Y coordinates (length ny) */
  yValues: number[];
  /** Height matrix shape [ny][nx] */
  zGrid: number[][];
  zMin?: number;
  zMax?: number;
  xTicks: AxisTick[];
  yTicks: AxisTick[];
  zTicks: AxisTick[];
  xAxisTitle: string;
  yAxisTitle: string;
  zUnitTitle: string;
  /** Highlight specific Y values (in data coordinates!) with crisp dark structural ribs */
  ribYValues?: number[];
  /** Active Y slice value (in data coordinates) highlighted in cinnabar */
  activeYValue?: number | null;
  /** Active X slice value (in data coordinates) highlighted in cinnabar */
  activeXValue?: number | null;
  /** Highlighted sealed/peak diamond marker ◆ */
  anchorPoint?: SurfaceHighlightPoint | null;
  /** Optional second live interactive experiment marker ● (moves live with parameter sliders!) */
  livePoint?: SurfaceHighlightPoint | null;
  /** Iso-threshold curves traced on both 3D surface and floor projection */
  isolines?: SurfaceIsoline[];
  /** Formatter for bottom/floating scientific readout */
  formatReadout?: (pt: SurfaceProbePoint) => string;
  onSelectPoint?: (pt: SurfaceProbePoint) => void;
  defaultAzimuthDeg?: number;
  defaultElevationDeg?: number;
  height?: number;
}

// Keep the reference's blue → plum → coral → amber ramp, brightened for the dusk stage.
const COLOR_STOPS: [number, [number, number, number]][] = [
  [0,    [0x38, 0x70, 0x99]],
  [0.22, [0x73, 0x78, 0xb7]],
  [0.45, [0xb9, 0x72, 0xb5]],
  [0.66, [0xe5, 0x7e, 0x91]],
  [0.84, [0xff, 0xa0, 0x68]],
  [1,    [0xff, 0xdd, 0x77]],
];

export function sampleScientificColor(tRaw: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, tRaw));
  for (let i = 0; i < COLOR_STOPS.length - 1; i++) {
    const [t0, c0] = COLOR_STOPS[i];
    const [t1, c1] = COLOR_STOPS[i + 1];
    if (t >= t0 && t <= t1) {
      const u = (t - t0) / Math.max(1e-6, t1 - t0);
      return [
        Math.round(c0[0] + u * (c1[0] - c0[0])),
        Math.round(c0[1] + u * (c1[1] - c0[1])),
        Math.round(c0[2] + u * (c1[2] - c0[2])),
      ];
    }
  }
  return COLOR_STOPS[COLOR_STOPS.length - 1][1];
}

/** Extract linear-interpolated marching-squares contour polylines in normalized [0,1]×[0,1] space */
function computeFloorIsolines(
  zGrid: number[][],
  zLo: number,
  zHi: number,
  numLevels = 11
): { levelNorm: number; segments: [number, number, number, number][] }[] {
  const ny = zGrid.length;
  const nx = zGrid[0]?.length ?? 0;
  if (ny < 2 || nx < 2) return [];
  const span = Math.max(1e-6, zHi - zLo);
  const out: { levelNorm: number; segments: [number, number, number, number][] }[] = [];

  for (let k = 1; k < numLevels; k++) {
    const lvNorm = k / numLevels;
    const lv = zLo + lvNorm * span;
    const segs: [number, number, number, number][] = [];

    for (let j = 0; j < ny - 1; j++) {
      const y0 = j / (ny - 1);
      const y1 = (j + 1) / (ny - 1);
      for (let i = 0; i < nx - 1; i++) {
        const x0 = i / (nx - 1);
        const x1 = (i + 1) / (nx - 1);
        const v00 = zGrid[j][i] - lv;
        const v10 = zGrid[j][i + 1] - lv;
        const v11 = zGrid[j + 1][i + 1] - lv;
        const v01 = zGrid[j + 1][i] - lv;

        const pts: [number, number][] = [];
        if ((v00 <= 0 && v10 > 0) || (v10 <= 0 && v00 > 0)) {
          const t = v00 / (v00 - v10);
          pts.push([x0 + t * (x1 - x0), y0]);
        }
        if ((v10 <= 0 && v11 > 0) || (v11 <= 0 && v10 > 0)) {
          const t = v10 / (v10 - v11);
          pts.push([x1, y0 + t * (y1 - y0)]);
        }
        if ((v01 <= 0 && v11 > 0) || (v11 <= 0 && v01 > 0)) {
          const t = v01 / (v01 - v11);
          pts.push([x0 + t * (x1 - x0), y1]);
        }
        if ((v00 <= 0 && v01 > 0) || (v01 <= 0 && v00 > 0)) {
          const t = v00 / (v00 - v01);
          pts.push([x0, y0 + t * (y1 - y0)]);
        }
        if (pts.length === 2) {
          segs.push([...pts[0], ...pts[1]]);
        } else if(pts.length === 4) {
          // Resolve saddle cells using the asymptotic decider.
          if(v00*v11 > v10*v01) segs.push([...pts[0],...pts[1]], [...pts[2],...pts[3]]);
          else segs.push([...pts[0],...pts[3]], [...pts[1],...pts[2]]);
        }
      }
    }
    if (segs.length > 0) {
      out.push({ levelNorm: lvNorm, segments: segs });
    }
  }
  return out;
}

function pointInQuad(
  px: number,
  py: number,
  q: [number, number][]
): boolean {
  let inside = false;
  for (let i = 0, j = 3; i < 4; j = i++) {
    const xi = q[i][0];
    const yi = q[i][1];
    const xj = q[j][0];
    const yj = q[j][1];
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function drawDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  fill: string,
  stroke = '#ffffff',
  outerRim = '#162b3c'
) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r, cy);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = stroke;
  ctx.stroke();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = outerRim;
  ctx.stroke();
  ctx.restore();
}

type XY = [number, number];
type Point = [number, number, number];
type Face = { i:number; j:number; poly:XY[]; depth:number; color:string };
type Camera = { az:number; el:number; zoom:number };
type Preset = 'paper'|'front'|'top'|'custom';
const rad = Math.PI / 180;
const floorZ = -.36;
const clamp = (x:number,a:number,b:number) => Math.max(a, Math.min(b,x));
const mix = (a:number,b:number,t:number) => a+(b-a)*t;
const font = (size:number,weight=530) => weight+' '+size+'px "Segoe UI","Microsoft YaHei UI",sans-serif';

function modelOf(p:AcademicSurface3DProps) {
  const {xValues:xs,yValues:ys,zGrid:zs}=p;
  const nx=xs.length, ny=ys.length;
  const x0=xs[0], y0=ys[0], x1=xs[nx-1], y1=ys[ny-1];
  const z0=p.zMin??Math.min(0,...zs.flat()), z1=Math.max(z0+1e-6,p.zMax??Math.max(...zs.flat()));
  const unitX=(v:number)=>(v-x0)/(x1-x0);
  const unitY=(v:number)=>(v-y0)/(y1-y0);
  const unitZ=(v:number)=>(v-z0)/(z1-z0);
  const field = (u:number,v:number) => {
    const x=clamp(u,0,1)*(nx-1),y=clamp(v,0,1)*(ny-1);
    const i=Math.min(nx-2,Math.floor(x)),j=Math.min(ny-2,Math.floor(y));
    return mix(mix(zs[j][i],zs[j][i+1],x-i),mix(zs[j+1][i],zs[j+1][i+1],x-i),y-j);
  };
  const faces:Face[]=[];
  for(let j=0;j<ny-1;j++) for(let i=0;i<nx-1;i++){
    const mid=(zs[j][i]+zs[j][i+1]+zs[j+1][i]+zs[j+1][i+1])/4;
    const color='rgb('+sampleScientificColor(unitZ(mid)).join(',')+')';
    faces.push({i,j,poly:[[0,0],[0,0],[0,0],[0,0]],depth:0,color});
  }

  // Draw the projection from the same bilinear field and the same cut points as
  // the mesh. Cache the texture so that dragging never re-samples the density.
  const floor=document.createElement('canvas');
  floor.width=640;floor.height=480;
  const ctx=floor.getContext('2d')!,buf=ctx.createImageData(floor.width,floor.height);
  const palette=Array.from({length:13},(_,i)=>{
    const c=sampleScientificColor(i/12);
    return c.map((v,k)=>mix([20,53,66][k],v,.36+.37*Math.min(i/9,1)));
  });
  for(let y=0;y<floor.height;y++) for(let x=0;x<floor.width;x++){
    const z=unitZ(field(x/(floor.width-1),y/(floor.height-1)));
    const c=palette[clamp(Math.floor(z*12),0,12)],off=(y*floor.width+x)*4;
    buf.data[off]=c[0];buf.data[off+1]=c[1];buf.data[off+2]=c[2];buf.data[off+3]=255;
  }
  ctx.putImageData(buf,0,0);
  const contours=computeFloorIsolines(zs,z0,z1,12);
  return {nx,ny,x0,x1,y0,y1,z0,z1,unitX,unitY,unitZ,field,faces,floor,contours};
}

type Surface=ReturnType<typeof modelOf>;
type Position = {pt:SurfaceProbePoint;screen:Point;bottom:Point};
type View = {pick:(x:number,y:number)=>SurfaceProbePoint|null;project:(p:SurfaceProbePoint)=>Position};
function stroke(ctx:CanvasRenderingContext2D, pts:Point[], color:string, thickness=1, dash:number[]=[]){
  if(pts.length<2)return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0],pts[0][1]);
  for(let i=1;i<pts.length;i++)ctx.lineTo(pts[i][0],pts[i][1]);
  ctx.strokeStyle=color;
  ctx.lineWidth=thickness;
  ctx.setLineDash(dash);
  ctx.stroke();
  if(dash.length)ctx.setLineDash([]);
}
function draw(ctx:CanvasRenderingContext2D,w:number,h:number,toolbar:number,
  cam:Camera,p:AcademicSurface3DProps,model:Surface):View {
  const {nx,ny,unitX,unitY,unitZ,faces,floor,contours,field}=model;
  const {xValues:xs,yValues:ys,zGrid:zs,xTicks,yTicks,zTicks}=p;
  const small=w<540;
  const fs=small?14:clamp(Math.round(Math.min(w*.015,h*.043)),17,27);
  const a=cam.az,e=cam.el,ca=Math.cos(a),sa=Math.sin(a),ce=Math.cos(e),se=Math.sin(e);
  const overhead=e>86*rad;
  const depthLeft=sa<=0;
  const depthFront=ca>=0;
  const bx=depthLeft?0:1,by=depthFront?1:0,fx=1-bx,fy=1-by;
  // A publication-style parallel projection. X/Y stay in the original axis
  // order. Keep enough room for the depth axis, labels and the contour floor.
  ctx.font=font(fs);
  const widest=(ticks:AxisTick[])=>Math.max(...ticks.map(t=>ctx.measureText(t.label).width),0);
  const left=overhead?fs*1.6:widest(zTicks)+fs;
  const right=widest(yTicks)+fs;
  const padL=bx===fy?left:right, padR=bx===fy?right:left;
  const availW=Math.max(80,w-padL-padR);
  const availH=Math.max(90,h-toolbar-3.6*fs);
  const midX=padL+availW*.5, midY=toolbar+.65*fs+availH*.5;
  const boxW=(Math.abs(ca)+Math.abs(sa)),boxH=boxW*se+ce*.75*(1.03-floorZ);
  const width=Math.min(availW,availH*(overhead?1.62:2.42));
  const hs=cam.zoom*width/boxW,vs=cam.zoom*availH/boxH;
  const project=(u:number,v:number,z:number):Point=>{
    const rx=(u-.5)*ca-(v-.5)*sa;
    const ry=(u-.5)*sa+(v-.5)*ca;
    return [midX+rx*hs,midY-(ry*se+(z-(1.03+floorZ)*.5)*ce*.75)*vs,-ry];
  };
  const pos=(x:number,y:number,z:number):Point=>project(unitX(x),unitY(y),unitZ(z));
  const base=(u:number,v:number)=>project(u,v,floorZ);
  const edge='rgba(196,226,233,.36)', ink='#eaf9fa';
  const line=(a:Point,b:Point,c=edge,lw=1)=>stroke(ctx,[a,b],c,lw);
  ctx.clearRect(0,0,w,h);
  ctx.lineJoin='round';ctx.lineCap='round';
  ctx.textBaseline='middle';ctx.textAlign='center';
  const zWall=1.03;
  if(!overhead){
    for(const corner of [[bx,fy],[bx,by],[fx,by]])line(base(corner[0],corner[1]),project(corner[0],corner[1],zWall));
    for(const t of xTicks)line(base(unitX(t.value),by),project(unitX(t.value),by,zWall));
    for(const t of yTicks)line(base(bx,unitY(t.value)),project(bx,unitY(t.value),zWall));
    for(const z of [...zTicks.map(t=>unitZ(t.value)),zWall]){
      if(z<-.01||z>1.05)continue;
      stroke(ctx,[project(bx,fy,z),project(bx,by,z),project(fx,by,z)],edge);
    }
    const origin=base(0,0),u=base(1,0),v=base(0,1);
    ctx.save();
    ctx.transform((u[0]-origin[0])/floor.width,(u[1]-origin[1])/floor.width,
      (v[0]-origin[0])/floor.height,(v[1]-origin[1])/floor.height,origin[0],origin[1]);
    ctx.drawImage(floor,0,0);
    ctx.restore();
    for(const contour of contours){
      ctx.beginPath();
      for(const [u0,v0,u1,v1] of contour.segments){
        const A=base(u0,v0),B=base(u1,v1);
        ctx.moveTo(A[0],A[1]);ctx.lineTo(B[0],B[1]);
      }
      ctx.lineWidth=.96;ctx.strokeStyle='rgba(208,233,244,.46)';ctx.stroke();
    }
    p.isolines?.forEach(iso=>iso.paths.forEach(path=>stroke(ctx,path.map(([x,y])=>base(unitX(x),unitY(y))),iso.color??'#974269',1.8,[5,4])));
    for(const pt of [p.anchorPoint,p.livePoint])if(pt)
      stroke(ctx,[pos(pt.x,pt.y,pt.z),base(unitX(pt.x),unitY(pt.y))],pt.color??'#a96b39',1.8,[5,4]);
  }

  const vertices=zs.map((row,j)=>row.map((z,i)=>pos(xs[i],ys[j],z)));
  for(const face of faces){
    const {i,j}=face;
    const points=[vertices[j][i],vertices[j][i+1],vertices[j+1][i+1],vertices[j+1][i]];
    for(let k=0;k<4;k++){
      face.poly[k][0]=points[k][0];face.poly[k][1]=points[k][1];
    }
    face.depth=(points[0][2]+points[2][2])/2;
  }
  // Height fields have no overhangs. Sort along the view ray on the X/Y plane,
  // so that a tall point behind a ridge never gets painted on top of it.
  faces.sort((a,b)=>a.depth-b.depth);
  ctx.strokeStyle='rgba(218,244,255,.53)';
  ctx.lineWidth=clamp(Math.min(width/nx,availH/ny)/15,.37,.75);
  for(const {poly,color} of faces){
    ctx.beginPath();ctx.moveTo(...poly[0]);ctx.lineTo(...poly[1]);ctx.lineTo(...poly[2]);ctx.lineTo(...poly[3]);
    ctx.closePath();ctx.fillStyle=color;ctx.fill();ctx.stroke();
  }
  if(overhead)for(const c of contours){
    ctx.beginPath();
    for(const [u0,v0,u1,v1] of c.segments){
      const A=project(u0,v0,c.levelNorm),B=project(u1,v1,c.levelNorm);
      ctx.moveTo(A[0],A[1]);ctx.lineTo(B[0],B[1]);
    }
    ctx.strokeStyle='rgba(255,255,255,.87)';ctx.lineWidth=1.2;ctx.stroke();
  }

  const rowAt=(y:number)=>xs.map(x=>pos(x,y,field(unitX(x),unitY(y))));
  const colAt=(x:number)=>ys.map(y=>pos(x,y,field(unitX(x),unitY(y))));
  const trace=(pts:Point[],color:string,lw:number)=>{
    stroke(ctx,pts,'rgba(255,255,255,.96)',lw+1.9);
    stroke(ctx,pts,color,lw);
  };
  stroke(ctx,vertices[fy?ny-1:0],'#bbe2f5',1.45);
  stroke(ctx,vertices.map(row=>row[fx?nx-1:0]),'#bbe2f5',1.3);
  if(p.activeYValue!=null)trace(rowAt(p.activeYValue),'#b6402a',2.15);
  if(p.activeXValue!=null)trace(colAt(p.activeXValue),'#12645f',1.95);
  p.isolines?.forEach(iso=>iso.paths.forEach(path=>{
    trace(path.map(([x,y])=>pos(x,y,iso.level)),iso.color??'#974269',2.35);
  }));

  // Place annotations in screen space and reject cross-axis collisions.
  const labels:{x:number;y:number;w:number;h:number}[]=[];
  function label(text:string,x:number,y:number,size:number=fs,weight=520,color=ink,box=false) {
    ctx.font=font(size,weight);
    const tw=ctx.measureText(text).width+(box?size:0);
    const th=size*(box?1.43:1.04);
    if(tw>w-4||y<th*.5||y>h+1-th*.5)return false;
    x=clamp(x,tw/2+2,w-tw/2-2);
    if(labels.some(l=>Math.abs(l.x-x)<(l.w+tw)*.5+3&&Math.abs(l.y-y)<(l.h+th)*.5+1))return false;
    if(box){
      ctx.fillStyle='rgba(5,27,36,.94)';
      ctx.beginPath();ctx.roundRect(x-tw/2,y-th/2,tw,th,6);ctx.fill();
    } else {
      ctx.strokeStyle='#0b2431dd';ctx.lineWidth=3;ctx.strokeText(text,x,y);
    }
    ctx.fillStyle=color;ctx.textAlign='center';ctx.fillText(text,x,y);
    labels.push({x,y,w:tw,h:th});return true;
  }
  const side=bx===fy?-1:1;
  if(!overhead){
    ctx.font=font(fs);
    for(const t of zTicks){
      const zz=unitZ(t.value);
      if(zz<-.01||zz>1.01)continue;
      const sp=project(bx,fy,zz);
      line(sp,[sp[0]+side*5,sp[1],0],edge,1.25);
      label(t.label,sp[0]+side*(9+ctx.measureText(t.label).width*.5),sp[1]);
    }
    const spine=project(bx,fy,zWall);
    if(!small && spine[1]>toolbar+fs*1.65)
      label(p.zUnitTitle,spine[0]-side*fs,spine[1]-fs*1.18,fs,580,'#a5f3ea');
  }
  stroke(ctx,[base(bx,fy),base(fx,fy),base(fx,by)],ink,1.3);
  for(const t of xTicks){
    const sp=base(unitX(t.value),fy);
    line(sp,[sp[0],sp[1]+5,0],ink);
    label(t.label,sp[0],sp[1]+fs*.91);
  }
  for(const t of yTicks){
    const sp=base(fx,unitY(t.value));
    line(sp,[sp[0]-side*5,sp[1]+1,0],ink);
    label(t.label,sp[0]-side*(12+ctx.measureText(t.label).width*.5),sp[1]+(overhead?0:.39*fs));
  }
  const axis=(s:string)=>s.replace('景区日接待规模（人次，对数轴）','接待人次 · 对数')
    .replace('统计日 (12.09–12.18)','统计日').replace('记忆衰减半衰期 τ（天）','半衰期 τ（天）')
    .replace('正值比例校准系数 ρ','正值校准 ρ').replace('同日型加成权重 γ','日型加成 γ');
  const xf=side<0?.33:.67;
  label(axis(p.xAxisTitle),xf*w,h-fs*.7,fs,620);
  label(axis(p.yAxisTitle),(1-xf)*w,h-fs*.7,fs,620);

  const annotate=(point:SurfaceHighlightPoint,live=false)=>{
    const [x,y]=pos(point.x,point.y,point.z);
    if(x<0||x>w||y<toolbar||y>h)return;
    const col=point.color??(live?'#b53c28':'#f2ac4c');
    if(live){
      ctx.fillStyle=col;ctx.strokeStyle='#fff';ctx.lineWidth=2;
      ctx.beginPath();ctx.arc(x,y,fs*.42,0,2*Math.PI);ctx.fill();ctx.stroke();
    } else drawDiamond(ctx,x,y,fs*.49,col,'#fff','#183843');
    const shift=live?1:-1;
    const caption=point.label;
    const offset=fs*1.65;
    for(const [dx,dy] of [[0,shift],[0,-shift],[2,shift],[-2,shift],[2,-shift],[-2,-shift]]){
      if(y+dy*offset<toolbar+fs*.5)continue;
      if(label(caption,x+dx*offset,y+dy*offset,fs,670,live?'#ffc2ab':'#ffdf90',true))break;
    }
  };
  if(p.anchorPoint)annotate(p.anchorPoint);
  if(p.livePoint)annotate(p.livePoint,true);

  const projectProbe=(pt:SurfaceProbePoint):Position=>({
    pt,screen:pos(pt.x,pt.y,pt.z),bottom:base(unitX(pt.x),unitY(pt.y))
  });
  // Hit-test the visible face first, then select the nearest of its four nodes,
  // including the final row and column. For KDE use an observed date, not an
  // interpolated quarter-day silently labelled as a real date.
  const pick=(x:number,y:number):SurfaceProbePoint|null=>{
    for(let k=faces.length-1;k>=0;k--){
      const face=faces[k];
      if(!pointInQuad(x,y,face.poly))continue;
      let nearest=0,dist=Infinity;
      face.poly.forEach(([u,v],n)=>{
        const d=(u-x)**2+(v-y)**2;
        if(d<dist){nearest=n;dist=d;}
      });
      const i=face.i+Number(nearest===1||nearest===2);
      let j=face.j+Number(nearest>=2);
      if(p.ribYValues?.length){
        const y=ys[j];
        const actual=p.ribYValues.reduce((a,b)=>Math.abs(a-y)<=Math.abs(b-y)?a:b);
        const index=ys.indexOf(actual);
        if(index>=0)j=index;
      }
      return {xIdx:i,yIdx:j,x:xs[i],y:ys[j],z:zs[j][i]};
    }
    return null;
  };
  return {pick,project:projectProbe};
}

function penCanvas(canvas:HTMLCanvasElement,w:number,h:number){
  const ratio=clamp(window.devicePixelRatio,1.25,2);
  if(canvas.width!==Math.round(w*ratio))canvas.width=Math.round(w*ratio);
  if(canvas.height!==Math.round(h*ratio))canvas.height=Math.round(h*ratio);
  const ctx=canvas.getContext('2d')!;
  ctx.setTransform(ratio,0,0,ratio,0,0);
  return ctx;
}
export function AcademicSurface3D(props:AcademicSurface3DProps){
  const {xValues,yValues,zGrid,zMin,zMax,formatReadout,height}=props;
  const model=useMemo(()=>modelOf(props),[xValues,yValues,zGrid,zMin,zMax]);
  const [fullscreen,setFullscreen]=useState(false);
  const [preset,setPreset]=useState<Preset>('paper');
  const [hover,setHover]=useState<SurfaceProbePoint|null>(null);
  const camera=useRef<Camera>({az:(props.defaultAzimuthDeg??-26)*rad,el:(props.defaultElevationDeg??24)*rad,zoom:1});
  const vp=useRef<HTMLDivElement>(null),surface=useRef<HTMLCanvasElement>(null),probe=useRef<HTMLCanvasElement>(null);
  const sheet=useRef<HTMLDialogElement>(null);
  const action=useRef<(preset:Preset)=>void>(()=>{});
  const live=useRef(props);
  live.current=props;
  const refresh=useRef<()=>void>(()=>{});

  useEffect(()=>{
    if(!fullscreen||!sheet.current)return;
    const el=sheet.current;
    el.showModal();
    const old=document.documentElement.style.overflow;
    document.documentElement.style.overflow='hidden';
    return ()=>{
      el.close();
      document.documentElement.style.overflow=old;
    };
  },[fullscreen]);

  useEffect(()=>{
    const viewport=vp.current!,canvas=surface.current!,overlay=probe.current!;
    const cam=camera.current;
    let current:SurfaceProbePoint|null=null;
    let view:View|null=null;
    let animation:{from:Camera;to:Camera;start:number}|null=null;
    let raf=0;
    const paintProbe=(point:SurfaceProbePoint|null,force=false)=>{
      if(!view)return;
      if(!force && point?.xIdx===current?.xIdx&&point?.yIdx===current?.yIdx)return;
      current=point;setHover(point);
      const w=viewport.clientWidth,h=viewport.clientHeight;
      const ctx=penCanvas(overlay,w,h);
      ctx.clearRect(0,0,w,h);
      if(!point)return;
      const {screen,bottom}=view.project(point);
      stroke(ctx,[bottom,screen],'#b53c28',1.6,[4,3]);
      ctx.beginPath();ctx.arc(screen[0],screen[1],6,0,Math.PI*2);
      ctx.fillStyle='#b53c28';ctx.fill();ctx.lineWidth=2.5;ctx.strokeStyle='#fff';ctx.stroke();
    };
    const paint=()=>{
      raf=0;
      const w=viewport.clientWidth,h=viewport.clientHeight;
      if(w<16||h<16)return;
      if(animation){
        const {from,to,start}=animation;
        const t=clamp((performance.now()-start)/420,0,1);
        const eased=t*t*(3-2*t);
        cam.az=mix(from.az,to.az,eased);cam.el=mix(from.el,to.el,eased);cam.zoom=mix(from.zoom,to.zoom,eased);
        if(t===1)animation=null;
      }
      const bar=viewport.querySelector<HTMLElement>('.yma-3d-toolbar')!;
      const offset=bar.offsetHeight+bar.offsetTop+4;
      view=draw(penCanvas(canvas,w,h),w,h,offset,cam,live.current,model);
      paintProbe(current,true);
      if(animation)raf=requestAnimationFrame(paint);
    };
    const request=()=>{if(!raf)raf=requestAnimationFrame(paint);};
    action.current=tag=>{
      const next=tag==='paper'?[(live.current.defaultAzimuthDeg??-26),(live.current.defaultElevationDeg??24)]:
        tag==='top'?[0,90]:[-6,9];
      setPreset(tag);
      paintProbe(null);
      const az=next[0]*rad;
      const to={az:cam.az+Math.atan2(Math.sin(az-cam.az),Math.cos(az-cam.az)),el:next[1]*rad,zoom:1};
      if(matchMedia('(prefers-reduced-motion:reduce)').matches){Object.assign(cam,to);animation=null;}
      else animation={from:{...cam},to,start:performance.now()};
      request();
    };
    refresh.current=request;
    const resize=new ResizeObserver(request);
    resize.observe(viewport);
    request();
    let pointer:{id:number;x:number;y:number;from:Camera;dragged:boolean}|null=null;
    const locate=(e:PointerEvent)=>{
      const rect=canvas.getBoundingClientRect();
      return view?.pick(e.clientX-rect.left,e.clientY-rect.top)??null;
    };
    const down=(e:PointerEvent)=>{
      if(e.button!==0||pointer)return;
      pointer={id:e.pointerId,x:e.clientX,y:e.clientY,from:{...cam},dragged:false};
      animation=null;canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor='grabbing';canvas.focus({preventScroll:true});
    };
    const move=(e:PointerEvent)=>{
      if(!pointer){paintProbe(locate(e));return;}
      if(pointer.id!==e.pointerId)return;
      const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y;
      if(!pointer.dragged&&Math.hypot(dx,dy)<=4)return;
      pointer.dragged=true;
      paintProbe(null);setPreset('custom');
      cam.az=pointer.from.az-dx*.006;
      cam.el=clamp(pointer.from.el+dy*.005,7*rad,90*rad);
      request();
    };
    const select=(pt:SurfaceProbePoint|null)=>{
      if(!pt)return;
      paintProbe(pt);
      live.current.onSelectPoint?.(pt);
    };
    const end=(e:PointerEvent)=>{
      if(!pointer||pointer.id!==e.pointerId)return;
      if(!pointer.dragged&&e.type==='pointerup')select(locate(e));
      if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
      canvas.style.cursor='grab';pointer=null;
    };
    const clear=()=>paintProbe(null);
    const zoom=(delta:number)=>{
      cam.zoom=clamp(cam.zoom*Math.exp(delta),.72,1.85);
      animation=null;setPreset('custom');clear();request();
    };
    const wheel=(e:WheelEvent)=>{
      if(e.ctrlKey||e.metaKey)return;
      if(!fullscreen&&document.documentElement.scrollHeight>window.innerHeight+12&&document.activeElement!==canvas)return;
      e.preventDefault();
      zoom(-clamp(e.deltaY,-150,150)*.0012);
    };
    const key=(e:KeyboardEvent)=>{
      if(e.ctrlKey||e.altKey||e.metaKey)return;
      if(e.key==='Enter'||e.key===' '){e.preventDefault();select(current);return;}
      if(e.key==='+'||e.key==='='){e.preventDefault();zoom(.12);return;}
      if(e.key==='-'){e.preventDefault();zoom(-.12);return;}
      if(e.key==='Home'){e.preventDefault();action.current('paper');return;}
      if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
      e.preventDefault();
      const p=live.current;
      const x=current?.x??p.activeXValue??p.anchorPoint?.x??xValues[0];
      const y=current?.y??p.activeYValue??p.anchorPoint?.y??yValues[0];
      const rows=p.ribYValues?.length?p.ribYValues:yValues;
      const xi=clamp(xValues.indexOf(x)+Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft'),0,xValues.length-1);
      const yi=clamp(rows.indexOf(y)+Number(e.key==='ArrowUp')-Number(e.key==='ArrowDown'),0,rows.length-1);
      const j=yValues.indexOf(rows[yi]);
      if(j>=0)paintProbe({xIdx:xi,yIdx:j,x:xValues[xi],y:yValues[j],z:zGrid[j][xi]});
    };
    canvas.addEventListener('pointerdown',down);
    canvas.addEventListener('pointermove',move);
    canvas.addEventListener('pointerleave',clear);
    canvas.addEventListener('pointerup',end);
    canvas.addEventListener('pointercancel',end);
    canvas.addEventListener('wheel',wheel,{passive:false});
    canvas.addEventListener('keydown',key);
    canvas.addEventListener('blur',clear);
    return ()=>{
      cancelAnimationFrame(raf);resize.disconnect();
      canvas.removeEventListener('pointerdown',down);
      canvas.removeEventListener('pointermove',move);
      canvas.removeEventListener('pointerleave',clear);
      canvas.removeEventListener('pointerup',end);
      canvas.removeEventListener('pointercancel',end);
      canvas.removeEventListener('wheel',wheel);
      canvas.removeEventListener('keydown',key);
      canvas.removeEventListener('blur',clear);
    };
  },[model,fullscreen,xValues,yValues,zGrid]);
  useEffect(()=>{refresh.current();},[
    props.activeXValue,props.activeYValue,props.livePoint,props.anchorPoint,props.isolines,props.ribYValues,
    props.xTicks,props.yTicks,props.zTicks,props.xAxisTitle,props.yAxisTitle,props.zUnitTitle
  ]);

  const chart=<div className="paper-figure">
    <div className="yma-3d-viewport" ref={vp} style={!fullscreen&&height?{height}:undefined}>
      <div className="yma-3d-toolbar">
        <div role="group" aria-label="三维视角">
          {(['paper','top','front'] as const).map((k,i)=>
            <button key={k} type="button" aria-pressed={preset===k}
              className={'yma-chip-btn '+(preset===k?'is-active':'')} onClick={()=>action.current(k)}>
              {i===0&&<RotateCcw size={16}/>} {['正交','俯视','侧视'][i]}
            </button>)}
        </div>
        <div><button type="button" className="yma-chip-btn" onClick={()=>setFullscreen(v=>!v)}>
          {fullscreen?<><Minimize2 size={17}/>还原</>:<><Maximize2 size={17}/>放大</>}
        </button></div>
      </div>
      <canvas ref={surface} tabIndex={0} className="paper-mesh"
        aria-label={props.xAxisTitle+'与'+props.yAxisTitle+'的三维曲面，方向键选点，回车应用，Home 复位'} />
      <canvas ref={probe} aria-hidden="true" className="paper-probe" />
    </div>
    <div className="yma-3d-status">
      {hover&&formatReadout?formatReadout(hover):'拖动旋转　·　滚轮缩放　·　点击曲面选点'}
    </div>
  </div>;
  return fullscreen?<dialog ref={sheet} className="paper-dialog" aria-label="三维曲面放大视图"
    onCancel={e=>{e.preventDefault();setFullscreen(false);}}
    onClick={e=>{if(e.target===e.currentTarget)setFullscreen(false);}}>{chart}</dialog>:chart;
}

