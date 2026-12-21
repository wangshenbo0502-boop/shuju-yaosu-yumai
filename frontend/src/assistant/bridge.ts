import type {HomeSummaryData,PageId} from '../ui/types';
import {locations} from '../home/cq53/landmarks';

export const title={home:'遇见重庆',insights:'读懂重庆',forecast:'预见重庆',allocation:'服务重庆'};
export type Mode='standard'|'deep';
export type Status={configured:boolean;modes:Record<Mode,string>;voice:{asr:string;tts:string}};
export type Plan={teams:number;minutes:number;label:string;description:string;source:string};
export type Item={id:number;role:'user'|'assistant';text:string;image?:string;mode?:Mode;plan?:Plan;error?:string;cancelled?:boolean};
export type FrameData=Record<string,unknown>|null;
type Part={text?:string;pcm?:string;rate?:number;done?:boolean;error?:string};

export async function api(path:string,body?:object|ArrayBuffer,signal?:AbortSignal) {
  const binary=body instanceof ArrayBuffer;
  const headers={'X-Yumai':'1','Content-Type':binary?'audio/pcm':'application/json'};
  let response:Response;
  try{
    response=await fetch('./api/yuzhi/'+path,{method:body?'POST':'GET',cache:'no-store',headers,
      body:binary?body:body?JSON.stringify(body):undefined,signal});
  } catch {
    throw Error('无法连接本机助手，请检查渝脉服务是否已启动。');
  }
  if (!response.ok || response.headers.get('content-type')?.includes('text/html')){
    const json=await response.json().catch(()=>null);
    throw Error(json?.error||'请通过渝脉的本机服务打开页面。');
  }
  return response;
}
export async function stream(path:string,body:object,signal:AbortSignal,append:(part:Part)=>void){
  const res=await api(path,body,signal);
  if (!res.body)throw Error('服务未返回内容。');
  const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();
  let more='';
  try {
    for(;;){
      const {done,value}=await reader.read();
      if(done)throw Error('连接已断开，请重试。');
      const batch=(more+value).split('\n');
      more=batch.pop()||'';
      for(const line of batch){
        if(!line.trim())continue;
        const obj:Part=JSON.parse(line);
        if(obj.error)throw Error(obj.error);
        if(obj.done)return;
        append(obj);
      }
    }
  } finally {reader.releaseLock()}
}

export function pageData(page:PageId,summary:HomeSummaryData|null,dispatch:FrameData) {
  const base={篇章:title[page],来源:'渝脉 · CQ-v7.0'};
  if(page==='home'){
    const name=document.querySelector<HTMLElement>('.cq-hero')?.dataset.place||'重庆全景';
    const place=locations.find(p=>p.name===name);
    const matched=place?.siteId?summary?.sites.find(s=>s.site===place.siteId):undefined;
    const subview=window.scrollY<innerHeight*.65?'三维场景':(document.querySelector('#cq-film')?.getBoundingClientRect().top??Infinity)<innerHeight*.6?'山城影像':'山水有相逢';
    return JSON.stringify({...base,当前画面:subview,当前机位:name,地点介绍:place?.text,机位名录:locations.slice(1).map(p=>p.name),
      操作:'悬停金点看景点名，点金点或打开山城名录可飞往景点。WASD 移动，鼠标拖动调整视角，向下滚动可看书法和影片。',
      关联景区:matched?{名称:matched.name,统计辖区:matched.district,共同十日接待人次:matched.commonVisits}:null,
      全市景区共同十日接待人次:summary?.scope.common10dTotalVisits});
  }
  if(page==='allocation')return JSON.stringify({...base,...dispatch});
  const data=document.querySelector<HTMLElement>('.ym-analysis-root [data-ai-context]')?.dataset.aiContext;
  if(!data)return JSON.stringify({...base,状态:'视图尚未就绪，仅解释通用口径'});
  return JSON.stringify({...base,...JSON.parse(data)});
}

function source(d:FrameData) {
  return JSON.stringify([d?.场景,d?.日期,d?.策略,d?.组数,d?.双向分钟上限,d?.视图,d?.开发期加权关联份额百分比!==undefined]);
}
function alternatives(d:FrameData){
  const candidates=d?.开发期加权关联份额百分比||d?.可选方案;
  return Array.isArray(candidates)?candidates:[];
}
// Only an explicit user request can propose one of the page's recorded options.
// Model output is never evaluated, and applying requires a separate click.
export function suggestPlan(text:string,d:FrameData):Plan|undefined {
  if(d?.场景!=='景区巡查'||!Array.isArray(d.可选方案)||/不要|取消|不想|不改|不调整|别改|保持原/.test(text))return;
  const query=text.normalize('NFKC').replace(/[二三四五]十/g,x=>String('一二三四五'.indexOf(x[0])+1)+'0')
    .replace(/[三四五]/g,x=>String('一二三四五'.indexOf(x)+1));
  const g=[...query.matchAll(/(\d+)\s*(?:个)?(?:小组|组|支队)/g)];
  const m=[...query.matchAll(/(\d+)\s*(?:分(?:钟)?|min)/gi)];
  if(g.length>1||m.length>1||(!g.length&&!m.length))return;
  const teams=Number(g[0]?.[1]??d.组数),minutes=Number(m[0]?.[1]??d.双向分钟上限);
  if(teams===d.组数&&minutes===d.双向分钟上限)return;
  const row=alternatives(d).find(x=>x.组数===teams&&x.双向分钟上限===minutes);
  if(!row)return;
  const share=row.实测关联份额百分比??row.加权关联份额百分比;
  const description=typeof share==='number'?(d.开发期加权关联份额百分比?'开发期加权份额 ':'实测关联份额 ')+share.toFixed(2)+'%':
    typeof row.目标人次==='number'?'目标量 '+row.目标人次.toLocaleString('zh-CN')+' 人次':'查看这一档编组';
  return {teams,minutes,label:teams+' 组 · 双向 '+minutes+' 分钟',description,source:source(d)};
}
export function applyPlan(plan:Plan,d:FrameData) {
  if (source(d)!==plan.source || !alternatives(d).some(x=>x.组数===plan.teams&&x.双向分钟上限===plan.minutes))return false;
  window.dispatchEvent(new CustomEvent('yumai:dispatch',{detail:{teams:plan.teams,minutes:plan.minutes}}));
  return true;
}
