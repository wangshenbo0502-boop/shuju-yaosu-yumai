import React, { useLayoutEffect, useRef, useState } from 'react';
import { ArrowUpRight, Search, X } from 'lucide-react';
import type { InsightsBundle, SiteProfile } from '../types';
import { formatNum, formatSignedNum } from '../dataLoader';
import { Pick } from '../Studio';

export type DrawerTab = 'site' | 'catalog' | 'dictionary' | 'compliance';
interface EvidenceDrawerProps {
  open: boolean;
  initialTab?: DrawerTab;
  insights: InsightsBundle;
  selectedSite?: SiteProfile | null;
  onClose: () => void;
}

function Origin({value}:{value:string}){
  let source:URL|null=null;
  if(value.startsWith('https://')){
    try{source=new URL(value)}catch{ /* Preserve a source note as plain text. */ }
  }
  return source?<a href={source.href} target="_blank" rel="noopener noreferrer" className="folio-link">
    {source.hostname}<ArrowUpRight size={17}/>
  </a>:<span>{value}</span>;
}

function SiteHistory({site,insights}:{site:SiteProfile;insights:InsightsBundle}){
  const source=insights.dataCatalog.find(r=>r.表名==='景区接待');
  return <>
    <div className="folio-split">
      <h3>{site.name}</h3><span>{site.siteId} · {site.district} · {site.batch}{site.grade?' · '+site.grade:''}</span>
    </div>
    <p>首见公示覆盖 {site.days} 日，累计 <b>{formatNum(site.totalVisits)} 人次</b>。{site.firstDate.endsWith('08')?'含 12 月 8 日，地图从 9 日统一比较。':'与全市共同覆盖期一致。'}</p>
    <div className="file-table">
      <table>
        <thead><tr><th>统计日</th><th>首见人次</th><th>19 日修订</th><th>首见时间 · 北京</th><th>记录号</th></tr></thead>
        <tbody>{site.daily.filter(d=>d.visits!==null).map(d=><tr key={d.date}>
          <td>{d.date.slice(5)}</td>
          <td>{formatNum(d.visits)}</td>
          <td>{d.date==='2026-12-18'?<>{formatNum(site.reread18)} {site.revision18!==0&&<b>({formatSignedNum(site.revision18)})</b>}</>:'—'}</td>
          <td title={d.firstSeen??''}>{d.firstSeen?.slice(5,19).replace('T',' ')??'—'}</td>
          <td>{d.recordId??'—'}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <details className="file-note">
      <summary>名录匹配、空间位置与报零核查</summary>
      <p>{site.catalogRelation}{site.catalogName?' · '+site.catalogName:''}。</p>
      <p>{site.lat!=null&&site.lon!=null ?
        site.lon.toFixed(5)+'°E，'+site.lat.toFixed(5)+'°N。'+(site.repLimit??'') : '仅登记辖区归属。'}</p>
      <p>{site.auditTag}。{site.mondayRule?'参考同名场馆周一闭馆规则。':''}{site.venueOpenNote}</p>
    </details>
    {source&&<p>重庆文旅数据公开 · <Origin value={source.出处}/></p>}
  </>;
}

function Coverage({insights}:{insights:InsightsBundle}){
  const m=insights.overviewMetrics;
  const notes=insights.supplementalV65.macroAndSamples?.authConclusion;
  return <>
    <h3>从公示点位到辖区汇总</h3>
    <p>{m.scenicSnapshots} 份景区快照覆盖 {m.jurisdictions} 个辖区，共 {formatNum(m.scenicSiteDays)} 个景区日。12 月 8 日先取得 {m.scenicOriginal25} 处，次日起增加 {m.scenicExtended203} 处。</p>
    <p>{m.jurisdictionZeroDiffPairs} / {m.jurisdictionDayPairs} 个辖区日的分景区合计与辖区公示一致。公示人次可能包含重复到访，不据此反推核销、预约或实付金额。</p>
    <details open className="file-note">
      <summary>报零处理 · {formatNum(m.zeroSiteDays)} 个景区日</summary>
      <p>保留原始零值并参与计分。运营或报送状况仍需另行核实。</p>
      <dl>{insights.zeroAuditCounts.map(r=><div key={r.核对项}><dt>{r.核对项}</dt><dd>{r.点数} 处</dd></div>)}</dl>
    </details>
    <details className="file-note">
      <summary>跨表去重 · {m.sameNameOverlapSites} 对同名点位</summary>
      <p>{m.museumSites} 处博物馆另行统计。与同区县同名景区的 {m.sameNameEqualPairs} 个共同点日观览与接待数相等，单列核验，避免重复计入。</p>
      <div className="file-table">
        <table><thead><tr><th>场馆</th><th>景区</th><th>公示名称</th><th>样例观览</th><th>样例接待</th></tr></thead>
        <tbody>{insights.sameNameOverlapSample.map(r=><tr key={r.序列+'-'+r.同名景区序列}>
          <td>{r.序列}</td><td>{r.同名景区序列}</td><td>{r.公示名称}</td><td>{formatNum(r.观览人次)}</td><td>{formatNum(r.接待人次)}</td>
        </tr>)}</tbody></table>
      </div>
    </details>
    <details className="file-note">
      <summary>时间与空间口径</summary>
      <p>{m.verifiedCoordSites} 处核验坐标用于点位分析，其余景区按公示辖区归集。轨道客运量包含通勤出行，词条浏览量衡量线上关注，各按原单位报告。</p>
      <p>月报和年鉴保留原统计期。资源配置报告关联接待份额或错配份数，不折算为财务收益。</p>
      <dl>{insights.catalogRelationCounts.map(r=><div key={r.名录关系}><dt>{r.名录关系}</dt><dd>{r.点数} 处</dd></div>)}</dl>
    </details>
    {notes&&<details className="file-note">
      <summary>公开数据使用范围 · 项目原文</summary>
      <pre>{notes}</pre>
    </details>}
  </>;
}

const Archive:React.FC<EvidenceDrawerProps>=({initialTab='catalog',insights,selectedSite,onClose})=>{
  const ref=useRef<HTMLDialogElement>(null);
  const scroll=useRef<HTMLDivElement>(null);
  const [tab,setTab]=useState<DrawerTab>(initialTab);
  const [query,setQuery]=useState('');
  const [table,setTable]=useState('');
  const catalog=insights.dataCatalog;
  const fields=insights.fieldDictionary;
  const term=query.trim().toLocaleLowerCase();
  const matches=(parts:string[])=>!term || parts.some(value=>value.toLocaleLowerCase().includes(term));
  const tables=catalog.filter(r=>matches([r.表名,r.主键,r.出处,r.粒度,r.使用限制]));
  const rows=fields.filter(r=>(!table||r.表名===table)&&matches([r.表名,r.字段,r.定义]));
  const sections:Record<DrawerTab,string>={site:'当前景区',catalog:'数据源',dictionary:'字段字典',compliance:'质量与口径'};
  const go=(next:DrawerTab)=>{
    setQuery('');setTable('');setTab(next);scroll.current?.scrollTo(0,0);
  };

  useLayoutEffect(()=>{
    const dialog=ref.current!;
    const previous=document.body.style.overflow;
    const focus=document.activeElement;
    dialog.showModal();
    document.body.style.overflow='hidden';
    return ()=>{
      dialog.close();
      document.body.style.overflow=previous;
      if(focus instanceof HTMLElement)focus.focus({preventScroll:true});
    };
  },[]);

  return <dialog ref={ref} className="insight-file" aria-labelledby="archive-title"
    onCancel={e=>{e.preventDefault();onClose()}}
    onClick={e=>{if(e.target===e.currentTarget)onClose()}}>
    <div className="file-sheet">
      <header className="file-title">
        <h2 id="archive-title">数据档案 <span>{insights.version}</span></h2>
        <button onClick={onClose} aria-label="关闭档案"><X size={26}/></button>
      </header>
      <div className="folio-tabs">
        {(Object.keys(sections) as DrawerTab[]).filter(k=>k!=='site'||selectedSite).map(k=>
          <button key={k} aria-pressed={tab===k} onClick={()=>go(k)}>{sections[k]}</button>)}
      </div>
      {(tab==='catalog'||tab==='dictionary')&& <div className="file-filter">
        <label><Search size={19}/>
          <input type="search" value={query}
            aria-label={tab==='catalog'?'检索数据源':'检索字段'}
            placeholder={tab==='catalog'?'搜索表名、出处或使用限制':'搜索字段或定义'}
            onChange={e=>{setQuery(e.target.value);scroll.current?.scrollTo(0,0)}}/>
        </label>
        {tab==='dictionary'&&<Pick label="表" value={table} change={v=>{setTable(v);scroll.current?.scrollTo(0,0)}}>
          <option value="">全部</option>
          {catalog.map(r=><option key={r.表名}>{r.表名}</option>)}
        </Pick>}
        <span>{tab==='catalog'?tables.length+' 张表':rows.length+' 个字段'}</span>
      </div>}
      <div ref={scroll} className="file-body">
        {tab==='site'&&selectedSite&&<SiteHistory site={selectedSite} insights={insights}/>}
        {tab==='compliance'&&<Coverage insights={insights}/>}
        {tab==='catalog'&&<>
          {tables.map(r=><details key={r.表名} className="file-note" name="source">
            <summary><strong>{r.表名}</strong><span>{formatNum(r.记录数)} 行 · {r.字段数} 字段</span></summary>
            <p>{r.粒度}。{r.使用限制}。</p>
            <p>主键　{r.主键}</p>
            <p>出处　<Origin value={r.出处}/></p>
            <code>SHA-256　{r.文件SHA256}</code>
            <button className="folio-link" onClick={()=>{go('dictionary');setTable(r.表名)}}>查看这张表的字段</button>
          </details>)}
          {!tables.length&&<p>没有匹配的数据源，请调整搜索词。</p>}
        </>}
        {tab==='dictionary'&&<>
          {rows.length?<div className="file-table file-dict">
            <table>
              <thead><tr><th>表与字段</th><th>非空 / 空白</th><th>统计定义</th></tr></thead>
              <tbody>{rows.map(r=><tr key={r.表名+'.'+r.字段}>
                <td><b>{r.字段}</b><br/>{r.表名}{r.主键成员?' · 主键':''}</td>
                <td>{formatNum(r.非空)} / {formatNum(r.空白)}</td><td>{r.定义}</td>
              </tr>)}</tbody>
            </table>
          </div>:<p>没有匹配的字段，请调整筛选条件。</p>}
        </>}
      </div>
    </div>
  </dialog>;
};

export const EvidenceDrawer:React.FC<EvidenceDrawerProps>=props=>
  props.open?<Archive {...props}/>:null;

