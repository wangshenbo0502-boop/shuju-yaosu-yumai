import {CameraRig} from './CameraRig';
import type {City} from './City';
import {classifyHit,locations,type Landmark} from './landmarks';
import {Labels,type LabelMode} from './labels';

export type State='wide'|'flight'|'free'|'arrived'|'street'|'boat';
export type UI={
  active:boolean; suspended:boolean; help:boolean; mode:LabelMode; playing:boolean;
  showFPS:boolean; selected:number;
  choose:(p:Landmark|null)=>void; phase:(s:State)=>void;
  setPlaying:(v:boolean)=>void;setMode:(m:LabelMode)=>void;
  setHelp:(v:boolean)=>void;setFPS:(v:boolean)=>void;
  announce:(s:string)=>void;
};
const motionKeys=new Set(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE']);
const limit=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(v,hi));
type Finger={x:number;y:number;startX:number;startY:number;button:number;drag:boolean};
type Point={x:number;y:number};
export class Driver{
  private cam:CameraRig;
  private tags:Labels;
  private observer:ResizeObserver;
  private watch:IntersectionObserver;
  private frame=0;
  private state:State='wide';
  private arrival:State='wide';
  private dirty=true;
  private onScreen=true;
  private last=0;
  private time=0;
  private lastDraw=0;
  private interacted=performance.now();
  private frames=0;
  private mark=0;
  private visibleWidth=0;
  private visibleHeight=0;
  private point:Point|null=null;
  private fingers=new Map<number,Finger>();
  private lastMiss:Point&{stamp:number}|null=null;
  private lastHitAt=-Infinity;
  private labelStamp='';
  private readonly abort=new AbortController();
  constructor(private city:City,private canvas:HTMLCanvasElement,
    private main:HTMLElement, nodes:Map<number,HTMLButtonElement>,private get:()=>UI){
    this.cam=new CameraRig(city);this.tags=new Labels(nodes);
    this.observer=new ResizeObserver(()=>this.resize());
    this.observer.observe(canvas.parentElement!);
    this.watch=new IntersectionObserver(entries=>{
      this.onScreen=entries[0].isIntersecting;
      if(!this.onScreen)this.resetInput();
      this.dirty=true;
    });
    this.watch.observe(canvas);
    this.resize();this.bind();
  }
  private get full(){return document.fullscreenElement===this.main;}
  private get allowed(){
    const ui=this.get();
    return ui.active&&!ui.suspended&&!document.hidden&&this.onScreen&&(this.full||window.scrollY<this.visibleHeight*.62);
  }
  private wake(){this.interacted=performance.now();}
  private setState(value:State){
    if(this.state===value)return;
    this.state=value;
    this.main.dataset.view=value;
    this.get().phase(value);
    this.labelStamp='';
  }
  private resetInput(){
    this.cam.release();this.fingers.clear();this.point=null;
  }
  resize(){
    const holder=this.canvas.parentElement;
    if(!holder)return;
    const w=this.visibleWidth=holder.clientWidth,h=this.visibleHeight=holder.clientHeight;
    if(!w||!h)return;
    const ratio=Math.min(Math.max(window.devicePixelRatio,1.15),2,Math.sqrt(5900000/(w*h)));
    const W=Math.round(w*ratio),H=Math.round(h*ratio);
    if(this.canvas.width!==W||this.canvas.height!==H){this.canvas.width=W;this.canvas.height=H;}
    this.cam.resize(w,h);this.dirty=true;
  }
  private refreshLabels(){
    const ui=this.get(),w=this.visibleWidth,h=this.visibleHeight;
    const drop=ui.help||this.state==='flight'||(ui.mode!=='names'&&(this.state==='street'||this.state==='boat'));
    const mode=drop?'off':ui.mode;
    this.tags.position(this.cam.camera,w,h,mode,
      this.state==='arrived'?ui.selected:0,this.state!=='wide',this.full);
    this.labelStamp=[ui.mode,ui.selected,ui.help,this.full].join('-');
  }
  private stream=(now:number)=>{
    this.frame=requestAnimationFrame(this.stream);
    const ui=this.get(),dt=Math.max(0,Math.min(.25,(now-this.last)/1000));this.last=now;
    if(!this.onScreen||document.hidden||!ui.active||ui.suspended||ui.help||!this.visibleWidth){
      if(this.fingers.size||this.cam.keys.size)this.resetInput();
      this.frames=0;this.mark=now;this.dirty=true;return;
    }
    if(ui.playing)this.time+=dt;
    const moved=this.cam.step(dt,this.time);
    if(!this.cam.inFlight&&this.state==='flight')this.setState(this.arrival);
    if(moved||this.labelStamp!==[ui.mode,ui.selected,ui.help,this.full].join('-'))this.refreshLabels();
    // Stop spending full GPU power on a page left open overnight. Camera, keyboard
    // or pointer input restores the native rate on the very next frame.
    const idle=now-this.interacted>90000&&!this.cam.busy;
    if(!this.dirty&&!moved&&(!ui.playing||now-this.lastDraw<(idle?330:15.4)))return;
    this.city.draw(this.cam.camera,this.cam.distance,this.time);
    this.lastDraw=now;this.dirty=false;this.frames++;
    if(now-this.mark>=650){
      this.main.dataset.stageFps=String(Math.round(this.frames*1000/(now-this.mark)));
      this.mark=now;this.frames=0;
      const fps=this.main.querySelector('[data-fps]');
      if(fps)fps.textContent=this.main.dataset.stageFps+' FPS';
    }
    if(moved||!this.main.dataset.pose){
      const v=this.cam.center;
      this.main.dataset.pose=[v.x,v.y,v.z,this.cam.span,this.cam.angle,this.cam.tilt].map(n=>n.toFixed(4)).join(',');
    }
  };
  async start(signal:AbortSignal){
    this.cam.step(0,0);
    this.main.dataset.view='wide';
    this.main.dataset.landmarks=String(locations.length-1);
    if(this.visibleWidth){
      this.city.draw(this.cam.camera,this.cam.distance,0);
      await this.city.finish(signal);
      signal.throwIfAborted();
    }
    this.mark=this.last=performance.now();
    this.frame=requestAnimationFrame(this.stream);
  }
  private flyTo(end:State){
    this.arrival=end;
    this.setState(this.cam.inFlight?'flight':end);
    this.wake();this.dirty=true;this.labelStamp='';
  }
  visit(place:Landmark|null){
    this.cam.fly(place??locations[0]);
    this.main.dataset.place=place?.name??'重庆全景';
    this.flyTo(place?'arrived':'wide');
  }
  zoom(factor:number,u=.5,v=.5){
    this.cam.zoom(factor,u,v);this.free();
  }
  private free(){
    this.setState('free');this.wake();
  }
  private local(e:MouseEvent){
    const r=this.canvas.getBoundingClientRect();
    return {x:e.clientX-r.left,y:e.clientY-r.top};
  }
  private probe(p:Point){
    return this.city.pick(p.x/this.visibleWidth,p.y/this.visibleHeight);
  }
  private selectAt(p:Point){
    const now=performance.now();
    if(now-this.lastHitAt<260)return;
    const dot=this.tags.nearest(p.x,p.y,this.cam.span>6?13:8);
    const hit=dot?null:this.probe(p);
    const site=dot?locations[dot]:(hit?classifyHit(hit.point,hit.name):null);
    if(site){
      this.lastMiss=null;this.lastHitAt=now;
      this.get().choose(site);
    }else{
      const prev=this.lastMiss;
      if(prev&&now-prev.stamp<480&&Math.hypot(prev.x-p.x,prev.y-p.y)<12){
        this.lastMiss=null;this.get().choose(null);
      }else this.lastMiss={...p,stamp:now};
    }
  }
  private gap(){
    const [p,q]=this.fingers.values();
    return q?Math.hypot(p.x-q.x,p.y-q.y):0;
  }
  private bind(){
    const node=this.canvas,signal=this.abort.signal;
    const signalOnly={signal};
    // Redraw exactly one frame for a user-requested page capture. The normal
    // WebGL loop retains its original framebuffer policy and model resolution.
    node.addEventListener('yumai:snapshot',()=>{
      if(this.get().active&&this.visibleWidth&&this.onScreen)
        this.city.draw(this.cam.camera,this.cam.distance,this.time);
    },signalOnly);
    node.addEventListener('pointerdown',e=>{
      if(!this.allowed||this.get().help)return;
      if(e.button===1)e.preventDefault();
      node.focus({preventScroll:true});
      node.setPointerCapture(e.pointerId);
      this.wake();
      const {x,y}=this.local(e);
      this.fingers.set(e.pointerId,{x,y,startX:x,startY:y,button:e.button,drag:false});
      if(this.fingers.size>1)for(const p of this.fingers.values())p.drag=true;
      if(e.button!==0){this.cam.stop();this.free();}
    },signalOnly);
    node.addEventListener('pointermove',e=>{
      this.wake();
      const pt=this.point=this.local(e), {x,y}=pt;
      const prev=this.fingers.get(e.pointerId);
      if(!prev){
        const closest=this.tags.nearest(x,y,25);
        node.style.cursor=closest?'pointer':'grab';
        return;
      }
      if(!prev.drag&&Math.hypot(x-prev.startX,y-prev.startY)<4)return;
      const oldGap=this.gap();
      const dx=x-prev.x,dy=y-prev.y;
      prev.x=x;prev.y=y;prev.drag=true;
      if(this.fingers.size>1){
        const [p,q]=this.fingers.values();
        this.zoom(oldGap/Math.max(1,this.gap()),(p.x+q.x)/2/this.visibleWidth,(p.y+q.y)/2/this.visibleHeight);
      }else{
        this.cam.drag(prev.button,dx,dy);this.free();
      }
    },signalOnly);
    node.addEventListener('pointerup',e=>{
      const prev=this.fingers.get(e.pointerId);this.fingers.delete(e.pointerId);
      if(!prev||prev.drag||prev.button!==0||!this.allowed)return;
      const pt=this.local(e);
      if(Math.hypot(prev.startX-pt.x,prev.startY-pt.y)<6)this.selectAt(pt);
    },signalOnly);
    for(const event of ['pointercancel','lostpointercapture'] as const){
      node.addEventListener(event,e=>this.fingers.delete(e.pointerId),signalOnly);
    }
    node.addEventListener('pointerleave',()=>this.point=null,signalOnly);
    for(const event of ['contextmenu','auxclick'] as const)node.addEventListener(event,e=>e.preventDefault(),signalOnly);
    this.main.addEventListener('wheel',e=>{
      if(!this.allowed||this.get().help||(!e.shiftKey&&!this.full)||e.ctrlKey||e.metaKey)return;
      e.preventDefault();
      const pt=this.local(e);
      const delta=(e.deltaY||e.deltaX)*(e.deltaMode===1?32:1);
      this.zoom(Math.exp(limit(delta*.0016,-.37,.37)),pt.x/this.visibleWidth,pt.y/this.visibleHeight);
    },{passive:false,signal});
    window.addEventListener('keydown',e=>{
      const ui=this.get();
      if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||!this.allowed||
        (e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable="true"],[role=dialog]:not(.cq-help)'))return;
      const key=e.code;
      if(key==='KeyH'||(ui.help&&key==='Escape')){
        e.preventDefault();
        if(!e.repeat)ui.setHelp(!ui.help);
        this.resetInput();return;
      }
      if(ui.help)return;
      if(key==='ShiftLeft'||key==='ShiftRight'){this.cam.fast=true;return;}
      if(motionKeys.has(key)){
        e.preventDefault();
        this.cam.move(key,e.shiftKey);this.free();
        return;
      }
      if(e.repeat)return;
      const canvasFocused=document.activeElement===node||this.full;
      if(key==='Tab'&&!e.shiftKey&&canvasFocused){
        ui.setMode(ui.mode==='names'?'off':'names');e.preventDefault();return;
      }
      if(key==='Space'&&((e.target as HTMLElement)?.closest?.('button,a')||!canvasFocused))return;
      if(key==='Home')ui.choose(null);
      else if(key==='Equal'||key==='NumpadAdd')this.zoom(.76);
      else if(key==='Minus'||key==='NumpadSubtract')this.zoom(1.32);
      else if((key==='ArrowLeft'||key==='ArrowRight')&&canvasFocused){
        this.cam.drag(0,key==='ArrowLeft'?-21:21,0);this.free();
      }else if(key==='KeyM')ui.setPlaying(!ui.playing);
      else if(key==='KeyB'){
        ui.announce(this.city.toggleMaterial()?'白模':'日光材质');this.dirty=true;
      }else if(key==='KeyP'){
        this.cam.switchLens();this.free();ui.announce(this.cam.orthogonal?'正交投影':'透视投影');
      }else if(key==='KeyR'){
        ui.setFPS(!ui.showFPS);
      }else if(key==='KeyF'){
        const hit=this.probe(this.point??{x:this.visibleWidth/2,y:this.visibleHeight/2});
        if(hit){this.cam.focus(hit.point);this.flyTo('free');}
        else ui.announce('请将鼠标移到模型上');
      }else if(key==='KeyC'){
        this.cam.street();this.flyTo('street');ui.announce('渝中街景');
      }else if(key==='KeyJ'){
        this.cam.boat(this.time);this.flyTo('boat');ui.announce('跟随江轮 '+(this.cam.following+1));
      }else if(key==='Space'){
        this.cam.turn();this.free();ui.announce(this.cam.spinning?'环绕已开启':'环绕已暂停');
      }else return;
      e.preventDefault();this.wake();
    },signalOnly);
    window.addEventListener('keyup',e=>{
      this.cam.keys.delete(e.code);
      if(e.code==='ShiftLeft'||e.code==='ShiftRight')this.cam.fast=e.shiftKey;
    },signalOnly);
    window.addEventListener('blur',()=>this.resetInput(),signalOnly);
    document.addEventListener('visibilitychange',()=>this.resetInput(),signalOnly);
    window.addEventListener('scroll',()=>{if(!this.allowed)this.resetInput();},{passive:true,signal});
    document.addEventListener('fullscreenchange',()=>{this.resetInput();this.resize();this.wake();},signalOnly);
  }
  dispose(){
    this.abort.abort();this.observer.disconnect();this.watch.disconnect();cancelAnimationFrame(this.frame);
  }
}
