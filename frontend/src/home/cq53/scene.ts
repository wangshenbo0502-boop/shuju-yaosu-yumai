// Binary data contracts follow the CQ53 Blender scene exactly. All positions are Z-up.
export type Chunk = {url:string; size:number; sha256:string};
export type Texture = Chunk & {
  key:string; w:number; h:number; fmt:'hdr'|'srgb'|'raw'; wrap:boolean;
};
export type Section = {
  name:string; mode:'static'|'ship'|'high'|'stream'|'river'|'fall'|'spray';
  full:[number,number,number,number]; file:number; info:number; instances?:number;
  hi:number[]; lo:number[]; parts:number[][];
};
export type Manifest = {
  version:string; triangles:number; sourceObjects:number; treeCount:number; treeTriangles:number;
  mesh:Section[]; textures:Texture[]; geometry:Chunk[]; glsl:Chunk;
  trees:Chunk; motion:Chunk; transform:Chunk & {n:number};
  sun:number[]; fps:number; frames:number;
};
export type Loading = {phase:string; total:number; read:number; percent:number};
export type Atlas = {
  texture:WebGLTexture; name:string; items:Texture[];
};

const base = './cq53/';
export async function manifest(signal:AbortSignal):Promise<Manifest> {
  const response=await fetch(base+'scene.json',{signal,cache:'no-cache'});
  if(!response.ok) throw Error('未找到原模型资源清单');
  const m=await response.json() as Manifest;
  if(m.version!=='CQVIEW63'||!m.transform ||
    m.mesh.reduce((n,s)=>n+(s.mode==='high'?0:s.full[2]),0)!==m.triangles ||
    m.mesh.reduce((n,s)=>n+(s.instances??0),0)!==m.treeCount ||
    m.mesh.reduce((n,s)=>n+(s.instances??0)*s.full[2],0)!==m.treeTriangles ||
    m.triangles!==10611612 || m.treeCount!==54136 || m.textures.length!==33)
    throw Error('原模型清单校验失败');
  return m;
}

export async function read(part:Chunk, signal:AbortSignal, progress:(n:number)=>void) {
  const response=await fetch(base+part.url,{signal});
  if(!response.ok||!response.body)throw Error('读取失败 · '+part.url);
  const bytes=new Uint8Array(part.size);
  const input=response.body.getReader();
  let offset=0;
  while(true){
    const {done,value}=await input.read();
    if(done)break;
    if(offset+value.length>part.size)throw Error('资源大小不符 · '+part.url);
    bytes.set(value,offset);
    offset+=value.length;
    progress(value.length);
  }
  if(offset!==part.size)throw Error('资源不完整 · '+part.url);
  if(crypto.subtle){
    const hash=await crypto.subtle.digest('SHA-256',bytes);
    const key=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
    if(key!==part.sha256)throw Error('资源校验失败 · '+part.url);
  }
  signal.throwIfAborted();
  return bytes.buffer;
}

export function allocateMaps(g:WebGL2RenderingContext, maps:Texture[]): Atlas[] {
  const banks=new Map<string,Texture[]>();
  for(const t of maps){
    const tag=[t.w,t.h,t.fmt,t.wrap].join(':');
    if(!banks.has(tag))banks.set(tag,[]);
    banks.get(tag)!.push(t);
  }
  const limit=g.getParameter(g.MAX_TEXTURE_SIZE);
  if(limit<8192||banks.size>=g.getParameter(g.MAX_TEXTURE_IMAGE_UNITS))throw Error('显卡不支持原尺寸贴图');
  return Array.from(banks.values(),(items,i)=>{
    const {fmt,w,h,wrap}=items[0];
    const texture=g.createTexture()!;
    const target=g.TEXTURE_2D_ARRAY;
    g.bindTexture(target,texture);
    g.texStorage3D(target,Math.floor(Math.log2(Math.max(w,h)))+1,fmt==='hdr'?g.RGBA16F:fmt==='srgb'?g.SRGB8_ALPHA8:g.RGBA8,w,h,items.length);
    for(const axis of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T])g.texParameteri(target,axis,wrap?g.REPEAT:g.CLAMP_TO_EDGE);
    g.texParameteri(target,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR);
    g.texParameteri(target,g.TEXTURE_MAG_FILTER,g.LINEAR);
    const aniso=g.getExtension('EXT_texture_filter_anisotropic');
    if(aniso)g.texParameterf(target,aniso.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(4,g.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    return {texture,name:'bank'+i,items};
  });
}

export async function uploadMap(g:WebGL2RenderingContext, banks:Atlas[], img:Texture, data:ArrayBuffer, signal:AbortSignal){
  const bank=banks.find(a=>a.items.includes(img))!;
  const layer=bank.items.indexOf(img);
  const target=g.TEXTURE_2D_ARRAY;
  if(img.fmt==='hdr'){
    g.bindTexture(target,bank.texture);
    g.texSubImage3D(target,0,0,0,layer,img.w,img.h,1,g.RGBA,g.HALF_FLOAT,new Uint16Array(data));
    return;
  }
  const bitmap=await createImageBitmap(new Blob([data]),{
    imageOrientation:'flipY',premultiplyAlpha:'none',colorSpaceConversion:'none'
  });
  try {
    signal.throwIfAborted();
    if(bitmap.width!==img.w||bitmap.height!==img.h)throw Error('原始贴图尺寸不符 · '+img.key);
    g.bindTexture(target,bank.texture);
    g.texSubImage3D(target,0,0,0,layer,img.w,img.h,1,g.RGBA,g.UNSIGNED_BYTE,bitmap);
  } finally { bitmap.close(); }
}

