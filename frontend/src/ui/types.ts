import type { InsightsBundle,ForecastChoice } from '../analysis/types';

export type PageId = 'home' | 'insights' | 'forecast' | 'allocation';
export type AnalysisPageId = Exclude<PageId,'home'>;
export type AnalysisProps = {
  page: AnalysisPageId;
  siteId?: string;
  initialForecast?:ForecastChoice;
  onNavigate: (page: PageId, siteId?: string, forecast?:ForecastChoice) => void;
};
export interface HomeSiteSummary {
  site:string;
  name:string;
  shortName:string;
  district:string;
  batch:string;
  grade:string|null;
  category:string|null;
  commonVisits:number;
  reread18:number;
}
export interface HomeSummaryData {
  version:string;
  scope:InsightsBundle['overviewMetrics'];
  sites:HomeSiteSummary[];
}

export function makeHomeSummary(bundle:InsightsBundle):HomeSummaryData{
  const {sites,overviewMetrics,version}=bundle;
  const common=sites.map(s=>{
    const days=s.daily.filter(d=>d.date>='2026-12-09'&&d.date<='2026-12-18'&&d.visits!==null);
    if(new Set(days.map(d=>d.date)).size!==10||days.length!==10)throw Error('缺少共同观测日期 · '+s.name);
    return {
      site:s.siteId,name:s.name,shortName:s.siteId==='CQ01'?'洪崖洞':s.name,
      district:s.district,batch:s.batch,grade:s.grade,category:s.category,
      commonVisits:days.reduce((n,d)=>n+d.visits!,0),reread18:s.reread18,
    };
  });
  if(common.reduce((n,s)=>n+s.commonVisits,0)!==overviewMetrics.common10dTotalVisits)
    throw Error('十日景区接待合计校验失败');
  return {version,scope:overviewMetrics,sites:common.sort((a,b)=>b.commonVisits-a.commonVisits||a.site.localeCompare(b.site))};
}
