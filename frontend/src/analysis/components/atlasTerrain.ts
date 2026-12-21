import * as T from 'three';
import type { GeoBundle } from '../types';
import { clamp, lonFactor, type Location, type Projection } from './atlasProjection';

type Dem = Pick<GeoBundle,'bounds'|'rivers'> & {
  cols:number; rows:number; elev:number[]; minElev:number; maxElev:number;
};
export type Relief = { city?:Dem; core?:Dem; floor:number; range:number };
export type Block = { rgb:number[] };
const origin:Location=[107.5,30];
const east=(lon:number)=>(lon-origin[0])*lonFactor;
const north=(lat:number)=>lat-origin[1];

let cached:Promise<Relief>|undefined;
export function loadRelief() {
  const read=async (part:string)=>{
    try {
      const r=await fetch('./terrain/cq_'+part+'_dem.json');
      if(!r.ok)return undefined;
      const data:Dem=await r.json();
      if(data.elev?.length===data.cols*data.rows&&data.cols>1&&data.rows>1&&data.bounds)return data;
    } catch { /* The administrative geometry remains usable without relief. */ }
    return undefined;
  };
  return cached??=Promise.all([read('municipality'),read('core')]).then(([city,core])=>{
    // The two files have different min/max display hints. Normalising them
    // independently would create an artificial shelf at the downtown seam.
    const values=[...(city?.elev??[]),...(core?.elev??[])].filter(v=>v!==-9999);
    const floor=values.length?Math.min(...values):0;
    return {city,core,floor,range:values.length?Math.max(1,Math.max(...values)-floor):1};
  });
}

// Row 0 is north. At the irregular edge, interpolate only measured samples
// and renormalise by their combined bilinear weight (-9999 is a mask).
function height(d:Dem,lon:number,lat:number) {
  const {bounds:b,cols,rows,elev}=d;
  const x=clamp((lon-b.minLon)/(b.maxLon-b.minLon)*(cols-1),0,cols-1);
  const y=clamp((b.maxLat-lat)/(b.maxLat-b.minLat)*(rows-1),0,rows-1);
  const i=Math.min(Math.floor(x),cols-2),j=Math.min(Math.floor(y),rows-2);
  let sum=0,total=0;
  for(let p=0;p<2;p++)for(let q=0;q<2;q++){
    const v=elev[(j+p)*cols+i+q];
    if(v===-9999)continue;
    const f=(q?x-i:1-x+i)*(p?y-j:1-y+j);
    total+=f;
    sum+=v*f;
  }
  if(total>1e-5)return sum/total;
  // Simplified rings occasionally fall just outside the raster mask. A
  // nearest-neighbourhood estimate from valid DEM cells avoids zero-height
  // spikes. Neither the district value nor distance to the boundary is used.
  for(let radius=1;radius<=4&&total<=1e-5;radius++){
    for(let py=Math.max(0,j-radius);py<=Math.min(rows-1,j+1+radius);py++)
      for(let px=Math.max(0,i-radius);px<=Math.min(cols-1,i+1+radius);px++){
        const v=elev[py*cols+px];
        if(v===-9999)continue;
        const weight=1/Math.max(.0001,(py-y)**2+(px-x)**2);
        total+=weight;sum+=v*weight;
      }
  }
  return total?sum/total:undefined;
}

export function sample(relief:Relief,x:number,y:number) {
  const norm=(v?:number)=>v==null?0:clamp((v-relief.floor)/relief.range,0,1);
  const a=relief.city?norm(height(relief.city,x,y)):0;
  if(!relief.core)return a;
  const b=relief.core.bounds;
  const k=clamp(Math.min(x-b.minLon,b.maxLon-x,y-b.minLat,b.maxLat-y)/.012,0,1);
  return k>0?a*(1-k)+norm(height(relief.core,x,y))*k:a;
}

type Vertex = [number,number,number];
const middle=(a:Vertex,b:Vertex):Location=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
const sq=(a:Vertex,b:Vertex)=>(a[0]-b[0])**2+(a[1]-b[1])**2;

// Split triangles along their longest edge to resolve the two source DEM
// grids, keeping the actual district boundary polylines at every scale.
function tessellate(geo:GeoBundle,dem:Relief) {
  const positions:number[]=[],attributes:number[]=[],edges:number[]=[],edgeAttributes:number[]=[];
  const close=dem.core?.bounds;
  const vertex=(x:number,y:number):Vertex=>[x,y,sample(dem,x,y)];
  const step=(a:Vertex,b:Vertex,c:Vertex)=>close&&
    Math.max(a[0],b[0],c[0])>close.minLon&&Math.min(a[0],b[0],c[0])<close.maxLon&&
    Math.max(a[1],b[1],c[1])>close.minLat&&Math.min(a[1],b[1],c[1])<close.maxLat?.0025**2:.026**2;
  const emit=(a:Vertex,id:number,face:number,top=1)=>{
    positions.push(east(a[0]),north(a[1]),a[2]);
    attributes.push(id,face,top);
  };
  function triangle(a:Vertex,b:Vertex,c:Vertex,id:number){
    const ab=sq(a,b),bc=sq(b,c),ca=sq(c,a);
    const largest=Math.max(ab,bc,ca);
    if(largest<=step(a,b,c)){
      emit(a,id,0); emit(b,id,0); emit(c,id,0);
      return;
    }
    if(bc===largest)[a,b,c]=[b,c,a];
    else if(ca===largest)[a,b,c]=[c,a,b];
    const m=vertex(...middle(a,b));
    triangle(a,m,c,id);triangle(m,b,c,id);
  }
  function rim(a:Vertex,b:Vertex,id:number){
    if(sq(a,b)>step(a,b,b)){
      const m=vertex(...middle(a,b));
      rim(a,m,id);rim(m,b,id);
      return;
    }
    emit(a,id,1);emit(b,id,1);emit(b,id,1,0);
    emit(a,id,1);emit(b,id,1,0);emit(a,id,1,0);
    edges.push(east(a[0]),north(a[1]),a[2],east(b[0]),north(b[1]),b[2]);
    edgeAttributes.push(id,2,1,id,2,1);
  }
  const add=(ring:Location[],id:number)=>{
    const points=ring.map(([x,y])=>vertex(x,y));
    const faces=T.ShapeUtils.triangulateShape(ring.map(p=>new T.Vector2(...p)),[]);
    for(const [i,j,k] of faces)triangle(points[i],points[j],points[k],id);
    points.forEach((a,i)=>rim(a,points[(i+1)%points.length],id));
  };
  geo.districts.forEach((district,id)=>district.rings.forEach(ring=>add(ring,id)));
  // Independently simplified boundaries contain small slivers. A continuous
  // municipal surface fills those gaps and is also the patrol basemap.
  const cityStart=positions.length/3;
  geo.outerRings.forEach(ring=>add(ring,geo.districts.length));
  return {
    cityStart,position:new Float32Array(positions),features:new Float32Array(attributes),
    edges:new Float32Array(edges),edgeFeatures:new Float32Array(edgeAttributes),
  };
}

export function segments(raw:Location[]|Location[][]):Location[][] {
  return Array.isArray(raw[0]?.[0])?raw as Location[][]:[raw as Location[]];
}

// The core DEM supplies a more detailed centreline for the same two rivers.
// Insert it at the closest vertices, without extending a river past its source.
function network(geo:GeoBundle,dem:Relief) {
  return Object.entries(geo.rivers).flatMap(([river,raw])=>segments(raw).map(pts=>{
    const detailed=dem.core?.rivers[river];
    if(!detailed||!pts.length)return {river,pts};
    const line=segments(detailed)[0];
    const distance=(a:Location,b:Location)=>(a[0]-b[0])**2+(a[1]-b[1])**2;
    const nearest=(xy:Location)=>pts.reduce((i,p,k)=>distance(xy,p)<distance(xy,pts[i])?k:i,0);
    const from=nearest(line[0]),to=nearest(line[line.length-1]);
    return {river,pts:[...pts.slice(0,from),...line,...pts.slice(to+1)]};
  }));
}

function waterMap(lines:ReturnType<typeof network>,bounds:GeoBundle['bounds'],core:boolean) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=core?1024:2048;
  const ctx=canvas.getContext('2d')!;
  const {minLon:a,maxLon:b,minLat:c,maxLat:d}=bounds;
  ctx.fillStyle='#000';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.lineCap='round';ctx.lineJoin='round';
  for(const {river,pts} of lines){
    ctx.beginPath();
    pts.forEach(([lon,lat],i)=>{
      const x=(lon-a)*canvas.width/(b-a),y=(d-lat)*canvas.height/(d-c);
      if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);
    });
    const width=(core?6.2:7)*(river==='yangtze'?1:.68);
    ctx.lineWidth=width*1.75;ctx.strokeStyle='#454545';ctx.stroke();
    ctx.lineWidth=width;ctx.strokeStyle='#ffffff';ctx.stroke();
  }
  const texture=new T.CanvasTexture(canvas);
  texture.anisotropy=4;
  return {
    texture,
    region:new T.Vector4(east(a),north(c),east(b)-east(a),north(d)-north(c)),
  };
}

const vertexShader=`
  uniform vec4 districts[40];
  uniform float scale;
  uniform float relief;
  uniform float chosen;
  uniform float base;
  uniform float cursor;
  uniform float grouped[40];
  attribute vec3 feature;
  varying vec3 vPoint;
  varying vec3 vColor;
  varying vec4 vShape;
  varying vec2 vFlags;
  void main() {
    int id=int(feature.x+0.5);
    vec4 district=districts[id];
    float focus=abs(feature.x-chosen)<0.5?1.:0.;
    float hover=abs(feature.x-cursor)<0.5?1.:0.;
    float edge=feature.y>1.5?1.:0.;
    float height=(base+district.w+position.z*relief)*feature.z;
    vPoint=vec3(position.xy,height/scale);
    vColor=district.rgb;
    vShape=vec4(feature.y,feature.z,position.z,height);
    vFlags=vec2(max(focus,hover*0.75),grouped[id]);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(vPoint+vec3(0.,0.,edge*0.8/scale),1.);
  }
`;
const fragmentShader=`
  uniform sampler2D water;
  uniform sampler2D localWater;
  uniform vec4 bounds;
  uniform vec4 localBounds;
  uniform float zoom;
  uniform float patrol;
  varying vec3 vPoint;
  varying vec3 vColor;
  varying vec4 vShape;
  varying vec2 vFlags;
  void main() {
    float focus=vFlags.x;
    vec3 normal=normalize(cross(dFdx(vPoint),dFdy(vPoint)));
    vec3 color=vColor;
    vec3 gold=vec3(1.,.828,.472);
    vec3 jade=vec3(.73,1.,.909);
    if (vShape.x>1.5) {
      color=mix(mix(jade,vec3(.29,.65,.66),patrol*.58),gold,focus);
    } else if (vShape.x>.5) {
      float f=vShape.y;
      float sheen=.40+.16*dot(normal.xy,vec2(-.8,.6));
      color=mix(vec3(.018,.117,.157),vColor*sheen,smoothstep(.0,.88,f));
      color+=jade*(.08*exp(-abs(f-.08)*45.)+.22*pow(f,9.));
      color=mix(color,gold,.25*focus*f);
    } else {
      float lighting=dot(normalize(vec3(-.54,.61,.78)),normal);
      float mountain=vShape.z;
      color*=.87+.25*lighting;
      color+=jade*(.095*mountain+.07*max(lighting-.52,0.));
      float contour=mountain*10.;
      float line=1.-smoothstep(.0,max(.002,fwidth(contour)),abs(fract(contour+.5)-.5));
      color+=jade*line*.085*smoothstep(.06,.25,mountain);
      if (vFlags.y>.5 && patrol<.5) {
        float hatch=step(.83,fract((gl_FragCoord.x+gl_FragCoord.y)/10.));
        color+=hatch*vec3(.065,.083,.079);
      }
      vec2 uv=(vPoint.xy-bounds.xy)/bounds.zw;
      vec2 core=(vPoint.xy-localBounds.xy)/localBounds.zw;
      vec2 weight=smoothstep(vec2(0.),vec2(.08),min(core,1.-core));
      float mixLocal=weight.x*weight.y*smoothstep(1.6,5.,zoom);
      float river=mix(texture2D(water,uv).r,texture2D(localWater,core).r,mixLocal);
      color=mix(color,vec3(.15,.53,.62),.76*smoothstep(.02,.25,river));
      color=mix(color,vec3(.58,.928,1.),smoothstep(.29,.81,river));
      color=mix(color,gold,.31*focus);
    }
    gl_FragColor=vec4(color,1.);
  }
`;

const storage=new WeakMap<GeoBundle,ReturnType<typeof tessellate>>();
export function createTerrain(canvas:HTMLCanvasElement,geo:GeoBundle,relief:Relief) {
  const gl=canvas.getContext('webgl2',{antialias:true,alpha:true,premultipliedAlpha:true});
  if(!gl)return null;
  const renderer=new T.WebGLRenderer({canvas,context:gl,alpha:true,antialias:true});
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.01,40);
  camera.up.set(0,0,1);
  renderer.setClearColor(0,0);
  renderer.setPixelRatio(clamp(window.devicePixelRatio,1.35,2));
  const data=storage.get(geo)??tessellate(geo,relief);
  storage.set(geo,data);
  const lines=network(geo,relief);
  const water=waterMap(lines,geo.bounds,false);
  const cb=relief.core?.bounds??geo.bounds;
  const local=waterMap(lines,{
    minLon:cb.minLon-.25,maxLon:cb.maxLon+.25,minLat:cb.minLat-.22,maxLat:cb.maxLat+.22,
  },true);
  const districts=Array.from({length:40},()=>new T.Vector4());
  const uniforms={
    scale:{value:1},relief:{value:1},base:{value:0},chosen:{value:-1},cursor:{value:-1},
    districts:{value:districts},zoom:{value:1},patrol:{value:0},
    grouped:{value:districts.map((_,i)=>geo.districts[i]?.cqDistrict===null?1:0)},
    bounds:{value:water.region},localBounds:{value:local.region},
    water:{value:water.texture},localWater:{value:local.texture},
  };
  const material=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,side:T.DoubleSide});
  const geometry=(position:Float32Array,feature:Float32Array)=>{
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.BufferAttribute(position,3));
    g.setAttribute('feature',new T.BufferAttribute(feature,3));
    return g;
  };
  const solid=new T.Mesh(geometry(data.position,data.features),material);
  const outline=new T.LineSegments(geometry(data.edges,data.edgeFeatures),material);
  solid.frustumCulled=outline.frustumCulled=false;
  outline.renderOrder=1;
  scene.add(solid,outline);
  const center=new T.Vector3();
  let width=0,height=0;
  return {
    render(p:Projection,blocks:Block[],active:number,cursor:number,patrol:boolean) {
      if(width!==p.w||height!==p.h){
        width=p.w;height=p.h;renderer.setSize(width,height,false);
      }
      const {scale,view,ca,sa,ce,se,cy}=p;
      const hw=width*.5/scale;
      camera.left=-hw;camera.right=hw;
      camera.top=cy/scale;camera.bottom=(cy-height)/scale;
      center.set(east(view.lon),north(view.lat),0);
      camera.position.set(sa*ce,-ca*ce,se).multiplyScalar(15).add(center);
      camera.lookAt(center);camera.updateProjectionMatrix();
      uniforms.scale.value=scale;
      uniforms.base.value=p.block;
      uniforms.chosen.value=active;uniforms.cursor.value=cursor;
      uniforms.relief.value=p.relief;
      uniforms.zoom.value=view.zoom;
      uniforms.patrol.value=Number(patrol);
      blocks.forEach(({rgb},i)=>districts[i].set(rgb[0]/255,rgb[1]/255,rgb[2]/255,0));
      districts[geo.districts.length].set(.075,.305,.315,patrol?0:-.9);
      solid.geometry.setDrawRange(patrol?data.cityStart:0,Infinity);
      outline.visible=!patrol;
      renderer.render(scene,camera);
    },
    dispose(){
      solid.geometry.dispose();outline.geometry.dispose();material.dispose();
      water.texture.dispose();local.texture.dispose();renderer.dispose();
    },
  };
}
