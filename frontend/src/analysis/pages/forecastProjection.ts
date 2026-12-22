import {formatNum} from '../dataLoader';
import {paintSection} from './forecastRelief';
import type {ForecastFigure,Tone} from './forecastCharts';

type XY=[number,number];
type Paint=string|CanvasGradient;
export type Orbit={yaw:number;pitch:number};
export type Hit={x:number;y:number;column:number;layer:number;radius:number;sample?:XY};
export const defaultOrbit:Orbit={yaw:-15,pitch:42};
const ink='#062934',cream='#fffcf2',gold='#ffda91',muted='#d9eeec';
export const materials={
  jade:{edge:'#85ffdc',top:'#40faca',middle:'#10ba9e',shade:'#00695f'},
  ice:{edge:'#afdcff',top:'#73c1ff',middle:'#428df6',shade:'#1d579d'},
  gold:{edge:'#ffde94',top:'#ffc36a',middle:'#f39546',shade:'#995312'},
  pearl:{edge:'#efc7ff',top:'#dea0fa',middle:'#aa78dc',shade:'#7c469e'},
};
export const limit=(x:number,min:number,max:number)=>Math.min(max,Math.max(min,x));
const radians=Math.PI/180;
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
const compact=(v:number)=>v>=10000?Number((v/10000).toFixed(3))+'万':String(+v.toPrecision(6));
const display=(v:number,suffix:string)=>suffix==='%'?v.toFixed(2)+'%':formatNum(v,suffix==='亿元'?2:0);

export function visibleLayers(figure:ForecastFigure,hidden:Tone[]){
  const available=figure.layers.map(l=>l.values.some(v=>v!=null));
  const shown=available.map((exists,j)=>exists&&!hidden.includes(figure.layers[j].tone));
  if(!shown.some(Boolean)&&available.includes(true))shown[available.indexOf(true)]=true;
  return shown;
}

type Tick={value:number;opacity:number};
export interface Layout {
  low:number;
  high:number;
  first:number;
  levels:Tick[];
  lanes:number[];
  alpha:number[];
  band:number;
}

// Hide a series by fading it while re-spacing the other lanes. Redraw the
// quantitative axis at every step, leaving all dates and measured values fixed.
export function chartLayout(figure:ForecastFigure,shown:boolean[],interval:boolean):Layout {
  const {kind,layers,focusLayer,columns,band}=figure;
  const values=layers.flatMap((layer,i)=>shown[i]?layer.values.filter(v=>v!=null):[]);
  const showBand=!!(band&&interval&&shown[focusLayer]);
  if(showBand)values.push(...band!);
  const count=shown.filter(Boolean).length;
  // The measured series faces the viewer so its trough is never behind
  // the forecast curtain. Legend and tooltip ordering stay unchanged.
  const order=kind==='replay'?[...shown.keys()].slice(1).concat(0):[...shown.keys()];
  const lanes=shown.map((_,j)=>{
    const rank=order.slice(0,order.indexOf(j)).filter(k=>shown[k]).length;
    const span=count>=3?.84:.64;
    return count===1?.5:.5+span*(.5-Math.min(rank,count-1)/Math.max(1,count-1));
  });
  const first=kind==='replay'?Math.max(0,Math.min(columns.length-3,
    columns.findIndex((_,i)=>layers.some((l,j)=>shown[j]&&l.values[i]!=null)))):0;
  const common={first,lanes,alpha:shown.map(Number),band:Number(showBand)};
  if(kind==='city'){
    const peak=Math.max(1,...values,...columns.map(c=>c.actual??0));
    const power=Math.ceil(Math.log10(1+peak));
    return {...common,low:0,high:10**power-1,
      levels:Array.from({length:power+1},(_,i)=>({value:10**i-1,opacity:1}))};
  }
  const max=Math.max(0,...values),min=values.length?Math.min(...values):0;
  if(!max)return {...common,low:0,high:1,levels:[{value:0,opacity:1},{value:1,opacity:1}]};
  const gap=Math.max((max-min)*.06,max*.018);
  const lo=Math.max(0,min-gap),hi=max+gap;
  const size=(hi-lo)/4.5,power=10**Math.floor(Math.log10(size));
  const step=([1,1.25,1.5,2,2.5,3,4,5,6,8,10].find(s=>s*power>=size)??10)*power;
  const from=Math.floor(lo/step),to=Math.ceil(hi/step);
  const levels=Array.from({length:to-from+1},(_,i)=>({value:+((i+from)*step).toPrecision(9),opacity:1}));
  return {...common,low:levels[0].value,high:levels.at(-1)!.value,levels};
}

export function tweenLayout(a:Layout,b:Layout,k:number):Layout{
  if(k>=1)return b;
  // Fade out departing samples before the axes move past them. Incoming
  // series appear once their full time / value domain is back in view.
  const reframe=a.first!==b.first||a.low!==b.low||a.high!==b.high;
  const remove=reframe&&a.alpha.some((v,i)=>v>b.alpha[i]);
  const add=reframe&&a.alpha.some((v,i)=>v<b.alpha[i]);
  const shift=remove?.28:0;
  const t=limit((k-shift)/(1-shift-(add?.28:0)),0,1);
  const levels=new Map<number,number>();
  for(const tick of a.levels)levels.set(tick.value,tick.opacity*(1-t));
  for(const tick of b.levels)levels.set(tick.value,(levels.get(tick.value)??0)+tick.opacity*t);
  return {
    low:mix(a.low,b.low,t),high:mix(a.high,b.high,t),band:mix(a.band,b.band,k),
    first:mix(a.first,b.first,t),
    levels:[...levels].map(([value,opacity])=>({value,opacity})),
    alpha:b.alpha.map((v,i)=>mix(a.alpha[i]??0,v,
      add&&v?limit((k-.72)/.28,0,1):remove&&!v?limit(k/.28,0,1):k)),
    lanes:b.lanes.map((v,i)=>!b.alpha[i]?a.lanes[i]:!a.alpha[i]?v:mix(a.lanes[i],v,k)),
  };
}

export function nearest(hits:Hit[],x:number,y:number){
  let best:Hit|null=null,dist=Infinity;
  for(let i=hits.length-1;i>=0;i--){
    const point=hits[i];
    const dx=(point.sample?.[0]??point.x)-x,dy=(point.sample?.[1]??point.y)-y;
    const d=dx*dx+dy*dy;
    if(d<point.radius**2&&d<dist){best=point;dist=d;}
  }
  return best;
}

// Monotone Hermite slopes flatten at extrema. Only contiguous reported
// sequences are passed here. The sampled line never supplies tooltip values.
function slopes(values:number[]){
  const d=values.slice(1).map((v,i)=>v-values[i]);
  return values.map((_,i)=>{
    if(i===0)return d[0];
    if(i===d.length)return d[i-1];
    const a=d[i-1],b=d[i];
    return a*b>0?2*a*b/(a+b):0;
  });
}

export function drawForecast(ctx:CanvasRenderingContext2D,w:number,h:number,
  figure:ForecastFigure,orbit:Orbit,hover:number,layout:Layout){
  const {columns,layers,kind,active,band,focusLayer}=figure;
  const n=columns.length,city=kind==='city',scores=kind==='scores',monthly=kind==='monthly';
  const relief=scores||kind==='replay';
  const hits:Hit[]=[];
  ctx.clearRect(0,0,w,h);
  if(n===0||w<16||h<16)return hits;
  const small=w<520;
  const fs=limit(Math.min(w/(scores?62:50),h/(relief?21:22.5)),small?12:14,24);
  const font=(size=fs,weight=540)=>weight+' '+size+'px "Segoe UI", "Microsoft YaHei", sans-serif';
  const label=(s:string,x:number,y:number,align:CanvasTextAlign='center',color=muted,size=fs,weight=540,rotation=0)=>{
    ctx.save();ctx.translate(x,y);ctx.rotate(rotation);ctx.font=font(size,weight);ctx.textAlign=align;ctx.textBaseline='middle';
    ctx.strokeStyle='rgba(6,35,38,.83)';ctx.lineWidth=3.2;ctx.lineJoin='round';ctx.strokeText(s,0,0);
    ctx.fillStyle=color;ctx.fillText(s,0,0);ctx.restore();
  };
  const path=(pts:XY[],stroke:Paint,width=1,dash?:number[],fill?:Paint)=>{
    ctx.beginPath();ctx.moveTo(...pts[0]);for(let i=1;i<pts.length;i++)ctx.lineTo(...pts[i]);
    if(fill){ctx.closePath();ctx.fillStyle=fill;ctx.fill();}
    ctx.strokeStyle=stroke;ctx.lineWidth=width;if(dash)ctx.setLineDash(dash);ctx.stroke();if(dash)ctx.setLineDash([]);
  };
  const line=(a:XY,b:XY,color:Paint,width=1,dash?:number[])=>path([a,b],color,width,dash);
  const gradient=(from:XY,to:XY,...colors:string[])=>{
    const g=ctx.createLinearGradient(...from,...to);
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
    return g;
  };
  const dot=([x,y]:XY,r:number,fill:Paint,stroke?:string,width=1)=>{
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();
    if(stroke){ctx.lineWidth=width;ctx.strokeStyle=stroke;ctx.stroke();}
  };
  const beacon=([x,y]:XY,r:number,color:string)=>{
    const halo=ctx.createRadialGradient(x,y,0,x,y,r*3.6);
    halo.addColorStop(0,color+'85');halo.addColorStop(1,color+'00');
    dot([x,y],r*3.6,halo);dot([x,y],r*1.62,ink+'c2',color+'d0',1.4);
    const bead=ctx.createRadialGradient(x-r*.34,y-r*.34,0,x,y,r);
    bead.addColorStop(0,'#ffffff');bead.addColorStop(.48,color);bead.addColorStop(1,color+'88');
    dot([x,y],r,bead,'#fffaeb',1.5);
  };
  const hit=([x,y]:XY,column:number,layer:number,radius=limit(fs*1.04,14,23),sample?:XY)=>
    hits.push({x,y,column,layer,radius,sample});

  const {low,high,levels,alpha,first}=layout;
  const lanes=layout.lanes.map(y=>scores?.055+(y-.18)*.98:relief?.03+(y-.08)*.96:y);
  const unit=(v:number)=>city?Math.log10(1+v)/Math.log10(1+high):(v-low)/(high-low);
  const tickName=(v:number)=>city?formatNum(v):compact(v);
  ctx.font=font();
  const padL=Math.ceil(Math.max(...levels.map(t=>ctx.measureText(tickName(t.value)).width)))+.9*fs;
  const padB=fs*(scores&&!small?3.74:city?3.35:2.24);
  const padR=fs*(city?1.75:1.57);
  const padT=fs*(relief?2.05:1.92);
  const yaw=orbit.yaw*radians,pitch=orbit.pitch*radians;
  const cx=Math.cos(yaw),sx=Math.sin(yaw),cz=Math.cos(pitch),sz=Math.sin(pitch);
  const depth=scores?.65:relief?.82:.7,height=relief?1:.8;
  const scaleX=(w-padL-padR)/(cx+depth*Math.abs(sx));
  const scaleY=(h-padB-padT)/(sz*(Math.abs(sx)+depth*cx)+height*cz);
  // A single orthographic 3D projection drives the ticks, the individual
  // nodes, the uncertainty whisker, the curves and all pointer hit testing.
  const P=(x:number,y:number,z:number):XY=>[
    padL+scaleX*(x*cx+depth*(y*sx-Math.min(0,sx))),
    padT+scaleY*(height*(1-z)*cz+sz*(x*sx-Math.min(0,sx)+(1-y)*depth*cx)),
  ];
  const span=Math.max(1,n-1-first);
  const x=(i:number)=>city?unit(columns[i].actual??0):scores?(i+.5)/n:(i-first)/span;
  const point=(i:number,j:number,v:number):XY=>P(x(i),lanes[j],unit(v));
  ctx.lineCap='round';ctx.lineJoin='round';
  const wall=sx<0?1:0;
  const grid=relief?'#a9ddde2a':'#acdedc36',rim=relief?'#b6e5e46a':'#b6e5e480';
  const floor=[P(0,0,0),P(1,0,0),P(1,1,0),P(0,1,0)];
  path(floor,rim,1,undefined,relief?gradient(P(.5,1,0),P(.5,0,0),'#5499af24','#1c464e5c','#22555461'):
    gradient(P(.5,1,0),P(.5,0,0),'#83d1c621','#09525156','#b9ebd223'));
  // A soft footprint for each measured sample, clipped to the horizontal
  // plane. Its long axis follows time, while depth is fixed to the series.
  // No light is projected across the blank day between cutoff and target.
  if(kind==='experiment'){
    ctx.save();
    ctx.clip();
    const dx=(floor[1][0]-floor[0][0])/span;
    const dy=(floor[1][1]-floor[0][1])/span;
    const ex=(floor[3][0]-floor[0][0])*.195;
    const ey=(floor[3][1]-floor[0][1])*.195;
    for(const [j,layer] of layers.entries()){
      if(!alpha[j])continue;
      const mat=materials[layer.tone];
      for(let i=0;i<n;i++){
        const v=layer.values[i];if(v==null||i<first)continue;
        const center=point(i,j,low);
        const radius=Math.min(.94,.16*span);
        ctx.save();
        ctx.transform(dx*radius,dy*radius,ex,ey,...center);
        ctx.globalAlpha=alpha[j]*(.48+.52*limit(unit(v),0,1));
        const glow=ctx.createRadialGradient(0,0,0,0,0,1);
        glow.addColorStop(0,mat.top+'76');
        glow.addColorStop(.27,mat.top+'41');
        glow.addColorStop(.64,mat.middle+'24');
        glow.addColorStop(1,mat.middle+'00');
        dot([0,0],1,glow);
        ctx.restore();
      }
    }
    ctx.restore();
  }
  for(const {value,opacity} of levels){
    const z=unit(value);if(z<-.001||z>1.001||opacity<.02)continue;
    ctx.globalAlpha=opacity;
    const end=P(0,wall,z);
    path([P(wall,0,z),P(wall,1,z),P(1-wall,1,z)],z===0?rim:grid);
    line([end[0]-fs*.34,end[1]],end,rim);
    label(tickName(value),end[0]-fs*.58,end[1],'right');
  }
  ctx.globalAlpha=1;
  for(const [a,b] of [[0,1],[1,1],[wall,0]])line(P(a,b,0),P(a,b,1),grid);
  const origin=P(0,wall,1);
  label(figure.axis,Math.max(3,origin[0]-padL+4),origin[1]-1.22*fs,'left',cream,fs,640);

  const step=city?1:Math.max(1,Math.ceil(span*fs*(scores?1.32:3.39)/(cx*scaleX)));
  const cutoff=kind==='replay'&&alpha[0]>.5&&!figure.revealed?figure.cutoff:undefined;
  const dates=city?levels.map(t=>unit(t.value)):columns.map((_,i)=>x(i));
  const longScores=scores&&!small;
  const featured=hover>=0?hover:active;
  dates.forEach((xp,i)=>{
    if(xp<0)return;
    const selected=!city&&i===active;
    const targeted=!city&&i===hover;
    const front=P(xp,0,0),rear=P(xp,1,0);
    const observed=i===cutoff;
    const color=targeted?cream:selected?gold:observed?materials.jade.edge:muted;
    if(!city&&!scores&&i%step!==0&&i!==n-1&&!targeted&&!observed)return;
    if(!city&&!scores&&i>0&&i<n-1&&n-1-i<step&&!targeted)return;
    line(front,rear,selected||targeted?color+'c2':grid,selected?1.65:.95);
    if(observed){
      line(P(xp,lanes[0],0),front,materials.jade.top+'ce',1.55,[5,4]);
      dot(front,fs*.155,ink,materials.jade.edge,1.3);
    }
    if(!scores||selected)line(rear,P(xp,1,1),grid,.85);
    const text=city?tickName(levels[i].value):scores&&small?String(i+1):columns[i].label;
    const baseline:XY=[front[0],front[1]+fs*(longScores?1.04:1.18)];
    if(city&&small&&i%2&&i!==dates.length-1)return;
    if(scores&&small&&i%step&&!selected&&!targeted)return;
    if(!city&&(small||!scores)&&featured>=0&&i!==featured&&Math.abs(i-featured)<step)return;
    if(!targeted&&!selected&&cutoff!=null&&!observed&&Math.abs(i-cutoff)<step&&Math.abs(cutoff-featured)>=step)return;
    const size=longScores?Math.min(fs*.97,Math.max(11,cx*scaleX/n/3.32)):fs;
    if(longScores){
      // Horizontal names keep adjacent methods readable at presentation distance.
      const breaks:Record<string,number>={'基线加馆历':2,'日型与同周':2,'同日型中位':3,'最近三日中位':2,'上周同日或中位':4};
      const at=breaks[text]??Math.ceil(text.length/2);
      const lines=[text.slice(0,at),text.slice(at)];
      if(i%step===0||targeted||selected)lines.forEach((name,row)=>{
        label(name,baseline[0],baseline[1]+row*size*1.17,'center',color,size,selected||targeted?720:550);
        hit([baseline[0],baseline[1]+row*size*1.17],i,-1,size*1.08);
      });
    }else label(text,...baseline,'center',color,size,selected||targeted||observed?710:520);
    if(!city){
      hit(baseline,i,-1,fs*1.04);
    }
  });
  if(city)label('首见人次',w/2,h-.65*fs,'center',cream,fs,620);
  for(const [j,layer] of layers.entries()){
    if(!alpha[j])continue;
    ctx.globalAlpha=alpha[j];
    const edge=materials[layer.tone].edge;
    if(relief)continue;
    if(city)line(P(0,lanes[j],0),P(1,lanes[j],0),edge+'70',1.2);
    else for(let i=0;i<n;i++){
      if(layer.values[i]==null||i<first)continue;
      const pos=point(i,j,low);
      if(i-1>=first&&layer.values[i-1]!=null&&!columns[i].breakBefore)line(point(i-1,j,low),pos,edge+'87',1.34);
      if(!monthly)dot(pos,fs*.136,edge+'c5');
    }
  }
  ctx.globalAlpha=1;

  type Feature={i:number;j:number;v:number;p:XY;color:string;caption?:string};
  const features:Feature[]=[];
  const lineWidth=fs*(monthly?.17:.27);
  const lanePick=(i:number,j:number,p:XY,q:XY,radius:number)=>{
    const steps=Math.max(1,Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1])/9));
    for(let k=0;k<=steps;k++)hit(p,i,j,radius,[mix(p[0],q[0],k/steps),mix(p[1],q[1],k/steps)]);
  };
  const drawRibbon=(j:number,start:number,end:number)=>{
    if(end<=start)return;
    const {values,tone}=layers[j],mat=materials[tone];
    const samples=values.slice(start,end+1) as number[];
    const tangent=slopes(samples);
    const curve=new Path2D();
    const a=point(start,j,samples[0]),b=point(end,j,samples.at(-1)!);
    curve.moveTo(...a);
    for(let i=start;i<end;i++){
      const k=i-start,lo=x(i),hi=x(i+1);
      const p=point(i,j,samples[k]),q=point(i+1,j,samples[k+1]);
      const c1=P(mix(lo,hi,1/3),lanes[j],unit(samples[k]+tangent[k]/3));
      const c2=P(mix(lo,hi,2/3),lanes[j],unit(samples[k+1]-tangent[k+1]/3));
      curve.bezierCurveTo(...c1,...c2,...q);
      if(alpha[j]<.5)continue;
      const steps=Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1])/7);
      for(let m=1;m<steps;m++){
        const t=m/steps,r=1-t;
        const sample=(d:number)=>r**3*p[d]+3*r*r*t*c1[d]+3*r*t*t*c2[d]+t**3*q[d];
        hit(t<.5?p:q,t<.5?i:i+1,j,monthly?9:limit(fs*.82,11,18),[sample(0),sample(1)]);
      }
    }

    // A single continuous stroke carries the soft outer light and a narrow
    // highlight. It has no underside, wall, per-day strip or filled area.
    const paint=(thickness:number,color:Paint)=>{
      ctx.strokeStyle=color;ctx.lineWidth=thickness;ctx.stroke(curve);
    };
    const body=gradient(a,b,mat.middle,mat.top,mat.edge,mat.middle,mat.top,mat.edge);
    ctx.save();
    ctx.shadowColor=mat.top+'ab';ctx.shadowBlur=lineWidth*3.6;
    paint(lineWidth*2.3,mat.middle+'32');
    ctx.shadowBlur=0;
    paint(lineWidth*1.67,mat.shade+'ae');
    paint(lineWidth*1.28,body);
    ctx.translate(0,-lineWidth*.19);
    paint(lineWidth*.34,gradient(a,b,mat.edge+'a0','#fffefaee',mat.edge+'9a','#ffffffcf'));
    ctx.restore();
  };

  const ordered=[...layers.entries()].sort(([a],[b])=>lanes[b]-lanes[a]);
  const measuredPeak=kind==='replay'&&alpha[0]>.5?layers[0].values.reduce<number>((best,v,i,values)=>
    v!=null&&i<=(figure.cutoff??active)&&(best<0||v>values[best]!)?i:best,-1):-1;
  for(const [j,layer] of ordered){
    if(alpha[j]<.01)continue;
    const {values,tone}=layer;
    const mat=materials[tone],color=mat.edge;
    ctx.globalAlpha=alpha[j];
    if(city){
      line(P(0,lanes[j],0),P(1,lanes[j],1),mat.edge+'b3',1.7,[6,5]);
    }else{
      let start=-1;
      for(let i=0;i<=n;i++){
        if(start>=0&&(values[i]==null||columns[i]?.breakBefore)){
          if(relief){
            const keys=Array.from({length:i-start},(_,k)=>start+k);
            paintSection(ctx,{
              tone,lane:lanes[j],thickness:scores?.155:layers.length>3?.107:.154,
              fs,discrete:scores,keys,active,hover,columns:keys.map(x),
              values:keys.map(k=>values[k]!),low,high,
              project:(u,y,v)=>P(u,y,unit(v)),
              pick:(column,anchor,sample,r)=>hit(anchor,column,j,r,sample),
            });
          }else drawRibbon(j,start,i-1);
          start=-1;
        }
        if(start<0&&values[i]!=null&&i>=first)start=i;
      }
    }
    if(j===focusLayer&&band&&layout.band>.005){
      ctx.save();ctx.globalAlpha*=layout.band;
      // Clip the whisker to the moving domain during the scale transition.
      const a=point(active,j,Math.min(band[1],high)),b=point(active,j,Math.max(band[0],low)),r=.62*fs;
      ctx.shadowBlur=fs*.65;ctx.shadowColor=gold+'ab';
      line(a,b,gold,2.1);
      for(const t of [a,b]){
        line([t[0]-r,t[1]],[t[0]+r,t[1]],gold,2.65);
        hit(t,active,j);
      }
      lanePick(active,j,a,b,r);
      ctx.restore();
    }
    for(let i=0;i<n;i++){
      const v=values[i];if(v==null||i<first||v<low||v>high)continue;
      const p=point(i,j,v),base=point(i,j,low);
      const lastKnown=i===figure.cutoff&&j===0;
      const selected=i===active&&(j===focusLayer||j===0&&figure.revealed);
      const peak=!small&&j===0&&i===measuredPeak&&(figure.cutoff??active)-i>=2;
      const highlight=i===hover||selected||lastKnown||i===active&&scores||peak;
      const single=!city&&!scores&&(values[i-1]==null||columns[i].breakBefore)&&
        (values[i+1]==null||columns[i+1]?.breakBefore);
      if((!relief&&highlight)||single||relief&&i===hover){
        const stem=gradient(p,base,color+(highlight?'e8':'b8'),color+(highlight?'80':'32'));
        line(p,base,stem,highlight?1.7:1.25,highlight?[4,4]:undefined);
        dot(base,fs*(highlight?.18:.115),ink,color+(highlight?'db':'90'),1.1);
        if(!city&&alpha[j]>.5)lanePick(i,j,p,base,Math.max(6,fs*.36));
      }
      if(highlight){
        const date=columns[i].label.replace('-','.')+' ';
        const caption=scores&&i===active?(j===0?'复读  ':'首见  ')+display(v,figure.unit):
          selected&&!city?(kind==='replay'?date+(j===0?'首见  ':'预测  '):'')+display(v,figure.unit):
          lastKnown&&!figure.revealed?date+'实绩  '+display(v,figure.unit):
          peak?date+'实绩  '+display(v,figure.unit):undefined;
        features.push({i,j,v,p,color:i===active&&scores?gold:color,caption});
      }else if(city){
        dot(p,fs*.24,mat.top+'ac',color+'db',.88);
      }else if(relief){
        if(!scores){
          dot(p,fs*.214,ink,color,1.6);
          dot(p,fs*.082,cream);
        }
      }else if(!monthly||w/n>18){
        const radius=fs*(monthly?.16:.29);
        dot(p,radius*1.32,ink+'ce');
        dot(p,radius,ink,color,monthly?1.36:2.15);
        if(!monthly)dot(p,radius*.4,mat.top);
      }
      if(alpha[j]>.5)hit(p,i,j,city?Math.max(9,fs*.55):monthly?11:limit(fs*1.05,14,22));
    }
  }
  ctx.globalAlpha=1;

  // Pick an unoccupied annotation position in screen space after projection.
  // Labels move with the camera and avoid the measured nodes and each other.
  const marked:{x:number;y:number;w:number}[]=[];
  const callout=(p:XY,text:string,color:string)=>{
    const size=fs*(small?1:1.1);
    ctx.font=font(size,660);
    const tw=ctx.measureText(text).width+.74*fs;
    let best:{x:number;y:number;distance:number;side:number}|null=null;
    for(const side of [-1,1]){
      for(const dx of [1.45,3,5]){
        const left=p[0]+side*dx*fs-(side<0?tw:0);
        if(left<3||left+tw>w-3)continue;
        for(const lift of (scores?[3.4,5.55,7.7,9.6,-2.2]:[3.4,4.7,6.1,2.4,-2.45,-4.15])){
          const cy=p[1]-lift*fs;
          if(cy<fs||cy>h-fs)continue;
          let distance=dx+Math.abs(lift)*.84+(lift<0?3:0)+(lift===2.4?2:0);
          for(const spot of hits){
            if(relief&&spot.sample)continue;
            const x=spot.sample?.[0]??spot.x,y=spot.sample?.[1]??spot.y;
            if(x<left-fs*.55||x>left+tw+fs*.55||Math.abs(y-cy)>fs*1.24)continue;
            distance+=spot.sample?1.4:spot.column===active?52:12;
          }
          for(const box of marked)
            if(left<box.x+box.w+fs*.4&&left+tw>box.x-fs*.4&&Math.abs(cy-box.y)<fs*1.93)distance+=200;
          if(left<padL&&cy>origin[1]-2*fs)distance+=60;
          if(!best||distance<best.distance)best={x:left,y:cy,distance,side};
        }
      }
    }
    if(!best)return;
    const {x:bx,y:by,side}=best;
    marked.push({x:bx,y:by,w:tw});
    const end:XY=[side>0?bx:bx+tw,by];
    line(p,end,color+'ed',1.4);
    label(text,bx+tw/2,by,'center',color,size,660);
  };
  for(const {i,j,p,color,caption} of features){
    ctx.globalAlpha=alpha[j];
    if(caption&&alpha[j]>.7)callout(p,caption,color);
    if(relief&&caption){
      const r=fs*.45;
      dot(p,r*1.18,ink+'d9',color,1.35);
      path([[p[0],p[1]-r*.72],[p[0]+r*.72,p[1]],[p[0],p[1]+r*.72],[p[0]-r*.72,p[1]]],cream,1,undefined,color);
    }else if(caption||city&&i===active&&j===focusLayer)beacon(p,fs*.425,color);
    else dot(p,fs*.385,ink,color,2.4);
    if(alpha[j]>.5)hit(p,i,j);
  }
  ctx.globalAlpha=1;
  return hits;
}

