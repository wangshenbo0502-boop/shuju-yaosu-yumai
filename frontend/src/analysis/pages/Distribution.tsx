import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, RotateCcw } from 'lucide-react';
import { Pick, Steps } from '../Studio';
import type { InsightsBundle, SiteProfile } from '../types';
import { formatNum, formatPct } from '../dataLoader';
import { AcademicSurface3D, type SurfaceProbePoint } from '../components/AcademicSurface3D';
import { Animated, InsightDetail, Scope } from './InsightControls';
import {
  bands, brackets, bracketFor, dailyDensities, highTraffic, measures, meshFor,
  type Measure, type Band, type Bracket, type ScopeProps, type InsightContext,
} from './insightData';

interface DistributionProps {
  insights:InsightsBundle;
  day:string;
  onDay:(date:string)=>void;
  scope:ScopeProps;
  selectedSites:SiteProfile[];
  verified:boolean;
  onVerifiedChange:(active:boolean)=>void;
  onViewSite:(id:string,date:string)=>void;
  context:(v:InsightContext)=>void;
  reset:()=>void;
}
type Mode='占比对照'|'截面明细'|'密度读数';
const dayIndex=(value:number,count:number)=>Math.max(0,Math.min(count-1,Math.round(value)));

export const Distribution:React.FC<DistributionProps>=({
  insights,day,onDay,scope,selectedSites,verified,onVerifiedChange,onViewSite,context,reset,
})=>{
  const surface=insights.fig3dDistribution;
  const [measure,setMeasure]=useState<Measure>('按人次');
  const [band,setBand]=useState<Band>('0.22');
  const [minimum,setMinimum]=useState('5,000');
  const [view,setView]=useState<Mode|null>(null);
  const [bracket,setBracket]=useState<Bracket>(brackets[0]);
  const [probe,setProbe]=useState<number|null>(null);
  const threshold=minimum==='5,000'?5000:3000;
  const daily=useMemo(()=>dailyDensities(surface,selectedSites,measure,band,
    selectedSites.length===insights.sites.length),[surface,selectedSites,measure,band,insights.sites.length]);
  const mesh=useMemo(()=>meshFor(surface,daily),[surface,daily]);
  const selected=Math.max(0,surface.dates.indexOf(day));
  const current=daily[selected];
  const stats=useMemo(()=>highTraffic(current,threshold),[current,threshold]);
  const ribs=useMemo(()=>daily.map((_,i)=>i),[daily]);
  const xTicks=useMemo(()=>surface.xTicks.map(t=>t.value===4.7?{...t,label:'5万'}:t.value===4?{...t,label:'1万'}:t),[surface]);
  const yTicks=useMemo(()=>[0,3,6,9].map(i=>({value:i,label:surface.dates[i].slice(5)})),[surface]);
  const alternate=useMemo(()=>view!=='密度读数'?null:dailyDensities(surface,selectedSites,
    measure==='按人次'?'按景区数':'按人次',band,selectedSites.length===insights.sites.length)[selected],
    [view,surface,selectedSites,measure,band,insights.sites.length,selected]);
  const actual=(index:number,xi:number)=>{
    const row=daily[index];
    if(!row.positive)return row.date.slice(5)+' · 全部报零，无正值密度';
    const volume=formatNum(Math.round(10**surface.xGridLog10[xi]));
    return row.date.slice(5)+' · 约 '+volume+' 人次 · '+row.density[xi].toFixed(2)+' 百分点/dex';
  };
  function readout(pt:SurfaceProbePoint){
    return actual(dayIndex(pt.y,daily.length),pt.xIdx);
  }
  function selectPoint(pt:SurfaceProbePoint){
    const i=dayIndex(pt.y,daily.length);
    onDay(daily[i].date);
    setProbe(pt.xIdx);
    setBracket(daily[i].positive?bracketFor(10**surface.xGridLog10[pt.xIdx]):'报零');
  }
  function clear(){
    setBand('0.22');setMeasure('按人次');setProbe(null);
    setMinimum('5,000');setBracket(brackets[0]);reset();
  }
  const selectedX=probe!==null?surface.xGridLog10[probe]:null;
  const inspection=probe!==null?actual(selected,probe):null;
  useEffect(()=>{
    context({
      筛选:{辖区:scope.district||'重庆全市',级别:scope.grade||'全部',仅核验点:verified,截面:day,权重:measure,带宽:band},
      所选景区数:current.rows.length,正值景区数:current.positive,报零景区数:current.rows.length-current.positive,
      接待人次:current.total,高客流门槛人次:threshold,达标景区数:stats.high,
      达标景区数占比:formatPct(stats.siteShare),达标接待人次占比:formatPct(stats.visitShare),锁定截面:inspection,
      口径:'12 月 9 至 18 日共同覆盖期的首见公示。正值客流取常用对数后估计高斯核密度，单位为百分点/dex。报零计入景区总数，不进密度分母。日间线性插值，只读最近观测日。',
    });
  },[context,scope.district,scope.grade,verified,day,measure,band,current,threshold,stats,inspection]);

  const matches=current.rows.filter(row=>bracketFor(row.visits)===bracket);
  return <section className="folio-board insight-density">
    <div className="folio-options insight-options">
      <Scope {...scope}/>
      {verified&&<button className="folio-link" onClick={()=>onVerifiedChange(false)}>仅核验点 ×</button>}
      <Steps label="核密度权重" items={measures} value={measure} change={setMeasure}/>
      <div className="insight-setting">
        <span title="常用对数尺度上的高斯核带宽">带宽</span>
        <Steps label="核密度带宽" items={bands} value={band} change={setBand}/>
      </div>
      <Pick label="截面" value={day} change={onDay}>
        {surface.dailyStats.map(row=><option key={row.date} value={row.date}>{row.shortDate} {row.weekday}</option>)}
      </Pick>
      <button className="folio-link insight-reset" aria-label="重置筛选" title="重置曲面筛选" onClick={clear}>
        <RotateCcw/><span>重置</span>
      </button>
    </div>
    <div className="folio-canvas insight-art">
      {mesh.peak?<AcademicSurface3D
        xValues={surface.xGridLog10} yValues={mesh.ys} zGrid={mesh.matrix} zMin={0} zMax={mesh.ceiling}
        xTicks={xTicks} yTicks={yTicks} zTicks={mesh.ticks}
        xAxisTitle="日接待人次 · 对数轴" yAxisTitle="统计日" zUnitTitle="核密度"
        ribYValues={ribs} activeYValue={selected} activeXValue={selectedX}
        anchorPoint={mesh.peak} formatReadout={readout} onSelectPoint={selectPoint}
        livePoint={selectedX===null||probe===null||!current.positive?null:{
          x:selectedX,y:selected,z:current.density[probe],label:current.date.slice(5)+' · '+current.density[probe].toFixed(2),
        }}/>:
        <div className="insight-blank"><h2>所选景区在 10 天内均报零</h2>
          <p>没有正值可用于对数核密度估计。公示报零不能判定景区闭园。</p>
          <button className="folio-link" onClick={clear}>查看全部景区</button></div>}
      {mesh.peak&&<div className="insight-scale" aria-label="核密度色标">
        <span>百分点/dex</span>
        <div><i/>{[...mesh.ticks].reverse().map(t=><span key={t.value}>{t.label}</span>)}</div>
      </div>}
      {inspection&&<button className="insight-probe-lock" onClick={()=>setProbe(null)} title="取消锁定">{inspection} ×</button>}
    </div>
    <footer className="folio-rail insight-rail">
      <div className="insight-reading insight-total">
        <span>{day.slice(5)} · 首见接待</span>
        <strong><Animated value={current.total}/><small>人次</small></strong>
      </div>
      <div className="insight-reading">
        <span>景区 {current.rows.length} 处</span>
        <strong><Animated value={current.rows.length-current.positive}/><small>处报零</small></strong>
      </div>
      <div className="insight-reading">
        <span>{stats.high} 处达标 · 占 {formatPct(stats.siteShare,1)}</span>
        <strong><Animated value={stats.visitShare} digits={2}/>{current.total>0&&<small>% 客流</small>}</strong>
      </div>
      <div className="insight-threshold">
        <span>日接待至少 · 人次</span>
        <Steps label="日接待人次门槛" items={['5,000','3,000']} value={minimum} change={setMinimum}/>
      </div>
      <div className="insight-actions">
        <button className="folio-link" onClick={()=>setView('占比对照')}>占比对照</button>
        <button className="folio-link" onClick={()=>setView('截面明细')}>截面明细<ArrowUpRight size={17}/></button>
      </div>
    </footer>
    {view&&<InsightDetail label="核密度截面明细" close={()=>setView(null)}>
      <h2>{scope.district||'重庆全市'} · {scope.grade||'全部级别'}</h2>
      <div className="insight-detail-filters">
        <Steps label="核密度详情" items={['占比对照','截面明细','密度读数'] as const} value={view} change={setView}/>
        {view==='占比对照'?
          <Steps label="详情人次门槛" items={['5,000','3,000']} value={minimum} unit=" 人次" change={setMinimum}/>:
          <Pick label="日期" value={day} change={onDay}>
            {surface.dailyStats.map(row=><option key={row.date} value={row.date}>{row.shortDate} {row.weekday}</option>)}
          </Pick>}
        {view==='截面明细'&&<Pick label="日接待" value={bracket} change={v=>setBracket(v as Bracket)}>
          {brackets.map(b=><option key={b} value={b}>{b}{b!=='报零'?' 人次':''}</option>)}
        </Pick>}
      </div>
      {view==='占比对照'?<>
        <p>门槛为日接待至少 {minimum} 人次，景区数占比以当前 {selectedSites.length} 处为分母，客流占比以对应日期接待总人次为分母。</p>
        <div className="insight-ledger"><table>
          <thead><tr><th>日期</th><th>报零</th><th>达标处数</th><th>景区数占比</th><th>达标人次</th><th>人次占比</th><th>总人次</th></tr></thead>
          <tbody>{daily.map(row=>{
            const high=highTraffic(row,threshold);
            return <tr key={row.date} data-focus={row===current||undefined}>
              <td><button className="folio-link" onClick={()=>{onDay(row.date);setView(null)}}>{row.date.slice(5)}</button></td>
              <td>{row.rows.length-row.positive} 处</td><td>{high.high} 处</td><td>{formatPct(high.siteShare)}</td>
              <td>{formatNum(high.volume)}</td><td>{formatPct(high.visitShare)}</td><td>{formatNum(row.total)}</td>
            </tr>;
          })}</tbody>
        </table></div>
      </>:view==='截面明细'?<>
        <p>当日共 {matches.length} 处符合条件，点选名称返回客流地图。</p>
        <div className="insight-ledger"><table>
          <thead><tr><th>景区</th><th>辖区</th><th>首见人次</th></tr></thead>
          <tbody>{matches.map(({site,visits})=><tr key={site.siteId}>
            <td><button className="folio-link" onClick={()=>onViewSite(site.siteId,day)}>{site.name}<ArrowUpRight size={15}/></button></td>
            <td>{site.district}</td><td>{formatNum(visits)}</td></tr>)}</tbody>
        </table></div>
      </>:<>
        <p>单位为百分点/dex，横轴每增加 1 dex，接待量扩大 10 倍。仅正值纳入高斯核密度估计，带宽 {band}。观测日之间为线性插值，点选曲面读取最近的观测日。</p>
        {current.positive>0&&alternate?<div className="insight-ledger"><table>
          <thead><tr><th>日接待约值 · 人次</th><th>按人次</th><th>按景区数</th></tr></thead>
          <tbody>{surface.xGridLog10.map((x,i)=><tr key={i} data-focus={i===probe||undefined}>
            <td><button className="folio-link" onClick={()=>{setProbe(i);setView(null)}}>{formatNum(10**x,1)}</button></td>
            <td>{(measure==='按人次'?current:alternate).density[i].toFixed(3)}</td>
            <td>{(measure==='按景区数'?current:alternate).density[i].toFixed(3)}</td>
          </tr>)}</tbody>
        </table></div>:<p>当日无正值，无法估计密度。</p>}
      </>}
    </InsightDetail>}
  </section>;
};
