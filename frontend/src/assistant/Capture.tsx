import {useRef,useState,type PointerEvent} from 'react';
import {Check,Maximize,RotateCcw,X} from 'lucide-react';

type Frame={x:number;y:number;w:number;h:number};
type Point={x:number;y:number};

// Only the current local page. Never request access to other windows or desktop audio.
export async function snapshot() {
  const {toCanvas}=await import('html-to-image');
  const node=document.querySelector<HTMLElement>('.ym-shell');
  if(!node)throw Error('找不到当前页面。');
  const width=innerWidth, height=innerHeight;
  const frame=await toCanvas(node,{
    width,height,pixelRatio:Math.min(1.5,2400/Math.max(width,height)),
    skipFonts:true,backgroundColor:'#061821',
    style:{margin:'0',overflow:'visible',transform:'translateY(-'+window.scrollY+'px)',transition:'none'},
    filter:n=>{
      if(!(n instanceof Element))return true;
      if(n.matches('[data-no-capture], [hidden], script, audio, dialog:not([open])') ||
        getComputedStyle(n).display==='none') return false;
      if(n.matches('.cq-hero,.film-sheet,#ink-scroll,canvas,video')) {
        const rect=n.getBoundingClientRect();
        if(rect.bottom<=0||rect.top>=height||!rect.width||!rect.height) return false;
      }
      if(n instanceof HTMLCanvasElement) n.dispatchEvent(new Event('yumai:snapshot'));
      return true;
    }
  });
  return frame;
}

function encode(image:CanvasImageSource, box:Frame) {
  const c=document.createElement('canvas');
  const scale=Math.min(1,1920/Math.max(box.w,box.h));
  c.width=Math.max(1,Math.round(box.w*scale));
  c.height=Math.max(1,Math.round(box.h*scale));
  const ctx=c.getContext('2d')!;
  ctx.fillStyle='#061b23';ctx.fillRect(0,0,c.width,c.height);
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(image,box.x,box.y,box.w,box.h,0,0,c.width,c.height);
  const data=c.toDataURL('image/jpeg',.91);
  return data.length>2950000?c.toDataURL('image/jpeg',.75):data;
}
export async function readPicture(file:File){
  if(!/^image\/(jpeg|png|webp|bmp)$/i.test(file.type))throw Error('请选择 PNG、JPEG、WebP 或 BMP 图片。');
  if(file.size>15*1024*1024)throw Error('图片请控制在 15 MB 以内。');
  const bmp=await createImageBitmap(file);
  try{return encode(bmp,{x:0,y:0,w:bmp.width,h:bmp.height})}
  finally{bmp.close()}
}

export function Capture({frame,done}:{frame:HTMLCanvasElement;done:(image?:string)=>void}){
  const [url]=useState(()=>frame.toDataURL('image/jpeg',.94));
  const start=useRef<Point|null>(null);
  const [selection,setSelection]=useState<Frame|null>(null);
  const ready=selection&&selection.w*frame.width>=16&&selection.h*frame.height>=16;
  function position(e:PointerEvent<HTMLDivElement>){
    const b=e.currentTarget.getBoundingClientRect();
    return {x:Math.max(0,Math.min(1,(e.clientX-b.left)/b.width)),y:Math.max(0,Math.min(1,(e.clientY-b.top)/b.height))};
  }
  function move(e:PointerEvent<HTMLDivElement>){
    const a=start.current;
    if(!a)return;
    const p=position(e);
    setSelection({x:Math.min(a.x,p.x),y:Math.min(a.y,p.y),w:Math.abs(a.x-p.x),h:Math.abs(a.y-p.y)});
  }
  function accept(){
    const s=ready?selection:{x:0,y:0,w:1,h:1};
    done(encode(frame,{x:s.x*frame.width,y:s.y*frame.height,w:s.w*frame.width,h:s.h*frame.height}));
  }
  return <div role="dialog" aria-label="截取页面选区" aria-modal="true" data-no-capture="" className="yz-capture"
    onKeyDown={e=>{if(e.key==='Enter'&&e.target===e.currentTarget)accept()}}>
    <div className="yz-sheet" onPointerDown={e=>{
      if(e.button!==0)return;
      e.currentTarget.setPointerCapture(e.pointerId);start.current=position(e);setSelection(null);
    }} onPointerMove={move} onPointerUp={e=>{move(e);start.current=null}} onPointerCancel={()=>start.current=null}>
      <img src={url} draggable={false} alt="当前页面预览"/>
      {selection&&<div className="yz-selection" style={{
        left:selection.x*100+'%',top:selection.y*100+'%',width:selection.w*100+'%',height:selection.h*100+'%'
      }}/>}
    </div>
    <div className={'yz-crop-actions'+(selection&&selection.y>.5?' top':'')}>
      {!ready&&<span>拖动框选，或附上整页</span>}
      {ready&&<button type="button" onClick={()=>setSelection(null)}><RotateCcw/>重选</button>}
      <button type="button" onClick={()=>done()}><X/>取消</button>
      <button autoFocus type="button" onClick={accept}>{ready?<><Check/>附上选区</>:<><Maximize/>附上整页</>}</button>
    </div>
  </div>;
}
