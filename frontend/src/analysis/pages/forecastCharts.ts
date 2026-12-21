import type {ForecastBundle, ForecastScoreRow, SiteProfile, SiteReplayEntry} from '../types';
import type {LiveExperimentResult} from '../liveModelEngine';
import {formatNum} from '../dataLoader';

export type Compared={first:ForecastScoreRow;second?:ForecastScoreRow};
type Monthly=ForecastBundle['monthlyWansheng']['replay'][number];
export type Tone='jade'|'ice'|'gold'|'pearl';
export interface Layer {
  title:string;
  tone:Tone;
  values:(number|null)[];
  digits?:number;
}
export interface Column {
  key:string;
  label:string;
  title:string;
  note?:string;
  action?:string;
  // Numeric X is used only in the two-plane scatter. Every other view has discrete columns.
  actual?:number;
  breakBefore?:boolean;
}
export interface ForecastFigure {
  kind:'replay'|'scores'|'city'|'monthly'|'experiment';
  title:string;
  axis:string;
  unit:string;
  columns:Column[];
  layers:Layer[];
  active:number;
  focusLayer:number;
  band?:[number,number];
  cutoff?:number;
  revealed?:boolean;
}

export function replayFigure(site:SiteProfile,rows:SiteReplayEntry[],row:SiteReplayEntry,
  model:string,baseline:string,revealed:boolean,experiment?:LiveExperimentResult):ForecastFigure {
  const {targetDate:target,cutoffDate:cutoff,lower90,upper90}=row;
  const known=new Map(site.daily.filter(d=>d.date<=cutoff&&d.visits!=null).map(d=>[d.date,d.visits]));
  const archive=new Map(rows.filter(r=>r.targetDate<=target&&r.cutoffDate<=cutoff).map(r=>[r.targetDate,r]));
  // A calendar day without a report remains a real gap in the geometry. Neither the
  // scale nor pointer targets can depend on observations past the chosen cut-off.
  const dates:string[]=[];
  for(let time=Date.parse(site.firstDate);time<=Date.parse(target);time+=86400000)
    dates.push(new Date(time).toISOString().slice(0,10));
  const layers:Layer[]=[
    {title:'首见接待',tone:'jade',values:dates.map(dt=>dt===target&&revealed?row.actualFirst:known.get(dt)??null)},
    {title:baseline,tone:'ice',digits:2,values:dates.map(dt=>archive.get(dt)?.preds[baseline]??null)},
    {title:model,tone:'gold',digits:2,values:dates.map(dt=>archive.get(dt)?.preds[model]??null)},
  ];
  // Re-tuning is supported for the development sample only. The holdout and
  // unreleased dates keep their published point estimates and interval.
  if(experiment&&model==='降幅保护')layers.push({title:'开发期试算',tone:'pearl',digits:2,
    values:dates.map(d=>archive.has(d)?experiment.siteDevCurve[d]?.pred??null:null)});
  return {
    kind:'replay',title:site.name+'逐日预测回放',axis:'接待人次',unit:'人次',layers,active:dates.length-1,focusLayer:2,
    columns:dates.map(dt=>{
      const entry=archive.get(dt);
      return {key:dt,label:dt.slice(5),title:dt,
        note:entry?'预测截点 '+entry.cutoffDate.slice(5)+
          (dt===target&&!revealed?(row.actualFirst==null?' · 待核验':' · 实绩未揭晓'):
            dt>cutoff&&dt!==target?' · 实绩未纳入':''):known.has(dt)?'历史公示':'无公示记录',
        action:entry&&dt!==target?'回放此日':undefined};
    }),
    band:model==='降幅保护'&&lower90!=null&&upper90!=null?[lower90,upper90]:undefined,
    cutoff:dates.indexOf(cutoff),revealed,
  };
}

export function cityFigure(sites:SiteProfile[],forecast:ForecastBundle,target:string,id:string,
  model:string,baseline:string):ForecastFigure {
  const entries=sites.flatMap(site=>{
    const record=forecast.replayBySite[site.siteId]?.find(r=>r.targetDate===target);
    if(record?.actualFirst==null)return [];
    return [{site,actual:record.actualFirst,model:record.preds[model],base:record.preds[baseline]}];
  });
  return {
    kind:'city',title:'各景区首见与预测接待对照',axis:'预测人次',unit:'人次',
    columns:entries.map(d=>({key:d.site.siteId,title:d.site.name,label:'',actual:d.actual,
      note:d.site.district+' · '+target.slice(5),action:'回放此景区'})),
    layers:[
      {title:baseline,tone:'ice',digits:2,values:entries.map(d=>d.base)},
      {title:model,tone:'gold',digits:2,values:entries.map(d=>d.model)}
    ],
    active:entries.findIndex(d=>d.site.siteId===id),focusLayer:1,
  };
}

export function experimentFigure(exp:LiveExperimentResult):ForecastFigure {
  const dates=Object.keys(exp.siteDevCurve).sort();
  return {
    kind:'experiment',title:'开发期逐日试算',axis:'接待人次',unit:'人次',active:-1,focusLayer:2,
    columns:dates.map((dt,i)=>({key:dt,label:dt.slice(5),title:dt,
      breakBefore:i>0&&Date.parse(dt)-Date.parse(dates[i-1])!==86400000})),
    layers:[
      {title:'首见接待',tone:'jade',values:dates.map(dt=>exp.siteDevCurve[dt].actual)},
      {title:'定稿',tone:'ice',digits:2,values:dates.map(dt=>exp.siteDevCurve[dt].sealed)},
      {title:'参数试算',tone:'gold',digits:2,values:dates.map(dt=>exp.siteDevCurve[dt].pred)},
    ],
  };
}

export function scoreFigure(pairs:Compared[],method:string):ForecastFigure {
  return {
    kind:'scores',title:'十四种方法双版本误差比较',axis:'WAPE · %',unit:'%',
    columns:pairs.map(({first})=>({key:first.方法,title:first.方法,label:first.方法,
      note:'首见 MAE '+formatNum(first.MAE,1)+' 人次',action:method!==first.方法?'选择此方法':undefined})),
    layers:[
      {title:'复读公示',tone:'ice',digits:2,values:pairs.map(d=>d.second?.WAPE??null)},
      {title:'首见公示',tone:'jade',digits:2,values:pairs.map(d=>d.first.WAPE)},
    ],
    active:pairs.findIndex(d=>d.first.方法===method),focusLayer:1,
  };
}

export function monthlyFigure(rows:Monthly[]):ForecastFigure {
  const income=rows[0]?.单位==='万元';
  const unit=income?'亿元':'人次';
  const series=(field:'实绩'|'前一年同期'|'同期稳健增长')=>rows.map(r=>r[field]==null?null:r[field]/(income?10000:1));
  return {
    kind:'monthly',title:'万盛月报逐期验证',axis:income?'旅游总收入 · 亿元':'接待人次',unit,active:-1,focusLayer:2,
    columns:rows.map((r,i)=>({key:r.期末月,label:r.期末月.slice(2),title:r.期末月+' · '+r.统计期种类,
      note:'预测截点 '+r.预测截点,breakBefore:i>0&&Date.parse(r.起日)-Date.parse(rows[i-1].止日)!==86400000})),
    layers:[
      {title:'实绩',tone:'jade',digits:income?3:0,values:series('实绩')},
      {title:'前一年同期',tone:'ice',digits:income?3:0,values:series('前一年同期')},
      {title:'同期稳健增长',tone:'gold',digits:income?3:0,values:series('同期稳健增长')},
    ],
  };
}
