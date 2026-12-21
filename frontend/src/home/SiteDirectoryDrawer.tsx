import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import {ArrowUpRight,Compass,Search,X,ChevronRight} from 'lucide-react';
import type {HomeSiteSummary,PageId} from '../ui/types';
import {landmarks,placeOf,type Landmark} from './cq53/landmarks';

interface SiteDirectoryDrawerProps{
  open:boolean;sites:HomeSiteSummary[];selectedSiteId:string|null;catalogError:boolean;
  current:number;onClose:()=>void;onFocus3D:(p:Landmark)=>void;
  onNavigate:(page:PageId,siteId?:string)=>void;onOpenAttribution:()=>void;
}
type Tab='model'|'all'|'core'|'most';
export function SiteDirectoryDrawer({open,sites,selectedSiteId,catalogError,current,onClose,onFocus3D,onNavigate,onOpenAttribution}:SiteDirectoryDrawerProps){
  const dialog=useRef<HTMLDialogElement>(null);
  const [query,setQuery]=useState('');
  const [tab,setTab]=useState<Tab>('model');
  const [results,setResults]=useState<HTMLElement|null>(null);
  useLayoutEffect(()=>{
    const el=dialog.current!;
    if(open){setQuery('');setTab('model');el.showModal();}
    return ()=>{el.close();};
  },[open]);
  useLayoutEffect(()=>{results?.scrollTo(0,0);},[results,tab,query,open]);
  const search=query.trim().toLowerCase();
  const match=(text:string)=>text.toLowerCase().includes(search);
  const places=landmarks.filter(p=>match(p.name+' '+(p.id===7?'天生三桥 武隆天生三桥':'')+' '+(p.siteId??'')+' '+String(p.id).padStart(2,'0')));
  const list=useMemo(()=>{
    const group=tab==='core'?sites.filter(s=>s.batch==='原25'):tab==='most'?sites.slice(0,20):sites;
    return group.filter(s=>[s.name,s.shortName,s.site,s.district,s.category].join(' ').toLowerCase().includes(search));
  },[sites,tab,search]);
  const tabs:Record<Tab,string>={model:'三维地标 '+landmarks.length,all:'公示景区 '+sites.length,core:'首批 25 处',most:'客流前 20'};
  const visit=(p:Landmark)=>{onClose();onFocus3D(p);};
  return <dialog ref={dialog} className="cq-directory" aria-label="重庆山城景区名录"
    onCancel={e=>{e.preventDefault();onClose();}}
    onClick={e=>{if(e.currentTarget===e.target)onClose();}}>
    {open&&<div className="catalog-body">
      <header><h2>山城名录</h2>
        <button type="button" aria-label="关闭景区名录" className="cq-close" onClick={onClose}><X/></button>
      </header>
      <div className="catalog-nav" role="group" aria-label="名录类型">
        {(Object.keys(tabs) as Tab[]).map(t=><button type="button" key={t} aria-pressed={tab===t}
          onClick={()=>{setTab(t);setQuery('');}}>{tabs[t]}</button>)}
      </div>
      <label className="catalog-find"><Search/>
        <input type="search" value={query} aria-label="搜索山城名录" placeholder={tab==='model'?'查找地标，如解放碑、李子坝…':'查找景区、区县或数据编号…'}
          onChange={e=>setQuery(e.target.value)}/>
      </label>
      <div ref={setResults} className="catalog-results">
        {tab==='model'?<>
          <div className="catalog-grid">
            {places.map(p=><button type="button" key={p.id} aria-current={current===p.id?'location':undefined}
              onClick={()=>visit(p)} aria-label={'飞近'+p.name}>
              <span>{String(p.id).padStart(2,'0')}</span><strong>{p.name}</strong><ChevronRight/>
            </button>)}
          </div>
          {!places.length&&<p className="catalog-empty">模型没有这个取景点。<button type="button" onClick={()=>setTab('all')}>在公示景区中查找</button></p>}
        </>:catalogError?<p role="alert">景区数据校验失败，请刷新重试。三维地标仍可使用。</p>:<>
          <p className="catalog-period">12 月 9 日至 18 日 · 首见接待量</p>
          {list.map(s=>{
            const p=placeOf(s.site);
            return <article key={s.site} aria-current={s.site===selectedSiteId?'location':undefined}>
              <div className="catalog-row"><strong>{s.name}</strong><span>{s.commonVisits.toLocaleString('zh-CN')} 人次</span></div>
              <div className="catalog-options"><span>{s.district} · {s.site}</span>
                {p&&<button type="button" onClick={()=>visit(p)}><Compass/>三维</button>}
                <button type="button" onClick={()=>onNavigate('insights',s.site)}>客流<ArrowUpRight/></button>
                <button type="button" onClick={()=>onNavigate('forecast',s.site)}>预测<ArrowUpRight/></button>
              </div>
            </article>;
          })}
          {!list.length&&<p className="catalog-empty">没有匹配的景区</p>}
        </>}
      </div>
      <footer>
        <span>{tab==='model'?'点选飞近 · WASD 移动':'CQ-v7.0 · 公示景区'}</span>
        <button type="button" onClick={()=>{onClose();onOpenAttribution();}}>模型与素材署名</button>
      </footer>
    </div>}
  </dialog>;
}

