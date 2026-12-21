import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { GeoBundle } from '../types';
import { formatNum } from '../dataLoader';

export interface PatrolRouteOverlay {
  thresholdMin: 20 | 30 | 40;
  showTeamRoutes: boolean;
  /** Map from siteId -> { weight, actual, closed, manualCheck } */
  nodeValues: Record<
    string,
    { weight: number; actual: number | null; closed: boolean; manualCheck: boolean }
  >;
  mutualPairs: {
    a: string;
    b: string;
    ok20: boolean;
    ok30: boolean;
    ok40: boolean;
    abMin: number | null;
    baMin: number | null;
  }[];
  teams?: {
    groupNo: number;
    siteIds: string[];
    label: string;
    weight: number;
    actual: number | null;
  }[];
}

interface ChongqingSpatialMapProps {
  geo: GeoBundle;
  districtValues?: Record<string, number>;
  districtUnit?: string;
  divergingMode?: boolean;
  selectedDistrict?: string | null;
  onSelectDistrict?: (district: string) => void;
  siteValues?: Record<string, number>;
  selectedSiteId?: string | null;
  onSelectSite?: (siteId: string) => void;
  patrolOverlay?: PatrolRouteOverlay | null;
  defaultZoomCore?: boolean;
  districtMax?: number;
  siteMax?: number;
  emphasisDistrict?: string | null;
  /** Other eligible districts remain selectable while a single one is in focus. */
  districtContext?:Record<string,number>;
  verifiedOnly?:boolean;
  onVerifiedChange?:(selected:boolean)=>void;
  resetToken?:number;
}


import { ChevronDown, Minus, Plus, RotateCcw, X } from 'lucide-react';
import { clamp, reduceMotion, useAtlasCamera, type Location } from './atlasProjection';
import { createTerrain, loadRelief, sample, segments, type Block, type Relief } from './atlasTerrain';
import { patrolArc, placeLabels, shortName, type AtlasMark, type Box } from './atlasLabels';
import './spatial-map.css';

export const TEAM_COLORS=['#ee805e','#40d5c6','#efc165','#89b7ff','#d6a3ed'];

const empty:Record<string,number>={};
const gold='#f8d18a';
const jade='#cbf9ec';
const rgb=(c:number[])=>'rgb('+c.map(Math.round).join(',')+')';
const blend=(a:number[],b:number[],t:number)=>a.map((n,i)=>n+(b[i]-n)*t);
const scaleColor=(u:number,diverging:boolean)=>{
  if(diverging)return blend([62,102,110],u<0?[255,136,90]:[104,244,206],Math.abs(u));
  const stops=[[22,77,94],[24,131,134],[57,186,163],[146,223,178],[255,217,127]];
  const i=Math.min(3,Math.floor(u*4));
  return blend(stops[i],stops[i+1],u*4-i);
};

function useBlocks(target:Block[]) {
  const [data,setData]=useState(target);
  const current=useRef(data);
  useLayoutEffect(()=>{
    const from=current.current;
    if(from.length===target.length&&from.every((b,i)=>b.rgb.every((v,j)=>v===target[i].rgb[j])))return;
    if(from.length!==target.length||reduceMotion()){
      current.current=target;setData(target);return;
    }
    const start=performance.now();
    let frame=0;
    const update=(now:number)=>{
      const t=1-(1-clamp((now-start)/470,0,1))**3;
      current.current=t===1?target:target.map(({rgb},i)=>({rgb:blend(from[i].rgb,rgb,t)}));
      setData(current.current);
      if(t<1)frame=requestAnimationFrame(update);
    };
    frame=requestAnimationFrame(update);
    return ()=>cancelAnimationFrame(frame);
  },[target]);
  return data;
}

export const ChongqingSpatialMap: React.FC<ChongqingSpatialMapProps>=({
  geo,districtValues=empty,districtUnit='人次',divergingMode=false,selectedDistrict,onSelectDistrict,
  siteValues,selectedSiteId,onSelectSite,patrolOverlay,defaultZoomCore=false,districtMax,siteMax,emphasisDistrict,
  districtContext=districtValues,verifiedOnly,onVerifiedChange,resetToken,
})=>{
  const patrol=Boolean(patrolOverlay);
  const selection=geo.verifiedSites.find(s=>s.siteId===selectedSiteId);
  const districtFocus=selectedDistrict||emphasisDistrict;
  const districtXY=geo.districts.find(d=>d.cqDistrict===districtFocus)?.center
    ??geo.functionalZones.find(d=>d.cqDistrict===districtFocus)?.anchor;
  const focus:Location|undefined=selection?[selection.lon,selection.lat]:districtXY;
  const camera=useAtlasCamera(geo,patrol,defaultZoomCore,focus);
  const {shell,proj:p,gestures,dragging,moveTo,zoomBy,reset}=camera;
  const {w,h,project,view}=p;
  const core=view.zoom>4;
  const small=w<660;
  const font=clamp(Math.round(w/65),small?14:17,25);
  const svgId=React.useId().replace(/[^a-z0-9]/gi,'');
  const [showLinks,setShowLinks]=useState(false);
  const [hiddenGroups,setHiddenGroups]=useState<number[]>([]);
  const [balance,setBalance]=useState<-1|0|1>(0);
  const [lock,setLock]=useState<{kind:'site'|'district'|'pair';id:string}|null>(null);
  const [hover,setHover]=useState<{index:number;text:string}|null>(null);
  const [relief,setRelief]=useState<Relief>();
  const [webgl,setWebgl]=useState(false);
  const canvas=useRef<HTMLCanvasElement>(null);
  const terrain=useRef<ReturnType<typeof createTerrain>>(null);
  const localPick=useRef<string|null>(null);
  const maxDist=Math.max(0,districtMax??0,...Object.values(districtValues).map(Math.abs));
  const maxSite=Math.max(1,siteMax??0,...Object.values(siteValues??empty));
  const amount=(v:number)=>maxDist?Math.sign(v)*Math.sqrt(Math.abs(v)/maxDist):0;
  const blockId=(name?:string|null)=>geo.districts.findIndex(d=>d.cqDistrict===name);
  const active=districtFocus?blockId(districtFocus):-1;
  const cursor=dragging?-1:hover?.index??-1;
  const inLayer=(v:number)=>!divergingMode||!balance||v*balance>.005;
  const target=useMemo(()=>geo.districts.map(d=>{
    if(patrol)return {rgb:[24,85,90]};
    const v=d.cqDistrict?districtValues[d.cqDistrict]:undefined;
    // Jiangbei and Yubei are hatched as context. No functional-zone
    // aggregate is painted twice or assigned an invented polygon.
    if(v==null||!inLayer(v))return {rgb:[26,59,70]};
    return {rgb:scaleColor(amount(v),divergingMode)};
  }),[patrol,districtValues,geo,divergingMode,maxDist,balance]);
  const blocks=useBlocks(target);
  const heightAt=(_index:number,x:number,y:number)=>p.block+(relief?sample(relief,x,y)*p.relief:0);

  useEffect(()=>{
    let cancelled=false;
    loadRelief().then(d=>{if(!cancelled)setRelief(d)});
    return ()=>{cancelled=true};
  },[]);
  useLayoutEffect(()=>{
    if(!relief||!canvas.current)return;
    const el=canvas.current;
    try {
      terrain.current=createTerrain(el,geo,relief);
      setWebgl(Boolean(terrain.current));
    } catch {
      setWebgl(false);
    }
    const lost=(e:Event)=>{e.preventDefault();setWebgl(false)};
    const restored=()=>{setWebgl(true)};
    el.addEventListener('webglcontextlost',lost);
    el.addEventListener('webglcontextrestored',restored);
    return ()=>{
      el.removeEventListener('webglcontextlost',lost);
      el.removeEventListener('webglcontextrestored',restored);
      terrain.current?.dispose();terrain.current=null;
    };
  },[geo,relief]);
  useLayoutEffect(()=>{
    const el=canvas.current;
    const render=()=>terrain.current?.render(p,blocks,active,cursor,patrol);
    render();
    el?.addEventListener('yumai:snapshot',render);
    return ()=>el?.removeEventListener('yumai:snapshot',render);
  },[webgl,relief,p,blocks,active,cursor,patrol]);

  useEffect(()=>{
    if(!focus)return;
    if(localPick.current&&(localPick.current===selectedSiteId||localPick.current===districtFocus)){
      localPick.current=null;return;
    }
    localPick.current=null;
    camera.reveal(focus);
  },[selectedSiteId,districtFocus]);
  useEffect(()=>{setHover(null)},[dragging,districtValues,patrolOverlay,balance,hiddenGroups]);
  useEffect(()=>{setBalance(0);setLock(null)},[divergingMode]);
  const restore=()=>{
    setShowLinks(false);setBalance(0);setHiddenGroups([]);setHover(null);setLock(null);reset();
  };
  const lastReset=useRef(resetToken);
  useEffect(()=>{
    if(lastReset.current===resetToken)return;
    lastReset.current=resetToken;restore();
  },[resetToken]);
  useEffect(()=>{
    setLock(prev=>prev&&((prev.kind==='district'&&prev.id!==districtFocus)||
      (prev.kind==='site'&&prev.id!==selectedSiteId))?null:prev);
  },[selectedSiteId,districtFocus]);

  const pickDistrict=(id:string)=>{
    if(!onSelectDistrict||(id&&districtContext[id]==null))return;
    localPick.current=id;
    const next=selectedDistrict===id&&siteValues?'':id;
    setLock(next?{kind:'district',id:next}:null);
    onSelectDistrict(next);
  };
  const pickSite=(id:string)=>{
    localPick.current=id;
    setLock({kind:'site',id});
    onSelectSite?.(id);
  };
  const handlers=(text:string,index:number,activate:()=>void)=>({
    onPointerEnter:()=>{if(!dragging)setHover({text,index})},
    onPointerLeave:()=>setHover(null),
    onFocus:()=>setHover({text,index}),onBlur:()=>setHover(null),
    onClick:activate,
    onKeyDown:(e:React.KeyboardEvent<SVGElement>)=>{
      if(e.key===' '||e.key==='Enter'){e.preventDefault();activate()}
    },
  });
  const quantity=(value:number)=>divergingMode
    ?(Math.abs(value)<.005?'平衡':(value<0?'缺口 ':'富余 ')+formatNum(Math.abs(value),2)+' 份')
    :formatNum(value)+' '+districtUnit;
  const caption=(name:string)=>name+(districtContext[name]!=null?' · '+quantity(districtContext[name]):' · 当前筛选无景区');
  const keyFor=(a:string,b:string)=>[a,b].sort().join('/');
  const validPairs=patrolOverlay?.mutualPairs.filter(pair=>patrolOverlay.thresholdMin===20?pair.ok20:
    patrolOverlay.thresholdMin===30?pair.ok30:pair.ok40)??[];
  const teams=patrolOverlay?.teams??[];
  const shownTeams=teams.filter(t=>!hiddenGroups.includes(t.groupNo));
  const selectedTeam=teams.find(t=>t.siteIds.includes(selectedSiteId??''));
  const teamFor=Object.fromEntries(shownTeams.flatMap(team=>team.siteIds.map(id=>[id,team.groupNo])));
  const groupPairs=new Set(shownTeams.filter(t=>t.siteIds.length>1).map(t=>keyFor(t.siteIds[0],t.siteIds[1])));
  const mutedSites=new Set(teams.filter(t=>hiddenGroups.includes(t.groupNo)).flatMap(t=>t.siteIds));

  const allSites=geo.verifiedSites.map(s=>{
    const id=s.siteId,group=teamFor[id],v=siteValues?.[id],node=patrolOverlay?.nodeValues[id];
    const focus=selectedSiteId===id,teamFocus=group&&group===selectedTeam?.groupNo;
    const color=group?TEAM_COLORS[group-1]:patrol?(!s.inPatrol16||node?.closed?'#819595':jade):focus?gold:'#ffcf81';
    const name=shortName(s.name);
    let text=(group?'第 '+group+' 组 · ':'')+s.name;
    if(patrol){
      if(!s.inPatrol16)text+=' · 不在巡查范围';
      else if(node?.closed)text+=' · 常规闭馆，需核验';
      else if(node)text+=' · 权重 '+formatNum(node.weight,2)+' 人次'+(node.actual!=null?' · 实测 '+formatNum(node.actual)+' 人次':' · 待核');
    }else if(v!=null)text+=' · '+formatNum(v)+' 人次';
    const t=Math.sqrt(Math.max(0,v??0)/maxSite);
    const r=patrol?(group?.5:.31)*font:font*(.18+t*.41);
    const ground=heightAt(blockId(s.district),s.lon,s.lat);
    const z=ground+(patrol?font*(group?1.18:.55):font*(.30+1.26*t));
    const [x,y]=project(s.lon,s.lat,z);
    return {id,name,x,y,z,lon:s.lon,lat:s.lat,color,caption:text,focus,teamFocus,site:true,group,r,ground,v};
  });
  const byId=Object.fromEntries(allSites.map(s=>[s.id,s]));
  const visible=(pt:Location)=>pt[0]>=0&&pt[1]>=0&&pt[0]<=w&&pt[1]<=h;
  const pins=allSites.filter(s=>(patrol?!mutedSites.has(s.id):s.v!=null)&&visible([s.x,s.y]))
    .sort((a,b)=>Number(b.focus)-Number(a.focus)||Number(!!b.teamFocus)-Number(!!a.teamFocus)||
      Number(!!b.group)-Number(!!a.group)||(b.v??0)-(a.v??0));
  const outside=shownTeams.filter(t=>!pins.some(s=>s.group===t.groupNo)).length;
  const marks:AtlasMark[]=[];
  const districtMarks:AtlasMark[]=[];
  if(!patrol){
    const names=Object.keys(districtValues).sort((a,b)=>Math.abs(districtValues[b])-Math.abs(districtValues[a]));
    for(const name of names){
      if(!inLayer(districtValues[name]))continue;
      const i=blockId(name);
      const focus=districtFocus===name;
      const anchor=geo.districts[i]?.center??geo.functionalZones.find(z=>z.cqDistrict===name)?.anchor;
      if(!anchor)continue;
      const [x,y]=project(...anchor,heightAt(i,...anchor));
      if(!visible([x,y]))continue;
      const mark={id:name,name,x,y,color:focus?gold:jade,caption:caption(name),focus,site:false};
      if(focus&&(!selection||selection.district!==name))marks.push(mark);
      else if(!selection||selection.district!==name)districtMarks.push(mark);
    }
  }
  const siteMarks=pins.filter(s=>s.focus||s.group||(core&&patrol)||(!patrol&&(s.v??0)>maxSite*.12));
  marks.push(...(patrol?siteMarks:siteMarks.slice(0,core?6:2)),...districtMarks);
  const zones=geo.functionalZones;
  const occupied:Box[]=[
    {x:small?88:133,y:24,w:small?180:270,h:53},
    {x:w-(small?60:96),y:24,w:small?120:196,h:53},
    ...(patrol&&outside?[{x:w-115,y:h-25,w:230,h:55}]:[]),
    ...pins.map(s=>({x:s.x,y:s.y,w:s.r*2+4,h:s.r*2+4})),
  ];
  const labels=placeLabels(marks,occupied,font,w,h,small?4:patrol?8:6);
  const pathFor=(ring:Location[],index?:number,z=0)=>ring.map(([lon,lat],i)=>{
    const [x,y]=project(lon,lat,index==null?z:heightAt(index,lon,lat));
    return (i?'L':'M')+x.toFixed(1)+' '+y.toFixed(1);
  }).join('');
  const polygons=useMemo(()=>geo.districts.map((d,i)=>{
    const name=d.cqDistrict||'两江新区';
    const text=d.cqDistrict?caption(name):d.adminName+'归入'+caption(name);
    const path=d.rings.map(r=>pathFor(r,i)+'Z').join('');
    return {d,i,name,text,path};
  }),[geo,p,relief,districtContext,districtUnit,divergingMode]);
  const pairText=(a:string,b:string)=>{
    const pair=patrolOverlay?.mutualPairs.find(row=>keyFor(row.a,row.b)===keyFor(a,b));
    if(!pair)return byId[a]?.name+' ↔ '+byId[b]?.name;
    const minutes=(n:number|null)=>n===null?'待核':formatNum(n,Number.isInteger(n)?0:2)+' 分钟';
    return byId[pair.a]?.name+' ⇄ '+byId[pair.b]?.name+' · 去程 '+minutes(pair.abMin)+' · 返程 '+minutes(pair.baMin);
  };
  const lockLabel=lock?.kind==='district'?caption(lock.id):
    lock?.kind==='site'&&!mutedSites.has(lock.id)?byId[lock.id]?.caption:
    lock?.kind==='pair'?pairText(lock.id.split('/')[0],lock.id.split('/')[1]):null;
  const callout=dragging?'':hover?.text||lockLabel;
  const link=(a:string,b:string,group?:number)=>{
    const u=byId[a],v=byId[b];
    if(!u||!v)return null;
    const {base,d}=patrolArc(p,u,v,Boolean(group));
    const color=group?TEAM_COLORS[group-1]:jade;
    const key=keyFor(a,b);
    const active=group===selectedTeam?.groupNo;
    const width=active?6:4;
    const label=pairText(a,b);
    const hit=<path d={d} aria-label={label} role="button" tabIndex={group?0:undefined}
      pointerEvents="stroke" className="cqm-route-hit" stroke="transparent" strokeWidth={group?16:8}
      {...handlers(label,-1,()=>setLock({kind:'pair',id:key}))}/>;
    if(!group)return <g key={key} data-pair={key}><path d={d} className="cqm-feasible"/>{hit}</g>;
    return <g key={key} data-group={group} data-active={active||undefined}>
      <path d={base} stroke="#031d24" opacity=".32" strokeWidth={width*.8} strokeDasharray="2 6"/>
      <path d={d} stroke="#082c32" opacity=".72" strokeWidth={width+3}/>
      <path d={d} stroke={color} strokeWidth={width}/>
      <path d={d} stroke="#fffced" className="cqm-flow" strokeWidth={width*.54} pathLength={100}/>
      {hit}
    </g>;
  };

  return <div className="cq-atlas" data-patrol={patrol||undefined}>
    <div ref={shell} className="yma-map-viewport" data-core={core||undefined} data-dragging={dragging||undefined}>
      <canvas className="cqm-terrain" ref={canvas} aria-hidden data-ready={webgl||undefined}/>
      <svg role="group" tabIndex={0} {...gestures}
        onKeyDown={e=>{if(e.key==='Home'){e.preventDefault();restore()}else if(e.key==='Escape')setLock(null);else gestures.onKeyDown(e)}}
        viewBox={'0 0 '+w+' '+h}
        aria-label={(patrol?'巡查编组示意图':'重庆公示辖区分布图')+'，拖动旋转，滚轮缩放，按住 Shift 拖动平移，Home 键复位'}>
        <defs>
          <linearGradient id={svgId+'beam'} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#fff6d5" stopOpacity=".85"/><stop offset="1" stopColor="#fff6d5" stopOpacity=".08"/>
          </linearGradient>
        </defs>
        {!webgl&&<g pointerEvents="none">
          {polygons.map(({d,i})=><path key={i} d={d.rings.map(r=>pathFor(r)+'Z').join('')} fill="#12404a" stroke="#649b9e"/>)}
        </g>}
        {polygons.map(({d,i,name,text,path})=>{
          const selected=i===active||i===cursor;
          const disabled=districtContext[name]==null;
          return <path key={d.adminName} d={path} data-district={d.adminName}
            className="cqm-district" role={patrol?undefined:'button'} aria-label={patrol?undefined:text}
            aria-disabled={disabled||undefined}
            fill={webgl?'transparent':rgb(blocks[i].rgb)}
            stroke={!webgl||selected?selected?gold:jade:'none'} strokeWidth={selected?2.2:1.1}
            pointerEvents={patrol?'none':'all'} strokeLinejoin="round"
            {...(!patrol?handlers(text,i,()=>pickDistrict(name)):{})}/>;
        })}
        {!webgl&&<g fill="none" pointerEvents="none">
          {Object.entries(geo.rivers).map(([river,raw])=><path key={river} d={segments(raw).map(pts=>pathFor(pts,undefined,p.block)).join('')}
            stroke="#98defc" strokeWidth={river==='yangtze'?2.6:1.7}/>)}
        </g>}
        {patrolOverlay&&<g pointerEvents="none" fill="none" strokeLinecap="round">
          {showLinks&&validPairs.filter(pair=>!mutedSites.has(pair.a)&&!mutedSites.has(pair.b)
            &&(!patrolOverlay.showTeamRoutes||!groupPairs.has(keyFor(pair.a,pair.b)))).map(pair=>link(pair.a,pair.b))}
          {patrolOverlay.showTeamRoutes&&shownTeams.map(team=>team.siteIds.length>=2?link(team.siteIds[0],team.siteIds[1],team.groupNo):null)}
        </g>}
        <g pointerEvents="none">
          {labels.map(l=><g key={l.id}>
            <line x1={l.x} y1={l.y} x2={l.box.x} y2={l.box.y} stroke="#082a32" strokeWidth={3.2} opacity=".53"/>
            <line x1={l.x} y1={l.y} x2={l.box.x} y2={l.box.y} stroke={l.color} strokeWidth={1.15}/>
            {!l.site&&<circle cx={l.x} cy={l.y} r={3.8} fill={l.color} stroke="#0d4845" strokeWidth={1.7}/>}
          </g>)}
        </g>
        {[...pins].reverse().map(s=>{
          const beam=(s.z-s.ground)*p.ce;
          return <g key={s.id} role="button" tabIndex={0} className="cqm-pin" aria-label={s.caption}
            data-site={s.id} data-active={s.focus||s.teamFocus||undefined} data-group={s.group}
            transform={'translate('+s.x+' '+s.y+')'} {...handlers(s.caption,-1,()=>pickSite(s.id))}>
            <ellipse cy={beam} rx={s.r+3} ry={(s.r+3)*p.se} fill={s.color} opacity={.4}/>
            <path d={'M-2 0L-'+s.r+' '+beam+'H'+s.r+'L2 0Z'} fill={'url(#'+svgId+'beam)'}/>
            <path d={'M0 0V'+beam} stroke={s.color} strokeWidth={2}/>
            {(s.focus||s.teamFocus)&&<circle className="cqm-halo" r={s.r+6} fill={s.color} fillOpacity=".23" stroke={s.color} strokeWidth={1.6}/>}
            <circle className="cqm-core" r={s.r} fill={patrol&&!s.group?'#0c4146':s.color}
              stroke={patrol&&!s.group?s.color:'#fffbe8'} strokeWidth={s.focus||s.teamFocus?2.5:1.5}/>
            <circle r={Math.max(s.r,9)} fill="transparent"/>
          </g>;
        })}
        {labels.map(l=>{
          const {x,y,w:bw,h:bh}=l.box;
          const chosen=l.focus||Boolean(l.group&&selectedTeam?.groupNo===l.group);
          return <g key={l.id} className="cqm-label" role="button" aria-label={l.caption}
            data-tag={l.id} data-group={l.group} data-active={chosen||undefined}
            {...handlers(l.caption,l.site?-1:blockId(l.id),()=>l.site?pickSite(l.id):pickDistrict(l.id))}>
            <rect x={x-bw/2} y={y-bh/2} width={bw} height={bh} rx={bh*.28}
              fill={chosen?l.color:'#082f38'} fillOpacity={chosen?.98:.91}
              stroke={l.color} strokeOpacity={chosen?.97:l.group?.65:.22}/>
            {l.group&&<text x={x-bw/2+font*1.18} y={y+font*.33} textAnchor="middle" fontWeight={750}
              fontSize={font} fill={chosen?'#082c32':l.color}>{String(l.group).padStart(2,'0')}</text>}
            <text x={x+(l.group?font*.89:0)} y={y+font*.345} textAnchor="middle" fontSize={font}
              fontWeight={chosen?720:560} fill={chosen?'#082c32':'#fffdf1'}>{l.name}</text>
          </g>;
        })}
      </svg>
      <div className="cqm-zoom">
        <button aria-pressed={!core&&view.zoom<1.1} onClick={()=>moveTo(false)}>全域</button>
        <button aria-pressed={core} onClick={()=>moveTo(true)}>主城</button>
        <button aria-label="放大地图" title="放大地图" disabled={view.zoom>=120} onClick={()=>zoomBy(1.65)}><Plus/></button>
        <button aria-label="缩小地图" title="缩小地图" disabled={view.zoom<=1} onClick={()=>zoomBy(1/1.65)}><Minus/></button>
        <button aria-label="复位视角" title="复位视角和图层" onClick={restore}><RotateCcw/></button>
      </div>
      {patrol?<button className="cqm-links" aria-pressed={showLinks} onClick={()=>setShowLinks(v=>!v)}>
        {showLinks?'仅看编组':'可行配对 '+validPairs.length}
      </button>:<label className="cqm-zones" title="功能区按公示口径单列，不另绘行政边界">
        <select aria-label="功能区" value={zones.some(z=>z.cqDistrict===selectedDistrict)?selectedDistrict||'':''}
          onChange={e=>pickDistrict(e.currentTarget.value)}>
          <option value="" disabled={!siteValues}>功能区</option>
          {zones.map(z=><option key={z.cqDistrict} value={z.cqDistrict} disabled={districtContext[z.cqDistrict]==null} title={z.hostNote}>{caption(z.cqDistrict)}</option>)}
        </select>
        <span>{zones.find(z=>z.cqDistrict===selectedDistrict)?.cqDistrict??'功能区'}</span><ChevronDown size={17}/>
      </label>}
      {patrol&&outside>0&&<button className="cqm-offscreen" onClick={()=>moveTo(false)}>{outside} 组在图外 · 看全域</button>}
      {callout&&<div className="cqm-readout" role="status">
        <strong>{callout}</strong>
        {lockLabel&&!hover&&<button aria-label="解除锁定" onClick={()=>setLock(null)}><X size={16}/></button>}
      </div>}
    </div>
    <div className="cqm-legend" role="group" aria-label="地图图例">
      {patrol?
        <><div className="cqm-groups">{teams.map(({groupNo:n})=>
          <button key={n} aria-pressed={!hiddenGroups.includes(n)} aria-label={'显示第 '+n+' 组路线'} title={'显示或隐藏第 '+n+' 组'}
            onClick={()=>{
              setLock(null);
              setHiddenGroups(prev=>prev.includes(n)?prev.filter(i=>i!==n):[...prev,n]);
            }}><i style={{background:TEAM_COLORS[n-1]}}/>{n} 组</button>)}</div>
          <span><i className="cqm-empty"/>候选</span>
          {!small&&<span>{showLinks?'虚线为其他可行配对':'弧线示意双点编组'}</span>}</>:
        <>{divergingMode?<div className="cqm-balance">
            <button aria-pressed={balance===-1} onClick={()=>setBalance(balance===-1?0:-1)}>缺口</button>
            <i className="cqm-heat cqm-heat-diff"/>
            <button aria-pressed={balance===1} onClick={()=>setBalance(balance===1?0:1)}>富余</button>
            <span>{Object.values(districtValues).filter(inLayer).length} 个辖区</span>
          </div>:<span>0<i className="cqm-heat"/>{formatNum(maxDist)+' '+districtUnit}</span>}
          {siteValues&&<button aria-pressed={verifiedOnly} disabled={!Object.keys(siteValues).length}
            title="仅统计具有核验坐标的景区，再次点选恢复"
            onClick={()=>onVerifiedChange?.(!verifiedOnly)}>
            <i className="cqm-bubble"/>{verifiedOnly?'仅看 ':''}{Object.keys(siteValues).length} 处核验点</button>}
          {!small&&<span><i className="cqm-hatch"/>归入两江新区</span>}</>}
      {!small&&!hover&&<span className="cqm-instruction">拖动旋转 · 滚轮缩放 · Shift 平移</span>}
    </div>
  </div>;
};

