import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/yumai.css';
import AnalysisView from './index';
import type { AnalysisPageKey, NavTargetKey } from './types';

const PreviewShell: React.FC = () => {
  const [page, setPage] = useState<AnalysisPageKey>(() => {
    const params = new URLSearchParams(window.location.search);
    const p = params.get('page');
    if (p === 'forecast' || p === 'allocation' || p === 'insights') return p;
    return 'insights';
  });
  const [siteId, setSiteId] = useState<string | undefined>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('site') || 'CQ01';
  });

  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('page', page);
    if (siteId) url.searchParams.set('site', siteId);
    window.history.replaceState({}, '', url.toString());
  }, [page, siteId]);

  const handleNavigate = (next: NavTargetKey, nextSite?: string) => {
    if (nextSite) setSiteId(nextSite);
    if (next === 'home') {
      setPage('insights');
      return;
    }
    setPage(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div style={{ minHeight: '100vh', background: 'var(--ym-bg, #f4f1ea)' }}>
      {/* Standalone 5174 Preview Harness Bar (NOT included in exported AnalysisView) */}
      <div
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 100,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 14,
          padding: '12px 36px',
          background: 'rgba(252, 251, 248, 0.93)',
          backdropFilter: 'blur(16px)',
          borderBottom: '1px solid var(--ym-border, rgba(16,29,34,0.12))',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span
            style={{
              display: 'inline-block',
              width: 12,
              height: 12,
              borderRadius: '50%',
              background: '#c43a28',
              boxShadow: '0 0 0 4px rgba(196,58,40,0.18)',
            }}
          />
          <strong style={{ fontSize: '21px', color: '#101d22', letterSpacing: '-0.01em' }}>
            渝脉 · 专业分析大屏独立预览舱
          </strong>
          {siteId && (
            <span
              style={{
                padding: '5px 14px',
                borderRadius: 999,
                background: 'rgba(14, 98, 92, 0.11)',
                border: '1px solid rgba(14, 98, 92, 0.28)',
                color: '#094a45',
                fontSize: '18px',
                fontWeight: 700,
              }}
            >
              联动焦点：{siteId}
            </span>
          )}
        </div>

        <nav style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }} aria-label="独立预览篇章切换">
          {(
            [
              ['insights', '02 读懂重庆 · 数据洞察'],
              ['forecast', '03 预见重庆 · 需求预测'],
              ['allocation', '04 服务重庆 · 智能配置'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => handleNavigate(key, siteId)}
              style={{
                minHeight: 44,
                padding: '8px 20px',
                borderRadius: 999,
                border:
                  page === key
                    ? '1.5px solid #101d22'
                    : '1.5px solid rgba(16, 29, 34, 0.18)',
                background: page === key ? '#101d22' : '#ffffff',
                color: page === key ? '#fcfbf8' : '#203d56',
                fontSize: '19px',
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'all 180ms ease',
              }}
            >
              {label}
            </button>
          ))}
        </nav>
      </div>

      <AnalysisView page={page} siteId={siteId} onNavigate={handleNavigate} />
    </div>
  );
};

const rootEl = document.getElementById('analysis-preview-root');
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <PreviewShell />
    </React.StrictMode>
  );
}
