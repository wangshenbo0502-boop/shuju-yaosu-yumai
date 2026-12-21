import React, { Component, useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import './analysis.css';
import './folio.css';
import type { AnalysisProps, FullAnalysisDataset } from './types';
import { loadAnalysisDataset } from './dataLoader';
import { InsightsPage } from './pages/InsightsPage';
import { ForecastPage } from './pages/ForecastPage';
import { AllocationPage } from './pages/AllocationPage';
import './landscape.css';

export type { AnalysisProps } from './types';

interface BoundaryState {
  error: Error | null;
}

class AnalysisErrorBoundary extends Component<
  { children: React.ReactNode; onReset: () => void },
  BoundaryState
> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="ym-analysis-root">
          <div className="yma-stage-shell">
            <div className="yma-stage-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                <AlertTriangle size={28} color="#C43A28" />
                <h2 className="yma-fig-heading">专业分析舞台渲染保护</h2>
              </div>
              <p style={{ fontSize: 21, margin: '0 0 18px', color: '#203D56' }}>
                检测到局部组件异常：{this.state.error.message}
              </p>
              <button
                type="button"
                className="yma-action-btn is-primary"
                onClick={() => {
                  this.setState({ error: null });
                  this.props.onReset();
                }}
              >
                <RefreshCw size={20} />
                重新挂载分析模块
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const AnalysisView: React.FC<AnalysisProps> = ({ page, siteId, initialForecast, onNavigate }) => {
  const [dataset, setDataset] = useState<FullAnalysisDataset | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadSeq, setReloadSeq] = useState<number>(0);

  // 120fps damped mountain-river aura spotlight following cursor

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    loadAnalysisDataset(reloadSeq > 0)
      .then((bundle) => {
        if (!cancelled) {
          setDataset(bundle);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : String(err));
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [reloadSeq]);

  return (
    <div className="ym-analysis-root">
      <AnalysisErrorBoundary key={page} onReset={() => setReloadSeq((n) => n + 1)}>
        {loading && !dataset && (
          <div className="ym-wait" role="status">读取文旅数据</div>
        )}

        {loadError && !dataset && (
          <div className="yma-stage-shell">
            <div className="yma-stage-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                <AlertTriangle size={28} color="#C43A28" />
                <h2 className="yma-fig-heading">离线核验数据包读取失败</h2>
              </div>
              <p style={{ fontSize: 21, margin: '0 0 12px' }}>
                未能读取 <code>public/analysis-data/</code> 下的 CQ-v7.0 数据文件：{loadError}
              </p>
              <p style={{ fontSize: 19, color: '#42565E', margin: '0 0 20px' }}>
                请在 <code>frontend</code> 目录运行离线生成脚本：
                <code>..\.venv\Scripts\python.exe scripts/analysis/build_analysis_data.py</code>
              </p>
              <button
                type="button"
                className="yma-action-btn is-primary"
                onClick={() => setReloadSeq((n) => n + 1)}
              >
                <RefreshCw size={20} />
                重试加载离线数据
              </button>
            </div>
          </div>
        )}

        {dataset && page === 'insights' && (
          <InsightsPage
            geo={dataset.geo}
            insights={dataset.insights}
            initialSiteId={siteId}
            onNavigate={onNavigate}
          />
        )}

        {dataset && page === 'forecast' && (
          <ForecastPage
            allocation={dataset.allocation}
            initialForecast={initialForecast}
            insights={dataset.insights}
            forecast={dataset.forecast}
            sensitivity3d={dataset.sensitivity3d}
            devSequences={dataset.devSequences}
            initialSiteId={siteId}
            onNavigate={onNavigate}
          />
        )}

        {dataset && page === 'allocation' && (
          <AllocationPage
            initialForecast={initialForecast}
            geo={dataset.geo}
            insights={dataset.insights}
            allocation={dataset.allocation}
            initialSiteId={siteId}
            onNavigate={onNavigate}
          />
        )}
      </AnalysisErrorBoundary>
    </div>
  );
};

export default AnalysisView;

