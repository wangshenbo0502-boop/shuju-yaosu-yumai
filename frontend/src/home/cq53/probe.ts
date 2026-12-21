import {Matrix4,Vector3} from 'three';

// One texel of the already rendered HDR/depth pair. No CPU copy of the city mesh,
// extra scene render, invisible DOM boxes or screen-space guesses for facade picking.
export function createProbe(g:WebGL2RenderingContext, colorSlot:number,depthSlot:number){
  const program=g.createProgram()!;
  const add=(type:number,body:string)=>{
    const s=g.createShader(type)!;
    g.shaderSource(s,'#version 300 es\nprecision highp float;\nprecision highp sampler2D;\n'+body);
    g.compileShader(s);
    if(!g.getShaderParameter(s,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(s)??'定位程序初始化失败');
    g.attachShader(program,s);
    g.deleteShader(s);
  };
  add(g.VERTEX_SHADER,'layout(location=0) in vec2 position; void main(){gl_Position=vec4(position,0.,1.);}');
  add(g.FRAGMENT_SHADER,'uniform sampler2D surface;uniform sampler2D depth;uniform ivec2 at;out vec4 dest;void main(){dest=vec4(texelFetch(depth,at,0).r,texelFetch(surface,at,0).a,0.,1.);}');
  g.linkProgram(program);
  if(!g.getProgramParameter(program,g.LINK_STATUS))throw Error('场景点选初始化失败');
  g.useProgram(program);
  g.uniform1i(g.getUniformLocation(program,'surface'),colorSlot);
  g.uniform1i(g.getUniformLocation(program,'depth'),depthSlot);
  const at=g.getUniformLocation(program,'at');
  const pixel=new Float32Array(4);
  const target=g.createFramebuffer();
  const color=g.createRenderbuffer();
  g.bindRenderbuffer(g.RENDERBUFFER,color);
  g.renderbufferStorage(g.RENDERBUFFER,g.RGBA32F,1,1);
  g.bindFramebuffer(g.FRAMEBUFFER,target);
  g.framebufferRenderbuffer(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.RENDERBUFFER,color);
  if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw Error('场景拾取缓冲不可用');
  g.bindFramebuffer(g.FRAMEBUFFER,null);
  return (u:number,v:number,screen:WebGLVertexArrayObject,inv:Matrix4)=>{
    const w=g.drawingBufferWidth,h=g.drawingBufferHeight;
    const x=Math.max(0,Math.min(Math.floor(u*w),w-1)),y=Math.max(0,Math.min(Math.floor((1-v)*h),h-1));
    g.bindFramebuffer(g.FRAMEBUFFER,target);
    g.viewport(0,0,1,1);g.disable(g.DEPTH_TEST);
    g.useProgram(program);g.uniform2i(at,x,y);
    g.bindVertexArray(screen);
    g.drawArrays(g.TRIANGLES,0,3);
    g.readPixels(0,0,1,1,g.RGBA,g.FLOAT,pixel);
    g.bindFramebuffer(g.FRAMEBUFFER,null);
    g.viewport(0,0,w,h);
    if(pixel[0]>=1||pixel[0]<=0)return null;
    return {alpha:pixel[1],point:new Vector3(2*(x+.5)/w-1,2*(y+.5)/h-1,2*pixel[0]-1).applyMatrix4(inv)};
  };
}
