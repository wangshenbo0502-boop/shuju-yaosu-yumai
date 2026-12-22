import type {Tone} from './forecastCharts';

type XY=[number,number];
type Vertex={p:XY;base:XY;index:number};
type Face=string|CanvasGradient;

/** Colours encode series. The lightness changes along the folds, never the values. */
const pigment:Record<Tone,{foot:string;body:string;rim:string;light:string;fold:string}>={
  jade:  {foot:'#123854',body:'#087d83',rim:'#40debd',light:'#c9ffdf',fold:'#99efbd'},
  ice:   {foot:'#24274f',body:'#405ab9',rim:'#65b4ff',light:'#dbedff',fold:'#b6beff'},
  gold:  {foot:'#552745',body:'#bc5442',rim:'#ffae56',light:'#fff0b9',fold:'#ffce92'},
  pearl: {foot:'#402350',body:'#9451a5',rim:'#de95ee',light:'#fff0ff',fold:'#ecc6fc'},
};

export type Section={
  tone:Tone;lane:number;thickness:number;fs:number;discrete:boolean;
  columns:number[];values:number[];keys:number[];active:number;hover:number;
  project:(x:number,y:number,v:number)=>XY;low:number;high:number;
  pick:(i:number,anchor:XY,sample:XY,r:number)=>void;
};

/**
 * A measured profile and its orthographic extrusion. Temporal paths use shape-
 * preserving tangents. A categorical profile is constant on each method's cell.
 * Every pick carries the index of a measured datum, including picks on a face.
 */
export function paintSection(ctx:CanvasRenderingContext2D,s:Section){
  const {tone,lane,thickness,fs,discrete,columns,values,keys,active,hover,project,low,high}=s;
  const c=pigment[tone],len=values.length;
  if(!len)return;
  const at=(x:number,v:number)=>project(x,lane,v);
  const mid=at(.5,low),deep=project(.5,lane+thickness,low);
  const dx=deep[0]-mid[0],dy=deep[1]-mid[1];
  const offset=(p:XY,t:number):XY=>[p[0]+dx*t,p[1]+dy*t];
  const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
  const between=(a:XY,b:XY,t:number):XY=>[mix(a[0],b[0],t),mix(a[1],b[1],t)];
  const grad=(a:XY,b:XY,...stops:string[])=>{
    const g=ctx.createLinearGradient(...a,...b);
    stops.forEach((u,i)=>g.addColorStop(i/(stops.length-1),u));
    return g;
  };
  const trace=(pts:XY[],style:Face,width:number)=>{
    ctx.beginPath();
    pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
    ctx.strokeStyle=style;ctx.lineWidth=width;ctx.stroke();
  };
  const shape=(pts:XY[],style:Face)=>{
    ctx.beginPath();ctx.moveTo(...pts[0]);
    for(let i=1;i<pts.length;i++)ctx.lineTo(...pts[i]);
    ctx.closePath();ctx.fillStyle=style;ctx.fill();
  };
  const path:Vertex[]=[];
  const add=(x:number,v:number,index:number)=>path.push({p:at(x,v),base:at(x,low),index});
  const markers=columns.map((x,i)=>at(x,values[i]));
  if(discrete){
    const half=(columns[1]-columns[0])/2||.5;
    columns.forEach((x,i)=>{add(x-half,values[i],i);add(x+half,values[i],i)});
  }else if(len===1){
    // A lone released point after the cutoff stays isolated. Its small footprint
    // has no temporal extent and no line across a day without an observation.
    const p=markers[0],b=at(columns[0],low);
    const r=fs*.28;
    shape([[p[0]-r,p[1]],[p[0]+r,p[1]],[b[0]+r,b[1]],[b[0]-r,b[1]]],
      grad(p,b,c.rim+'de',c.body+'b0',c.foot+'44'));
    trace([p,offset(p,.93)],c.light,1.5);
    trace([offset(p,.93),offset(b,.93),b],c.rim+'8a',1.25);
    return;
  }else{
    const d=values.slice(1).map((v,i)=>v-values[i]);
    const slope=values.map((_,i)=>{
      if(i===0)return d[0];
      if(i===len-1)return d.at(-1)!;
      const a=d[i-1],b=d[i];return a*b>0?2*a*b/(a+b):0;
    });
    for(let i=0;i<len-1;i++){
      const q=Math.max(16,Math.ceil(Math.abs(markers[i+1][0]-markers[i][0])/4));
      for(let j=0;j<q;j++){
        const t=j/q;
        const v=values[i]+t*(1-t)**2*slope[i]+t*t*((3-2*t)*d[i]-(1-t)*slope[i+1]);
        add(mix(columns[i],columns[i+1],t),v,t<.5?i:i+1);
      }
    }
    add(columns[len-1],values[len-1],len-1);
  }
  const front=path.map(v=>v.p),ground=path.map(v=>v.base);
  const rear=front.map(p=>offset(p,1));
  const a=ground[0],b=ground.at(-1)!;
  const wallHeight=Math.max(1,at(.5,low)[1]-at(.5,high)[1]);
  const top:XY=[a[0],a[1]-wallHeight];
  // Align the pigment ramp to the world Z axis even when the viewer rotates.
  const slope=(b[1]-a[1])/Math.max(1,b[0]-a[0]);
  const tint=(stops:string[])=>{
    const dist=wallHeight/(1+slope*slope);
    return grad([top[0]+slope*dist,a[1]-dist],a,...stops);
  };
  ctx.save();
  ctx.lineJoin='round';ctx.lineCap='round';
  // Footprint and end facet. The leading lip always lies at the data value.
  shape([a,b,offset(b,1),offset(a,1)],grad(a,offset(a,1),c.body+'60',c.rim+'2a',c.foot+'36'));
  const end=dx<0?0:front.length-1;
  const edge=front[end],root=ground[end];
  shape([edge,offset(edge,1),offset(root,1),root],grad(edge,root,c.rim+'ca',c.body+'d0',c.foot+'80'));
  trace([edge,offset(edge,1),offset(root,1),root],c.rim+'71',.86);
  // Satin face. Contour lines are fractions of the local elevation, not
  // extra observations. The orthogonal meridians show the measured sections.
  shape([...front,b,a],tint([c.rim+'e8',c.body+'e0',c.foot+'c8','#061e2bb8']));
  ctx.save();ctx.clip();
  const facets=discrete?12:18;
  for(let i=facets-1;i>=0;i--){
    const r=i/facets;
    const ridge=front.map((p,k)=>between(p,ground[k],r));
    if(i===0)continue;
    trace(ridge,c.light+(i%3===0?'46':'24'),i%3===0?1:.71);
  }
  // Overlapping washes stay continuous at joins. Only the categorical chart
  // uses vertical boundaries between adjacent cells.
  if(discrete){
    for(let i=0;i<len;i++){
      const start=front[i*2],finish=front[i*2+1],foot=ground[i*2];
      const selected=keys[i]===active,over=keys[i]===hover;
      const region=[start,finish,ground[i*2+1],foot];
      shape(region,grad(start,foot,c.rim+'7c',c.body+'55',c.foot+'10'));
      if(selected||over)shape(region,grad(start,foot,selected?'#ffca76bd':'#ffffff6a',selected?'#ffac402b':'#ffffff14'));
      trace([start,foot],c.light+'70',.85);
      for(let t=1;t<8;t++){
        const a=between(start,finish,t/8),b=between(foot,ground[i*2+1],t/8);
        trace([a,b],grad(a,b,c.light+'36',c.light+'07'),.8);
      }
    }
  }else{
    for(let i=0;i<path.length;i+=2){
      const {p,base}=path[i];
      trace([p,base],grad(p,base,c.light+'48',c.rim+'12',c.foot+'00'),.87);
    }
    for(const [i,p] of markers.entries()){
      const base=at(columns[i],low);
      trace([p,base],grad(p,base,c.light+'a0',c.rim+'65',c.light+'26'),1.12);
    }
    // A fading wash follows the actual silhouette instead of the screen top.
    for(let i=1;i<=9;i++){
      const u=(i/9)**1.5*.44;
      const boundary=front.map((p,k)=>between(p,ground[k],u));
      shape([...front,...boundary.reverse()],c.rim+'10');
    }
  }
  ctx.restore();
  trace(ground,c.rim+'a2',1);
  // Project the upper ribbon as a ruled surface. Quad strips accommodate a
  // steep temporal profile without painting across a self-occluded fold.
  const roof=(lo:XY,hi:XY,isActive:boolean,isOver:boolean)=>{
    const l=offset(lo,1),r=offset(hi,1);
    const brightness=isActive?'#ffe5a0':isOver?'#ffffff':c.light;
    const g=isActive?grad(lo,l,'#ffc463','#d28436','#ecc268'):
      grad(a,b,c.rim,c.body,c.fold,c.body,c.rim,c.fold);
    shape([lo,hi,r,l],g);
    for(const t of [.2,.4,.6,.8])trace([offset(lo,t),offset(hi,t)],brightness+'8c',.89);
    trace([l,r],brightness+'bc',1.1);
    trace([lo,l],brightness+'b6',1);
    trace([lo,hi],brightness,fs*.095);
  };
  if(discrete){
    const order=columns.map((_,i)=>dx<0?i:len-1-i);
    for(const i of order){
      const k=i*2,point=front[k],q=front[k+1];
      if(i>0){
        const prev=front[k-1];
        shape([prev,point,rear[k],rear[k-1]],c.body);
        trace([prev,point],c.light+'a3',1.1);
      }
      roof(point,q,keys[i]===active,keys[i]===hover);
    }
  }else{
    shape([...front,...rear.slice().reverse()],grad(a,b,c.rim,c.body,c.fold,c.body,c.rim,c.fold));
    for(let i=1;i<8;i++){
      const t=i/8;
      trace(front.map(v=>offset(v,t)),i===4?c.light+'af':c.light+'6c',.86);
    }
    const stride=Math.max(2,Math.ceil(fs/4));
    for(let i=0;i<front.length;i+=stride)trace([front[i],rear[i]],c.light+'52',.8);
    for(const p of markers)trace([p,offset(p,1)],c.light+'be',1);
    trace(rear,c.light+'ec',1.28);
    trace(front,c.light,Math.max(1.6,fs*.112));
  }
  ctx.restore();

  // The complete profile is interactive. A hit always snaps to an original
  // category/date instead of reporting a value interpolated from the mesh.
  if(ctx.globalAlpha<.5)return;
  const gap=Math.max(10,fs*.72);
  const stride=discrete?1:Math.max(1,Math.floor(gap/4));
  for(let k=0;k<path.length;k+=stride){
    const {index,p,base}=path[k];
    const width=discrete?Math.abs(front[1][0]-front[0][0]):0;
    if(discrete&&k%2)continue;
    const across=discrete?Math.max(1,Math.ceil(width/gap)):1;
    for(let i=0;i<across;i++){
      const pt=discrete?between(p,path[k+1].p,(i+.5)/across):p;
      const foot=discrete?between(base,path[k+1].base,(i+.5)/across):base;
      const count=Math.ceil(Math.hypot(pt[0]-foot[0],pt[1]-foot[1])/gap);
      const blocks=Math.max(1,Math.ceil(Math.hypot(dx,dy)/gap));
      for(let d=0;d<=blocks;d++)s.pick(keys[index],markers[index],offset(pt,d/blocks),gap*.87);
      for(let d=1;d<count;d++)s.pick(keys[index],markers[index],between(pt,foot,d/count),gap*.85);
    }
  }
}
