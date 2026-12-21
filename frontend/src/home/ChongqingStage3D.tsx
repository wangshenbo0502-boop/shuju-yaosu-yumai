import {useCallback,useEffect,useRef,useState,type RefObject} from 'react';
import {Maximize,Minimize,Minus,Plus,RotateCcw,MapPin,MapPinOff,Pause,Play,Keyboard,X,Tags} from 'lucide-react';
import {City} from './cq53/City';
import {Driver,type State,type UI} from './cq53/Driver';
import {landmarks,type Landmark} from './cq53/landmarks';
import type {LabelMode} from './cq53/labels';
import type {Loading} from './cq53/scene';
import './navigation.css';

type Props={
  selected:Landmark|null;visible:boolean;suspended:boolean;revision:number;
  onChoose:(p:Landmark|null)=>void;onReady:(value:boolean)=>void;
  onView:(s:State)=>void;stage:RefObject<HTMLElement|null>;
};
const initial:Loading={phase:'读取原模型',read:0,total:0,percent:0};
const shortcuts=[
  ['W A S D','前后左右移动'],['Q / E','下降 / 上升'],['Shift','加速移动'],
  ['单击地标或建筑','飞近景点'],['左键拖动','绕目标旋转'],['右键拖动','原地转头'],['中键拖动','平移画面'],
  ['Shift + 滚轮','缩放到指针处'],['全屏滚轮','缩放到指针处'],['双击空白 / Home','返回全景'],
  ['F','对焦到指针处'],['Tab','切换地标名称'],['空格','切换环绕'],
  ['C','渝中街景'],['J','轮换跟随三艘江轮'],['M','暂停或继续江面动画'],
  ['B','白模与日光材质'],['P','透视与正交投影'],['R','显示或隐藏帧率'],['H','打开或收起帮助'],
];
export function ChongqingStage3D({selected,visible,suspended,revision,onChoose,onReady,onView,stage}:Props){
  const [ready,setReady]=useState(false);
  const [loading,setLoading]=useState(initial);
  const [error,setError]=useState('');
  const [attempt,retry]=useState(0);
  const [mode,setMode]=useState<LabelMode>('smart');
  const [playing,setPlaying]=useState(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [full,setFull]=useState(false);
  const [help,setHelp]=useState(false);
  const [showFPS,setFPS]=useState(false);
  const [notice,setNotice]=useState('');
  const timer=useRef<number>(0);
  const ctl=useRef<Driver|null>(null);
  const host=useRef<HTMLDivElement>(null);
  const targets=useRef(new Map<number,HTMLButtonElement>());
  const announce=useCallback((s:string)=>{
    setNotice(s);clearTimeout(timer.current);
    timer.current=window.setTimeout(()=>setNotice(''),1700);
  },[]);
  const ui: UI={active:visible,suspended,mode,playing,help,showFPS,selected:selected?.id??0,
    choose:onChoose,phase:value=>{
      if((value==='arrived'||value==='street'||value==='boat')&&mode==='names')setMode('smart');
      onView(value);
    },setPlaying,setMode,setHelp,setFPS,announce};
  const current=useRef(ui);current.current=ui;
  useEffect(()=>{
    if(!visible||suspended){setHelp(false);return;}
  },[visible,suspended]);
  useEffect(()=>{
    if(visible&&ready){
      setHelp(false);setNotice('');
      ctl.current?.visit(selected);
    }
  },[selected,revision,visible,ready]);
  useEffect(()=>{
    const fullChange=()=>setFull(document.fullscreenElement===stage.current);
    document.addEventListener('fullscreenchange',fullChange);
    return ()=>document.removeEventListener('fullscreenchange',fullChange);
  },[stage]);

  useEffect(()=>{
    const holder=host.current!;
    const abort=new AbortController(),signal=abort.signal;
    const canvas=document.createElement('canvas');
    canvas.setAttribute('aria-label','重庆三维沙盘，点击景点飞近，WASD 移动，H 查看操作');
    canvas.tabIndex=0;
    holder.prepend(canvas);
    let city:City|undefined;
    function fail(e:unknown){
      if(signal.aborted)return;
      ctl.current?.dispose();ctl.current=null;
      setError(e instanceof Error?e.message:'三维资源读取失败');
      setReady(false);onReady(false);abort.abort();city?.destroy();
    }
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();fail(Error('显卡上下文已中断，请重新载入原模型。'));},{signal});
    async function launch(){
      if(signal.aborted)return;
      try{
        setLoading(initial);setError('');setReady(false);onReady(false);
        city=new City(canvas);
        const m=await city.load(signal,setLoading);
        signal.throwIfAborted();
        const driver=ctl.current=new Driver(city,canvas,stage.current!,targets.current,()=>current.current);
        await driver.start(signal);signal.throwIfAborted();
        canvas.dataset.triangles=String(m.triangles+m.treeTriangles);
        canvas.dataset.trees=String(m.treeCount);canvas.dataset.textures=String(m.textures.length);
        setLoading(s=>({...s,phase:'山城已就绪',percent:100}));
        setReady(true);onReady(true);
      }catch(e){fail(e);}
    }
    queueMicrotask(launch);
    return ()=>{
      abort.abort();clearTimeout(timer.current);ctl.current?.dispose();ctl.current=null;
      city?.destroy();canvas.remove();
    };
  },[attempt,stage,onReady]);
  const labelMode=mode==='smart'?'展开地标名称':mode==='names'?'隐藏地标':'显示地标';
  return <>
    <div className={'cq-scene'+(ready?' cq-scene--ready':'')} ref={host}>
      <div className="cq-places" data-mode={mode} hidden={!ready||mode==='off'}>
        {landmarks.map(p=><button type="button" key={p.id} ref={node=>{
          if(node)targets.current.set(p.id,node);else targets.current.delete(p.id);
        }} className="cq-pin" onClick={()=>onChoose(p)}
          aria-label={'近看'+p.name}>
          <i/><span>{p.name}</span></button>)}
      </div>
    </div>
    {!ready&&<div className="cq-loading">
      <div className="cq-load-scene">
        <div className="cq-load-ink">遇见重庆</div>
        {error?<div role="alert"><p>{error}</p><button className="cq-retry" type="button" onClick={()=>retry(n=>n+1)}>重新加载原模型</button></div>:
          <><div className="cq-progress" role="progressbar" aria-label="加载重庆三维原模型" aria-valuemin={0} aria-valuemax={100} aria-valuenow={loading.percent}><div style={{width:loading.percent+'%'}}/></div>
          <div className="cq-load-copy"><span>{loading.phase}</span><span>{loading.percent}%</span></div></>}
      </div>
    </div>}
    {ready&&<div className="cq-tools">
      <button type="button" title="放大模型" aria-label="放大模型" onClick={()=>ctl.current?.zoom(.72)}><Plus/></button>
      <button type="button" title="缩小模型" aria-label="缩小模型" onClick={()=>ctl.current?.zoom(1.39)}><Minus/></button>
      <button type="button" title="全景复位" aria-label="全景复位" onClick={()=>onChoose(null)}><RotateCcw/></button>
      <button type="button" title={labelMode} aria-label={labelMode} onClick={()=>{
        setMode(mode==='smart'?'names':mode==='names'?'off':'smart');
      }}>{mode==='smart'?<Tags/>:mode==='names'?<MapPinOff/>:<MapPin/>}</button>
      <button type="button" title={playing?'暂停江面动画':'继续江面动画'} aria-label={playing?'暂停江面动画':'继续江面动画'} onClick={()=>setPlaying(v=>!v)}>{playing?<Pause/>:<Play/>}</button>
      <button type="button" title="操作说明（H）" aria-label="操作说明" onClick={()=>setHelp(!help)}><Keyboard/></button>
      {document.fullscreenEnabled&&<button type="button" title={full?'退出全屏':'全屏看山城'} aria-label={full?'退出全屏':'全屏看山城'} onClick={()=>{
        void (full?document.exitFullscreen():stage.current?.requestFullscreen())?.catch(()=>{});
      }}>{full?<Minimize/>:<Maximize/>}</button>}
    </div>}
    {notice&&<div className="cq-announcement" role="status">{notice}</div>}
    {showFPS&&<span data-fps="" className="cq-fps"/>}
    {ready&&help&&<div className="cq-help-scrim" onClick={()=>setHelp(false)}>
      <section className="cq-help" role="dialog" aria-label="模型操作说明" aria-modal="true" onClick={e=>e.stopPropagation()}>
        <button type="button" aria-label="收起说明" className="cq-close" autoFocus onClick={()=>setHelp(false)}><X/></button>
        <h2>探索山城</h2>
        <p>点选建筑或金色地标即可飞近，途中随时可用键盘或鼠标接管。</p>
        <dl>{shortcuts.map(([key,action])=><div key={key}><dt>{key}</dt><dd>{action}</dd></div>)}</dl>
        <p>先点击模型再用 Tab 或空格。普通滚轮向下展卷。</p>
      </section>
    </div>}
  </>;
}

