import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, RotateCcw } from 'lucide-react';
import { Heading, Pick, Next, Steps } from '../Studio';
import type { GeoBundle, InsightsBundle, NavTargetKey, SiteProfile } from '../types';
import { formatNum, formatPct } from '../dataLoader';
import { ChongqingSpatialMap } from '../components/ChongqingSpatialMap';
import { EvidenceDrawer, type DrawerTab } from '../components/EvidenceDrawer';
import { Distribution } from './Distribution';
import { DemandLandscape } from './DemandLandscape';
import { TemporalEvidence, SiteTrajectory } from './TemporalEvidence';
import { Animated, DayTrack, InsightDetail, Scope } from './InsightControls';
import { forPeriod, gradeOf, reading, revisedDay, summarize, type InsightContext } from './insightData';
import './insights.css';

interface InsightsPageProps {
  geo: GeoBundle;
  insights: InsightsBundle;
  initialSiteId?: string;
  onNavigate: (page: NavTargetKey, siteId?: string) => void;
}
const tabs={demand:'消费与客流',spatial:'客流地图',surface3d:'需求分布',multiscale:'节假与天气'};
type InsightsScene = keyof typeof tabs;
type Detail='景区排名'|'逐日趋势';
const hasLocation=(site:SiteProfile)=>site.lat!=null&&site.lon!=null;

export const InsightsPage: React.FC<InsightsPageProps> = ({geo, insights, initialSiteId, onNavigate}) => {
  // 8 December has only 25 sites. Keep those source rows in the archive
  // and use the common window for comparisons across the 228 sites.
  const dates=insights.fig3dDistribution.dates;
  const first=dates[0], last=dates[dates.length-1];
  const [scene,setScene]=useState<InsightsScene>(initialSiteId?'spatial':'demand');
  const [district,setDistrict]=useState('');
  const [grade,setGrade]=useState('');
  const [verified,setVerified]=useState(false);
  const [siteId,setSiteId]=useState(initialSiteId||'CQ01');
  const [start,setStart]=useState(first);
  const [end,setEnd]=useState(last);
  const [reread,setReread]=useState(false);
  const [drawer,setDrawer]=useState<DrawerTab|null>(null);
  const [detail,setDetail]=useState<Detail|null>(null);
  const [sliceDate,setSliceDate]=useState(dates[4]??first);
  const [resetToken,setResetToken]=useState(0);
  const [otherContext,setOtherContext]=useState<InsightContext>({});

  useEffect(()=>{
    const matching=insights.sites.find(s=>s.siteId===initialSiteId);
    if(!matching)return;
    setSiteId(matching.siteId);
    setDistrict(prev=>prev&&prev!==matching.district?'':prev);
    setGrade(prev=>prev&&prev!==gradeOf(matching)?'':prev);
    if(!hasLocation(matching))setVerified(false);
  },[initialSiteId,insights.sites]);

  const available=useMemo(()=>insights.sites.filter(s=>!verified||hasLocation(s)),[insights.sites,verified]);
  const eligible=useMemo(()=>available.filter(s=>!grade||gradeOf(s)===grade),[available,grade]);
  const selectedSites=useMemo(()=>eligible.filter(s=>!district||s.district===district),[eligible,district]);
  const allRows=useMemo(()=>forPeriod(eligible,start,end,reread),[eligible,start,end,reread]);
  const rows=useMemo(()=>allRows.filter(r=>!district||r.site.district===district),[allRows,district]);
  const stats=useMemo(()=>summarize(rows),[rows]);
  const city=useMemo(()=>summarize(allRows),[allRows]);
  const current=rows.find(r=>r.site.siteId===siteId)??rows[0];
  const selected=current.site;
  useEffect(()=>{
    // Preserve the chosen site when possible. If a filter excludes it,
    // synchronise the active site in the title bar and downstream views.
    if(selected.siteId!==siteId){
      setSiteId(selected.siteId);
      onNavigate('insights',selected.siteId);
    }
  },[selected.siteId,siteId,onNavigate]);
  const count=dates.indexOf(end)-dates.indexOf(start)+1;
  const period=count===1?Number(start.slice(8))+' 日':Number(start.slice(8))+'–'+Number(end.slice(8))+' 日';
  const siteShare=stats.total?100*current.visits/stats.total:null;
  const version=reread?'18 日修订':'首见';
  const context={
    页面:'数据洞察',图表:tabs[scene],
    ...(scene==='spatial'?{
      筛选:{辖区:district||'重庆全市',级别:grade||'全部',起日:start,止日:end,公示版本:version,仅核验点:verified},
      公示接待人次:stats.total,景区数:rows.length,统计辖区数:stats.count,报零景区日:stats.zero,
      核验坐标数:Object.keys(stats.coordinates).length,
      头部景区:{前几处:stats.n,人次占比:formatPct(stats.share)},
      当前景区:{名称:selected.name,编号:selected.siteId,辖区:selected.district,级别:gradeOf(selected),接待人次:current.visits,
        核验坐标:hasLocation(selected)?[selected.lon,selected.lat]:'仅归集到辖区',占比:formatPct(siteShare)},
      口径:'重庆文旅公示人次，报零保留。自 12 月 9 日起 228 处共同覆盖。按 39 个公示辖区独立汇总，38 个行政区图形，3 个功能区单列。全市仅 18 处有核验坐标。',
    }:otherContext),
  };

  function setRange(a:string,b:string){
    setStart(a);setEnd(b);
    if(a===b)setSliceDate(a);
    if(b!==revisedDay)setReread(false);
  }
  function chooseDistrict(name:string){
    if(name&&city.byDistrict[name]==null)return;
    setDistrict(name);
    const next=allRows.find(r=>r.site.district===name);
    if(next)selectSite(next.site.siteId);
  }
  function selectSite(id:string){
    const site=insights.sites.find(s=>s.siteId===id);
    if(!site)return;
    if(district&&district!==site.district)setDistrict(site.district);
    setSiteId(id);
    onNavigate('insights',id);
  }
  function viewSite(id:string,date:string,revised=false){
    const site=insights.sites.find(s=>s.siteId===id);
    if(!site)return;
    setRange(date,date);setReread(revised);
    if(revised){setGrade('');setVerified(false)}
    selectSite(id);
    setDistrict(revised||!hasLocation(site)?site.district:district);
    setScene('spatial');setDetail(null);
  }
  function reset(){
    setDistrict('');setGrade('');setVerified(false);
    setRange(first,last);setReread(false);
    setSiteId('CQ01');setSliceDate(dates[4]??first);
    setResetToken(t=>t+1);onNavigate('insights','CQ01');
  }
  const scope={district,grade,changeDistrict:chooseDistrict,changeGrade:setGrade,sites:available};
  const dayOpts=dates.map(d=><option key={d} value={d}>{d.slice(5)}</option>);
  return <div className="yma-stage-shell folio insight-stage" data-ai-context={JSON.stringify(context)}>
    <Heading<InsightsScene> title="数据洞察" active={scene} change={setScene} tabs={tabs}>
      <button onClick={()=>setDrawer('catalog')}>数据档案</button>
      <Next go={()=>onNavigate('forecast',selected.siteId)}>预测需求</Next>
    </Heading>
    {scene==='demand'&&<DemandLandscape insights={insights} onContext={setOtherContext}/>}
    {scene==='spatial'&&<section className="folio-board insight-map">
      <div className="folio-options insight-options">
        <Scope {...scope}/>
        <div className="insight-calendar">
          <span>2026 年 12 月</span>
          <DayTrack dates={dates} start={start} end={end} change={setRange} paused={!!drawer||!!detail}/>
        </div>
        <div className="folio-step" role="group" aria-label="公示版本" title="修订仅适用于 12 月 18 日，点选修订可跳到该日">
          <button aria-pressed={!reread} onClick={()=>setReread(false)}>首见</button>
          <button aria-pressed={reread} onClick={()=>{if(end!==revisedDay)setRange(last,last);setReread(true)}}>修订</button>
        </div>
        <button className="folio-link insight-reset" aria-label="重置筛选" title="重置筛选与地图" onClick={reset}>
          <RotateCcw/><span>重置</span>
        </button>
      </div>
      <div className="folio-canvas insight-art">
        <ChongqingSpatialMap geo={geo} resetToken={resetToken}
          districtValues={stats.byDistrict} districtContext={city.byDistrict} districtUnit="人次"
          selectedDistrict={district||null} onSelectDistrict={chooseDistrict}
          emphasisDistrict={hasLocation(selected)?null:selected.district}
          siteValues={stats.coordinates} selectedSiteId={selected.siteId} onSelectSite={selectSite}
          verifiedOnly={verified} onVerifiedChange={setVerified}/>
      </div>
      <footer className="folio-rail insight-rail">
        <div className="insight-reading insight-total">
          <span>{period} · 公示接待</span>
          <strong><Animated value={stats.total}/><small>人次</small></strong>
        </div>
        <div className="insight-reading coverage">
          <span>{stats.count} 个辖区</span>
          <strong><Animated value={rows.length}/><small>处景区</small></strong>
        </div>
        <div className="insight-reading coverage">
          {stats.share!==null&&stats.n<rows.length?
            <><span>前 {stats.n} 处占比</span><strong><Animated value={stats.share} digits={2}/><small>%</small></strong></>:
            <><span>公示报零</span><strong><Animated value={stats.zero}/><small>景区日</small></strong></>}
        </div>
        <div className="insight-focus">
          <Pick label="景区" value={selected.siteId} change={selectSite}>
            {rows.map(({site})=><option value={site.siteId} key={site.siteId}>{site.name}</option>)}
          </Pick>
          <div><b><Animated value={current.visits}/> 人次</b>
            <span>{!hasLocation(selected)?'仅归入'+selected.district:siteShare!==null?'占 '+formatPct(siteShare,2):'当期报零'}</span>
          </div>
        </div>
        <div className="insight-actions">
          <button className="folio-link" onClick={()=>setDetail('景区排名')}>景区排名</button>
          <button className="folio-link" onClick={()=>setDetail('逐日趋势')}>逐日趋势</button>
          <button className="folio-link" onClick={()=>setDrawer('site')}>溯源<ArrowUpRight size={17}/></button>
        </div>
      </footer>
    </section>}
    {scene==='surface3d'&&<Distribution insights={insights} day={sliceDate} onDay={setSliceDate}
      scope={scope} selectedSites={selectedSites} verified={verified} onVerifiedChange={setVerified}
      onViewSite={viewSite} context={setOtherContext} reset={reset}/>}
    {scene==='multiscale'&&<TemporalEvidence insights={insights} context={setOtherContext}
      onViewSite={id=>viewSite(id,last,true)}
      onViewDistrict={name=>{
        setVerified(false);setGrade('');setDistrict(name);setRange(last,last);
        setReread(true);setScene('spatial');
      }}/>}
    {detail&&<InsightDetail label="景区接待明细" close={()=>setDetail(null)}>
      <h2>{district||'重庆全市'} · {grade||'全部级别'}</h2>
      <div className="insight-detail-filters">
        <Steps label="明细内容" items={['景区排名','逐日趋势'] as const} value={detail} change={setDetail}/>
        <Pick label="起日" value={start} change={d=>setRange(d,d>end?d:end)}>{dayOpts}</Pick>
        <Pick label="止日" value={end} change={d=>setRange(d<start?d:start,d)}>{dayOpts}</Pick>
      </div>
      {detail==='景区排名'?<>
        <p>2026 年 12 月 {period} · {version} · {rows.length} 处景区共 {formatNum(stats.total)} 人次</p>
        <div className="insight-ledger"><table>
          <thead><tr><th>名次</th><th>景区</th><th>辖区</th><th>级别</th><th>接待人次</th><th>占比</th><th>报零日</th></tr></thead>
          <tbody>{rows.map(({site,visits,zeroDays},i)=><tr key={site.siteId} data-focus={site===selected||undefined}>
            <td>{i+1}</td><td><button className="folio-link" onClick={()=>{selectSite(site.siteId);setDetail('逐日趋势')}}>{site.name}</button></td>
            <td>{site.district}</td><td>{gradeOf(site)}</td><td>{formatNum(visits)}</td>
            <td>{formatPct(stats.total?100*visits/stats.total:null)}</td><td>{zeroDays}</td>
          </tr>)}</tbody>
        </table></div>
      </>:<>
        <div className="insight-detail-filters">
          <Pick label="景区" value={selected.siteId} change={selectSite}>
            {rows.map(({site})=><option key={site.siteId} value={site.siteId}>{site.name}</option>)}
          </Pick>
          <button className="folio-link" onClick={()=>{setDetail(null);setDrawer('site')}}>公示记录<ArrowUpRight size={17}/></button>
        </div>
        <p>{period} 共 {formatNum(current.visits)} 人次 · {version} · 点选日期查看当天接待量</p>
        <SiteTrajectory site={selected} dates={dates} start={start} end={end} reread={reread}
          values={dates.map(d=>{const row=selected.daily.find(r=>r.date===d);return row?reading(selected,row,reread):null})}
          change={d=>setRange(d,d)}/>
      </>}
    </InsightDetail>}
    <EvidenceDrawer open={drawer!==null} initialTab={drawer??'catalog'} insights={insights}
      selectedSite={selected} onClose={()=>setDrawer(null)}/>
  </div>;
};
