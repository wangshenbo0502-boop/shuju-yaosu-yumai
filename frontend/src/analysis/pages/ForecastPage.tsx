import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ArrowRight,ChevronRight,RotateCcw,X} from 'lucide-react';
import {Heading,Pick,Next,Steps} from '../Studio';
import {formatNum,formatPct,formatSignedNum} from '../dataLoader';
import {isSealedFlowParams,runLiveFlowExperiment,SEALED_FLOW_PARAMS,type LiveFlowParams} from '../liveModelEngine';
import {ForecastVolume} from './ForecastVolume';
import {allocationMethod,dispatchBases,ForecastBrief,priorityPlan} from './ForecastBrief';
import {visibleLayers} from './forecastProjection';
import {AcademicSurface3D} from '../components/AcademicSurface3D';
import type {AllocationBundle,DevExperimentSequencesBundle,ForecastBundle,ForecastChoice,InsightsBundle,NavTargetKey,Sensitivity3DBundle} from '../types';
import {replayFigure,cityFigure,experimentFigure,scoreFigure,monthlyFigure,type Compared,type ForecastFigure,type Tone} from './forecastCharts';
import './forecast.css';

interface ForecastPageProps {
  insights:InsightsBundle;
  forecast:ForecastBundle;
  sensitivity3d:Sensitivity3DBundle;
  devSequences:DevExperimentSequencesBundle;
  initialSiteId?:string;
  allocation?:AllocationBundle;
  initialForecast?:ForecastChoice;
  onNavigate:(page:NavTargetKey,siteId?:string,forecast?:ForecastChoice)=>void;
}
type ForecastScene='replay'|'param_lab'|'validation';
type Plane='tauVsRho'|'tauVsGamma'|'free';
type Scope='全区'|'金蝶湖文化公园'|'万盛科技馆'|'旅游总收入';

const models=['降幅保护','限幅几何','双向响应','加权中位','日型与同周','日型收缩','跨区校正'];
const bases=['近七日中位','最近已知','上周同日或中位','同日型中位','最近三日中位','稳健基线','基线加馆历'];
const tuning=[
  {key:'tau',label:'半衰期',symbol:'τ',min:.5,max:8,step:.25,digits:2,unit:' 天'},
  {key:'rho',label:'正值校准',symbol:'ρ',min:.65,max:1.5,step:.025,digits:3,unit:''},
  {key:'gamma',label:'日型加成',symbol:'γ',min:0,max:2,step:.05,digits:2,unit:''},
  {key:'clipHigh',label:'高值限幅',symbol:'',min:1.2,max:4.5,step:.1,digits:1,unit:' × 正中位'},
] as const;

const items=(scope:string[])=>scope.map(s=><option key={s} value={s}>{s}</option>);
const measured='结日后首见';
const revised='景区18日间';
const holdout='当日锁定留出';
const lockedDay='2026-12-18';
const future='2026-12-19';

function Evidence({forecast,monthly,close,children}:{forecast:ForecastBundle;monthly:boolean;close:()=>void;children:React.ReactNode}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const el=ref.current!;
    el.showModal();
    const previous=document.documentElement.style.overflow;
    document.documentElement.style.overflow='hidden';
    return ()=>{el.close();document.documentElement.style.overflow=previous;};
  },[]);
  const check=forecast.leaveOneOutSummary.find(d=>d.阶段===holdout&&d.逐一移除==='区县'&&d.对照==='近七日中位');
  const interval=forecast.intervalVersions18.find(d=>d.公示版本===measured);
  const tail=forecast.winLossTail.find(d=>d.阶段===holdout&&d.对照==='近七日中位');
  const main=forecast.scoreVersions18.find(d=>d.公示版本===measured&&d.分组==='全部'&&d.方法==='降幅保护');
  const museum=(m:string)=>forecast.museumTransferScore.find(d=>d.阶段==='同日锁定留出'&&d.分组==='未同名125'&&d.方法===m)?.WAPE;
  const prior=(m:string)=>forecast.legacyDayAheadScore.find(d=>d.范围==='原25'&&d.方法===m)?.WAPE;
  return <dialog ref={ref} className="fc-dialog" aria-labelledby="fc-evidence-title"
    onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===e.currentTarget)close();}}>
    <section>
      <header className="folio-split"><h2 id="fc-evidence-title">{monthly?'万盛经开区 · 月度口径':'12 月 18 日 · 留出检验'}</h2>
        <button onClick={close} aria-label="关闭说明"><X/></button></header>
      <p><b>WAPE</b> 将所有绝对误差相加，再除以全部实绩合计。值越小，整体误差越低。</p>
      {children}
      {monthly?<>
        <p>全区接待、单点接待和旅游总收入分别验证。每期使用统计期开始前可获得的数据，一、二月按合并期处理。</p>
        <h3>全区接待情景估计</h3>
        <p>以下各期尚无已核验实绩，不计入图中的评分。</p>
        <table><thead><tr><th>统计期</th><th>截点</th><th>稳健增长估计</th></tr></thead>
          <tbody>{forecast.monthlyWansheng.unreleasedEstimates.map(r=>
          <tr key={r.起日}><td>{r.起日.slice(0,7)}{r.起日.slice(0,7)!==r.期末月?' 至 '+r.期末月:''}</td><td>{r.预测截点}</td><td>{formatNum(r.同期稳健增长)} 人次</td></tr>)}</tbody></table>
      </>:<>
        <p>以下均为全样本核验。景区实绩按结日后首见公示计算，复读时固定预测值，仅更新实绩。零接待保留，诊断组按其各自版本筛选。</p>
        {check&&<p><b>辖区敏感性。</b>逐一移除 {check.可比较组数} 个辖区，{check.改善的组数} 次降幅保护优于近七日中位，WAPE 低 {formatNum(check.最小改善百分点,2)} 至 {formatNum(check.最大改善百分点,2)} 个百分点。</p>}
        {interval&&<p><b>经验带。</b>外区标定的 90% 经验带覆盖 {interval.有带点日} 处可标定景区中的 {interval.命中} 处，命中率 {formatPct(interval.命中百分比)}。</p>}
        {tail&&main&&<p><b>低客流影响。</b>{tail.实测非零点日} 处正值景区的绝对百分比误差中位数为 {formatPct(tail.正实测中位绝对百分误差)}，等点 WAPE 为 {formatPct(main.等点WAPE)}。小分母会放大百分比误差。</p>}
        <p><b>前日签发。</b>另取原 25 点前日签发记录，最近已知值 {formatPct(prior('最近已知值'))}，跨点岭回归 {formatPct(prior('跨点岭回归'))}。该时点与当日锁定分开计分。</p>
        <p><b>跨栏目检验。</b>125 处未同名文博点的降幅保护误差 {formatPct(museum('降幅保护'))}，七日中位 {formatPct(museum('近七日中位'))}，不宜直接迁移。</p>
      </>}
    </section>
  </dialog>;
}

export function ForecastPage({insights,forecast,sensitivity3d,devSequences,initialSiteId,allocation,initialForecast,onNavigate}:ForecastPageProps){
  const [scene,setScene]=useState<ForecastScene>('replay');
  const [width,setWidth]=useState(()=>window.innerWidth);
  useEffect(()=>{
    const resize=()=>setWidth(window.innerWidth);
    window.addEventListener('resize',resize);
    return ()=>window.removeEventListener('resize',resize);
  },[]);
  const site=insights.sites.find(s=>s.siteId===(initialSiteId??initialForecast?.siteId))??insights.sites.find(s=>s.siteId==='CQ01')??insights.sites[0];
  const rows=forecast.replayBySite[site.siteId];
  const incoming=initialForecast?.siteId===site.siteId?initialForecast:undefined;
  const supported=incoming&&[...models,...dispatchBases].includes(incoming.model)?incoming.model:null;
  const [target,setTarget]=useState(()=>rows.find(r=>r.targetDate===incoming?.date)?.targetDate??lockedDay);
  const [model,setModel]=useState(supported??'降幅保护');
  const [baseline,setBaseline]=useState(model==='近七日中位'?'最近已知':'近七日中位');
  const [returnNote,setReturnNote]=useState(incoming&&!supported?incoming.model:'');
  const [brief,setBrief]=useState<'dispatch'|'bias'|null>(null);
  const [opened,setOpened]=useState('');
  const [scatter,setScatter]=useState(false);
  const [showInterval,setShowInterval]=useState(false);
  const [filters,setFilters]=useState<Record<ForecastFigure['kind'],Tone[]>>({
    replay:[],city:[],scores:[],monthly:[],experiment:[],
  });
  const row=rows.find(r=>r.targetDate===target)!;
  const replayId=site.siteId+'/'+row.targetDate;
  const revealed=opened===replayId&&row.actualFirst!=null&&row.targetDate!==future;
  const modelValue=row.preds[model];
  const baseValue=row.preds[baseline];
  const reset=()=>{setOpened('');setScatter(false);setBrief(null);};
  useEffect(reset,[site.siteId]);
  const chooseSite=(id:string)=>{reset();setReturnNote('');onNavigate('forecast',id);};
  const sitePick=<Pick label="景区" value={site.siteId} change={chooseSite}>{insights.sites.map(s=>
    <option key={s.siteId} value={s.siteId}>{s.name}</option>)}</Pick>;
  const score=(key:string)=>forecast.scoreDaily.find(r=>r.目标日===target&&r.方法===key)?.WAPE;
  const chooseTarget=(date:string)=>{reset();setReturnNote('');setTarget(date);};
  const phaseName=(date:string)=>date===lockedDay?'锁定留出':date===future?'签发待核':'开发回放';
  const parity=useMemo(()=>scatter&&revealed?cityFigure(insights.sites,forecast,target,site.siteId,model,baseline):null,
    [insights.sites,forecast,model,baseline,target,site.siteId,scatter,revealed]);

  // Each surface is a two-variable sweep with the other inputs held at their
  // published settings. Free four-variable experiments have a separate curve.
  const [params,setParams]=useState<LiveFlowParams>(SEALED_FLOW_PARAMS);
  const [plane,setPlane]=useState<Plane>('tauVsRho');
  const free=plane==='free',rho=plane==='tauVsRho';
  const changePlane=(next:Plane)=>{
    setPlane(next);
    if(next!=='free'){
      setParams(p=>({...SEALED_FLOW_PARAMS,tau:p.tau,...(next==='tauVsRho'?{rho:p.rho}:{gamma:p.gamma})}));
    }
  };
  const sealed=isSealedFlowParams(params);
  const point=sensitivity3d.meta.sealedPoint;
  const surf=rho?sensitivity3d.tauVsRho:sensitivity3d.tauVsGamma;
  const levels=sensitivity3d.tauVsRho.isolines;
  const contours=useMemo(()=>['median7Benchmark','converge30'].map((key,i)=>({...levels[key],id:key,color:i?'#e5fff6':'#ffcf83'})),[levels]);
  const exp=useMemo(()=>runLiveFlowExperiment(devSequences,params,site.siteId),[devSequences,params,site.siteId]);
  const trial=useMemo(()=>experimentFigure(exp),[exp]);
  const replay=useMemo(()=>replayFigure(site,rows,row,model,baseline,revealed,sealed?undefined:exp),
    [site,rows,row,model,baseline,revealed,sealed,exp]);
  const delta=exp.wape-sensitivity3d.meta.benchmarks.median7;
  const probeWape=(x:number,y:number)=>{
    // The stored grids have four decimals. Recalculate the probed pair before
    // rounding to two, avoiding double-rounding differences on click.
    const effective={...SEALED_FLOW_PARAMS,tau:x,...(rho?{rho:y}:{gamma:y})};
    return runLiveFlowExperiment(devSequences,effective).wape;
  };
  const titleOfDelta=Math.abs(delta)<.005?'与七日中位误差持平':('比七日中位'+(delta<0?'低 ':'高 ')+formatNum(Math.abs(delta),2)+' 个百分点');

  const [validation,setValidation]=useState<'景区日接待'|'万盛月报'>('景区日接待');
  const [group,setGroup]=useState('全部');
  const [method,setMethod]=useState('降幅保护');
  const [scope,setScope]=useState<Scope>('全区');
  const [vintage,setVintage]=useState('发布日期模拟');
  const [evidence,setEvidence]=useState(false);
  const monthly=validation==='万盛月报';
  const groups=Array.from(new Set(forecast.scoreVersions18.map(r=>r.分组??'全部')));
  const pairs=useMemo<Compared[]>(()=>{
    const rows=forecast.scoreVersions18.filter(r=>r.分组===group&&r.栏目==='景区');
    return rows.filter(r=>r.公示版本===measured).sort((a,b)=>a.WAPE-b.WAPE).map(first=>({
      first,second:rows.find(r=>r.公示版本===revised&&r.方法===first.方法)
    }));
  },[forecast.scoreVersions18,group]);
  const current=pairs.find(r=>r.first.方法===method)??pairs[0];
  const dailyChart=useMemo(()=>scoreFigure(pairs,method),[pairs,method]);
  const income=scope==='旅游总收入';
  const seriesName=income?'全区':scope;
  const unitName=income?'旅游总收入':'游客接待人次';
  const targetMonthly=useMemo(()=>forecast.monthlyWansheng.replay
    .filter(r=>r.范围===seriesName&&r.指标===unitName&&r.时点假设===vintage)
    .sort((a,b)=>a.起日.localeCompare(b.起日)),[forecast.monthlyWansheng.replay,seriesName,unitName,vintage]);
  const monthChart=useMemo(()=>monthlyFigure(targetMonthly),[targetMonthly]);
  const plan=useMemo(()=>priorityPlan(allocation,site,target,model),[allocation,site,target,model]);
  const allocationReason=[
    scene==='param_lab'?'参数实验只在开发期试算，配置沿用景区日回放的正式预测。':
      scene==='validation'?monthly?'万盛月度指标不参与日调度，配置沿用景区日回放。':
        '误差排名用于验证。配置沿用景区日回放的日期和方法。':
      !sealed&&model==='降幅保护'?'仅使用定稿预测，开发期试算不进入配置。':'',
    allocationMethod(model)!==model?model+'没有对应的已算方案，调度采用同日的降幅保护。':'',
  ].filter(Boolean).join('');
  const configure=()=>onNavigate('allocation',site.siteId,{siteId:site.siteId,date:target,model});
  const summaries=forecast.monthlyWansheng.scores.filter(r=>r.范围===seriesName&&r.指标===unitName&&r.时点假设===vintage&&r.范围筛选==='全部统计期');
  const periods=['开发','历史验证','跨年检验'].map(stage=>({
    stage,primary:summaries.find(r=>r.阶段===stage&&r.方法==='同期稳健增长'),prior:summaries.find(r=>r.阶段===stage&&r.方法==='前一年同期')
  })).filter(x=>x.primary);
  const year=periods.find(r=>r.stage==='跨年检验')?.primary;
  const history=site.daily.filter(d=>d.date<=row.cutoffDate&&d.visits!=null).map(d=>[d.date,d.visits]);
  const chart=scene==='replay'?parity??replay:scene==='validation'?monthly?monthChart:dailyChart:free?trial:null;
  const switches=(figure:ForecastFigure)=>({
    hidden:filters[figure.kind],
    onHide:(hidden:Tone[])=>setFilters(prev=>({...prev,[figure.kind]:hidden})),
  });
  const visible=chart?visibleLayers(chart,filters[chart.kind]):[];
  const chartContext=chart?{显示图层:chart.layers.filter((_,j)=>visible[j]).map(l=>l.title)}:{};
  const context=scene==='replay'?{
    视图:parity?'全市对照':'预测回放',景区:site.name,景区编号:site.siteId,目标日:target,阶段:row.phase,
    实绩截点:row.cutoffDate,历史首见接待人次:history,模型窗口天数:row.histDays,
    模型:model,预测人次:modelValue,基准:baseline,基准人次:baseValue,
    预测减基准人次:modelValue-baseValue,接待情况:row.mode,
    巡查方案:plan?{方法:plan.method,组数:4,双向车程上限分钟:30,
      已选点按预测排序:plan.points.map(p=>({点位:p.name,预测人次:p.visits,组号:p.group})),
      本辖区百份机动资源:plan.units}:undefined,
    经验带90:parity?undefined:replay.band,经验带已展开:!parity&&!!replay.band&&visible[replay.focusLayer]&&showInterval,
    状态:revealed?'已揭晓':target===future?'待核验，不计分':'未揭晓，不提供目标日实绩或评分',
    ...(revealed?{首见人次:row.actualFirst,复读人次:row.actualReread,预测减首见人次:modelValue-row.actualFirst!,
      全市首见WAPE百分数:score(model),全市基准WAPE百分数:score(baseline)}:{}),
    ...(!parity&&!sealed&&model==='降幅保护'?{开发期试算:replay.columns.flatMap((c,i)=>{
      const v=replay.layers[3]?.values[i];return v==null?[]:[[c.key,v]];
    })}:{}),
  }:scene==='param_lab'?{
    视图:'三维参数实验',范围:'12 月 13–17 日开发期',景区日:devSequences.sequences.length,
    参数:params,定稿:sealed,WAPE百分数:exp.wape,MAE人次:exp.mae,较七日中位变化百分点:delta,
    ...(free?{景区:site.name,开发期试算:exp.siteDevCurve}:{}),
  }:monthly?{
    视图:'万盛月报',指标:scope,截点:vintage,统计期数:targetMonthly.length,阶段评分:periods,
  }:{
    视图:'误差验证',样本:group,目标日:lockedDay,方法:current.first.方法,首见:current.first,复读:current.second,首见最低:pairs[0].first.方法,
  };
  return <div className="yma-stage-shell folio fc-page" data-scene={scene} data-ai-context={JSON.stringify({...context,...chartContext})}>
    <Heading<ForecastScene> title="需求预测" active={scene} change={setScene}
      tabs={{replay:'预测回放',param_lab:'三维参数实验',validation:'误差验证'}}>
      {scene==='replay'&&plan&&<button className="fc-priority" onClick={()=>setBrief('dispatch')} aria-label="优先巡查依据"
        title={plan.method+' · 四组巡查已选点，按预测接待量排序'}>
        <span>优先巡查</span>
        <b>{plan.method!==model?'按'+plan.method+'配置':plan.points.slice(0,width>1200?3:1).map(p=>p.name).join('、')}</b><ChevronRight size={17}/>
      </button>}
      <Next go={()=>allocationReason?setBrief('dispatch'):configure()}>配置资源</Next>
    </Heading>
    {brief&&(brief==='dispatch'||revealed)&&<ForecastBrief topic={brief} row={row} site={site} plan={plan}
      baseline={baseline} model={model} reason={allocationReason} go={configure} close={()=>setBrief(null)}/>}
    {scene==='replay'&&<div className="folio-board fc-replay">
      <div className="folio-canvas">
        <div className="folio-options fc-controls fc-replay-controls">
          {sitePick}
          <Pick label="目标日" value={target} change={chooseTarget}>{rows.map(r=>
            <option key={r.targetDate} value={r.targetDate} title={r.phase}>{r.targetDate.slice(5)} · {phaseName(r.targetDate)}</option>)}</Pick>
          <Pick label="模型" value={model} change={v=>{
            setReturnNote('');setModel(v);
            if(v===baseline)setBaseline(v==='近七日中位'?'最近已知':'近七日中位');
          }}>{items(models)}<optgroup label="已算调度基准">{items([...dispatchBases])}</optgroup></Pick>
          <Pick label="基准" value={baseline} change={setBaseline}>{items(bases.filter(v=>v!==model))}</Pick>
          <button disabled={target===future||row.actualFirst==null} className="folio-reveal" onClick={()=>{
            setOpened(revealed?'':replayId);setScatter(false);
          }}>
            {target===future?'等待实绩核验':revealed?'重新回放':'揭晓实际接待'}
          </button>
        </div>
        <div className="folio-plot">
          <ForecastVolume key={parity?'city':'replay'} figure={parity??replay} onSelect={parity?chooseSite:chooseTarget}
            legendExtra={returnNote?<small>配置使用{returnNote}，日预测按降幅保护回放</small>:
              !parity&&row.allZeroHist?<small>历史窗口接待量均为零</small>:undefined}
            {...switches(parity??replay)} showBand={showInterval} onBand={setShowInterval}/>
        </div>
        <div className="folio-rail fc-end" aria-live="polite">
          <div className="fc-values">
            {parity?<span>两轴均取 log₁₀(人次 + 1) · 虚线为等值线</span>:<>
              {!revealed&&<span>实绩截至 {row.cutoffDate.slice(5)} · {row.histDays} 天窗口</span>}
              <span>预测 <b>{formatNum(modelValue)}</b> 人次</span>
              {!revealed&&<span>基准 <b>{formatNum(baseValue)}</b> 人次</span>}
              {!revealed&&<span className="fc-gap">较基准 <b>{formatSignedNum(modelValue-baseValue)}</b> 人次</span>}
              {revealed&&<>
                <span>首见 <b>{formatNum(row.actualFirst)}</b></span>
                {target===lockedDay&&row.actualReread!=null&&<span>复读 <b>{formatNum(row.actualReread)}</b></span>}
                <button className="fc-bias" aria-label="误差分解" onClick={()=>setBrief('bias')}>
                  {modelValue===row.actualFirst?'偏差':modelValue>row.actualFirst!?'高估':'低估'}
                  <b>{formatNum(Math.abs(modelValue-row.actualFirst!))}</b> 人次<ChevronRight size={17}/>
                </button>
              </>}
            </>}
            {revealed&&<span title="全市绝对误差之和除以首见接待总人次，模型 / 基准">全市 WAPE <b>{formatPct(score(model))}</b> / 基准 {formatPct(score(baseline))}</span>}
          </div>
          {revealed?<button className="folio-link" onClick={()=>setScatter(s=>!s)}>{parity?'回到单点预测':'查看全市对照'}<ArrowRight size={18}/></button>:
          <Pick label="选例" value="" change={v=>{
              const selected=forecast.spotlightCases.find(c=>c.caseId===v);
              if(selected){
                setModel('降幅保护');
                setBaseline(selected.caseId==='last_known_wins'?'最近已知':'近七日中位');
                chooseSite(selected.siteId);
                setTarget(selected.targetDate);
              }
            }}>
            <option value="">典型景区</option>
            {forecast.spotlightCases.map(c=><option key={c.caseId} value={c.caseId}>
              {insights.sites.find(s=>s.siteId===c.siteId)?.name} · {c.targetDate.slice(5)}
            </option>)}
          </Pick>}
        </div>
      </div>
    </div>}
    {scene==='param_lab'&&<section className="folio-board lab">
      <div className="folio-canvas">
        <div className="folio-options fc-controls lab-tools">
          <div className="yma-pill-group" role="group" aria-label="调参方式">
            {(['tauVsRho','tauVsGamma','free'] as const).map((key,i)=>
              <button className={'yma-pill-btn '+(plane===key?'is-active':'')} key={key}
                onClick={()=>changePlane(key)} aria-pressed={plane===key}>
                {(width<1050?['校准','日型','四参数']:['半衰期 × 正值校准','半衰期 × 日型','四参数试算'])[i]}
              </button>)}
          </div>
          {free&&sitePick}
          <div className="fc-values" aria-live="polite">
            <span title={'12 月 13–17 日 · '+formatNum(devSequences.sequences.length)+' 景区日'}>开发期 WAPE <b>{formatPct(exp.wape)}</b></span>
            <span>MAE <b>{formatNum(exp.mae,1)}</b> 人次</span>
          </div>
          <button className="folio-link" onClick={()=>setParams(SEALED_FLOW_PARAMS)}><RotateCcw size={18}/>恢复定稿</button>
        </div>
        <div className="folio-plot">
          {free?<ForecastVolume figure={trial} {...switches(trial)} legendExtra={<small>12 月 13–17 日 · 开发期</small>}/>:<>
            <div className="fc-scale">
              <div className="yma-colorbar" aria-label="WAPE 百分比色标">
                <div className="yma-colorbar-ramp"/>
                <div className="yma-colorbar-ticks">
                  {[0,1,2,3].map(i=><span key={i}>{(surf.zMin+(surf.zMax-surf.zMin)*i/3).toFixed(1)}%</span>)}
                </div>
              </div>
            </div>
            <AcademicSurface3D
              xValues={surf.xValues} yValues={surf.yValues} zGrid={surf.wapeGrid}
              zMin={surf.zMin} zMax={surf.zMax}
              xTicks={[.5,2,4,6,8].map(v=>({value:v,label:String(v)}))}
              yTicks={(rho?[.65,.9,1.2,1.5]:[0,.5,1,1.5,2]).map(v=>({value:v,label:rho?v.toFixed(2):v.toFixed(1)}))}
              zTicks={(rho?[28,32,36,40]:[30,31,32,33]).map(v=>({value:v,label:v+'%'}))}
              xAxisTitle="半衰期 τ（天）" yAxisTitle={rho?'正值校准 ρ':'日型加成 γ'} zUnitTitle="WAPE"
              defaultAzimuthDeg={rho?-148:-26} defaultElevationDeg={rho?30:24}
              key={plane}
              activeXValue={params.tau} activeYValue={rho?params.rho:params.gamma}
              anchorPoint={{x:point.tau,y:rho?point.rho:point.gamma,z:point.wape,label:'定稿 '+formatPct(point.wape)}}
              livePoint={sealed?null:{x:params.tau,y:rho?params.rho:params.gamma,z:exp.wape,label:'试算 '+formatPct(exp.wape)}}
              isolines={rho?contours:[]}
              formatReadout={pt=>'τ '+pt.x.toFixed(2)+' 天　'+(rho?'ρ ':'γ ')+pt.y.toFixed(rho?3:2)+'　WAPE '+formatPct(probeWape(pt.x,pt.y))}
              onSelectPoint={pt=>setParams(p=>({...p,tau:pt.x,...(rho?{rho:pt.y}:{gamma:pt.y})}))}
            />
          </>}
        </div>
        <div className="folio-rail fc-end lab-footer">
          <div className={'lab-sliders '+(free?'lab-all':'')}>
            {tuning.filter(t=>free||t.key==='tau'||t.key===(rho?'rho':'gamma')).map(t=>{
              const v=params[t.key];
              const progress=(v-t.min)/(t.max-t.min)*100;
              return <label className="yma-slider-box" key={t.key}>
                <span className="yma-slider-head">
                  <span>{t.label} {t.symbol}</span><span className="yma-slider-val">{v.toFixed(t.digits)}{t.unit}</span>
                </span>
                <input className="yma-range" type="range" aria-label={t.label} min={t.min} max={t.max} step={t.step}
                  value={v} style={{'--fraction':progress+'%'} as React.CSSProperties}
                  onChange={e=>{const next=e.currentTarget.valueAsNumber;setParams(p=>({...p,[t.key]:next}));}}/>
              </label>;
            })}
          </div>
          <div className="lab-result" aria-live="polite">
            <span>{titleOfDelta}</span>
            {rho?<div className="lab-legend">
              <span>七日中位 {formatPct(levels.median7Benchmark.level)}</span><span>{formatPct(levels.converge30.level,0)} 等值线</span>
            </div>:free?<span>绝对误差合计{exp.savedErrorVsMed7<0?'增加':'减少'} {formatNum(Math.abs(exp.savedErrorVsMed7))} 人次</span>:null}
          </div>
        </div>
      </div>
    </section>}
    {scene==='validation'&&<div className="folio-board fc-validation">
      <div className="folio-canvas">
        <div className="folio-options fc-controls">
          <Steps label="验证范围" items={['景区日接待','万盛月报'] as const} value={validation} change={setValidation}/>
          {monthly?<><Pick label="指标" value={scope} change={v=>{setScope(v as Scope);if(v!=='全区')setVintage('发布日期模拟');}}>
            <option value="全区">全区接待</option>{items(['金蝶湖文化公园','万盛科技馆','旅游总收入'])}
          </Pick><Pick label="截点" value={vintage} change={setVintage}>
            <option>发布日期模拟</option>{scope==='全区'&&<option>附件日期敏感性</option>}
          </Pick></>:<>
            <Pick label="样本" value={group} change={setGroup}>{items(groups)}</Pick>
            <Pick label="方法" value={method} change={setMethod}>{items(pairs.map(r=>r.first.方法))}</Pick>
          </>}
          <button className="folio-link" onClick={()=>setEvidence(true)}>{monthly?'口径与前瞻':'评分说明'}<ArrowRight size={18}/></button>
        </div>
        <div className="folio-plot">
          <ForecastVolume key={monthly?'monthly':'daily'} figure={monthly?monthChart:dailyChart} {...switches(monthly?monthChart:dailyChart)}
            onSelect={monthly?undefined:setMethod}
            legendExtra={<small>{monthly?'一、二月合并统计':'按首见 WAPE 升序'}</small>}/>
        </div>
        <div className="folio-rail fc-end" aria-live="polite">
          {monthly?<div className="fc-values">
            <span>{targetMonthly[0]?.起日.slice(0,7)} 至 {targetMonthly.at(-1)?.期末月} · {targetMonthly.length} 期</span>
            <span>跨年 WAPE <b>{formatPct(year?.WAPE)}</b></span>
            <span>去年同期法 <b>{formatPct(periods.find(r=>r.stage==='跨年检验')?.prior?.WAPE)}</b></span>
          </div>:<div className="fc-values">
            <span>12 月 18 日 · {current.first.点位数} 处</span>
            <span>首见 <b>{formatPct(current.first.WAPE)}</b></span>
            <span>复读 <b>{formatPct(current.second?.WAPE)}</b></span>
            <span>首见最低 <b>{pairs[0].first.方法} · {formatPct(pairs[0].first.WAPE)}</b></span>
          </div>}
        </div>
      </div>
      {evidence&&<Evidence monthly={monthly} forecast={forecast} close={()=>setEvidence(false)}>
        {monthly?<><h3>{scope} · {vintage}</h3>
          <table>
            <thead><tr><th>阶段</th><th>去年同期</th><th>稳健增长</th></tr></thead>
            <tbody>{periods.map(d=><tr key={d.stage}>
              <td>{d.stage} · {d.primary?.统计期数} 期</td><td>{formatPct(d.prior?.WAPE)}</td><td>{formatPct(d.primary?.WAPE)}</td>
            </tr>)}</tbody>
          </table>
          {year&&<p>跨年检验覆盖 {year.首期} 至 {year.末期}。{income?'旅游总收入由万元换算为亿元。':''}</p>}
        </>:<><h3>{group} · {current.first.方法}</h3>
          <table><thead><tr><th>公示</th><th>景区</th><th>接待人次</th><th>WAPE</th></tr></thead>
            <tbody>{[current.first,current.second].map((v,i)=>v&&<tr key={i}>
              <td>{i?'复读':'首见'}</td><td>{v.点位数}</td><td>{formatNum(v.实测合计)}</td><td>{formatPct(v.WAPE)}</td>
            </tr>)}</tbody>
          </table>
          <p>首见平均绝对误差 {formatNum(current.first.MAE,1)} 人次。单日结果不能代表长期表现。</p>
        </>}
      </Evidence>}
    </div>}
  </div>;
}
