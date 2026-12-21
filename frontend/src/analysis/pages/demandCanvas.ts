import {clamp,gpuPainter,software,surface,type V3,type State} from './seasonMesh';
import {periodLabel,type Sample} from './demandData';
import type {TerrainProps} from './MonthlyTerrain';

const golden='#ffde98',white='#e6f3f4',pale='#c2dce1',jade='#7cebd8';
const tau=2*Math.PI;
const smooth=(v:number)=>{const t=clamp(v);return t*t*(3-2*t)};
type Pixel={x:number;y:number;z:number;item:Sample};
type Camera={a:number;e:number;zoom:number};
const paper={a:-.44,e:.39,zoom:1};
const plan={a:0,e:Math.PI*.5,zoom:1};
const ratio=()=>clamp(devicePixelRatio,1.33,2);
export function mountTerrain(parent:HTMLDivElement,read:()=>TerrainProps,overhead:()=>boolean){
  const [grid,mesh,labels]=Array.from(parent.querySelectorAll('canvas'));
  const back=grid.getContext('2d')!,front=labels.getContext('2d')!;
  const gpu=gpuPainter(mesh);
  const skip=matchMedia('(prefers-reduced-motion:reduce)');
  let frame=0, h=0,w=0,start=0,tick=0,dirty=true;
  let mat:Float32Array|null=null,source:TerrainProps['field']|null=null;
  let shown:number[]=[],targets:number[]=[];
  let rendered:Pixel[]=[],hover:Sample|undefined;
  let lastReset=read().reset,lastOverhead=overhead(),pinned=read().selected.key;
  let camera={...paper},target={...paper};
  let gesture:{id:number;x:number;y:number;a:number;e:number;drag:boolean}|null=null;
  const request=()=>{if(!frame)frame=requestAnimationFrame(paint)};
  const resize=()=>{
    w=parent.clientWidth;h=parent.clientHeight;
    for(const c of [grid,mesh,labels]){c.width=Math.round(w*ratio());c.height=Math.round(h*ratio())}
    dirty=true;request();
  };
  function change(){
    const p=read();
    if(p.field!==source){
      source=p.field;mat=surface(source);start=performance.now();
      shown=source.years.map(()=>1);hover=undefined;
    }
    if(p.reset!==lastReset||lastOverhead!==overhead()){
      lastOverhead=overhead();lastReset=p.reset;
      target={...(lastOverhead?plan:paper)};hover=undefined;
    }
    if(p.selected.key!==pinned){hover=undefined;pinned=p.selected.key}
    if(hover&&p.hidden.includes(hover.year))hover=undefined;
    targets=p.field.years.map(y=>p.hidden.includes(y)?0:1);
    dirty=true;request();
  }
  function paint(time:number) {
    frame=0;
    if(!source||!mat||w<12||h<12)return;
    const p=read(),field=source,fs=w<470?13:clamp(w*.015,16,25),small=w<680;
    const dpr=ratio();
    const dt=clamp(time-tick,1,64);tick=time;
    let moving=false;
    function approach(a:number,b:number){
      if(skip.matches||Math.abs(a-b)<.0007)return b;
      moving=true;return a+(b-a)*(1-Math.exp(-dt/68));
    }
    camera={a:approach(camera.a,target.a),e:approach(camera.e,target.e),zoom:approach(camera.zoom,target.zoom)};
    shown=shown.map((s,i)=>approach(s,targets[i]));
    const phase=skip.matches?1:clamp((time-start)/690);
    const {a,e,zoom}=camera;
    const top=e>1.43;
    const ca=Math.cos(a),sa=Math.sin(a),ce=Math.cos(e),se=Math.sin(e);
    const xlen=small?1.17:1.77,ylen=small?1.08:1.07,zlen=small?1.05:.96;
    const width=Math.max(80,w-(small?6.7:9.6)*fs);
    const height=Math.max(80,h-(small?4.2:3.65)*fs);
    const projWidth=xlen*Math.abs(ca)+ylen*Math.abs(sa);
    const projHeight=(xlen*Math.abs(sa)+ylen*Math.abs(ca))*se+1.19*zlen*ce;
    const scaleX=zoom*Math.min(width,height*(small?1.65:2.68))/projWidth,scaleY=zoom*height/projHeight;
    const midX=w*.5-(small?.48:1.15)*fs,midY=h*.495;
    const project=(u:number,v:number,z:number):V3=>{
      const x=(u-.5)*xlen,y=(v-.5)*ylen,level=(z-.405)*zlen;
      const ry=sa*x+ca*y;
      return [midX+(ca*x-sa*y)*scaleX,midY-(se*ry+ce*level)*scaleY,(ce*ry-se*level)*.53];
    };
    const floor=(x:number,y:number)=>project(x,y,-.19);
    const yearV=(year:number)=>1-field.years.indexOf(year)/(field.years.length-1);
    const monthU=(month:number)=>(month-2)/10;
    const focus=yearV(p.selected.year);
    const state:State={w,h,dpr,project,field,shown,phase,floor:p.floor,focus};
    const line=(ctx:CanvasRenderingContext2D,pts:V3[],c:string,lw=1,dashes:number[]=[])=>{
      ctx.strokeStyle=c;ctx.lineWidth=lw;ctx.setLineDash(dashes);ctx.beginPath();
      pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();ctx.setLineDash([]);
    };
    const left=a<=0?0:1;
    const span=field.years.length-1;
    const peak=Math.round(field.max/field.step);
    const dur=phase<1||moving;
    if(dirty||dur){
      dirty=dur;
      back.setTransform(dpr,0,0,dpr,0,0);back.clearRect(0,0,w,h);
      const base=[floor(0,0),floor(0,1),floor(1,1),floor(1,0)];
      back.beginPath();base.forEach(([x,y],i)=>i?back.lineTo(x,y):back.moveTo(x,y));back.closePath();
      const shade=back.createLinearGradient(0,0,0,h);
      shade.addColorStop(0,'#2854646b');shade.addColorStop(1,'#113341cb');
      back.fillStyle=shade;back.shadowColor='#00121f97';back.shadowBlur=fs*2;back.fill();back.shadowBlur=0;
      const gridInk='#b8ddeb33',edge='#b2d9dc70';
      for(let k=0;k<=10;k++){
        const u=k/10;
        line(back,[floor(u,0),floor(u,1)],gridInk);
        if(!top)line(back,[floor(u,1),project(u,1,1)],gridInk);
      }
      for(let k=0;k<=span;k++){
        const v=k/span;
        line(back,[floor(0,v),floor(1,v)],gridInk);
        if(!top)line(back,[floor(left,v),project(left,v,1)],gridInk);
      }
      if(!top)for(let k=0;k<=peak;k++){
        const z=k/peak;
        line(back,[project(left,0,z),project(left,1,z),project(1-left,1,z)],k===0||k===peak?edge:gridInk);
      }
      line(back,[...base,base[0]],edge,1.1);
      if(gpu)gpu.paint(mat,state);else software(back,mat,state);
      rendered=field.rows.flatMap(item=>{
        const i=field.years.indexOf(item.year),u=monthU(item.month);
        if(shown[i]<.1||targets[i]===0)return [];
        const [x,y,z]=project(u,yearV(item.year),item.value/field.max*smooth((phase-.16*u)/.84)*shown[i]);
        return [{x,y,z,item}];
      }).sort((a,b)=>b.z-a.z);
    }
    front.setTransform(dpr,0,0,dpr,0,0);front.clearRect(0,0,w,h);
    front.lineJoin='round';front.textBaseline='middle';
    const boxes:{x:number;y:number;b:number;l:number}[]=[];
    function text(s:string,x:number,y:number,color=white,align:CanvasTextAlign='center',size=fs,bold=520,avoid=false) {
      front.font=bold+' '+size+'px "Segoe UI","Microsoft YaHei UI",sans-serif';
      const tw=front.measureText(s).width;
      const center=clamp(x+(align==='right'?-tw*.5:align==='left'?tw*.5:0),tw*.5+2,w-tw*.5-2);
      y=clamp(y,fs*.62,h-fs*.59);
      const hit=boxes.some(d=>Math.abs(d.x-center)<(d.b+tw)*.5+5&&Math.abs(d.y-y)<(d.l+size)*.55);
      if(hit&&avoid)return;
      boxes.push({x:center,y,b:tw,l:size});
      front.textAlign='center';front.strokeStyle='#061e28ed';front.lineWidth=3;front.strokeText(s,center,y);
      front.fillStyle=color;front.fillText(s,center,y);
    }
    const main=hover||p.selected;
    const px=rendered.find(r=>r.item.key===main.key);
    const baseline=project(left,0,0);
    if(!top){
      const upper=project(left,0,1);
      const side=left?-1:1;
      line(front,[floor(left,0),upper],'#daebeb95',1.15);
      for(let i=0;i<=peak;i++){
        const [x,y]=project(left,0,i/peak);
        line(front,[[x,y,0],[x-6*side,y,0]],'#f4f8f8aa');
        text(String(Number((i*field.step).toFixed(3))),x-10*side,y,pale,left?'left':'right',fs,550,true);
      }
      text(field.unit,baseline[0]+side*fs*.3,upper[1]-fs*1.2,white,'center',fs,630,true);
    }
    const yearSide=1-left;
    const n=field.years.length;
    for(let i=0;i<n;i++){
      const year=field.years[i],v=yearV(year);
      const [x,y]=floor(yearSide,v);
      const muted=p.hidden.includes(year);
      if(year===main.year)line(front,[floor(0,v),floor(1,v)],'#ffe29b8c',1.4,[4,4]);
      text(String(year),x+(yearSide?1:-1)*fs*.62,y,muted?'#7c999c':year===main.year?golden:pale,
        yearSide?'left':'right',fs,year===main.year?700:530,true);
    }
    for(const m of [main.month,...Array.from({length:11},(_,i)=>i+2).filter(m=>m!==main.month)]){
      if(w<580&&m%2&&m!==main.month)continue;
      const [x,y]=floor(monthU(m),0);
      text(m===2?'1–2月':m+'月',x,y+fs*1.16,m===main.month?golden:white,'center',fs,m===main.month?700:520,true);
    }
    if(phase>.38&&p.points){
      front.globalAlpha=smooth((phase-.38)/.62);
      for(const pt of rendered){
        const selected=pt.item.year===main.year;
        front.beginPath();front.arc(pt.x,pt.y,fs*(selected?.188:.134),0,tau);
        front.fillStyle=selected?'#ffe59d':'#062433';front.fill();
        front.strokeStyle=selected?'#443239':'#e4ffffd1';front.lineWidth=selected?1.35:1.1;front.stroke();
      }
      front.globalAlpha=1;
    }
    if(px&&phase>.54){
      front.globalAlpha=smooth((phase-.54)/.46);
      const {x,y,item}=px,u=monthU(item.month),v=yearV(item.year),b=floor(u,v);
      line(front,[[x,y,0],b,floor(u,0)],'#ffe2a4',1.5,[5,4]);
      front.beginPath();front.ellipse(b[0],b[1],fs*.49,fs*.21,0,0,tau);front.strokeStyle=golden;front.stroke();
      const radius=fs*.39;
      front.beginPath();front.arc(x,y,radius*1.78,0,tau);front.strokeStyle='#ffe39be0';front.lineWidth=1.1;front.stroke();
      front.beginPath();front.moveTo(x-radius,y);front.lineTo(x,y-radius);front.lineTo(x+radius,y);front.lineTo(x,y+radius);front.closePath();
      front.shadowColor='#ffc46c';front.shadowBlur=fs;front.fillStyle=golden;front.fill();front.shadowBlur=0;
      front.strokeStyle='#4a3233';front.lineWidth=1.25;front.stroke();
      const s=item.year+' · '+periodLabel(item.month)+'   '+Number(item.value.toFixed(field.average?3:2))+' '+field.unit;
      front.font='620 '+fs+'px "Segoe UI","Microsoft YaHei UI",sans-serif';
      const tw=Math.min(w-4,front.measureText(s).width+1.24*fs),th=fs*1.86;
      const cx=clamp(x+(x>w*.57?-1:1)*tw*.27,tw*.5+2,w-tw*.5-2);
      const cy=clamp(y+(y<fs*3.6?2.74:-2.75)*fs,th/2+2,h-th/2-2);
      line(front,[[x,y+(cy>y?1:-1)*fs*.74,0],[cx,cy,0]],golden,1.4);
      front.beginPath();front.roundRect(cx-tw/2,cy-th/2,tw,th,9);
      front.fillStyle='#081f2bf5';front.fill();front.strokeStyle='#ffe1a28a';front.lineWidth=1;front.stroke();
      text(s,cx,cy,golden,'center',fs,620);
      front.globalAlpha=1;
    }
    if(dur)request();
  }
  const observer=new ResizeObserver(resize);
  const abort=new AbortController(),opt={signal:abort.signal};
  const itemAt=(e:PointerEvent)=>{
    const rect=parent.getBoundingClientRect();
    const x=e.clientX-rect.left,y=e.clientY-rect.top;
    let d=clamp(w*.039,18,66)**2,closest:Sample|undefined;
    for(const pt of rendered){
      const distance=(pt.x-x)**2+(pt.y-y)**2;
      if(distance<=d){d=distance;closest=pt.item}
    }
    return closest;
  };
  parent.addEventListener('pointerdown',ev=>{
    if(ev.button!==0||gesture)return;
    gesture={id:ev.pointerId,x:ev.clientX,y:ev.clientY,a:camera.a,e:camera.e,drag:false};
    parent.setPointerCapture(ev.pointerId);
  },opt);
  parent.addEventListener('pointermove',ev=>{
    if(!gesture){
      const near=itemAt(ev);
      parent.style.cursor=near?'pointer':'grab';
      if(near?.key!==hover?.key){hover=near;request()}
      return;
    }
    if(ev.pointerId!==gesture.id)return;
    const dx=ev.clientX-gesture.x,dy=ev.clientY-gesture.y;
    if(Math.hypot(dx,dy)<5&&!gesture.drag)return;
    gesture.drag=true;parent.style.cursor='grabbing';hover=undefined;
    if(!overhead()){
      target.a=clamp(gesture.a-dx*.005,-1.24,1.24);
      target.e=clamp(gesture.e+dy*.005,.17,1.22);
      dirty=true;request();
    }
  },opt);
  function release(ev:PointerEvent){
    if(gesture?.id!==ev.pointerId)return;
    if(!gesture.drag&&ev.type==='pointerup'){
      const row=itemAt(ev);
      if(row)read().onSelect(row);
    }
    gesture=null;parent.style.cursor='grab';hover=undefined;request();
  }
  parent.addEventListener('pointerup',release,opt);
  parent.addEventListener('pointercancel',release,opt);
  parent.addEventListener('pointerleave',()=>{hover=undefined;request()},opt);
  parent.addEventListener('wheel',ev=>{
    if(ev.ctrlKey||ev.metaKey||document.body.scrollHeight>innerHeight+10&&document.activeElement!==parent)return;
    ev.preventDefault();
    target.zoom=clamp(target.zoom*Math.exp(-clamp(ev.deltaY,-160,160)*.001),.72,1.65);dirty=true;request();
  },{...opt,passive:false});
  parent.addEventListener('keydown',ev=>{
    if(ev.altKey||ev.metaKey||ev.ctrlKey)return;
    const p=read();
    if(ev.key==='Home'){target={...(overhead()?plan:paper)};dirty=true;request();return}
    if(!ev.key.startsWith('Arrow'))return;
    ev.preventDefault();
    const byYear=ev.key==='ArrowUp'||ev.key==='ArrowDown';
    const matching=p.field.rows.filter(item=>!p.hidden.includes(item.year)&&(byYear?item.month===p.selected.month:item.year===p.selected.year));
    const dir=ev.key==='ArrowRight'||ev.key==='ArrowDown'?1:-1;
    const next=matching[(matching.indexOf(p.selected)+matching.length+dir)%matching.length];
    if(next)p.onSelect(next);
  },opt);
  mesh.addEventListener('yumai:snapshot',()=>{if(frame)cancelAnimationFrame(frame);dirty=true;paint(performance.now())},opt);
  mesh.addEventListener('webglcontextlost',ev=>ev.preventDefault(),opt);
  resize();change();observer.observe(parent);
  return {change,destroy:()=>{if(frame)cancelAnimationFrame(frame);observer.disconnect();abort.abort();gpu?.destroy()}};
}

