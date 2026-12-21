import { useLayoutEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowDown } from 'lucide-react';
import { inkPlayer } from './pen';
gsap.registerPlugin(ScrollTrigger);

export function InkScroll({active,toFilm}:{active:boolean;toFilm:()=>void}){
  const root=useRef<HTMLElement>(null);
  const canvas=useRef<HTMLCanvasElement>(null);
  const point=useRef<HTMLDivElement>(null);
  const ink=useRef<HTMLImageElement>(null);
  const player=useRef<ReturnType<typeof inkPlayer>|null>(null);
  useLayoutEffect(()=>{
    if(!active)return;
    const box=root.current!, paper=canvas.current!,dot=point.current!,pic=ink.current!;
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    let cancelled=false;
    let clean=()=>{};
    async function setup(){
      await pic.decode();
      if(cancelled)return;
      const trace=player.current??=inkPlayer(paper,pic);
      const context=gsap.context(()=>{
        const q=gsap.utils.selector(box);
        const [entry,exit]=Array.from(box.querySelectorAll<SVGPathElement>('.ink-river'));
        const [intro,foot]=q('.ink-sub');
        const state={at:0};
        function paint(){
          const at=Math.min(1,Math.max(0,state.at));
          const pen=trace(at);
          box.dataset.inkProgress=at.toFixed(4);
          dot.style.left=pen.x/12+'%';dot.style.top=pen.y/4+'%';
          dot.style.opacity=at>.00001&&at<.9999?(pen.weight?'1':'.22'):'0';
        }
        const segments=[entry,exit].map(p=>{
          const len=p.getTotalLength();
          gsap.set(p,{strokeDasharray:len,strokeDashoffset:len});
          return p;
        });
        const timeline=gsap.timeline({defaults:{ease:'none'},
          scrollTrigger:{trigger:box,start:'top 57%',end:'bottom bottom',scrub:.38,invalidateOnRefresh:true}});
        timeline.fromTo(intro,{opacity:0,y:24},{opacity:1,y:0,duration:.14},.01)
          .to(segments[0],{strokeDashoffset:0,duration:.245},0)
          .to(state,{at:1,duration:.635,onUpdate:paint},.218)
          .to(segments[1],{strokeDashoffset:0,duration:.16},.84)
          .fromTo(foot,{opacity:0,y:22},{opacity:1,y:0,duration:.115},.848)
          .fromTo('.ink-sign',{scale:1.17,opacity:0},{opacity:1,scale:1,duration:.05,ease:'power2.out'},.86);
        paint();box.classList.add('pen-ready');
        timeline.scrollTrigger?.refresh();
      },box);
      clean=()=>{context.revert();box.classList.remove('pen-ready');};
    }
    void setup().catch(()=>box.classList.add('ink-static'));
    return ()=>{cancelled=true;clean();};
  },[active]);
  return <section ref={root} className="ink-scroll" id="ink-scroll" aria-label="山水有相逢">
    <div className="ink-sheet">
      <div className="sheet-fog"/>
      <div className="ink-sub ink-prose">长江与嘉陵江，在朝天门相逢。</div>
      <div className="ink-title">
        <svg viewBox="0 0 1200 400" aria-hidden="true" className="ink-lines">
          <defs><linearGradient id="gild"><stop stopColor="#997239"/><stop offset=".49" stopColor="#d9b573"/><stop offset="1" stopColor="#ad8039"/></linearGradient></defs>
          <path className="ink-river" d="M-250 -380 C 250 -315 51 -215 -48 -84 C -213 135 28 -74 147 120"/>
          <path className="ink-river" d="M1182 270 C 1434 160 1341 369 1170 442 C 995 516 732 483 615 620 Q 602 637 600 692"/>
        </svg>
        <img ref={ink} alt="山水有相逢" src="./visual/ink.png" width="2172" height="724"/>
        <canvas ref={canvas} aria-hidden="true"/>
        <div className="ink-point" ref={point}/>
        <div className="ink-sign" aria-hidden="true">巴<br/>渝</div>
      </div>
      <div className="ink-sub ink-ending">
        <p>沿着两江，看一座山城的烟火。</p>
        <button type="button" onClick={toFilm}>走进影像 <ArrowDown/></button>
      </div>
    </div>
  </section>;
}
