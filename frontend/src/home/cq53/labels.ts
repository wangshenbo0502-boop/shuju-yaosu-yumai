import {Vector3} from 'three';
import type {ScreenCamera} from './CameraRig';
import {landmarks} from './landmarks';

export type LabelMode='smart'|'names'|'off';
type Rect={x:number;y:number;w:number;h:number};
const order=[1,6,7,8,20,9,15,2,19,21,4,5,17,22,18,3,11,16,10,12,14,13,23,24];
const priority=order.map(id=>landmarks[id-1]);
// In the opening view these leader directions separate the dense city centre.
// They are offsets from projected 3D points, never fixed screen hit boxes.
// After a drag, zoom or flight the automatic collision layout takes over.
const wideLeaders:Record<number,[number,number]>={
  1:[17,96],2:[-22,54],3:[-40,-112],4:[63,116],5:[79,-58],6:[-57,58],
  7:[-108,-37],8:[56,-61],9:[18,-95],10:[-2,-78],11:[-88,55],12:[89,-112],
  13:[68,108],14:[68,58],15:[47,-63],16:[-13,54],17:[-118,-6],18:[8,-33],
  19:[-20,-34],20:[-44,-39],21:[78,-81],22:[-104,-16],23:[-61,-72],24:[44,56],
};
const scratch=new Vector3();
function overlaps(a:Rect,b:Rect,pad:number){
  return a.x+a.w+pad>b.x&&a.x<b.x+b.w+pad&&a.y+a.h+pad>b.y&&a.y<b.y+b.h+pad;
}
type Pins=Map<number,HTMLButtonElement>;

/** The marker and the hit area stay at their actual 3D anchors as the camera moves. */
export class Labels{
  private points:{id:number;x:number;y:number}[]=[];
  constructor(private nodes:Pins){}
  nearest(x:number,y:number,radius:number){
    let best=radius,id=0;
    for(const p of this.points){
      const d=Math.hypot(x-p.x,y-p.y);
      if(d<best){best=d;id=p.id;}
    }
    return id;
  }
  position(cam:ScreenCamera,w:number,h:number,mode:LabelMode,selected:number,manual:boolean,full:boolean){
    const mobile=w<740;
    const margin=mobile?8:14, top=full?15:mobile?110:Math.max(82,h*.084);
    const bottom=selected?(w<=900?h-140:h-75):manual?h-75:h*.8;
    const reserve:Rect[]=w<=680?[]:[{x:w*.975-52,y:h*.22,w:84,h:h*.51}];
    if(selected&&w>900)reserve.push({x:w*.675,y:h*.21,w:w*.265,h:h*.64});
    if(mobile)reserve.push({x:w*.5-150,y:h*.77-62,w:300,h:72});
    this.points=[];
    const compact=w>=900&&w<1280&&mode==='names';
    const font=w<=680?15:compact?Math.max(15,w*.0132):Math.max(17,Math.min(26,w*.0122));
    const boxes:Rect[]=[];
    const anchors:Rect[]=[];
    const res: {id:number;x:number;y:number;width:number;height:number}[]=[];
    for(const place of priority){
      const node=this.nodes.get(place.id);
      if(!node)continue;
      const pt=scratch.copy(place.center).project(cam);
      const x=(pt.x+1)*w/2,y=(1-pt.y)*h/2;
      const possible=pt.z<1&&pt.z>-1&&x>margin&&x<w-margin&&y>top&&y<bottom;
      node.hidden=!possible||mode==='off'||(!!selected&&mode!=='names');
      if(!possible)continue;
      this.points.push({id:place.id,x,y});
      if(node.hidden)continue;
      if(reserve.some(b=>overlaps({x:x-5,y:y-5,w:10,h:10},b,2))){
        node.hidden=true;continue;
      }
      // Keep every dot in the opening view. Only merge crowded anchors while exploring.
      if((manual||mode==='names')&&anchors.some(a=>Math.hypot(a.x+5-x,a.y+5-y)<(mobile?19:11))){
        node.hidden=true;continue;
      }
      anchors.push({x:x-5,y:y-5,w:10,h:10});
      res.push({id:place.id,x,y,width:(place.name.length+(compact?1:1.65))*font+3,height:font*(compact?1.82:2.09)+3});
    }
    for(const {id,x,y,width,height} of res){
      const node=this.nodes.get(id)!;
      node.style.transform='translate3d('+x.toFixed(2)+'px,'+y.toFixed(2)+'px,0)';
      let dx=0,dy=-Math.min(64,Math.max(25,h*.037))-height/2;
      let open=false;
      if(mode==='names'){
        const offsets=[[0,dy],[0,-dy],[width*.64,dy*.64],[-width*.64,dy*.64],[width*.63,-dy*.64],[-width*.63,-dy*.64]];
        if(!manual&&w>=900&&wideLeaders[id]){
          const scale=Math.min(w,h*1.89)/1312;
          const [lx,ly]=wideLeaders[id];
          offsets.unshift([lx*scale,ly*scale]);
        }
        for(let r=2;r<=6;r++)for(const sign of [-1,1]){
          for(const lateral of [0,-.96,.96,-1.68,1.68,-2.45,2.45])offsets.push([width*lateral,r*height*sign]);
        }
        for(const [sx,sy] of offsets){
          const rect={x:x+sx-width/2,y:y+sy-height/2,w:width,h:height};
          if(rect.x<margin||rect.x+width>w-margin||rect.y<top||rect.y+height>bottom)continue;
          if(reserve.some(p=>overlaps(rect,p,3))||boxes.some(p=>overlaps(rect,p,compact?3:6)))continue;
          if(anchors.some(p=>overlaps(rect,p,compact?1:3)))continue;
          boxes.push(rect);dx=sx;dy=sy;open=true;break;
        }
      }
      if(!open){
        dx=Math.max(margin+width/2-x,Math.min(0,w-margin-width/2-x));
        if(y+dy-height/2<top)dy=-dy;
      }
      node.setAttribute('data-label',open?'true':'false');
      node.style.setProperty('--dx',dx.toFixed(1)+'px');
      node.style.setProperty('--dy',dy.toFixed(1)+'px');
      node.style.setProperty('--line',Math.hypot(dx,dy).toFixed(1)+'px');
      node.style.setProperty('--rot',Math.atan2(dy,dx).toFixed(3)+'rad');
    }
  }
}
