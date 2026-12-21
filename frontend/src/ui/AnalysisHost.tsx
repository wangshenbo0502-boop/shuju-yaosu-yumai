import {Component,Suspense,lazy,type ReactNode} from 'react';
import type {AnalysisProps} from './types';

const AnalysisView=lazy(()=>import('../analysis/index'));

class ModuleBoundary extends Component<{children:ReactNode},{failed:boolean}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){
    if(this.state.failed)return <div className="ym-page" role="alert">
      <h2 className="ym-section-title">分析界面加载失败</h2>
      <p>请确认本地服务仍在运行，刷新后重试。</p>
      <button type="button" className="ym-button" onClick={()=>location.reload()}>重新载入</button>
    </div>;
    return this.props.children;
  }
}
export function AnalysisHost(props:AnalysisProps){
  return <ModuleBoundary key={props.page}>
    <Suspense fallback={<div className="ym-wait" role="status">展开山城图卷</div>}>
      <AnalysisView {...props}/>
    </Suspense>
  </ModuleBoundary>;
}
