import type {Field} from './demandData';

/** Data coordinates (period, year and normalized magnitude) stay separate from camera and lighting. */
export type V3=[number,number,number];
export type Project=(u:number,v:number,z:number)=>V3;
export const clamp=(v:number,a=0,b=1)=>Math.max(a,Math.min(b,v));
const slope=(p:number,q:number)=>p*q<=0?0:2*p*q/(p+q);
function between(a:number|undefined,b:number,c:number,d:number|undefined,t:number){
  const u=c-b,m=a==null?u:slope(b-a,u),n=d==null?u:slope(u,d-c);
  return b+t*(m+t*(3*u-2*m-n+t*(m+n-2*u)));
}
export function seriesPoint(values:(number|undefined)[],x:number):number|undefined{
  const i=Math.floor(x),a=values[i],b=values[i+1],t=x-i;
  if(t<1e-7)return a;
  if(t>.9999999)return b;
  if(a==null||b==null)return;
  return between(values[i-1],a,b,values[i+2],t);
}

/** Generate gently interpolated patches ONLY where all four published corners exist.
 * Missing periods and disabled years produce holes. There are no interpolated tooltips. */
export function surface(field:Field){
  const {years,values,max}=field;
  const matrix=values.map(row=>row.map(d=>d?d.value/max:undefined));
  const span=years.length-1;
  const vertices:number[]=[];
  function cell(a:V3,b:V3,c:V3,d:V3,j:number,k:number){
    vertices.push(...a,j,k,...b,j,k,...c,j,k,...a,j,k,...c,j,k,...d,j,k);
  }
  const steps=18,depth=9;
  for(let col=0;col<10;col++){
    const columns=Array.from({length:steps+1},(_,q)=>matrix.map(row=>seriesPoint(row,col+q/steps)));
    for(let j=0;j<=span;j++){
      const valid=(r:number)=>matrix[r]?.[col]!=null&&matrix[r]?.[col+1]!=null;
      if(!valid(j))continue;
      for(let ix=0;ix<steps;ix++){
        const v=1-j/span,x=(col+ix/steps)/10,x1=(col+(ix+1)/steps)/10;
        const z0=columns[ix][j]!,z1=columns[ix+1][j]!;
        // A fine band at each observed year remains if an adjacent year is hidden.
        const e=.034/span;
        cell([x,v-e,z0],[x1,v-e,z1],[x1,v+e,z1],[x,v+e,z0],j,j);
        if(!valid(j+1))continue;
        const point=(idx:number,dy:number):V3=>{
          const t=dy/depth;
          const a=columns[idx];
          const z=between(valid(j-1)?a[j-1]:undefined,a[j]!,a[j+1]!,valid(j+2)?a[j+2]:undefined,t);
          return [(col+idx/steps)/10,1-(j+t)/span,z];
        };
        for(let iy=0;iy<depth;iy++)
          cell(point(ix,iy),point(ix+1,iy),point(ix+1,iy+1),point(ix,iy+1),j,j+1);
      }
    }
  }
  return new Float32Array(vertices);
}

const vertex = '#version 300 es\n'+[
  'precision highp float;',
  'layout(location=0) in vec3 pt; layout(location=1) in vec2 pair;',
  'uniform vec3 origin,axisX,axisY,axisZ; uniform float years[7],phase;',
  'uniform bool bottom; out vec3 v; out float present;',
  'void main(){',
  '  present=min(years[int(pair.x)],years[int(pair.y)]);',
  '  float rise=smoothstep(0.,1.,clamp((phase-.16*pt.x)/.84,0.,1.));',
  '  v=pt;',
  '  float h=bottom?-.19:pt.z*rise*present;',
  '  vec3 p=origin+axisX*pt.x+axisY*pt.y+axisZ*h;',
  '  gl_Position=vec4(p,1.);',
  '}'
].join('\n');
const fragment='#version 300 es\n'+[
  'precision highp float;',
  'in vec3 v; in float present; uniform bool bottom;',
  'uniform float levels,focus,span,dpr; out vec4 color;',
  'vec3 palette(float t){',
  '  vec3 a=vec3(.115,.36,.51), b=vec3(.255,.54,.67), c=vec3(.545,.46,.717);',
  '  vec3 d=vec3(.825,.405,.56), e=vec3(.995,.55,.34), f=vec3(1.,.858,.49);',
  '  if(t<.18)return mix(a,b,t/.18); if(t<.41)return mix(b,c,(t-.18)/.23);',
  '  if(t<.65)return mix(c,d,(t-.41)/.24); if(t<.85)return mix(d,e,(t-.65)/.2);',
  '  return mix(e,f,(t-.85)/.15);',
  '}',
  'float grid(float a,float thickness){',
  '  float p=abs(fract(a+.5)-.5);',
  '  float width=max(fwidth(a),.00005);',
  '  return (1.-smoothstep(.0,width*thickness*dpr,p))*(1.-smoothstep(.27,.81,width*dpr));',
  '}',
  'void main(){',
  '  if(present<=.003)discard;',
  '  if(bottom){',
  '    float b=floor(v.z*levels)/levels;',
  '    vec3 base=mix(vec3(.05,.16,.22),palette(b),.26+.28*b);',
  '    base=mix(base,vec3(.67,.87,.91),.30*grid(v.z*levels,.93));',
  '    base=mix(base,vec3(.62,.85,.92),.14*max(grid(v.x*10.,.86),grid(v.y*span,.79)));',
  '    color=vec4(base,.92*present);return;',
  '  }',
  '  vec3 at=v*vec3(1.82,.97,.88);',
  '  vec3 n=normalize(cross(dFdx(at),dFdy(at))); if(n.z<0.)n=-n;',
  '  float light=max(0.,dot(n,normalize(vec3(-.5,.34,1.))));',
  '  float rim=.09*pow(1.-n.z,2.);',
  '  vec3 rgb=palette(v.z)*(.79+.26*light)+rim*vec3(.64,.91,1.);',
  '  float fine=max(grid(v.x*60.,.86),grid(v.y*span*5.,.83));',
  '  float major=max(grid(v.x*10.,1.),grid(v.y*span,.96));',
  '  rgb=mix(rgb,vec3(.965,.984,1.),.38*fine+.31*major);',
  '  float band=1.-smoothstep(0.,max(fwidth(v.y)*2.1*dpr,.0001),abs(v.y-focus));',
  '  rgb=mix(rgb,vec3(1.,.939,.70),band);',
  '  color=vec4(rgb,present);',
  '}'
].join('\n');

export type State={project:Project;w:number;h:number;dpr:number;field:Field;shown:number[];phase:number;floor:boolean;focus:number};
export function gpuPainter(canvas:HTMLCanvasElement) {
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:false,depth:true});
  if(!gl)return null;
  const program=gl.createProgram()!;
  for(const [code,type] of [[vertex,gl.VERTEX_SHADER],[fragment,gl.FRAGMENT_SHADER]] as const){
    const s=gl.createShader(type)!;
    gl.shaderSource(s,code);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) {gl.deleteShader(s);gl.deleteProgram(program);return null}
    gl.attachShader(program,s);gl.deleteShader(s);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)){gl.deleteProgram(program);return null}
  gl.useProgram(program);
  const buf=gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER,buf);
  for(let loc=0;loc<2;loc++){
    gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,loc?2:3,gl.FLOAT,false,20,loc?12:0);
  }
  const loc=(k:string)=>gl.getUniformLocation(program,k);
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
  let uploaded:Float32Array|undefined;
  return {
    paint(data:Float32Array,state:State){
      const {w,h,project,dpr,field,shown,phase,floor,focus}=state;
      if(uploaded!==data){
        uploaded=data;gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
      }
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      const toClip=(p:V3):V3=>[p[0]/w*2-1,1-p[1]/h*2,p[2]];
      const a=toClip(project(0,0,0));
      gl.uniform3fv(loc('origin'),a);
      for(const [key,u,v,z] of [['axisX',1,0,0],['axisY',0,1,0],['axisZ',0,0,1]] as const){
        gl.uniform3fv(loc(key),toClip(project(u,v,z)).map((b,i)=>b-a[i]));
      }
      gl.uniform1fv(loc('years[0]'),new Float32Array([...shown,...Array(7-shown.length).fill(0)]));
      gl.uniform1f(loc('dpr'),dpr);gl.uniform1f(loc('phase'),phase);
      gl.uniform1f(loc('levels'),field.max/field.step*3);
      gl.uniform1f(loc('focus'),focus);gl.uniform1f(loc('span'),field.years.length-1);
      if(floor){gl.uniform1i(loc('bottom'),1);gl.drawArrays(gl.TRIANGLES,0,data.length/5)}
      gl.uniform1i(loc('bottom'),0);gl.drawArrays(gl.TRIANGLES,0,data.length/5);
    },
    destroy(){gl.deleteProgram(program);gl.deleteBuffer(buf)}
  };
}

/** Minimal projected fallback on classroom machines without WebGL2. */
export function software(ctx:CanvasRenderingContext2D,data:Float32Array,state:State) {
  const {project,shown,phase,floor}=state;
  const cells:{a:V3;b:V3;c:V3;d:V3;depth:number;z:number}[]=[];
  for(const base of floor?[true,false]:[false]){
    cells.length=0;
    for(let offset=0;offset<data.length;offset+=30){
      if(!Math.min(shown[data[offset+3]],shown[data[offset+4]]))continue;
      const pt=(i:number)=>project(data[i],data[i+1],base?-.19:data[i+2]*phase);
      const a=pt(offset),b=pt(offset+5),c=pt(offset+10),d=pt(offset+25);
      cells.push({a,b,c,d,z:data[offset+2],depth:a[2]+c[2]});
    }
    cells.sort((a,b)=>b.depth-a.depth);
    for(const f of cells){
      const {a,b,c,d,z}=f;
      const color='hsl('+(202+z*197)%360+' 65% '+((base?21:40)+z*22)+'%)';
      ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.lineTo(c[0],c[1]);ctx.lineTo(d[0],d[1]);ctx.closePath();
      ctx.fillStyle=color;ctx.fill();ctx.strokeStyle=base?color:'#deffff4d';ctx.lineWidth=.5;ctx.stroke();
    }
  }
}

