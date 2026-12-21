import type {Atlas} from './scene';

type GL=WebGL2RenderingContext;
export type Pass='shadow'|'sunPlants'|'static'|'high'|'ship'|'river'|'fall'|'spray'|'post';
export type Pipeline={id:WebGLProgram;shape:WebGLUniformLocation|null;boat:WebGLUniformLocation|null;wave:WebGLUniformLocation|null};
type Source=Record<'FRAME'|'VERT'|'SHADOW_FRAG'|'SHARED'|'SOLID'|'WATER'|'FINISH'|'SCREEN_VERTEX',string>;
const precision='#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\nprecision highp sampler3D;\nprecision highp sampler2DArray;\n';
const defines:Record<Pass,string[]>={
  static:[],ship:['SHIPS'],high:['BRANCHES','PLANTED'],river:[],fall:['WATERFALL'],
  spray:['DROPLETS'],shadow:['SHADOW'],sunPlants:['SHADOW','PLANTED'],post:[]
};

// The source uses separate desktop texture samplers. In WebGL2, group equal-size maps
// in arrays without changing their format, dimensions, UV coordinates or material assignments.
function samples(banks:Atlas[],body:string){
  let helpers='';
  for(const {name,items} of banks){
    helpers+='uniform sampler2DArray '+name+';\n';
    items.forEach(({key},layer)=>{
      helpers+='vec4 fetch_'+key+'(vec2 st){return texture('+name+',vec3(st,'+layer+'.));}\n';
      helpers+='vec4 fetchLod_'+key+'(vec2 st,float lod){return textureLod('+name+',vec3(st,'+layer+'.),lod);}\n';
      body=body.replaceAll('texture('+key+',','fetch_'+key+'(')
        .replaceAll('textureLod('+key+',','fetchLod_'+key+'(');
    });
  }
  return helpers+body;
}
function sources(k:Pass,material:Source,banks:Atlas[]) {
  const shadow=k==='shadow'||k==='sunPlants';
  const fluid=k==='fall'||k==='spray'||k==='river';
  const head=precision+defines[k].map(s=>'#define '+s+' 1\n').join('')+
    material.FRAME+'layout(std140) uniform Camera { ViewState cam; };\n';
  if(k==='post'){
    // Transparent only where the original depth pass contains no geometry.
    const surface=material.FINISH
      .replace('vec4(.0086,.0136,.025,1.)','vec4(0.)')
      .replace('vec4(max(c,vec3(0.)),1.)',
        'vec4(texture(agx,(clamp(log2(1.+256.*max(c,vec3(0.)))/14.,0.,1.)*64.+.5)/65.).rgb,1.)');
    return [
      head+'layout(location=0)in vec2 pos;out vec2 texUV;\n'+material.SCREEN_VERTEX,
      head+'uniform sampler2D frameRGB;uniform sampler2D frameZ;uniform sampler3D agx;in vec2 texUV;out vec4 finalColor;\n'+samples(banks,surface)
    ];
  }
  const io=(dir:string)=>[dir+' vec2 uv;', 'flat '+dir+' int code;',
    shadow?'':(dir+' vec3 posW,normW,pigment;flat '+dir+' vec3 pbr;'+dir+' float paving;')].join('\n')+'\n';
  let v=head+'layout(location=0)in vec3 p;layout(location=1)in uvec4 q;\n'+io('out');
  if(k==='ship')v+='uniform int boatID;\n';
  if(k==='fall')v+='layout(location=2)in vec3 wave0;layout(location=3)in vec3 wave1;uniform vec2 oscillator;\n';
  if(k==='spray')for(let i=0;i<4;i++)v+='layout(location='+(i+2)+')in vec4 spray'+i+';\n';
  if(k==='high'||k==='sunPlants'){
    v+='layout(location=2)in vec4 rootPos;layout(location=3)in vec4 rootScale;layout(location=4)in vec4 rootQuat;\n';
  }
  v+=material.VERT.replace('int k=int(picks.root[gpu_InstanceIndex])*3;','')
    .replaceAll('plants.a[k+2]','rootQuat').replaceAll('plants.a[k+1]','rootScale').replaceAll('plants.a[k]','rootPos');
  // Only water needs a positive reflection tag. Store the source object ID in
  // the unused negative range of the terrain alpha, preserving the original RGB.
  const solid=k==='static'?'uniform float meshId;\n'+material.SOLID.replace(/}\s*$/, 'pixel.a=-(meshId+pixel.a); }'):material.SOLID;
  const f=head+io('in')+samples(banks,shadow?material.SHADOW_FRAG:
    'uniform sampler2D solar;\nout vec4 pixel;\n'+material.SHARED+(fluid?material.WATER:solid));
  return [v,f];
}

export function buildPrograms(g:GL,glsl:ArrayBuffer,banks:Atlas[]){
  const src:Source=JSON.parse(new TextDecoder().decode(glsl));
  const passes=Object.keys(defines) as Pass[];
  const shaders=new Map<string,WebGLShader>();
  function shader(code:string,type:number){
    if(shaders.has(code))return shaders.get(code)!;
    const s=g.createShader(type)!;
    g.shaderSource(s,code);
    g.compileShader(s);
    shaders.set(code,s);
    return s;
  }
  const all=passes.map(k=>{
    const [v,f]=sources(k,src,banks);
    const id=g.createProgram()!;
    g.attachShader(id,shader(v,g.VERTEX_SHADER));
    g.attachShader(id,shader(f,g.FRAGMENT_SHADER));
    g.linkProgram(id);
    return {k,id};
  });
  return ()=>{
    const programs={} as Record<Pass,Pipeline>;
    for(const {k,id} of all){
      if(!g.getProgramParameter(id,g.LINK_STATUS)){
        const logs=(g.getAttachedShaders(id)??[]).map(s=>g.getShaderInfoLog(s)).join(' ');
        console.error('CQ53',k,logs,g.getProgramInfoLog(id));
        throw Error('材质编译失败 · '+k+' '+logs.slice(0,160));
      }
      g.useProgram(id);
      const uniform=(s:string)=>g.getUniformLocation(id,s);
      g.uniformBlockBinding(id,g.getUniformBlockIndex(id,'Camera'),0);
      banks.forEach((bank,j)=>g.uniform1i(uniform(bank.name),j));
      g.uniform1i(uniform('solar'),banks.length);
      g.uniform1i(uniform('frameRGB'),banks.length+1);
      g.uniform1i(uniform('frameZ'),banks.length+2);
      g.uniform1i(uniform('agx'),banks.length+3);
      programs[k]={id,shape:uniform('meshId'),boat:uniform('boatID'),wave:uniform('oscillator')};
    }
    for(const s of shaders.values())g.deleteShader(s);
    return programs;
  };
}

