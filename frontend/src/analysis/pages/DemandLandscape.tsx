import {useEffect,useMemo,useState} from 'react';
import {ArrowUpRight,BookOpen,Check,ChevronLeft,ChevronRight,RotateCcw} from 'lucide-react';
import type {InsightsBundle} from '../types';
import {Steps,Pick} from '../Studio';
import {formatNum} from '../dataLoader';
import {InsightDetail} from './InsightControls';
import {demandField,metrics,paired,periodLabel,type Metric,type Sample} from './demandData';
import reports from './reportSources.json';
import holidays from './holidaySources.json';
import {MonthlyTerrain} from './MonthlyTerrain';
import './demand.css';

type Props={insights:InsightsBundle; onContext:(obj:Record<string,unknown>)=>void};
const units=['统计期合计','日均强度'] as const;
const sources=reports as Record<string,{url:string;retrieved:string;page:string}>;
const options=['万盛跨年','重庆假期'] as const;
const selectedDefault='2025-08';
const canon=(x:number)=>Number(x.toFixed(4));

export function DemandLandscape({insights,onContext}:Props){
  const [tab,selectTab]=useState<typeof options[number]>('万盛跨年');
  const [metric,changeMetric]=useState<Metric>('游客接待人次');
  const [average,setAverage]=useState(false);
  const [active,activate]=useState(selectedDefault);
  const [hidden,hide]=useState<number[]>([]);
  const [floor,showFloor]=useState(true);
  const [points,showPoints]=useState(true);
  const [reset,resetView]=useState(0);
  const [detail,details]=useState(false);
  const [holiday,chooseHoliday]=useState(2);
  const [compare,showSpend]=useState(true);
  const [similar,onlySpend]=useState(false);
  const city=tab==='重庆假期';
  const bulletin=holidays[holiday];
  const data=insights.wanshengPeriods;
  const field=useMemo(()=>demandField(data,metric,average),[data,metric,average]);
  const samples=useMemo(()=>field.rows.filter(d=>!hidden.includes(d.year)),[field,hidden]);
  const sample=samples.find(d=>d.key===active)??samples.filter(d=>d.month===8).at(-1)??samples.at(-1)!;
  const {amount,visits}=useMemo(()=>paired(data,sample),[sample,data]);
  const stamp=sample.year+' 年 '+periodLabel(sample.month);
  const source=sources[sample.raw.本期来源];
  const yearPeak=useMemo(()=>samples.filter(r=>r.year===sample.year&&r.month!==2)
    .reduce<Sample|undefined>((a,b)=>!a||a.value<b.value?b:a,undefined),[sample.year,samples]);
  const rows=useMemo(()=>holidays.map((item,index)=>({...item,index})).filter(
    d=>!similar||d.measure?.includes('花费')),[similar]);
  const toggle=(year:number)=>{
    if(!hidden.includes(year)&&field.years.length-hidden.length<2)return;
    hide(old=>old.includes(year)?old.filter(v=>v!==year):[...old,year]);
  };
  function resetAll(){
    activate(selectedDefault);hide([]);showPoints(true);showFloor(true);setAverage(false);
    changeMetric(metrics[0]);resetView(n=>n+1);chooseHoliday(2);showSpend(true);onlySpend(false);
  }
  const move=(n:number)=>{
    const idx=samples.indexOf(sample);
    activate(samples[(idx+samples.length+n)%samples.length].key);
  };
  useEffect(()=>{
    const currentHoliday=(d:typeof bulletin)=>({假期:d.holiday,国内游客万人次:d.visits,人次同比百分数:d.visitGrowth,
      金额原口径:d.measure,亿元:d.money,金额同比百分数:d.moneyGrowth,发布日期:d.published});
    onContext(city?{视图:'2025 年重庆市假日公报',当前:currentHoliday(bulletin),可见假期:rows.map(currentHoliday),
      来源:'重庆市人民政府网各假日文旅公报',口径:'全市假期累计及公报同比，各假期长度不同。旅游综合收入与游客花费分列，未报不代表零。'}:
      {视图:'万盛经开区跨年文旅需求',范围:'全区',图示:metric,单位:field.unit,统计期:stamp,取值方式:sample.raw.取值方式,
       同期接待人次:visits?.实绩,同期金额口径:amount?.指标,同期金额万元:amount?.实绩,有效期数:samples.length,
       当前点数值:canon(sample.value),按期末月排列的图上数据:samples.map(r=>[r.key,canon(r.value)]),
       来源:'万盛经开区统计月报 · '+sample.raw.本期来源,口径:'1–2 月为合并统计期，缺期留空。日均为期合计除日历天数。旅游总收入与接待游客总花费分列，不代表景区收入或订单。'});
  },[city,bulletin,rows,onContext,metric,field,sample,stamp,visits,amount,samples]);
  return <section className="demand-view" aria-label="文旅消费与客流">
    <div className="dm-settings">
      <Steps items={options} label="需求观察范围" value={tab} change={selectTab}/>
      {!city?<><Pick label="指标" value={metric} change={v=>{changeMetric(v as Metric);hide([])}}>
        {metrics.map(m=><option key={m}>{m}</option>)}</Pick>
        <Steps items={units} label="统计方式" value={units[Number(average)]} change={v=>setAverage(v===units[1])}/>
      </>:<>
        <strong>2025 年 · 全市文旅公报</strong>
        <button className="dm-toggle" aria-pressed={similar} onClick={()=>{if(!similar&&!bulletin.measure?.includes('花费'))chooseHoliday(2);onlySpend(!similar)}}>只看披露游客花费的假期</button>
      </>}
      <button className="dm-reset" onClick={resetAll} aria-label="复位消费与客流"><RotateCcw/>复位</button>
    </div>
    {!city?<MonthlyTerrain field={field} selected={sample} onSelect={r=>activate(r.key)}
      hidden={hidden} toggle={toggle} floor={floor} points={points} reset={reset}
      toggleFloor={()=>showFloor(!floor)} togglePoints={()=>showPoints(!points)}/>:
      <div className="dm-holiday">
        <div className="dm-holiday-head">
          <h2>假日客流与消费同比</h2>
          <span><i/>接待人次</span>
          <button aria-pressed={compare} onClick={()=>showSpend(!compare)}><i/>游客花费{!similar?' / 综合收入':''}{compare&&<Check size={18}/>}</button>
        </div>
        <div className="dm-ticks">{[0,5,10,15,20].map(n=><span key={n}>{n}%</span>)}</div>
        {rows.map(d=><button key={d.index} className="dm-holiday-row" aria-pressed={d.index===holiday} onClick={()=>chooseHoliday(d.index)}>
          <strong>{d.holiday}<ChevronRight/></strong>
          <span className="dm-track">
            <i className="dm-tie" style={{left:d.visitGrowth*5+'%',width:compare&&d.moneyGrowth?(d.moneyGrowth-d.visitGrowth)*5+'%':'0%'}}/>
            <i className="dm-pin" style={{left:d.visitGrowth*5+'%'}}><b>+{d.visitGrowth}%</b></i>
            {compare&&(d.moneyGrowth?<i className={'dm-pin money'+(d.measure==='旅游综合收入'?' revenue':'')}
              style={{left:d.moneyGrowth*5+'%'}}><b>+{d.moneyGrowth}%</b></i>:<em>金额未披露</em>)}
          </span>
        </button>)}
      </div>}
    <div className="dm-foot">
      {city?<div className="dm-period"><span>重庆全市</span><strong>2025 · {bulletin.holiday}</strong></div>:
        <div className="dm-period">
          <span>万盛经开区 · 全区</span>
          <div><button onClick={()=>move(-1)} aria-label="上个有效统计期"><ChevronLeft/></button>
            <b>{stamp}</b><button onClick={()=>move(1)} aria-label="下个有效统计期"><ChevronRight/></button></div>
        </div>}
      <div><span>{city?'国内游客':'同期接待'}</span>
        <strong>{city?formatNum(bulletin.visits,2):visits?formatNum(visits.实绩/1e4,2):'—'}</strong> 万人次</div>
      <div><span>{(city?bulletin.measure:amount?.指标)??'同期金额'}</span>
        {city?bulletin.money!=null?<><strong>{formatNum(bulletin.money,2)}</strong> 亿元</>:'未披露':
          amount?<><strong>{formatNum(amount.实绩/1e4,2)}</strong> 亿元</>:'无可比值'}</div>
      <div className="dm-finding">{city?
        bulletin.measure?.includes('花费')&&bulletin.moneyGrowth?
          <>花费增速高出客流 <b>{(bulletin.moneyGrowth-bulletin.visitGrowth).toFixed(1)}</b> 个百分点</>:
          bulletin.measure?'综合收入与游客花费分列':'本期公报未列游客花费':
        <>{yearPeak&&<><b>{yearPeak.year} 年 {yearPeak.month} 月</b> 为该年已知单月峰值</>}
        <small>合期单列 · {samples.length} 期有效</small></>}
      </div>
      <button className="folio-link dm-source" onClick={()=>details(true)}><BookOpen/>数据口径</button>
    </div>
    {detail&&<InsightDetail label="消费与客流数据口径" close={()=>details(false)}>
      <div className="dm-evidence">
      <h2>{city?'重庆市 · 2025 年'+bulletin.holiday:'万盛经开区 · '+stamp}</h2>
      {city?<><p>采用重庆市政府网发布的假日汇总值与同比增速，各假期天数和覆盖范围不同。这里只列五份已核验的公报，不推算每日接待或个人消费。</p>
        <p>春节披露旅游综合收入，清明未在所用公报披露金额。五一、端午、国庆中秋使用公报中的游客花费，增速差按花费同比减接待人次同比计算。</p>
        <p>发布日期 {bulletin.published}　采集日期 {bulletin.retrieved.slice(0,10)}</p>
        <a href={bulletin.url} target="_blank" rel="noreferrer">重庆市人民政府 · 假日公报原文 <ArrowUpRight/></a>
      </>:<>
        <p>取自 {insights.overviewMetrics.wanshengReports} 期万盛统计月报。全区接待有 73 期有效值，旅游总收入 51 期，接待游客总花费 18 期。后两项按原统计名称分开，不拼接，也不能分摊为某个景区的交易额。</p>
        <p>一、二月合报。优先直接公布值，否则按同年、同指标相邻累计值作差。日均强度为期内总量除以日历日数。缺失、异常或前期不可比时留空。曲面仅辅助读图，取数只落在原统计期。</p>
        <p>{sample.raw.起日} 至 {sample.raw.止日} · {sample.raw.天数} 天 · {sample.raw.取值方式}。{metric}为 {formatNum(sample.raw.实绩)} {sample.raw.单位}。{average?'下方两项仍显示整期合计。':''}</p>
        <p>本期来源 {sample.raw.本期来源} · 保守发布日 {sample.raw.保守发布日}{source&&' · 核验日 '+source.retrieved}</p>
        {source&&<a href={source.url} target="_blank" rel="noreferrer">万盛经开区统计月报 · 第 {source.page} 页 <ArrowUpRight/></a>}
      </>}
      </div>
    </InsightDetail>}
  </section>;
}
