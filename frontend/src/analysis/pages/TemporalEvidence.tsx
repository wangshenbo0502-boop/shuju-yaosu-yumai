import React, { useEffect, useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import { ArrowUpRight } from 'lucide-react';
import { Pick, Steps } from '../Studio';
import type { InsightsBundle, SiteProfile } from '../types';
import type { InsightContext } from './insightData';
import { formatNum, formatPct, formatSignedNum } from '../dataLoader';
import { EChartPanel } from '../components/EChartPanel';
import { Animated, InsightDetail } from './InsightControls';
import { EvidencePlot } from './EvidencePlot';

interface TemporalProps {
  insights:InsightsBundle;
  context:(v:InsightContext)=>void;
  onViewSite:(id:string)=>void;
  onViewDistrict:(district:string)=>void;
}

const topics=['节日关注','降水分组','公示修订','万盛月报'] as const;
const areas=['金蝶湖文化公园','万盛科技馆','全区'] as const;
type Period=InsightsBundle['wanshengPeriods'][number];
type Seasonal=NonNullable<InsightsBundle['supplementalV65']['onlineAttention']>['seasonalMonthProfile'];
const periodLabel=(r:Period)=>r.年份+' 年 '+(r.取值方式==='一二月合计'?'1–2':r.期末月序)+' 月';
const idx=(p:unknown)=>((Array.isArray(p)?p[0]:p) as {dataIndex?:number})?.dataIndex??0;
const jade='#83e6d6',gold='#ffda92',coral='#ff9889',ink='#d5e9e8';
const font=Math.round(Math.min(23,Math.max(16,window.innerWidth/80)));

function lineBase(labels:string[],read:(i:number)=>string):EChartsOption {
  return {
    animationDuration:window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:400,
    grid:{top:20,right:24,left:5,bottom:8,containLabel:true},
    tooltip:{trigger:'axis',confine:true,backgroundColor:'#092a34f2',borderColor:'#71afa8',
      textStyle:{fontSize:font,color:ink},formatter:(p:unknown)=>read(idx(p))},
    xAxis:{type:'category',data:labels,axisLabel:{fontSize:font,color:ink,hideOverlap:true,margin:13},
      axisLine:{lineStyle:{color:'#b8dedc6b'}},axisTick:{show:false}},
    yAxis:{type:'value',min:0,axisLabel:{fontSize:font,color:ink,formatter:v=>v>=10000?formatNum(v/10000,1)+'万':formatNum(v)},
      splitLine:{lineStyle:{color:'#cde2e230',type:'dashed'}}},
  };
}
const wash={color:{type:'linear' as const,x:0,y:0,x2:0,y2:1,colorStops:[
  {offset:0,color:'#69d8c970'},{offset:1,color:'#69d8c904'},
]}};
export function SiteTrajectory({site,dates,start,end,reread,values,change}:{
  site:SiteProfile;dates:string[];start:string;end:string;reread:boolean;
  values:(number|null)[];change:(date:string)=>void;
}){
  const option:EChartsOption={
    ...lineBase(dates.map(d=>d.slice(5)),i=>{
      const row=site.daily.find(r=>r.date===dates[i]);
      return dates[i]+' · '+site.name+'<br/>首见 '+formatNum(row?.visits)+' 人次'+
        (dates[i]==='2026-12-18'?'<br/>修订 '+formatNum(site.reread18)+' 人次':'');
    }),
    series:[{name:'公示接待人次',type:'line',showAllSymbol:true,
      data:dates.map((d,i)=>({value:values[i],symbol:d==='2026-12-18'&&reread?'diamond':'circle',
        symbolSize:d>=start&&d<=end?12:7,itemStyle:{color:d>=start&&d<=end?gold:jade}})),
      lineStyle:{width:3,color:jade},areaStyle:wash}],
  };
  return <div className="insight-trajectory"><EChartPanel height="100%" option={option}
    ariaLabel={site.name+'逐日接待人次'} onPointClick={p=>change(dates[Number(p.dataIndex)])}/></div>;
}

function monthlyChart(rows:Period[],selected:string):EChartsOption{
  const base=lineBase(rows.map(row=>row.统计期末月),i=>{
    const r=rows[i];
    return r?r.范围+' · '+periodLabel(r)+'<br/>'+formatNum(r.实绩)+' '+r.单位+
      '<br/>'+r.取值方式+' · '+r.本期来源:'';
  });
  return {
    ...base,
    xAxis:{type:'category',data:rows.map(r=>r.统计期末月),axisTick:{show:false},
      axisLine:{lineStyle:{color:'#b8dedc6b'}},
      axisLabel:{fontSize:font,color:ink,hideOverlap:true,margin:12,
        interval:(i:number)=>i===0||rows[i-1].年份!==rows[i].年份,formatter:(val:string)=>val.slice(0,4)}},
    series:[{
      type:'line',name:'公示接待',showAllSymbol:true,
      data:rows.map(r=>({
        value:r.实绩,symbol:r.取值方式==='一二月合计'?'diamond':'circle',
        symbolSize:r.统计期末月===selected?16:r.取值方式==='一二月合计'?14:9,
        itemStyle:{color:r.统计期末月===selected?coral:r.取值方式==='一二月合计'?gold:jade,borderColor:'#103844',borderWidth:1.5},
      })),
      lineStyle:{width:3.2,color:jade},areaStyle:wash,
    }],
  };
}
function seasonalChart(months:Seasonal):EChartsOption{
  return {
    ...lineBase(months.map(m=>m.month+'月'),i=>{
      const m=months[i];
      return m?m.month+' 月 · '+formatNum(m.siteDays)+' 个景点日<br>均值 '+m.meanViews.toFixed(2)+
        ' 次<br>中位数 '+m.medianViews+' 次<br>上四分位 '+m.p75Views+' 次':'';
    }),
    legend:{top:0,textStyle:{color:ink,fontSize:font},itemGap:20},
    grid:{top:52,right:18,left:6,bottom:9,containLabel:true},
    series:[
      {name:'上四分位',type:'line',data:months.map(m=>m.p75Views),symbolSize:9,color:gold,lineStyle:{width:2.6,type:'dotted'}},
      {name:'均值',type:'line',data:months.map(m=>m.meanViews),symbolSize:12,color:jade,lineStyle:{width:3.5},areaStyle:wash},
      {name:'中位数',type:'line',data:months.map(m=>m.medianViews),symbol:'diamond',symbolSize:14,color:coral,lineStyle:{width:2.8,type:'dashed'}},
    ],
  };
}

export const TemporalEvidence:React.FC<TemporalProps>=({insights,onViewSite,onViewDistrict,context})=>{
  const [topic,setTopic]=useState<typeof topics[number]>('节日关注');
  const [scope,setScope]=useState<typeof areas[number]>(areas[0]);
  const [period,setPeriod]=useState('');
  const [indicator,setIndicator]=useState<'接待'|'总收入'>('接待');
  const [level,setLevel]=useState<'景区'|'辖区'>('景区');
  const [stage,setStage]=useState<'开发回放'|'当日锁定留出'>('当日锁定留出');
  const [mode,setMode]=useState<'节日对照'|'月度关注'>('节日对照');
  const [metric,setMetric]=useState<'WAPE'|'偏差率'>('WAPE');
  const [hidden,setHidden]=useState<number|null>(null);
  const [holiday,setHoliday]=useState('全部放假日');
  const [month,setMonth]=useState('1');
  const [revision,setRevision]=useState('');
  const [method,setMethod]=useState('降幅保护');
  const [detail,setDetail]=useState(false);
  const reports=useMemo(()=>insights.wanshengPeriods.filter(r=>r.范围===scope&&r.指标==='游客接待人次'),[insights,scope]);
  const focus=reports.find(r=>r.统计期末月===period)??reports[reports.length-1];
  const yearbook=insights.wanshengReconcile.filter(r=>r.月报指标===(indicator==='接待'?'游客接待人次':'旅游总收入'));
  const monthly=useMemo(()=>monthlyChart(reports,focus?.统计期末月),[reports,focus]);
  const supplement=insights.supplementalV65;
  const timeline=supplement.onlineAttention?.seasonalMonthProfile;
  const season=useMemo(()=>seasonalChart(timeline??[]),[timeline]);
  const currentMonth=timeline?.find(m=>String(m.month)===month);
  const lead=supplement.leadLagCheck;
  const holidays=useMemo(()=>[...(supplement.holidayEffect?.rows??[])].sort((a,b)=>b.相对变化百分比-a.相对变化百分比),[supplement]);
  const selectedHoliday=holidays.find(r=>r.节日===holiday)??holidays[0];
  const overview=insights.overviewMetrics;
  const changes=useMemo(()=>insights.revisions18.filter(r=>r.层级===(level==='景区'?'单点':'辖区')),[insights,level]);
  const edited=changes.find(r=>r.序列===revision)??changes[0];
  const editName=(r:typeof edited)=>level==='景区'?r.公示名称:r.区县;
  const rain=useMemo(()=>insights.precipDiagnostics.filter(r=>r.阶段===stage),[insights,stage]);
  const groups=[...new Set(rain.map(r=>r.提前48小时预报降水))];
  const methods=[...new Set(rain.map(r=>r.方法))];
  const rainy=useMemo(()=>rain.filter(r=>r.方法===method).filter((_,i)=>i!==hidden),[rain,method,hidden]);
  const showMap=(r:typeof edited)=>level==='景区'?onViewSite(r.序列):onViewDistrict(r.区县);
  const isMonthly=topic==='万盛月报',isHoliday=topic==='节日关注',isRain=topic==='降水分组';
  const byMonth=mode==='月度关注';
  const detailName=isMonthly?'全区年报核对':isRain?'降水分组明细':isHoliday?'节假日对照明细':'公示修订记录';
  const source=isMonthly?'万盛经开区月报按有效统计期排列，菱形表示一二月合计；保留公报口径，未按日分摊。':
    isRain?'Open-Meteo · CC BY 4.0。以提前 48 小时预报分组，同组方法共用点日，不重复合计。分组仅作误差复盘，不推断降雨影响。':
    isHoliday?'Wikimedia 双语词条浏览量，按 UTC 日统计。2022-01-01 至 2026-12-10，18 个代表景点。剔除缺测，保留零值。与同月同星期基准比较，仅反映线上关注。':
    '比较 2026 年 12 月 19 日凌晨首见与日间复读的 18 日实绩。单点与辖区分层核对，避免重复汇总。';
  useEffect(()=>{
    const report=isMonthly?{范围:scope,统计期:focus?.统计期末月,接待人次:focus?.实绩,取值方式:focus?.取值方式,有效期数:reports.length}:
      isRain?{阶段:stage,误差指标:metric,方法:method,预报分组:rainy.map(r=>({降水:r.提前48小时预报降水,点日:r.点日,
        WAPE:formatPct(r.WAPE),偏差率:formatPct(r.偏差率),实测人次:r.实测合计}))}:
      isHoliday?byMonth?{月份:month,有效景点日:currentMonth?.siteDays,浏览均值:currentMonth?.meanViews,中位数:currentMonth?.medianViews}:
        selectedHoliday:{层级:level,项目:edited?.公示名称,首见人次:edited?.首见人次,修订人次:edited?.人次,全市变化:overview.visits18Reread-overview.visits18First};
    context({主题:topic,数据:report,口径:source});
  },[context,topic,source,isMonthly,isRain,isHoliday,scope,focus,reports,stage,metric,method,rainy,byMonth,month,currentMonth,selectedHoliday,level,edited,overview]);

  return <section className="folio-board insight-time">
    <div className="folio-options insight-options">
      <Steps label="时序分析" items={topics} value={topic} change={setTopic}/>
      <div className="insight-setting">
        {isMonthly?<><Pick label="范围" value={scope} change={v=>{setScope(v as typeof scope);setPeriod('')}}>
          {areas.map(a=><option key={a}>{a}</option>)}
        </Pick>
        {focus&&<Pick label="统计期" value={focus.统计期末月} change={setPeriod}>
          {reports.map(r=><option key={r.统计期末月} value={r.统计期末月}>{periodLabel(r)}</option>)}
        </Pick>}</>:isHoliday?<><Steps label="关注口径" items={['节日对照','月度关注'] as const} value={mode} change={setMode}/>
        {byMonth?<Pick label="月份" value={month} change={setMonth}>
          {timeline?.map(m=><option key={m.month} value={m.month}>{m.month} 月</option>)}
        </Pick>:<Pick label="节日" value={holiday} change={setHoliday}>
          {holidays.map(r=><option key={r.节日}>{r.节日}</option>)}</Pick>}</>:
        isRain?<><Steps label="降水分组阶段" items={['开发回放','当日锁定留出'] as const} value={stage} change={setStage}/>
          <Steps label="误差指标" items={['WAPE','偏差率'] as const} value={metric} change={setMetric}/></>:
          <Steps label="修订层级" items={['景区','辖区'] as const} value={level} change={setLevel}/>}
      </div>
    </div>
    <div className="folio-canvas insight-art">
      {isMonthly?focus?<div className="insight-comparison">
        <div className="insight-plot-title"><b>万盛经开区 · {scope}接待人次</b><span>◆ 一二月合计</span></div>
        <div className="folio-plot"><EChartPanel height="100%" option={monthly} ariaLabel="万盛公示各期接待人次"
          onPointClick={p=>setPeriod(reports[Number(p.dataIndex)]?.统计期末月??'')}/></div>
        <div className="insight-plot-caption">{focus.本期来源} · {focus.取值方式} · {reports.length} 个有效统计期</div>
      </div>:<p>该范围暂无月报记录。</p>:
      isRain?<EvidencePlot key={metric} title={'提前 48 小时降水预报 · '+metric+'（%）'} unit="%" digits={2}
        focus={method} choose={setMethod} labels={groups} hidden={hidden} onHidden={setHidden}
        rows={methods.map(m=>{
          const rows=rain.filter(r=>r.方法===m);
          return {id:m,label:m,values:rows.map(r=>r[metric]),description:m+' · '+
            rows.filter((_,i)=>i!==hidden).map(r=>r.提前48小时预报降水+' '+formatPct(r[metric],2)+'（'+r.点日+' 点日）').join(' · ')};
        })}/>:
      isHoliday?byMonth?timeline?.length?<div className="insight-comparison">
        <div className="insight-plot-title"><b>双语词条月度浏览量 · 次 / 景点日</b></div>
        <div className="folio-plot"><EChartPanel option={season} height="100%" ariaLabel="代表景点年内关注分布"
          onPointClick={p=>setMonth(String(timeline[Number(p.dataIndex)]?.month??1))}/></div>
        <div className="insight-plot-caption">Wikimedia · 2022–2026 年 · {formatNum(timeline.reduce((sum,m)=>sum+m.siteDays,0))} 个有效景点日</div>
      </div>:<p>未加载跨年关注数据。</p>:selectedHoliday?
      <EvidencePlot key="holiday" title="放假日浏览量较同月同星期基准变化（%）" unit="%" digits={2}
        focus={selectedHoliday.节日} choose={setHoliday}
        rows={holidays.map(r=>({id:r.节日,label:r.节日,values:[r.相对变化百分比],
          description:r.节日+' · 浏览 '+formatNum(r.浏览次数)+' 次 · 基准 '+formatNum(r.基准合计,1)+' 次 · '+formatSignedNum(r.相对变化百分比,2)+'%'}))}/>:
      <p>未加载节假日对照数据。</p>:
      edited?<EvidencePlot key="revision" title={'12 月 18 日 · '+level+'修订增减（人次）'} unit="" digits={0}
        focus={edited.序列} choose={setRevision}
        rows={changes.map(r=>({id:r.序列,label:editName(r),values:[r.变化],description:editName(r)+' · 首见 '+
          formatNum(r.首见人次)+' 人次 · 修订 '+formatNum(r.人次)+' 人次 · '+formatSignedNum(r.变化)+' 人次'}))}/>:
      <p>未加载修订数据。</p>}
    </div>
    <footer className="folio-rail insight-rail">
      {isMonthly&&focus?<><div className="insight-reading insight-total"><span>{periodLabel(focus)} · 接待</span>
        <strong><Animated value={focus.实绩}/><small>{focus.单位}</small></strong></div>
        <span>万盛经开区 · {overview.wanshengReports} 期公报<br/>按公示统计期核对</span></>:
      isRain?<><div className="insight-reading insight-total"><span>{stage} · {method}</span>
        <strong><Animated value={rainy.reduce((sum,r)=>sum+r.点日,0)}/><small>点日</small></strong></div>
        <div className="insight-reading"><span>实测合计</span><strong><Animated value={rainy.reduce((sum,r)=>sum+r.实测合计,0)}/><small>人次</small></strong></div>
        <span>Open-Meteo · CC BY 4.0<br/>分组对照，样本量有限</span></>:
      isHoliday?byMonth&&currentMonth?<><div className="insight-reading insight-total"><span>{month} 月 · 浏览均值</span>
        <strong><Animated value={currentMonth.meanViews} digits={2}/><small>次</small></strong></div>
        <div className="insight-reading"><span>中位数</span><strong><Animated value={currentMonth.medianViews}/><small>次</small></strong></div>
        <div className="insight-reading"><span>有效样本</span><strong><Animated value={currentMonth.siteDays}/><small>景点日</small></strong></div></>:
        selectedHoliday&&<><div className="insight-reading insight-total"><span>{selectedHoliday.节日} · 浏览量变化</span>
          <strong>{selectedHoliday.相对变化百分比>0?'+':''}<Animated value={selectedHoliday.相对变化百分比} digits={2}/><small>%</small></strong></div>
          <div className="insight-reading"><span>匹配样本</span><strong><Animated value={selectedHoliday.匹配景点日}/><small>景点日</small></strong></div>
          <span>Wikimedia · 2022–2026 年<br/>词条浏览量仅衡量线上关注</span></>:
        <><div className="insight-reading insight-total"><span>全市修订后</span><strong>{formatNum(overview.visits18Reread)}<small>人次</small></strong></div>
          <div className="insight-reading"><span>较首见公示</span><strong>{formatSignedNum(overview.visits18Reread-overview.visits18First)}<small>人次</small></strong></div>
          {edited&&<button className="folio-link" onClick={()=>showMap(edited)}>查看{editName(edited)}<ArrowUpRight size={16}/></button>}</>}
      <button className="folio-link" onClick={()=>setDetail(true)}>{detailName}<ArrowUpRight size={17}/></button>
    </footer>
    {detail&&<InsightDetail label={detailName} close={()=>setDetail(false)}>
      <h2>{detailName}</h2>
      <p>{source}</p>
      {isMonthly?<><div><Steps label="年报指标" items={['接待','总收入'] as const} value={indicator} change={setIndicator}/></div>
        <p>{yearbook[0]?.月报指标} · {yearbook[0]?.单位}</p>
        <div className="insight-ledger"><table><thead><tr><th>年份</th><th>年鉴</th><th>年末累计</th><th>差额</th></tr></thead>
          <tbody>{yearbook.map(r=><tr key={r.统计年}><td>{r.统计年}</td><td>{formatNum(r.年鉴值)}</td>
            <td>{formatNum(r.十二月累计)}</td><td>{formatSignedNum(r.差额)}</td></tr>)}</tbody>
        </table></div>
        <p>{indicator==='总收入'?'全区收入保持原统计单位，不能推算单个景区消费。':'年鉴仅核对全区口径，景区序列另列。'}</p></>:
      isRain?<><p>{stage} · WAPE 为绝对误差合计占实测合计的比例。</p>
        <div className="insight-ledger"><table><thead><tr><th>方法</th><th>WAPE</th><th>偏差率</th><th>MAE · 人次</th></tr></thead>
          {groups.filter((_,i)=>i!==hidden).map(group=>{
            const rows=rain.filter(r=>r.提前48小时预报降水===group);
            return <tbody key={group}><tr className="rain-heading"><th colSpan={4}>{group} · {rows[0].点日} 个点日</th></tr>
              {rows.map(r=><tr key={r.方法}><td>{r.方法}</td><td>{formatPct(r.WAPE)}</td>
                <td>{formatPct(r.偏差率)}</td><td>{formatNum(r.MAE,2)}</td></tr>)}</tbody>;
          })}</table></div></>:
      isHoliday?<><p>{supplement.onlineAttention?.coverage}</p>
        <div className="insight-ledger"><table><thead><tr><th>节日</th><th>匹配景点日</th><th>浏览次数</th><th>基准合计</th><th>相对变化</th></tr></thead>
          <tbody>{holidays.map(r=><tr key={r.节日}><td><button className="folio-link"
            onClick={()=>{setHoliday(r.节日);setMode('节日对照');setDetail(false)}}>{r.节日}</button></td>
            <td>{formatNum(r.匹配景点日)}</td><td>{formatNum(r.浏览次数)}</td><td>{formatNum(r.基准合计,1)}</td>
            <td>{formatSignedNum(r.相对变化百分比,2)}%</td></tr>)}</tbody></table></div>
        {lead&&<p>{lead.totalTests} 项先行期检验的最小校正 p 值为 {lead.minAdjustedP}。{lead.conclusion}</p>}</>:
      <><p>点选名称查看修订后的地图。</p><div className="insight-ledger"><table>
        <thead><tr><th>{level}</th><th>首见人次</th><th>修订人次</th><th>变化</th></tr></thead>
        <tbody>{changes.map(r=><tr key={r.序列}><td><button className="folio-link" onClick={()=>showMap(r)}>{editName(r)}</button></td>
          <td>{formatNum(r.首见人次)}</td><td>{formatNum(r.人次)}</td><td>{formatSignedNum(r.变化)}</td></tr>)}</tbody>
        <tfoot><tr><td>全市 · 人次</td><td>{formatNum(overview.visits18First)}</td><td>{formatNum(overview.visits18Reread)}</td>
          <td>{formatSignedNum(overview.visits18Reread-overview.visits18First)}</td></tr></tfoot>
      </table></div></>}
    </InsightDetail>}
  </section>;
};
