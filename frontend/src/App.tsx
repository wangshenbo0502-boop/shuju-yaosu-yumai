import React, { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { TopNav } from './ui/TopNav';
import { AnalysisHost } from './ui/AnalysisHost';
import { HomePage } from './home/HomePage';
import {loadInsights} from './analysis/dataLoader';
import type {ForecastChoice} from './analysis/types';
import {makeHomeSummary, type HomeSummaryData, type PageId } from './ui/types';

const VALID_PAGES: ReadonlySet<PageId> = new Set(['home', 'insights', 'forecast', 'allocation']);
const Yuzhi=lazy(()=>import('./assistant/Yuzhi'));
function assistantRequested() {
  return typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('assistant') === '1';
}

function parseInitialHash(): { page: PageId; siteId: string | null } {
  if (typeof window === 'undefined') return { page: 'home', siteId: null };
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if (!raw) return { page: 'home', siteId: null };
  const [p, s] = raw.split('/');
  const page: PageId = VALID_PAGES.has(p as PageId) ? (p as PageId) : 'home';
  const siteId = s && /^[A-Z]+\d+$/i.test(s) ? s.toUpperCase() : null;
  return { page, siteId };
}

export default function App() {
  const initial = parseInitialHash();
  const [activePage, setActivePage] = useState<PageId>(initial.page);
  const [forecastChoice,carryForecast]=useState<ForecastChoice>();
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(initial.siteId);
  const [summary, setSummary] = useState<HomeSummaryData | null>(null);
  const [catalogError,setCatalogError]=useState(false);
  const [cinemaOpen, setCinemaOpen] = useState(false);
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [homeResetSignal, setHomeResetSignal] = useState(0);
  const [assistantOpen,setAssistantOpen]=useState(assistantRequested);
  const [usedAssistant,setUsedAssistant]=useState(assistantRequested);
  useEffect(()=>{
    const url = new URL(window.location.href);
    if (assistantOpen) url.searchParams.set('assistant','1');
    else url.searchParams.delete('assistant');
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
  },[assistantOpen]);
  const dispatchState=useRef<Record<string,unknown>|null>(null);
  useLayoutEffect(()=>{
    dispatchState.current=null;
    if (activePage!=='allocation') return;
    function remember(e:Event){dispatchState.current=(e as CustomEvent).detail}
    window.addEventListener('yumai:dispatch-state',remember);
    return ()=>window.removeEventListener('yumai:dispatch-state',remember);
  },[activePage]);
  useEffect(()=>{if (cinemaOpen||directoryOpen) setAssistantOpen(false)},[cinemaOpen,directoryOpen]);
  const closeAssistant=useCallback(()=>setAssistantOpen(false),[]);

  useEffect(() => {
    let active = true;
    loadInsights().then(makeHomeSummary)
      .then((data: HomeSummaryData | null) => {
        if (active && data) setSummary(data);
      })
      .catch(() => {if(active)setCatalogError(true);});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const hash = selectedSiteId ? `#${activePage}/${selectedSiteId}` : `#${activePage}`;
    if (window.location.hash !== hash) {
      if (!window.location.hash || window.location.hash.split('/')[0] === '#'+activePage) window.history.replaceState(null, '', hash);
      else window.history.pushState(null, '', hash);
    }
  }, [activePage, selectedSiteId]);

  useEffect(() => {
    const sync = () => {
      const next=parseInitialHash();
      const withAssistant=assistantRequested();
      if(withAssistant) setUsedAssistant(true);
      setAssistantOpen(withAssistant);
      carryForecast(undefined);
      setActivePage(next.page);setSelectedSiteId(next.siteId);
      setCinemaOpen(false);setDirectoryOpen(false);
      window.scrollTo({top:0,behavior:'instant'});
    };
    window.addEventListener('hashchange',sync);
    return ()=>window.removeEventListener('hashchange',sync);
  },[]);
  const handleNavigate = useCallback((page: PageId, siteId?: string, choice?:ForecastChoice) => {
    if (page!==activePage||choice) carryForecast(choice);
    setCinemaOpen(false);
    setDirectoryOpen(false);
    setActivePage(page);
    if (typeof siteId === 'string' && siteId.trim().length > 0) {
      setSelectedSiteId(siteId.trim().toUpperCase());
    }
    if (page!==activePage) window.scrollTo({top:0,behavior:'instant'});
  }, [activePage]);

  // Keyboard Alt+1..4 seamless chapter switching
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === '1') handleNavigate('home');
      else if (e.key === '2') handleNavigate('insights');
      else if (e.key === '3') handleNavigate('forecast');
      else if (e.key === '4') handleNavigate('allocation');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleNavigate]);

  const activeSite = summary?.sites.find((s) => s.site === selectedSiteId) ?? null;
  const isHome = activePage === 'home';
  const [seenHome,setSeenHome]=useState(isHome);
  useEffect(()=>{ if(isHome)setSeenHome(true); },[isHome]);

  return (
    <div className={`ym-shell ${isHome ? 'ym-shell--dark' : 'ym-shell--river'}`} data-chapter={activePage}>
      <TopNav
        activePage={activePage}
        activeSite={activeSite}
        assistantOpen={assistantOpen}
        onAssistant={()=>{setUsedAssistant(true);setAssistantOpen(v=>!v)}}
        hidden={cinemaOpen}
        onNavigate={handleNavigate}
        onClearSite={() => setSelectedSiteId(null)}
        onResetHome={() => setHomeResetSignal((n) => n + 1)}
        onOpenDirectory={() => setDirectoryOpen(true)}
      />

      <main className={isHome ? 'flex-1 relative' : 'flex-1 relative pt-[var(--ym-nav-height)]'}>
        {(isHome||seenHome)&& (
          <HomePage active={isHome}
            summary={summary} catalogError={catalogError}
            selectedSiteId={selectedSiteId}
            resetSignal={homeResetSignal}
            directoryOpen={directoryOpen}
            onDirectoryOpenChange={setDirectoryOpen}
            onSelectSite={setSelectedSiteId}
            onNavigate={handleNavigate}
            onCinemaStateChange={setCinemaOpen}
          />
        )}
        {!isHome&& (
          <>
            <div
              key={activePage}
              aria-hidden="true"
              className="ym-landscape"
              style={{ backgroundImage: 'url(./visual/river-'+activePage+'.png)' }}
            />
            <AnalysisHost
              page={activePage}
              initialForecast={forecastChoice}
              siteId={selectedSiteId ?? undefined}
              onNavigate={handleNavigate}
            />
          </>
        )}
      </main>
      {usedAssistant&&<Suspense fallback={assistantOpen?<div className="yz-boot" role="status">正在打开渝知…</div>:null}>
        <Yuzhi page={activePage} summary={summary} open={assistantOpen}
          dispatchState={dispatchState} onClose={closeAssistant}/>
      </Suspense>}
    </div>
  );
}
