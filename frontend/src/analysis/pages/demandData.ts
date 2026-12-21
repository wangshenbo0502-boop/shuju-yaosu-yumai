import type {InsightsBundle} from '../types';
export const metrics=['游客接待人次','接待游客总花费','旅游总收入'] as const;
export type Metric=typeof metrics[number];
export type Period=InsightsBundle['wanshengPeriods'][number];
export type Sample={key:string;year:number;month:number;value:number;raw:Period};
export type Field={
  rows:Sample[]; years:number[]; values:(Sample|undefined)[][]; unit:string;
  max:number; step:number; metric:Metric; average:boolean;
};
export const periodLabel=(month:number)=>month===2?'1–2月':month+'月';
export function demandField(data:Period[],metric:Metric,average:boolean):Field {
  const rows=data.filter(d=>d.范围==='全区'&&d.指标===metric&&Number.isFinite(d.实绩))
    .map(raw=>({key:raw.统计期末月,year:raw.年份,month:raw.期末月序,
      value:raw.实绩/10000/(average?raw.天数:1),raw}));
  const years=Array.from(new Set(rows.map(r=>r.year))).sort();
  const values=years.map(year=>Array.from({length:11},(_,i)=>rows.find(s=>s.year===year&&s.month===i+2)));
  const peak=Math.max(...rows.map(r=>r.value));
  const step=[.025,.05,.1,.2,.25,.4,.5,1,2,3,4,5,10,15,20,25,50,100,200].find(s=>s*5.2>=peak)??200;
  return {rows,years,values,metric,average,step,max:Math.ceil(peak/step)*step,
    unit:(metric===metrics[0]?'万人次':'亿元')+(average?'/日':'')};
}
export function paired(data:Period[],sample:Sample){
  const group=data.filter(r=>r.范围==='全区'&&r.统计期末月===sample.key);
  return {visits:group.find(r=>r.指标===metrics[0]),amount:group.find(r=>r.指标===metrics[1]||r.指标===metrics[2])};
}
