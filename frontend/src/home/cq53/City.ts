import { createProbe } from './probe';
import { Box3, Frustum, Matrix4, Vector3, type PerspectiveCamera, type OrthographicCamera } from 'three';
import { allocateMaps,manifest,read,uploadMap,type Atlas,type Loading,type Manifest,type Section,type Chunk } from './scene';
import { buildPrograms,type Pass,type Pipeline } from './programs';

type GL=WebGL2RenderingContext;
type Batch={name:string;vao:WebGLVertexArrayObject; count:number; info:number; instances:number; box:Box3; parts:{first:number; count:number; box:Box3}[]};
type Target={fb:WebGLFramebuffer; z:WebGLTexture; rgb:WebGLTexture|null};
const nextFrame=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));

function buffer(g:GL,target:number,data:ArrayBufferView){
  const b=g.createBuffer()!;
  g.bindBuffer(target,b);g.bufferData(target,data,g.STATIC_DRAW);
  return b;
}
function bounds(lo:number[],hi:number[],eps=.026){
  return new Box3(new Vector3().fromArray(lo),new Vector3().fromArray(hi)).expandByScalar(eps);
}
function toBatch(g:GL,item:Section,data:ArrayBuffer,instances:WebGLBuffer,firstInstance:number){
  const vao=g.createVertexArray()!;
  g.bindVertexArray(vao);
  const [off,n,m,extra]=item.full;
  buffer(g,g.ARRAY_BUFFER,new Uint8Array(data,off,n*28));
  g.enableVertexAttribArray(0);g.vertexAttribPointer(0,3,g.FLOAT,false,0,0);
  g.enableVertexAttribArray(1);g.vertexAttribIPointer(1,4,g.UNSIGNED_INT,0,12*n);
  buffer(g,g.ELEMENT_ARRAY_BUFFER,new Uint32Array(data,off+28*n,m*3));
  if(item.mode==='high'){
    g.bindBuffer(g.ARRAY_BUFFER,instances);
    for(let j=0;j<3;j++){
      g.enableVertexAttribArray(j+2);
      g.vertexAttribPointer(j+2,4,g.FLOAT,false,48,firstInstance*48+j*16);
      g.vertexAttribDivisor(j+2,1);
    }
  }else if(extra){
    buffer(g,g.ARRAY_BUFFER,new Float32Array(data,off+28*n+m*12,n*extra));
    const stride=extra===6?3:4;
    for(let j=0;j<extra/stride;j++){
      g.enableVertexAttribArray(j+2);
      g.vertexAttribPointer(j+2,stride,g.FLOAT,false,extra*4,stride*4*j);
    }
  }
  let first=0;
  const parts=item.parts.map(p=>{
    const info={first,count:p[0]*3,box:bounds(p.slice(1,4),p.slice(4),.001)};
    first+=info.count;
    return info;
  });
  g.bindVertexArray(null);
  return {name:item.name,vao,count:m*3,info:item.info,instances:item.instances??0,box:bounds(item.lo,item.hi,item.mode==='spray'?.38:.026),parts};
}

function attachment(g:GL,w:number,h:number,color:boolean):Target{
  const fb=g.createFramebuffer()!;
  g.bindFramebuffer(g.FRAMEBUFFER,fb);
  const add=(depth:boolean)=>{
    const tex=g.createTexture()!;
    g.bindTexture(g.TEXTURE_2D,tex);
    g.texStorage2D(g.TEXTURE_2D,1,depth?g.DEPTH_COMPONENT32F:g.RGBA16F,w,h);
    for(const option of [g.TEXTURE_MIN_FILTER,g.TEXTURE_MAG_FILTER])g.texParameteri(g.TEXTURE_2D,option,depth?g.NEAREST:g.LINEAR);
    for(const axis of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T])g.texParameteri(g.TEXTURE_2D,axis,g.CLAMP_TO_EDGE);
    g.framebufferTexture2D(g.FRAMEBUFFER,depth?g.DEPTH_ATTACHMENT:g.COLOR_ATTACHMENT0,g.TEXTURE_2D,tex,0);
    return tex;
  };
  const z=add(true),rgb=color?add(false):null;
  if(!color){g.drawBuffers([g.NONE]);g.readBuffer(g.NONE);}
  if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw Error('显卡无法建立原画帧缓冲');
  return {fb,z,rgb};
}
function release(g:GL,target?:Target){
  if(!target)return;
  g.deleteFramebuffer(target.fb);g.deleteTexture(target.z);g.deleteTexture(target.rgb);
}

export class City {
  private g:GL;
  private scene!:Manifest;
  private shaders!:Record<Pass,Pipeline>;
  private layers:Record<Section['mode'],Batch[]>={static:[],river:[],stream:[],ship:[],fall:[],spray:[],high:[]};
  private banks:Atlas[]=[];
  private motion!:Float32Array;
  private block=new Float32Array(156);
  private cameraBuffer!:WebGLBuffer;
  private frustum=new Frustum();
  private vp=new Matrix4();
  private inverse=new Matrix4();
  private terrain?:Target;
  private frame?:Target;
  private screen!:WebGLVertexArrayObject;
  private previousWidth=0;
  private previousHeight=0;
  private currentPass?:Pass;
  private probe?:ReturnType<typeof createProbe>;
  private originalRoots!:Float32Array;
  private activeRoots!:Float32Array;
  private radii!:Float32Array;
  private plantBuffer!:WebGLBuffer;
  private filtered=false;
  private white=false;
  private dirty=true;

  constructor(canvas:HTMLCanvasElement){
    const g=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:true,powerPreference:'high-performance',antialias:false,stencil:false,depth:false});
    if(!g||!g.getExtension('EXT_color_buffer_float'))throw Error('请在已启用硬件加速的浏览器中打开原模型');
    this.g=g;
    g.getExtension('KHR_parallel_shader_compile');
    g.getExtension('OES_texture_float_linear');
  }
  async load(signal:AbortSignal,notify:(s:Loading)=>void){
    const g=this.g;
    const m=this.scene=await manifest(signal);
    const total=[m.trees,m.glsl,m.motion,m.transform,...m.geometry,...m.textures].reduce((n,entry)=>n+entry.size,0);
    let loaded=0,time=0;
    const report=(phase:string,percent:number)=>notify({phase,percent,read:loaded,total});
    const get=(part:Chunk)=>read(part,signal,n=>{
      loaded+=n;
      if(performance.now()-time>48){
        report('载入山城',Math.floor(loaded*93/total));
        time=performance.now();
      }
    });
    report('读取原模型',0);
    this.banks=allocateMaps(g,m.textures);
    const compile=buildPrograms(g,await get(m.glsl),this.banks);
    this.originalRoots=new Float32Array(await get(m.trees));
    this.activeRoots=new Float32Array(this.originalRoots.length);
    this.radii=new Float32Array(m.treeCount);
    const trees=this.plantBuffer=buffer(g,g.ARRAY_BUFFER,this.originalRoots);
    let root=0;
    for(const entry of m.mesh){
      if(entry.mode!=='high')continue;
      const extent=entry.hi.map((v,k)=>Math.max(Math.abs(v),Math.abs(entry.lo[k])));
      for(let i=0;i<(entry.instances??0);i++,root++){
        const j=root*12+4, src=this.originalRoots;
        this.radii[root]=Math.hypot(src[j]*extent[0],src[j+1]*extent[1],src[j+2]*extent[2])+.008;
      }
    }
    this.motion=new Float32Array(await get(m.motion));
    const lutData=await get(m.transform);
    const lut=g.createTexture()!;
    g.activeTexture(g.TEXTURE0+this.banks.length+3);
    g.bindTexture(g.TEXTURE_3D,lut);
    const N=m.transform.n;
    g.texStorage3D(g.TEXTURE_3D,1,g.RGBA16F,N,N,N);
    g.texSubImage3D(g.TEXTURE_3D,0,0,0,0,N,N,N,g.RGBA,g.HALF_FLOAT,new Uint16Array(lutData));
    g.texParameteri(g.TEXTURE_3D,g.TEXTURE_MIN_FILTER,g.LINEAR);
    g.texParameteri(g.TEXTURE_3D,g.TEXTURE_MAG_FILTER,g.LINEAR);
    g.activeTexture(g.TEXTURE0);
    let instanceBase=0;
    const offsets=m.mesh.map(it=>{
      const first=instanceBase;
      instanceBase+=it.instances??0;
      return first;
    });
    const uploaded=new Map<Section,Batch>();
    const work=[
      ...m.geometry.map((part,i)=>async()=>{
        const data=await get(part);
        m.mesh.forEach((it,index)=>{
          if(it.file===i)uploaded.set(it,toBatch(g,it,data,trees,offsets[index]));
        });
      }),
      ...m.textures.map(part=>async()=>uploadMap(g,this.banks,part,await get(part),signal)),
    ];
    let start=0;
    const worker=async()=>{
      while(start<work.length){
        signal.throwIfAborted();
        await work[start++]();
      }
    };
    await Promise.all([worker(),worker(),worker(),worker()]);
    signal.throwIfAborted();
    for(const it of m.mesh)this.layers[it.mode].push(uploaded.get(it)!);
    report('还原材质与光影',94);
    await nextFrame();
    signal.throwIfAborted();
    this.banks.forEach((layer,i)=>{
      g.activeTexture(g.TEXTURE0+i);
      g.bindTexture(g.TEXTURE_2D_ARRAY,layer.texture);
      g.generateMipmap(g.TEXTURE_2D_ARRAY);
    });
    this.shaders=compile();
    this.probe=createProbe(g,this.banks.length+1,this.banks.length+2);
    this.screen=g.createVertexArray()!;
    g.bindVertexArray(this.screen);
    buffer(g,g.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]));
    g.enableVertexAttribArray(0);g.vertexAttribPointer(0,2,g.FLOAT,false,0,0);
    this.block.set(m.sun,32);
    this.cameraBuffer=g.createBuffer()!;
    g.bindBuffer(g.UNIFORM_BUFFER,this.cameraBuffer);
    g.bufferData(g.UNIFORM_BUFFER,this.block,g.DYNAMIC_DRAW);
    g.bindBufferBase(g.UNIFORM_BUFFER,0,this.cameraBuffer);
    this.check();
    g.activeTexture(g.TEXTURE0+this.banks.length);
    const solar=attachment(g,8192,6144,false);
    g.viewport(0,0,8192,6144);
    g.disable(g.CULL_FACE);
    g.disable(g.BLEND);
    g.enable(g.DEPTH_TEST);g.depthMask(true);g.depthFunc(g.LESS);
    g.clear(g.DEPTH_BUFFER_BIT);
    this.select('shadow');
    this.section('static',false);
    this.select('sunPlants');
    this.plants();
    g.bindFramebuffer(g.FRAMEBUFFER,null);
    g.bindTexture(g.TEXTURE_2D,solar.z);
    g.deleteFramebuffer(solar.fb);
    g.depthFunc(g.LEQUAL);
    g.activeTexture(g.TEXTURE0);
    this.check();
    report('绘制山城全景',98);
    await this.finish(signal);
    return m;
  }

  private check(){
    const err=this.g.getError();
    if(err!==this.g.NO_ERROR || this.g.isContextLost())throw Error('原画渲染未完成 · WebGL '+err);
  }
  async finish(signal:AbortSignal){
    const g=this.g;
    const fence=g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE,0);
    g.flush();
    if(!fence)throw Error('无法等待图形处理器');
    try{
      for(;;){
        signal.throwIfAborted();
        const status=g.clientWaitSync(fence,0,0);
        if(status===g.WAIT_FAILED)throw Error('图形处理器未响应');
        if(status!==g.TIMEOUT_EXPIRED)break;
        await nextFrame();
      }
      this.check();
    }finally{g.deleteSync(fence);}
  }
  private select(key:Pass){
    const p=this.shaders[key];
    if(this.currentPass!==key){this.currentPass=key;this.g.useProgram(p.id);}
    return p;
  }

  private section(key:'static'|'stream'|'river',clip=true,split=false){
    const g=this.g;
    const batches=this.layers[key];
    for(let i=0;i<batches.length;i++){
      const item=batches[i];
      if(clip&&!this.frustum.intersectsBox(item.box))continue;
      g.bindVertexArray(item.vao);
      if(this.currentPass==='static')g.uniform1f(this.shaders.static.shape,i+1);
      if(!split||item.parts.length<=1){
        g.drawElements(g.TRIANGLES,item.count,g.UNSIGNED_INT,0);
        continue;
      }
      let first=0,count=0;
      for(const tile of item.parts){
        if(this.frustum.intersectsBox(tile.box)){
          if(!count)first=tile.first;
          count+=tile.count;
        }else if(count){
          g.drawElements(g.TRIANGLES,count,g.UNSIGNED_INT,4*first);
          count=0;
        }
      }
      if(count)g.drawElements(g.TRIANGLES,count,g.UNSIGNED_INT,4*first);
    }
  }
  // The full-resolution plant prototypes never change. For close viewpoints
  // compact only instances whose conservative bounds intersect the viewport.
  private plants(clip=false){
    const g=this.g;
    const slots=this.layers.high;
    const counts=new Uint32Array(slots.length);
    if(clip){
      const input=this.originalRoots,output=this.activeRoots;
      const planes=this.frustum.planes;
      let first=0;
      for(let k=0;k<slots.length;k++){
        const end=first+slots[k].instances;
        let dest=first*12;
        for(let i=first;i<end;i++){
          const j=i*12,x=input[j],y=input[j+1],z=input[j+2];
          const r=this.radii[i];
          let hit=true;
          for(let t=0;t<6;t++){
            const p=planes[t], n=p.normal;
            if(x*n.x+y*n.y+z*n.z+p.constant < -r){hit=false;break;}
          }
          if(hit){
            for(let a=0;a<12;a++)output[dest++]=input[j+a];
            counts[k]++;
          }
        }
        first=end;
      }
    }
    if(clip||this.filtered){
      g.bindBuffer(g.ARRAY_BUFFER,this.plantBuffer);
      g.bufferData(g.ARRAY_BUFFER,clip?this.activeRoots:this.originalRoots,g.STREAM_DRAW);
    }
    this.filtered=clip;
    for(let i=0;i<slots.length;i++){
      const item=slots[i],n=clip?counts[i]:item.instances;
      if(!n)continue;
      g.bindVertexArray(item.vao);
      g.drawElementsInstanced(g.TRIANGLES,item.count,g.UNSIGNED_INT,0,n);
    }
  }
  pick(u:number,v:number){
    if(!this.frame||!this.probe||this.g.isContextLost())return null;
    const hit=this.probe(u,v,this.screen,this.inverse);
    this.currentPass=undefined;
    if(!hit)return null;
    const index=Math.floor(-hit.alpha)-1;
    return {point:hit.point,name:this.layers.static[index]?.name??(hit.alpha>.43?'river':'')};
  }
  boat(index:number,time:number){
    const tick=time*this.scene.fps%this.scene.frames;
    const n=Math.floor(tick),frac=tick-n;
    const a=n*106+index*16+12,b=((n+1)%this.scene.frames)*106+index*16+12;
    return new Vector3().fromArray(this.motion,a).lerp(new Vector3().fromArray(this.motion,b),frac);
  }
  toggleMaterial(){
    this.white=!this.white;
    this.dirty=true;
    return this.white;
  }
  draw(camera:PerspectiveCamera|OrthographicCamera,distance:number,seconds:number){
    const g=this.g, m=this.scene;
    const w=g.drawingBufferWidth,h=g.drawingBufferHeight;
    if(w<2||h<2||g.isContextLost())return;
    if(w!==this.previousWidth||h!==this.previousHeight){
      release(g,this.frame);release(g,this.terrain);
      g.activeTexture(g.TEXTURE0);
      this.terrain=attachment(g,w,h,true);
      this.frame=attachment(g,w,h,true);
      this.previousHeight=h;
      this.previousWidth=w;
      this.dirty=true;
      g.activeTexture(g.TEXTURE0+this.banks.length+1);
      g.bindTexture(g.TEXTURE_2D,this.frame.rgb);
      g.activeTexture(g.TEXTURE0+this.banks.length+2);
      g.bindTexture(g.TEXTURE_2D,this.frame.z);
      g.activeTexture(g.TEXTURE0);
    }
    const prev=this.vp.elements.slice();
    camera.updateMatrixWorld();
    const vp=this.vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    const update=this.dirty||prev.some((n,i)=>Math.abs(n-vp.elements[i])>1e-10);
    const b=this.block;
    b.set(vp.elements,0);
    b.set(this.inverse.copy(vp).invert().elements,16);
    camera.position.toArray(b,96);
    for(let i=0;i<3;i++)b[100+i]=camera.matrixWorld.elements[8+i];
    const tick=seconds*m.fps%m.frames;
    const k0=Math.floor(tick),k1=(k0+1)%m.frames,f=tick-k0;
    const sample=(i:number)=>this.motion[k0*106+i]*(1-f)+this.motion[k1*106+i]*f;
    for(let i=0;i<48;i++){
      b[48+i]=sample(i);
      b[108+i]=sample(48+i);
    }
    b[99]='isOrthographicCamera' in camera?1:0;
    b[106]=this.white?1:0;
    b[103]=seconds%(m.frames/m.fps);
    b[104]=w;b[105]=h;
    b[107]=2*(b[99]?1:distance)/Math.abs(camera.projectionMatrix.elements[0]);
    g.bindBuffer(g.UNIFORM_BUFFER,this.cameraBuffer);
    g.bufferSubData(g.UNIFORM_BUFFER,0,b);
    g.viewport(0,0,w,h);g.enable(g.DEPTH_TEST);g.depthMask(true);
    const split=b[107]<12;
    // Static mesh and full-detail tree instances are rendered once per camera change.
    // During animation, copy both color and depth before drawing the moving objects.
    if(update){
      this.frustum.setFromProjectionMatrix(vp);
      g.bindFramebuffer(g.FRAMEBUFFER,this.terrain!.fb);
      g.clearColor(.0086,.0136,.025,0);
      g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);
      this.select('static');this.section('static',true,split);
      this.select('high');this.plants(b[107]<23);
      this.dirty=false;
    }
    g.bindFramebuffer(g.READ_FRAMEBUFFER,this.terrain!.fb);
    g.bindFramebuffer(g.DRAW_FRAMEBUFFER,this.frame!.fb);
    g.blitFramebuffer(0,0,w,h,0,0,w,h,g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT,g.NEAREST);
    const ship=this.select('ship');
    for(const item of this.layers.ship){
      g.bindVertexArray(item.vao);g.uniform1i(ship.boat,item.info);
      g.drawElements(g.TRIANGLES,item.count,g.UNSIGNED_INT,0);
    }
    this.select('river');
    this.section('river',true,split);this.section('stream',true,split);
    for(const k of ['fall','spray'] as const){
      const pass=this.select(k);
      this.layers[k].forEach((item,i)=>{
        if(!this.frustum.intersectsBox(item.box))return;
        if(k==='fall')g.uniform2f(pass.wave,sample(96+i*2),sample(97+i*2));
        g.bindVertexArray(item.vao);
        g.drawElements(g.TRIANGLES,item.count,g.UNSIGNED_INT,0);
      });
    }
    g.bindFramebuffer(g.FRAMEBUFFER,null);
    g.disable(g.DEPTH_TEST);g.depthMask(false);
    this.select('post');
    g.bindVertexArray(this.screen);
    g.drawArrays(g.TRIANGLES,0,3);
  }

  destroy(){
    if(!this.g.isContextLost())this.g.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

