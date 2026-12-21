import {useCallback,useEffect,useRef,useState} from 'react';
import { ArrowDown, ArrowUpRight, X, Play, ArrowUp, ArrowRight, BookOpen, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import type { HomeSummaryData, PageId } from '../ui/types';
import { ChongqingStage3D } from './ChongqingStage3D';
import { InkScroll } from './InkScroll';
import { CinemaPlayer } from './CinemaPlayer';
import { SiteDirectoryDrawer } from './SiteDirectoryDrawer';
import { AttributionModal } from './AttributionModal';
import type { State } from './cq53/Driver';
import {placeOf,locations,landmarks,type Landmark} from './cq53/landmarks';
import './home.css';

interface HomePageProps {
  active:boolean;catalogError:boolean;
  summary: HomeSummaryData | null;
  selectedSiteId: string | null;
  resetSignal: number;
  directoryOpen: boolean;
  onDirectoryOpenChange: (open: boolean) => void;
  onSelectSite: (siteId: string | null) => void;
  onNavigate: (page: PageId, siteId?: string) => void;
  onCinemaStateChange: (open: boolean) => void;
}
function goTo(el:HTMLElement|null){
  el?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
}

export function HomePage({active,catalogError,summary,selectedSiteId,resetSignal,directoryOpen,onDirectoryOpenChange,onSelectSite,onNavigate,onCinemaStateChange}:HomePageProps){
  const stage=useRef<HTMLElement>(null);
  const [ready,setReady]=useState(false);
  const [view,setView]=useState<State>('wide');
  const [focus,setFocus]=useState<Landmark|null>(()=>placeOf(selectedSiteId));
  const detail=view!=='wide';
  const [attribution,setAttribution]=useState(false);
  const [cinema,setCinema]=useState(false);
  const [localReset,reset]=useState(0);
  const action=useRef<HTMLButtonElement>(null);
  const site=summary?.sites.find(s=>s.site===selectedSiteId);
  const selected=focus?.siteId?summary?.sites.find(s=>s.site===focus.siteId):null;
  const openList=()=>onDirectoryOpenChange(true);
  const step=(direction:number)=>{
    if(focus)choose(locations[1+(focus.id-1+direction+landmarks.length)%landmarks.length]);
  };
  const closeCinema=useCallback(()=>{
    setCinema(false);onCinemaStateChange(false);
    requestAnimationFrame(()=>action.current?.focus({preventScroll:true}));
  },[onCinemaStateChange]);
  const choose=useCallback((p:Landmark|null)=>{
    setFocus(p);onSelectSite(p?.siteId??null);reset(i=>i+1);
    if(p&&!document.fullscreenElement)window.scrollTo({top:0,behavior:'instant'});
  },[onSelectSite]);
  const back=useCallback(()=>choose(null),[choose]);
  useEffect(()=>{
    if(!active){setFocus(null);return;}
    if(selectedSiteId)setFocus(placeOf(selectedSiteId));
    else setFocus(last=>last?.siteId?null:last);
  },[selectedSiteId,active]);
  useEffect(()=>{
    if(!active){
      if(document.fullscreenElement===stage.current)void document.exitFullscreen().catch(()=>{});
      setAttribution(false);setCinema(false);
    }
  },[active]);
  const count=useRef(resetSignal);
  useEffect(()=>{
    if(count.current!==resetSignal){count.current=resetSignal;back();window.scrollTo({top:0,behavior:'instant'});}
  },[resetSignal,back]);
  useEffect(()=>{
    if(!active||cinema)return;
    function key(e:KeyboardEvent){
      if(e.defaultPrevented||stage.current?.querySelector('.cq-help'))return;
      if(e.key==='Escape'){
        if(attribution)setAttribution(false);
        else if(directoryOpen)onDirectoryOpenChange(false);
        else if(!document.fullscreenElement&&window.scrollY<innerHeight*.65)back();
      }
    }
    window.addEventListener('keydown',key);return ()=>window.removeEventListener('keydown',key);
  },[active,cinema,attribution,directoryOpen,onDirectoryOpenChange,back]);
  useEffect(()=>{
    if(!active||(!cinema&&!directoryOpen&&!attribution))return;
    const initial=document.body.style.overflow;
    document.body.style.overflow='hidden';
    return ()=>{document.body.style.overflow=initial;};
  },[active,cinema,directoryOpen,attribution]);
  const analyze=(p:PageId,id=site?.site)=>{
    onNavigate(p,id);
  };
  return <div hidden={!active} className="cq-home">
    <section className="ym-stage cq-hero" ref={stage} data-stage-ready={ready} data-detail={detail} aria-label="遇见重庆 · 三维山城">
      <ChongqingStage3D selected={focus} visible={active}
        suspended={cinema||directoryOpen||attribution} stage={stage}
        revision={localReset} onChoose={choose} onReady={setReady} onView={setView}/>
      {ready&&<>
        <button type="button" className="cq-corner" onClick={openList}><BookOpen/>山城名录 · {landmarks.length}</button>
        {view==='wide'&&<div className="cq-legend">
          <div className="cq-copy">
            <p>文旅消费 <i/> 数据要素</p>
            <h1>遇见重庆</h1>
          </div>
          <button type="button" className="cq-down" onClick={()=>goTo(document.getElementById('ink-scroll'))}>
            <span>向下展卷</span><ArrowDown/>
          </button>
          <div className="cq-direct">
            <button type="button" className="cq-link" onClick={()=>analyze('insights')}>读懂重庆<ArrowUpRight/></button>
            <p>点选飞近 · WASD 移动</p>
          </div>
        </div>}
        {view==='arrived'&&focus&&<>
          <section key={focus.id} className={'cq-note'+(!selected?' cq-note-place':'')} aria-live="polite">
            <button type="button" className="cq-close" aria-label="收起并返回全景" onClick={back}><X/></button>
            <div className="cq-note-region">{selected?.district??'山城地标'}<i/>重庆</div>
            <h2>{focus.name}</h2>
            <p>{focus.text}</p>
            {selected&&<>
              <div className="cq-note-stat">
                <div>12 月 18 日接待量 · 修订值</div>
                <b>{selected.reread18.toLocaleString('zh-CN')}</b> 人次
              </div>
              <button type="button" className="cq-study" onClick={()=>analyze('insights')}>查看客流 <ArrowUpRight/></button>
              <button type="button" className="cq-study" onClick={()=>analyze('forecast')}>需求预测 <ArrowUpRight/></button>
            </>}
          </section>
          <div className="cq-spot-nav">
            <button type="button" aria-label="上一地标" onClick={()=>step(-1)}><ChevronLeft/></button>
            <button type="button" className="cq-open-directory" onClick={openList}>全部地标 <span>{String(focus.id).padStart(2,'0')} / {landmarks.length}</span></button>
            <button type="button" aria-label="下一地标" onClick={()=>step(1)}><ChevronRight/></button>
          </div>
        </>}
        {['free','street','boat'].includes(view)&&<button className="cq-mini" type="button" onClick={back}><RotateCcw size={19}/>返回全景</button>}
      </>}
    </section>
    <InkScroll active={active} toFilm={()=>goTo(document.getElementById('cq-film'))}/>
    <section className="film-sheet" id="cq-film">
      <button className="film-cover" type="button" ref={action} onClick={()=>{setCinema(true);onCinemaStateChange(true);}} aria-label="播放重庆城市宣传片">
        <img src="./visual/film-poster.webp" loading="lazy" alt="重庆城市宣传片封面"/>
        <span className="film-play"><Play fill="currentColor"/></span>
        <span className="film-text"><span>山城影像</span><strong>重庆，一江两岸。</strong></span>
      </button>
      <div className="film-tail">
        <div className="film-lead"><span>从两江烟火，到文旅需求</span>
          <h2>{summary?summary.scope.scenicSites+' 处景区的客流，如何起落？':'山城的客流，如何起落？'}</h2>
        </div>
        <button className="cq-link" type="button" onClick={()=>analyze('insights')}>进入数据洞察 <ArrowRight/></button>
      </div>
      <div className="cq-footer"><button type="button" onClick={()=>setAttribution(true)}>模型与素材署名</button>
        <button type="button" onClick={()=>goTo(stage.current)}>回到山城 <ArrowUp/></button>
      </div>
    </section>
    <SiteDirectoryDrawer current={focus?.id??0} open={active&&directoryOpen} sites={summary?.sites??[]} selectedSiteId={selectedSiteId}
      catalogError={catalogError} onClose={()=>onDirectoryOpenChange(false)}
      onFocus3D={choose} onNavigate={analyze} onOpenAttribution={()=>{
        if(document.fullscreenElement)void document.exitFullscreen().catch(()=>{});
        setAttribution(true);
      }}/>
    <AttributionModal open={active&&attribution} onClose={()=>setAttribution(false)}/>
    <CinemaPlayer open={active&&cinema} onClose={closeCinema}/>
  </div>;
}

