import {MathUtils,OrthographicCamera,PerspectiveCamera,Vector3} from 'three';
import {fromSurvey,locations,type Landmark} from './landmarks';
import type {City} from './City';

type Pose={target:Vector3;bearing:number;elevation:number;span:number;offset:number;lens:number};
type Journey={source:Pose;goal:Pose;angle:number;duration:number;elapsed:number};
const {clamp,lerp}=MathUtils;
const rad=Math.PI/180;
const smooth=(t:number)=>t*t*t*(10-15*t+6*t*t);
const signed=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
const up=new Vector3(0,0,1);
const panorama=():Pose=>({
  target:new Vector3(-.45,-1.62,.485),bearing:0,elevation:24*rad,span:34.8,offset:0,lens:0,
});
const copyPose=(p:Pose)=>({...p,target:p.target.clone()});
export type ScreenCamera=PerspectiveCamera|OrthographicCamera;
export type Framing='place'|'street'|'boat'|'focus';

/** Camera in the original Z-up coordinate frame. No automatic tour or startup motion. */
export class CameraRig {
  private perspective=new PerspectiveCamera();
  private orthographic=new OrthographicCamera();
  private useOrtho=false;
  private pose=panorama();
  private travel:Journey|null=null;
  private width=1;
  private height=1;
  private sceneWidth=34.8;
  private framing:Framing='place';
  private boatIndex=-1;
  private orbit=false;
  private station=locations[0];
  private manual=false;
  private changed=true;
  readonly keys=new Set<string>();
  private tapped=new Set<string>();
  fast=false;
  distance=0;
  constructor(private city:City){
    this.perspective.up.copy(up);
    this.orthographic.up.copy(up);
  }
  get camera():ScreenCamera{return this.useOrtho?this.orthographic:this.perspective;}
  get inFlight(){return !!this.travel;}
  get span(){return this.pose.span;}
  get center(){return this.pose.target;}
  get angle(){return this.pose.bearing;}
  get tilt(){return this.pose.elevation;}
  get orthogonal(){return this.useOrtho;}
  get following(){return this.boatIndex;}
  get spinning(){return this.orbit;}
  get busy(){return this.inFlight||this.keys.size>0||this.orbit||this.boatIndex>=0;}
  private get aspect(){return this.width/this.height;}
  private get limit(){return Math.min(27.2*.355,Math.sqrt(27.2*15.02*this.aspect/9));}
  private destination(place:Landmark){
    if(!place.id)return panorama();
    const z=Math.min(this.limit,Math.max(place.width,place.minHeight*this.aspect));
    return {
      target:place.center.clone(),bearing:place.bearing*rad,elevation:place.elevation*rad,
      span:z,offset:place.siteId?1:.63,lens:0,
    };
  }
  private streetView():Pose{
    return {
      target:fromSurvey(1045,672,60.7),bearing:16*rad,elevation:29.5*rad,
      span:Math.min(this.limit,Math.max(2.03,1.22*this.aspect)),offset:0,lens:178,
    };
  }
  private hull(time:number){
    return this.city.boat(this.boatIndex,time).addScaledVector(up,.024);
  }
  resize(w:number,h:number){
    if(!w||!h)return;
    this.width=w;this.height=h;
    if(!this.manual){
      const end=this.travel?.goal??this.pose;
      if(this.framing==='place')end.span=this.destination(this.station).span;
      if(this.framing==='street')end.span=this.streetView().span;
    }
    this.changed=true;
  }

  private start(end:Pose,kind:Framing,instant=false){
    this.framing=kind;
    this.manual=kind==='focus';
    this.orbit=false;this.release();
    if(kind!=='boat')this.boatIndex=-1;
    if(kind!=='focus')this.useOrtho=false;
    const src=copyPose(this.pose);
    const angle=signed(end.bearing-src.bearing);
    const dist=end.target.distanceTo(src.target);
    const dw=Math.abs(Math.log(end.span/src.span));
    const duration=clamp(.73+.028*dist+Math.abs(angle)*.14+dw*.13,.82,1.8);
    const rest=dist+Math.abs(angle)+Math.abs(end.elevation-src.elevation)+dw+Math.abs(src.offset-end.offset)<.00001;
    if(instant||rest||matchMedia('(prefers-reduced-motion: reduce)').matches){
      this.pose=end;this.travel=null;
    }else{
      this.travel={source:src,goal:end,angle,duration,elapsed:0};
    }
    this.changed=true;
  }
  fly(place:Landmark,instant=false){
    this.station=place;
    this.start(this.destination(place),'place',instant);
  }
  street(){this.start(this.streetView(),'street');}
  boat(time:number){
    this.boatIndex=(this.boatIndex+1)%3;
    this.start({target:this.hull(time),bearing:-13*rad,elevation:31*rad,
      span:Math.min(this.limit,Math.max(1.06,.537*this.aspect)),offset:0,lens:21},'boat');
  }
  focus(point:Vector3){
    this.start({...copyPose(this.pose),target:point,offset:0,span:Math.max(.45,this.pose.span*.58)},'focus');
  }
  stop(){
    this.travel=null;this.orbit=false;this.boatIndex=-1;this.manual=true;
    this.changed=true;
  }
  turn(){
    const active=this.orbit;this.stop();this.orbit=!active;
  }
  switchLens(){this.stop();this.useOrtho=!this.useOrtho;}
  release(){this.keys.clear();this.tapped.clear();this.fast=false;}
  move(key:string,boost:boolean){
    this.stop();
    this.fast=boost;
    if(!this.keys.has(key))this.tapped.add(key);
    this.keys.add(key);
  }
  private direction(){
    const {bearing:a,elevation:e}=this.pose;
    return new Vector3(Math.sin(a)*Math.cos(e),-Math.cos(a)*Math.cos(e),Math.sin(e));
  }
  drag(mode:number,dx:number,dy:number){
    this.stop();
    const p=this.pose,scale=this.sceneWidth/this.width;
    if(mode===1){
      p.target.add(new Vector3(-dx*scale,dy*scale,0).applyQuaternion(this.camera.quaternion));
    }else if(mode===2){
      const eye=this.direction();
      p.bearing+=dx*.0026;
      p.elevation=clamp(p.elevation+dy*.0026,-89*rad,89*rad);
      p.target.addScaledVector(eye.sub(this.direction()),this.distance);
    }else{
      p.bearing-=dx*.0055;
      p.elevation=clamp(p.elevation+dy*.0055,-89*rad,89*rad);
    }
  }
  zoom(factor:number,u=.5,v=.5){
    this.stop();
    const p=this.pose;
    const next=clamp(p.span*factor,.23,48);
    const frac=1-next/p.span;
    const shift=this.viewOffset();
    p.target.add(new Vector3((u-.5+shift.x)*this.sceneWidth,(.5-v-shift.y)*this.sceneWidth/this.aspect,0)
      .applyQuaternion(this.camera.quaternion).multiplyScalar(frac));
    p.span=next;
  }
  private viewOffset(){
    return this.width>900?{x:.114*this.pose.offset,y:0}:{x:0,y:.083*this.pose.offset};
  }

  // Match the source operator: shortest bearing, quintic acceleration, a small
  // rise over distant relief, and logarithmic framing between near and far.
  private advanceFlight(dt:number,time:number){
    const f=this.travel!;
    if(this.boatIndex>=0)f.goal.target.copy(this.hull(time));
    f.elapsed+=dt;
    const t=clamp(f.elapsed/f.duration,0,1);
    const u=smooth(t),h=4*u*(1-u),a=f.source,b=f.goal,p=this.pose;
    const distance=a.target.distanceTo(b.target);
    p.target.lerpVectors(a.target,b.target,u);
    p.target.z+=h*Math.min(.96,distance*.048);
    p.bearing=a.bearing+f.angle*u;
    p.elevation=lerp(a.elevation,b.elevation,u)+h*Math.min(.18,distance*.01);
    p.span=Math.exp(lerp(Math.log(a.span),Math.log(b.span),u))+
      h*Math.max(0,distance*.52-Math.min(a.span,b.span))*.58;
    p.lens=lerp(a.lens,b.lens,u);
    p.offset=lerp(a.offset,b.offset,u);
    if(t>=1){this.travel=null;this.pose=b;}
    this.changed=true;
  }

  step(dt:number,time:number){
    dt=clamp(dt,0,.09);
    if(this.travel)this.advanceFlight(dt,time);
    else if(this.boatIndex>=0){
      this.pose.target.copy(this.hull(time));this.changed=true;
    }
    const p=this.pose;
    if(this.orbit){p.bearing+=dt*.2199115;this.changed=true;}
    if(this.keys.size||this.tapped.size){
      // A very quick press can begin and end between two rendered frames.
      const d=(key:string)=>Number(this.keys.has(key)||this.tapped.has(key));
      const forward=d('KeyW')-d('KeyS'),side=d('KeyD')-d('KeyA'),lift=d('KeyE')-d('KeyQ');
      const c=Math.cos(p.bearing),s=Math.sin(p.bearing);
      const dir=new Vector3(c*side-s*forward,s*side+c*forward,lift);
      const velocity=clamp(Math.min(p.span,this.limit)*.43,.25,12)*(this.fast?2.52:1);
      p.target.addScaledVector(dir.normalize(),(this.tapped.size?Math.max(dt,.016):dt)*velocity);
      this.tapped.clear();
      this.changed=true;
    }
    if(!this.changed)return false;
    this.changed=false;
    this.apply();
    return true;
  }
  private apply(){
    const p=this.pose,aspect=this.aspect;
    p.bearing=signed(p.bearing);
    p.target.x=clamp(p.target.x,-21,21);
    p.target.y=clamp(p.target.y,-20,20);
    p.target.z=clamp(p.target.z,-8,15);
    const wide=smooth(clamp((p.span-10)/18,0,1));
    this.sceneWidth=p.span*lerp(1,Math.max(1,aspect/1.89)*(this.width<720?1.01:1),wide);
    const extra=148*smooth(clamp((p.span-5.42)/Math.max(.5,this.limit-5.42),0,1));
    const localDistance=(64+p.lens+extra)/72*Math.max(1,1/aspect);
    this.distance=this.sceneWidth*lerp(localDistance,1/.66,wide);
    const cam=this.camera;
    cam.near=clamp(this.distance*.006,.004,.6);
    cam.far=this.distance+80;
    if(cam instanceof PerspectiveCamera){
      cam.aspect=aspect;
      cam.fov=2*Math.atan(.5*this.sceneWidth/(this.distance*aspect))/rad;
    }else{
      cam.left=-this.sceneWidth/2;cam.right=-cam.left;
      cam.top=this.sceneWidth/(2*aspect);cam.bottom=-cam.top;
    }
    const {x,y}=this.viewOffset();
    cam.setViewOffset(this.width,this.height,this.width*x,this.height*y,this.width,this.height);
    cam.position.copy(this.direction()).multiplyScalar(this.distance).add(p.target);
    cam.lookAt(p.target);cam.updateMatrixWorld();
  }
}

