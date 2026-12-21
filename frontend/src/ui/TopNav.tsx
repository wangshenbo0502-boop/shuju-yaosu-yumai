import {useState,useEffect} from 'react';
import {MapPin,X,Compass,BookOpen} from 'lucide-react';
import {landmarks} from '../home/cq53/landmarks';
import type {PageId,HomeSiteSummary} from './types';
interface TopNavProps {
  assistantOpen:boolean;onAssistant:()=>void;
  activePage: PageId;activeSite?: HomeSiteSummary|null;hidden?: boolean;
  onNavigate: (page: PageId, siteId?: string) => void;
  onClearSite: () => void;onResetHome?: () => void;onOpenDirectory?: () => void;
}
const chapters=[
  ['home','遇见重庆','三维山城'],['insights','读懂重庆','数据洞察'],
  ['forecast','预见重庆','需求预测'],['allocation','服务重庆','智能配置'],
] as const;

export function TopNav({activePage,activeSite,hidden,onNavigate,onClearSite,onResetHome,onOpenDirectory,assistantOpen,onAssistant}:TopNavProps){
  const home=activePage==='home';
  const [overPaper,onPaper]=useState(false);
  useEffect(()=>{
    const sync=()=>onPaper(window.scrollY>Math.max(innerHeight,540)-96);
    sync();
    window.addEventListener('scroll',sync,{passive:true});
    return ()=>window.removeEventListener('scroll',sync);
  },[home]);
  const toStart=()=>home?onResetHome?.():onNavigate('home',activeSite?.site);
  return <header className={'ym-header river-head '+(home&&overPaper?'river-head-paper':'river-head-dark')} hidden={hidden}>
    <button className="river-logo" type="button" onClick={toStart} title="返回山城首页">
      <svg viewBox="0 0 54 50" fill="none" aria-hidden="true">
        <path d="M3 32 16 15l6.5 9L33 6l17 26M17 32l9-13M31 15l8 12M4 38c11-9 28 7 45-4M12 43c10-3 22 7 35-2" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"/>
        <circle cx="17" cy="7" r="3.2" fill="currentColor"/>
      </svg>
      <span>渝脉</span>
    </button>
    <nav aria-label="系统篇章">{chapters.map(([id,name,role])=><button type="button" key={id} title={role}
      aria-current={id===activePage?'page':undefined} onClick={()=>id==='home'?toStart():onNavigate(id,activeSite?.site)}>
        {name}
    </button>)}</nav>
    <div className="river-context">
      <button type="button" className="yz-launch" aria-label="AI 助手 · 渝知" aria-expanded={assistantOpen}
        title="渝知 · 看图、提问与语音" onClick={onAssistant}>
        <i className="yz-orb" aria-hidden="true"/><span>AI 助手</span>
      </button>
      {home?<button type="button" onClick={onOpenDirectory} aria-label="山城名录"><BookOpen/><span>山城名录</span><b className="river-count">{landmarks.length}</b></button>:
        activeSite?<button type="button" className="river-site" title="清除景点选择" onClick={onClearSite}><MapPin/><span>{activeSite.shortName}</span><X/></button>:
        <button type="button" onClick={toStart}><Compass/><span>三维山城</span></button>}
    </div>
  </header>;
}
