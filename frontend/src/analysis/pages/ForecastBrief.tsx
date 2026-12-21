import React,{useLayoutEffect,useRef} from 'react';
import {ArrowRight,X} from 'lucide-react';
import type {AllocationBundle,SiteProfile,SiteReplayEntry} from '../types';
import {formatNum,formatSignedNum} from '../dataLoader';

export const dispatchBases=['近七日中位','最近已知','上周同日或中位'] as const;
const methods=['降幅保护',...dispatchBases] as const;
export const allocationMethod=(model:string)=>methods.find(m=>m===model)??'降幅保护';

// Limit the dispatch preview to the precomputed 4 team / 30 minute plan.
// No observed load, retrospective optimum or unreleased actuals enter this list.
export function priorityPlan(data:AllocationBundle|undefined,site:SiteProfile,date:string,model:string){
  if(!data)return null;
  const method=allocationMethod(model);
  const groups=data.patrol.fourGroupDetails.filter(r=>r.目标日===date&&r.方法===method);
  if(!groups.length)return null;
  const points=data.patrol.nodeDailyValues.filter(r=>r.目标日===date).flatMap(r=>{
    const group=groups.find(g=>g.点位组合.split('+').includes(r.序列));
    if(!group)return [];
    const node=data.patrol.nodes.find(s=>s.siteId===r.序列);
    return [{id:r.序列,name:node?.repName||r.公示名称,group:group.组号,
      visits:r[method],check:!!(r.常规闭馆提示||r.需人工核对)}];
  }).sort((a,b)=>b.visits-a.visits);
  const district=data.mobileResources.hundredUnitDetails.find(r=>r.目标日===date&&r.区县===site.district&&r.方法===method);
  const selected=points.find(pt=>pt.id===site.siteId);
  const eligible=data.patrol.nodes.some(s=>s.siteId===site.siteId);
  return {method,points,eligible,group:selected?.group,units:district?.分配份数};
}

interface BriefProps {
  topic:'dispatch'|'bias';
  plan:ReturnType<typeof priorityPlan>;
  site:SiteProfile;
  row:SiteReplayEntry;
  model:string;
  baseline:string;
  reason:string;
  close:()=>void;
  go:()=>void;
}

export function ForecastBrief({topic,plan,site,row,model,baseline,reason,close,go}:BriefProps){
  const ref=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const panel=ref.current!,old=document.documentElement.style.overflow;
    panel.showModal();document.documentElement.style.overflow='hidden';
    return ()=>{panel.close();document.documentElement.style.overflow=old;};
  },[]);
  const dispatch=topic==='dispatch';
  return <dialog ref={ref} className="fc-dialog fc-brief" aria-labelledby="fc-brief-title"
    onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===e.currentTarget)close();}}>
    <section>
      <header className="folio-split">
        <h2 id="fc-brief-title">{row.targetDate.slice(5)} · {dispatch?'优先巡查依据':'误差分解'}</h2>
        <button type="button" onClick={close} aria-label="关闭说明"><X/></button>
      </header>
      {dispatch?<React.Fragment>
        {reason&&<p className="fc-reason">{reason}</p>}
        {plan&&<>
          <p><b>{plan.method}</b> · 4 组巡查，每组至多 2 站，双向车程各限 30 分钟。下表按预测人次排序。</p>
          <table>
            <thead><tr><th>巡查点</th><th>组别</th><th>预测人次</th></tr></thead>
            <tbody>{plan.points.map(p=><tr key={p.id} data-selected={p.id===site.siteId}>
              <td>{p.name}{p.check?' · 待核':''}</td><td>第 {p.group} 组</td><td>{formatNum(p.visits)}</td>
            </tr>)}</tbody>
          </table>
          <p>{site.name}{plan.group?'由第 '+plan.group+' 组巡查':plan.eligible?'未进入本档方案。配置页将查找包含该点的其他已算档位':'不在 16 个巡查代表点内'}。
            {plan.units!=null&&<>{site.district}分得 <b>{plan.units} / 100</b> 份机动资源。</>}</p>
        </>}
        <button className="folio-link fc-continue" type="button" onClick={go}>
          按{allocationMethod(model)}配置资源 <ArrowRight size={18}/>
        </button>
      </React.Fragment>:<Bias row={row} site={site} model={model} baseline={baseline}/>}
    </section>
  </dialog>;
}

// Mounted only from an explicitly revealed replay.
function Bias({row,site,model,baseline}:Pick<BriefProps,'row'|'site'|'model'|'baseline'>){
  const actual=row.actualFirst;
  if(actual==null)return null;
  const pred=row.preds[model],base=row.preds[baseline];
  const delta=Math.abs(base-actual)-Math.abs(pred-actual);
  const interval=model==='降幅保护'&&row.lower90!=null&&row.upper90!=null;
  return <>
    <p>{site.name} · 首见 <b>{formatNum(actual)} 人次</b></p>
    <table>
      <thead><tr><th>方法</th><th>预测人次</th><th>预测减实绩</th></tr></thead>
      <tbody>{[baseline,model].map(name=><tr key={name}><td>{name}</td>
        <td>{formatNum(row.preds[name],2)}</td><td>{formatSignedNum(row.preds[name]-actual,2)}</td></tr>)}
      </tbody>
    </table>
    <p>相对{baseline}，{model}将预测{pred===base?'维持不变':(pred>base?'调高 ':'调低 ')+formatNum(Math.abs(pred-base),2)+' 人次'}，
      绝对误差{Math.abs(delta)<.005?'持平':(delta>0?'减少 ':'增加 ')+formatNum(Math.abs(delta),2)+' 人次'}。</p>
    <p>本次预测的 {row.histDays} 天历史窗口截至 {row.cutoffDate.slice(5)}，其中有 {row.histPosDays} 天接待量大于零。
      {interval&&<>实绩{actual>=row.lower90!&&actual<=row.upper90!?'落在':'超出'} 90% 经验带{actual>=row.lower90!&&actual<=row.upper90!?'内':''}。</>}</p>
    {row.needManualCheck||row.mondayClosedHint?<p>该点触发{row.mode}提示，请核对当日开放安排。</p>:null}
  </>;
}

