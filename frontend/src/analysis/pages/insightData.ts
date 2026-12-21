import type { InsightsBundle, SiteProfile } from '../types';

export const grades = ['5A', '4A', '3A', '2A', '未标注'] as const;
export const gradeOf = (site:SiteProfile) => site.grade || '未标注';
export const bands = ['0.16', '0.22', '0.30'] as const;
export const measures = ['按人次', '按景区数'] as const;
export const brackets = ['≥5,000', '1,000–4,999', '1–999', '报零'] as const;
export const bracketFor = (v:number) => brackets[v>=5000?0:v>=1000?1:v>0?2:3];
export const revisedDay='2026-12-18';
export type Band = typeof bands[number];
export type Measure = typeof measures[number];
export type Bracket = typeof brackets[number];
export type TrafficRow = {site:SiteProfile;visits:number;zeroDays:number};
export type InsightContext = Record<string,unknown>;
export type ScopeProps = {
  district:string;
  grade:string;
  changeDistrict:(name:string)=>void;
  changeGrade:(grade:string)=>void;
  sites:SiteProfile[];
};
export type DistributionData = InsightsBundle['fig3dDistribution'];

export function reading(site:SiteProfile, day:SiteProfile['daily'][number], reread:boolean) {
  return day.date===revisedDay && reread ? site.reread18 : day.visits;
}

export function forPeriod(sites:SiteProfile[], start:string, end:string, reread:boolean) {
  return sites.map(site=>{
    let visits=0,zeroDays=0;
    for (const day of site.daily) {
      if (day.date<start || day.date>end) continue;
      const value=reading(site,day,reread);
      if(value==null)continue;
      visits+=value;
      if(value===0)zeroDays++;
    }
    return {site,visits,zeroDays};
  }).sort((a,b)=>b.visits-a.visits || a.site.siteId.localeCompare(b.site.siteId));
}

export function summarize(rows:TrafficRow[]) {
  const byDistrict:Record<string,number>={};
  const coordinates:Record<string,number>={};
  let total=0,zero=0;
  for(const {site,visits,zeroDays} of rows){
    byDistrict[site.district]=(byDistrict[site.district]??0)+visits;
    if(site.lat!==null && site.lon!==null)coordinates[site.siteId]=visits;
    total+=visits;
    zero+=zeroDays;
  }
  const count=Object.keys(byDistrict).length;
  const n=Math.min(rows.length,count===1?3:10);
  const share=total?rows.slice(0,n).reduce((sum,row)=>sum+row.visits,0)/total*100:null;
  return {byDistrict,coordinates,total,zero,count,n,share};
}

// The published all-city grid is the reference. Subsets use exactly the same
// log10 Gaussian kernel, h, and denominator of positive visits or positive sites.
export function dailyDensities(
  data:DistributionData, sites:SiteProfile[], measure:Measure, band:Band, wholeCity:boolean,
) {
  const byVisits=measure==='按人次';
  const h=Number(band);
  const scale=100/(h*Math.sqrt(2*Math.PI));
  const published=data.surfaces[byVisits?'volumeWeighted':'countWeighted'][band];
  return data.dates.map((date,index)=>{
    const rows=forPeriod(sites,date,date,false);
    const positive=rows.filter(r=>r.visits>0);
    const total=positive.reduce((sum,r)=>sum+r.visits,0);
    const denominator=byVisits?total:positive.length;
    const logs=positive.map(({visits})=>({x:Math.log10(visits),weight:byVisits?visits:1}));
    const density=wholeCity?published[index]:data.xGridLog10.map(x=>{
      if(!denominator)return 0;
      let sum=0;
      for(const r of logs)sum+=r.weight*Math.exp(-.5*((x-r.x)/h)**2);
      return scale*sum/denominator;
    });
    return {date,rows,total,positive:positive.length,density};
  });
}

export type DensityDay = ReturnType<typeof dailyDensities>[number];
export function highTraffic(day:DensityDay,threshold:number){
  const high=day.rows.filter(r=>r.visits>=threshold);
  const volume=high.reduce((sum,r)=>sum+r.visits,0);
  return {
    high:high.length, volume,
    siteShare:day.rows.length?100*high.length/day.rows.length:null,
    visitShare:day.total?100*volume/day.total:null,
  };
}

// Only the display grid is interpolated. Probes, captions and totals always
// refer to measured days. An all-zero day has no log density.
export function meshFor(data:DistributionData, days:DensityDay[]) {
  const last=days.length-1;
  const ys=data.yFineGrid?.length?data.yFineGrid:days.map((_,i)=>i);
  const matrix=ys.map(y=>{
    const low=Math.floor(y),high=Math.min(last,low+1);
    return days[low].density.map((v,i)=>v+(days[high].density[i]-v)*(y-low));
  });
  let z=0,x=0,y=0;
  days.forEach(({density},j)=>density.forEach((v,i)=>{
    if(v>z){z=v;x=data.xGridLog10[i];y=j}
  }));
  const ceiling=Math.max(10,Math.ceil(z/10)*10);
  const ticks=[0,.25,.5,.75,1].map(f=>({value:f*ceiling,label:String(f*ceiling)}));
  const peak=z?{x,y,z,label:days[y].date.slice(5)+' 峰值 '+z.toFixed(1)}:null;
  return {ys,matrix,ceiling,ticks,peak};
}
