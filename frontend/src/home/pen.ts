/**
 * Pen movement in the 1200 × 400 design coordinates of the supplied ink rubbing.
 * Weight is the width of the inked brush. Zero means the nib is travelling clear
 * of the paper. Keeping pen movement separate from the image preserves the dry
 * brush channels in the original, including the extremely fine joins.
 */
type Sweep=[number,string];
const path:Sweep[]=[
  [25,'M147 120 C172 149 160 178 139 230'],
  [9,'M139 230 Q118 175 86 210'],
  [34,'M86 210 Q68 226 50 276 Q45 293 76 263'],
  [15,'M76 263 C105 238 167 222 184 215 Q200 209 208 184'],
  [24,'M208 184 C234 215 226 231 199 249'],
  [0,'M199 249 Q224 237 230 222'],
  [6,'M230 222 Q259 222 315 179'],
  [21,'M315 179 C336 168 289 242 250 273'],
  [6,'M250 273 Q229 298 207 309'],
  [0,'M207 309 Q294 256 357 79'],
  [23,'M357 79 C379 107 354 119 351 151'],
  [9,'M351 151 Q341 199 351 265'],
  [14,'M351 265 Q355 293 302 232'],
  [4,'M302 232 Q279 212 291 210 Q321 204 404 135'],
  [17,'M404 135 Q421 145 384 174'],
  [8,'M384 174 L345 202'],
  [14,'M345 202 Q361 195 392 219 C421 238 445 233 467 225'],
  [0,'M467 225 L470 190'],
  [22,'M470 190 Q478 169 521 149'],
  [11,'M521 149 Q613 101 654 110 Q667 112 619 127'],
  [0,'M619 127 Q596 67 548 82'],
  [21,'M548 82 Q597 63 557 126'],
  [9,'M557 126 C532 158 500 214 463 226'],
  [0,'M463 226 Q536 216 553 165'],
  [15,'M553 165 Q562 171 538 265'],
  [5,'M538 265 Q547 181 583 151'],
  [19,'M583 151 Q596 148 589 182'],
  [10,'M589 182 Q592 214 592 246'],
  [0,'M592 246 Q585 192 548 202'],
  [11,'M548 202 Q583 182 564 209 L554 233 L592 207'],
  [0,'M592 207 L592 246'],
  [13,'M592 246 Q597 323 535 341'],
  [5,'M535 341 C495 352 482 354 459 381'],
  [0,'M459 381 Q548 213 592 207'],
  [4,'M592 207 Q628 187 641 195'],
  [13,'M638 194 C656 205 708 163 734 148'],
  [6,'M734 148 Q735 142 716 143'],
  [0,'M716 143 Q712 134 712 88'],
  [18,'M712 88 Q734 109 713 158'],
  [10,'M713 158 Q694 225 706 269'],
  [0,'M706 269 L706 174'],
  [20,'M706 174 Q693 199 671 248 Q667 254 686 239'],
  [13,'M686 239 L716 213'],
  [4,'M716 213 Q747 174 755 152'],
  [12,'M755 152 Q762 164 750 222 L752 240'],
  [0,'M752 240 L758 173'],
  [8,'M758 173 Q798 127 809 135'],
  [24,'M809 135 Q821 140 807 172'],
  [9,'M807 172 Q800 212 811 274 Q806 290 789 238'],
  [0,'M789 238 Q787 173 756 193'],
  [10,'M756 193 Q797 164 774 201 L765 218 Q798 193 769 231 L758 261'],
  [9,'M758 261 Q763 266 806 226'],
  [3,'M806 226 Q841 197 881 196'],
  [0,'M881 196 L880 130'],
  [17,'M880 130 Q916 145 886 157'],
  [5,'M886 157 Q870 177 886 194'],
  [17,'M886 194 Q892 195 883 204'],
  [5,'M883 204 C870 238 926 239 897 253 Q887 264 841 261'],
  [0,'M841 261 Q935 133 971 59'],
  [12,'M971 59 Q1010 62 946 135'],
  [10,'M946 135 Q1018 55 991 114'],
  [14,'M991 114 C961 160 909 225 895 213'],
  [0,'M895 213 L903 173'],
  [6,'M903 173 Q952 147 999 143'],
  [21,'M999 143 Q1041 138 1053 155 Q1027 147 1009 151'],
  [0,'M1009 151 L972 152'],
  [15,'M972 152 Q1008 175 956 183'],
  [13,'M956 183 L994 190 Q946 219 956 212 L1013 210'],
  [15,'M1013 210 L945 244 L982 227'],
  [0,'M982 227 L978 166'],
  [15,'M978 166 Q994 247 969 278'],
  [5,'M969 278 Q966 288 939 308'],
  [0,'M939 308 Q898 259 840 261'],
  [9,'M840 261 Q899 257 934 270'],
  [20,'M934 270 C973 282 1013 311 1051 306'],
  [5,'M1051 306 Q1103 308 1182 270']
];
type Dot={x:number;y:number;t:number;weight:number};
function samplePen(){
  const el=document.createElementNS('http://www.w3.org/2000/svg','path');
  const dots:Dot[]=[];
  let t=0;
  for(const [weight,d] of path){
    el.setAttribute('d',d);
    const len=el.getTotalLength();
    const units=Math.ceil(len/.8);
    for(let i=0;i<=units;i++){
      const pt=el.getPointAtLength(len*i/units);
      dots.push({x:pt.x,y:pt.y,t,weight});
      t+=len/units*(weight?(.65+.034*weight):.15);
    }
  }
  for(const point of dots)point.t/=t;
  return dots;
}

/**
 * Assign every ink pixel a time along its nearest pen stroke. A thin diagonal
 * flourish and a heavy downstroke can overlap without a horizontal wipe. The
 * finished frame is the unmodified transparent image, displayed pixel-for-pixel.
 */
export function inkPlayer(canvas:HTMLCanvasElement, image:HTMLImageElement){
  const w=image.naturalWidth,h=image.naturalHeight;
  const scale=w/1200;
  canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d',{willReadFrequently:true})!;
  ctx.drawImage(image,0,0);
  const original=ctx.getImageData(0,0,w,h);
  const out=ctx.createImageData(w,h);
  const times=new Float32Array(w*h);
  const cost=new Float32Array(w*h).fill(Infinity);
  const dots=samplePen();
  for(const {x,y,t,weight} of dots){
    if(!weight)continue;
    const X=x*scale,Y=y*scale;
    const radius=Math.ceil((weight*.6+12)*scale);
    const x0=Math.max(0,Math.floor(X-radius)),x1=Math.min(w-1,Math.ceil(X+radius));
    const y0=Math.max(0,Math.floor(Y-radius)),y1=Math.min(h-1,Math.ceil(Y+radius));
    const inv=1/(weight*.35+6);
    for(let j=y0;j<=y1;j++){
      const dy=(Y-j)**2;
      for(let i=x0,idx=j*w+x0;i<=x1;i++,idx++){
        if(!original.data[idx*4+3])continue;
        const error=((X-i)**2+dy)*inv;
        if(error<cost[idx]){
          cost[idx]=error;
          times[idx]=t;
        }
      }
    }
  }
  const pixels:number[]=[];
  // Isolated splatters and stray bristles inherit the closest timed neighbour.
  for(let i=0;i<w*h;i++){
    if(original.data[i*4+3]===0)continue;
    if(!Number.isFinite(cost[i])){
      const x=i%w, y=Math.floor(i/w);
      let best=Infinity;
      for(let k=0;k<dots.length;k+=6){
        const d=dots[k];if(!d.weight)continue;
        const distance=(x-d.x*scale)**2+(y-d.y*scale)**2;
        if(distance<best){best=distance;times[i]=d.t;}
      }
    }
    pixels.push(i);
  }
  const indices=new Uint32Array(pixels);
  out.data.set(original.data);
  ctx.clearRect(0,0,w,h);
  let cursor=0, last=-1;
  return (fraction:number)=>{
    if(fraction!==last){
      if(fraction<=0)ctx.clearRect(0,0,w,h);
      else if(fraction>=1)ctx.drawImage(image,0,0);
      else {
        for(let j=0;j<indices.length;j++){
          const i=indices[j],a=i*4+3;
          const p=(fraction-times[i])/.0017;
          out.data[a]=p<=0?0:p>=1?original.data[a]:original.data[a]*p;
        }
        ctx.putImageData(out,0,0);
      }
      last=fraction;
    }
    while(cursor<dots.length-1&&dots[cursor].t<fraction)cursor++;
    while(cursor>0&&dots[cursor].t>fraction)cursor--;
    return dots[cursor];
  };
}
