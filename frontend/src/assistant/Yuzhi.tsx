import {useCallback,useEffect,useLayoutEffect,useRef,useState,type RefObject} from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {ArrowUp,ArrowUpRight,AudioLines,Check,ChevronRight,Copy,ImagePlus,LoaderCircle,Mic,Minus,
  PanelLeft,PanelRight,RotateCcw,ScanLine,Square,SquarePen,Volume2,VolumeX,X} from 'lucide-react';
import type {HomeSummaryData,PageId} from '../ui/types';
import {api,applyPlan,pageData,stream,suggestPlan,title,type FrameData,type Item,type Mode,type Plan,type Status} from './bridge';
import {microphone,readAloud,transcribe,type Microphone} from './audio';
import {Capture,readPicture,snapshot} from './Capture';
import './yuzhi.css';

type Props={page:PageId;summary:HomeSummaryData|null;open:boolean;dispatchState:RefObject<FrameData>;onClose:()=>void};
type Recording='idle'|'asking'|'record'|'recognize';
type Picture={url:string;context?:string};
const questions:Record<PageId,string[]>={
  home:['带我认识眼前的山城','怎样飞到一个景点？'],
  insights:['这张图最值得关注什么？','不同景区的客流能直接比较吗？'],
  forecast:['怎样读懂当前预测？','如何验证这个模型？'],
  allocation:['解释当前资源配置','改成 5 组、双向 40 分钟会怎样？']
};
const empty=():Record<PageId,Item[]>=>({home:[],insights:[],forecast:[],allocation:[]});
const errorText=(e:unknown)=>e instanceof Error?e.message:'处理遇到问题，请重试。';
let seq=0;
const Rendered=({text}:{text:string})=><Markdown remarkPlugins={[remarkGfm]} skipHtml
  components={{img:()=>null,a:({children})=><>{children}</>,table:({children})=><div className="yz-table"><table>{children}</table></div>}}>{text}</Markdown>;

export default function Yuzhi({open,page,summary,dispatchState,onClose}:Props){
  const [mode,setMode]=useState<Mode>('standard');
  const [left,setLeft]=useState(false);
  const [health,setHealth]=useState<Status|null>(null);
  const [notice,setNotice]=useState('');
  const [value,setValue]=useState('');
  const [items,setItems]=useState<Item[]>([]);
  const [sending,setSending]=useState(false);
  const [picture,setPicture]=useState<Picture|null>(null);
  const [enlarged,preview]=useState('');
  const [capturing,setCapturing]=useState(false);
  const [frame,setFrame]=useState<HTMLCanvasElement|null>(null);
  const [recording,setRecording]=useState<Recording>('idle');
  const [seconds,setSeconds]=useState(0);
  const [autoVoice,setAuto]=useState(false);
  const [voiceId,setVoiceId]=useState(0);
  const [buffering,setBuffering]=useState(false);
  const [copied,setCopied]=useState(0);
  const [applied,setApplied]=useState(0);
  const history=useRef(empty());
  const previous=useRef(page);
  const input=useRef<HTMLTextAreaElement>(null), upload=useRef<HTMLInputElement>(null),list=useRef<HTMLDivElement>(null);
  const request=useRef<AbortController|null>(null),listen=useRef<AbortController|null>(null);
  const play=useRef<{id:number;abort:AbortController;ctx:AudioContext}|null>(null);
  const media=useRef<Microphone|null>(null);
  const atEnd=useRef(true), captureVersion=useRef(0);
  const speakNext=useRef(autoVoice);
  speakNext.current=autoVoice;
  const active=useRef(open);
  active.current=open;
  const attachedContext=useRef<string|undefined>(undefined);
  const now=()=>pageData(page,summary,dispatchState.current);

  const stopSound=useCallback(()=>{
    const a=play.current;
    if(a){play.current=null;a.abort.abort();void a.ctx.close()}
    setVoiceId(0);setBuffering(false);
  },[]);
  const cancelMic=useCallback(()=>{
    listen.current?.abort();listen.current=null;
    media.current=null;setSeconds(0);setRecording('idle');
  },[]);
  const stop=useCallback(()=>{
    const req=request.current;
    if (!req)return;
    req.abort();request.current=null;
    setSending(false);
    setItems(old=>old.map((m,i)=>i===old.length-1&&m.role==='assistant'?{...m,cancelled:true}:m));
  },[]);

  useLayoutEffect(()=>{
    if(page!==previous.current){
      const oldPage=previous.current;
      history.current[oldPage]=items.map((m,i)=>sending&&i===items.length-1?{...m,cancelled:true}:m);
      previous.current=page;
      setItems(history.current[page]);setValue('');setPicture(null);setApplied(0);setNotice('');
      atEnd.current=true;
      request.current?.abort();request.current=null;setSending(false);
    }
    if(!open)stop();
    captureVersion.current++;
    cancelMic();stopSound();setFrame(null);setCapturing(false);preview('');
    if(open)setTimeout(()=>input.current?.focus({preventScroll:true}),80);
  },[page,open,stop,cancelMic,stopSound]);
  useEffect(()=>()=>{request.current?.abort();listen.current?.abort();play.current?.abort.abort();void play.current?.ctx.close()},[]);
  useEffect(()=>{
    if(!open)return;
    const controller=new AbortController();
    let timer=0;
    const check=async(first:boolean)=>{
      try{
        const res=await api(first?'prepare':'status',first?{kind:'both'}:undefined,controller.signal);
        const status:Status=await res.json();
        if(controller.signal.aborted)return;
        setHealth(status);
        if(Object.values(status.voice).includes('loading'))timer=window.setTimeout(()=>check(false),2400);
      }catch(e){if(!controller.signal.aborted)setNotice(errorText(e))}
    };
    void check(true);
    return ()=>{controller.abort();window.clearTimeout(timer)};
  },[open]);
  useEffect(()=>{
    if(!open)return;
    const escape=(e:KeyboardEvent)=>{
      if(e.key!=='Escape')return;
      e.preventDefault();e.stopImmediatePropagation();
      if(frame)setFrame(null);
      else if(enlarged)preview('');
      else if(recording!=='idle')cancelMic();
      else {onClose();document.querySelector<HTMLButtonElement>('.yz-launch')?.focus({preventScroll:true})}
    };
    window.addEventListener('keydown',escape,true);
    return ()=>window.removeEventListener('keydown',escape,true);
  },[open,onClose,frame,enlarged,recording,cancelMic]);
  useLayoutEffect(()=>{
    const el=list.current;
    if(el&&atEnd.current)el.scrollTop=el.scrollHeight;
  },[open,items,sending,notice,picture,frame]);
  useLayoutEffect(()=>{
    const el=input.current;
    if(el){el.style.height='auto';el.style.height=Math.min(132,el.scrollHeight)+'px'}
  },[value,open,frame]);
  useEffect(()=>{
    if(recording!=='record')return;
    const start=performance.now();
    const timer=window.setInterval(()=>{const n=Math.round((performance.now()-start)/1000);setSeconds(n);if(n>=30)void finishRecording()},250);
    return ()=>window.clearInterval(timer);
  },[recording]);

  async function finishRecording(){
    const session=listen.current,recorder=media.current;
    if(!session||!recorder)return;
    media.current=null;
    const data=recorder.end();setRecording('recognize');
    try{
      const text=await transcribe(data,session.signal);
      if(!session.signal.aborted){
        setValue(v=>(v+text).slice(0,3000));
        setTimeout(()=>input.current?.focus(),30);
      }
    }catch(e){if(!session.signal.aborted)setNotice(errorText(e))}
    finally{if(listen.current===session)cancelMic()}
  }
  async function beginRecording(){
    stopSound();setNotice('');
    const session=listen.current=new AbortController();
    setRecording('asking');
    try{
      const rec=await microphone(()=>void finishRecording(),session.signal);
      if(session.signal.aborted)return;
      media.current=rec;setRecording('record');
    }catch(e){if(!session.signal.aborted){cancelMic();setNotice(errorText(e))}}
  }
  async function speak(id:number,text:string){
    const current=play.current?.id;
    stopSound();
    if(current===id||!text.trim())return;
    setNotice('');
    const ctx=new AudioContext();
    const abort=new AbortController();
    play.current={id,abort,ctx};
    setVoiceId(id);setBuffering(true);
    try {
      await ctx.resume();
      await readAloud(text,ctx,abort.signal,()=>setBuffering(false));
    }catch(e){if(!abort.signal.aborted)setNotice(errorText(e))}
    finally{if(play.current?.abort===abort)stopSound()}
  }

  async function attach(file?:File){
    if(!file)return;
    setNotice('');
    const version=++captureVersion.current;
    try{
      const url=await readPicture(file);
      if(version===captureVersion.current)setPicture({url});
    }catch(e){if(version===captureVersion.current)setNotice(errorText(e))}
  }
  async function capture(){
    if(capturing)return;
    setCapturing(true);setNotice('');
    const version=++captureVersion.current;
    attachedContext.current=now();
    try{
      const snap=await snapshot();
      if(version===captureVersion.current)setFrame(snap);
    }catch{if(version===captureVersion.current)setNotice('未能截取此画面，请粘贴截图或选择图片。')}
    finally{if(version===captureVersion.current)setCapturing(false)}
  }
  async function send(ask?:string,retry?:Item){
    if(request.current||recording!=='idle')return;
    const image=retry?.image??picture?.url;
    const text=(ask??value).trim()||(image?'请结合页面，解读这张图中的重点和口径。':'');
    if(!text)return;
    const context=(!retry&&picture?.context)||now();
    const prior=retry?items.slice(0,items.findIndex(m=>m.id===retry.id)):items;
    const id=++seq;
    const question:Item={id,role:'user',text,image};
    const plan=page==='allocation'?suggestPlan(text,dispatchState.current):undefined;
    const answer:Item={id:++seq,role:'assistant',mode,text:'',plan};
    const setResult=(data:Partial<Item>)=>setItems(old=>old.map(m=>m.id===answer.id?{...m,...data}:m));
    const controller=request.current=new AbortController();
    setItems([...prior.slice(-38),question,answer]);
    stopSound();setSending(true);setNotice('');setValue('');setPicture(null);atEnd.current=true;
    let response='';
    try{
      const history=page==='forecast'&&/未揭晓|待核验/.test(context)?[]:prior
        .filter(m=>!m.error&&!m.cancelled&&m.text).slice(-10).map(({role,text})=>({role,text}));
      await stream('chat',{mode,history,text,image,context},controller.signal,part=>{
        if(part.text&&!controller.signal.aborted){response+=part.text;setResult({text:response.trimStart()})}
      });
      if(!controller.signal.aborted&&speakNext.current&&active.current)void speak(answer.id,response);
    }catch(e){if(!controller.signal.aborted)setResult({error:errorText(e)})}
    finally{
      if(request.current===controller){setSending(false);request.current=null}
    }
  }
  function apply(plan:Plan,id:number){
    if(!applyPlan(plan,dispatchState.current))setNotice('页面筛选已经改变，请按当前条件重新提问。');
    else {setApplied(id);setNotice('已切换到 '+plan.label+'，主图已同步。')}
  }
  function clear(){
    stop();stopSound();cancelMic();setItems([]);history.current[page]=[];
    setNotice('');setValue('');setPicture(null);setApplied(0);input.current?.focus();
  }
  if(!open)return null;
  if(frame)return <Capture frame={frame} done={url=>{
    if(url)setPicture({url,context:attachedContext.current});
    setFrame(null);setTimeout(()=>input.current?.focus(),50);
  }}/>;
  const working=recording!=='idle',ready=Boolean(value.trim()||picture);
  const warming=health&&Object.values(health.voice).includes('loading');
  const prompts=page==='allocation'&&dispatchState.current?.场景==='跨区调配'?
    ['解释当前辖区的配置','为什么会出现资源错配？']:questions[page];
  return <>
    <aside data-no-capture="" role="dialog" aria-label="渝知助手" className={'yz-panel'+(left?' yz-left':'')}
      onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void attach(e.dataTransfer.files[0])}}
      onPaste={e=>{
        const file=Array.from(e.clipboardData.files).find(f=>f.type.startsWith('image/'));
        if(file){e.preventDefault();void attach(file)}
      }}>
      <header className="yz-top">
        <i className="yz-orb" aria-hidden="true"/><strong>渝知</strong><span>{title[page]}</span>
        <div className="yz-tools">
          <button className="yz-dock" aria-label={left?'靠右显示':'靠左显示'} title={left?'靠右显示':'靠左显示'}
            onClick={()=>setLeft(v=>!v)}>{left?<PanelRight/>:<PanelLeft/>}</button>
          <button aria-label="新对话" title="新对话" onClick={clear}><SquarePen/></button>
          <button aria-label="收起渝知" title="收起渝知" onClick={onClose}><Minus/></button>
        </div>
      </header>
      <div className="yz-modes">
        <div role="group" aria-label="问答模式">
          {(['standard','deep'] as const).map(m=><button key={m} type="button" aria-pressed={mode===m}
            title={m==='standard'?'gpt-6.2-sol':'gpt-6.3-astra'} onClick={()=>setMode(m)}>{m==='standard'?'普通':'深度'}</button>)}
        </div>
        <span>{mode==='standard'?'6.2 Sol':'6.3 Astra'}</span>
        <button className="yz-auto" title={autoVoice?'关闭自动朗读':'自动朗读新回答'} aria-pressed={autoVoice}
          aria-label="自动朗读" onClick={()=>{if(autoVoice)stopSound();setAuto(v=>!v)}}>
          {autoVoice?<Volume2/>:<VolumeX/>}<span>自动朗读</span>
        </button>
      </div>
      <div ref={list} className="yz-list" onScroll={e=>{
        const n=e.currentTarget;atEnd.current=n.scrollHeight-n.scrollTop-n.clientHeight<52;
      }}>
        {!items.length&&<div className="yz-intro">
          <i className="yz-orb" aria-hidden="true"/>
          <h2>{page==='home'?'想从哪里认识重庆？':'一起读懂这张图'}</h2>
          <p>{page==='home'?'问一处风景，或框选画面里的细节。':'问当前筛选结果，或框选图中细节。'}</p>
          <div className="yz-prompts">
            {prompts.map(q=><button key={q} disabled={working} onClick={()=>void send(q)}>{q}<ArrowUpRight/></button>)}
          </div>
        </div>}
        {items.map((m,i)=>{
          const pending=sending&&i===items.length-1;
          if(m.role==='user')return <div className="yz-question" key={m.id}>
            {m.image&&<button aria-label="预览已发送图片" onClick={()=>preview(m.image!)}><img src={m.image} alt="随问题提交的图片"/></button>}
            <p>{m.text}</p></div>;
          return <article key={m.id} className="yz-answer" aria-busy={pending}>
            <div className="yz-by"><i className="yz-orb"/>渝知<span>{m.mode==='deep'?'6.3 Astra':'6.2 Sol'}</span></div>
            {m.text&&<div className="yz-prose"><Rendered text={m.text}/></div>}
            {pending&&!m.text&&<div role="status" className="yz-thinking"><LoaderCircle/>{m.mode==='deep'?'深入分析中…':'正在解读…'}</div>}
            {m.cancelled&&<p className="yz-sub">已停止回答</p>}
            {m.error&&<p className="yz-error" role="alert">{m.error}</p>}
            {m.plan&&!m.cancelled&&i===items.length-1&&<button className="yz-plan" disabled={applied===m.id}
              onClick={()=>apply(m.plan!,m.id)}>
              <span><b>{m.plan.label}</b><small>{m.plan.description}</small></span>
              {applied===m.id?<><Check/>已应用</>:<>应用方案<ChevronRight/></>}
            </button>}
            {!pending&&<div className="yz-tools yz-answer-tools">
              {m.text&&<>
                <button aria-label={voiceId===m.id?'停止朗读':'朗读回答'} title={voiceId===m.id?'停止朗读':'朗读回答'}
                  disabled={working} onClick={()=>void speak(m.id,m.text)}>
                  {voiceId===m.id?<><Square fill="currentColor"/><span>{buffering?'准备朗读…':'停止朗读'}</span></>:<Volume2/>}
                </button>
                <button aria-label="复制回答" title="复制回答" onClick={async()=>{
                  try{await navigator.clipboard.writeText(m.text);setCopied(m.id);setTimeout(()=>setCopied(0),1600)}
                  catch{setNotice('复制受限，请选中文字后复制。')}
                }}>{copied===m.id?<Check/>:<Copy/>}</button>
              </>}
              {i===items.length-1&&<button disabled={working} aria-label="重新回答" title="重新回答"
                onClick={()=>void send(items[i-1].text,items[i-1])}><RotateCcw/>{m.error&&<span>重试</span>}</button>}
            </div>}
          </article>;
        })}
      </div>
      <footer>
        {(notice||health?.configured===false)&&<div className="yz-notice" role="status">
          {notice||'问答密钥未配置。语音仍可在本机使用。'}
          {notice&&<button aria-label="关闭提示" onClick={()=>setNotice('')}><X/></button>}
        </div>}
        <div className="yz-entry">
          {picture&&<div className="yz-photo">
            <button aria-label="查看待发送图片" onClick={()=>preview(picture.url)}><img alt="待发送" src={picture.url}/></button>
            <span>仅随本次提问发送</span>
            <button title="移除图片" aria-label="移除图片" onClick={()=>setPicture(null)}><X/></button>
          </div>}
          {working?<div className="yz-listen" role="status">
            {recording==='record'?<><AudioLines/>正在听 · {seconds} 秒</>:<><LoaderCircle className="yz-spin"/>
              {recording==='asking'?'等待麦克风授权…':'千问正在本机转写…'}</>}
            <button onClick={cancelMic} aria-label="取消录音">取消</button>
          </div>:<textarea ref={input} value={value} maxLength={3000} rows={1} aria-label="输入问题"
            placeholder={picture?'想了解图片里的什么？':'问渝知，或粘贴截图…'}
            onKeyDown={e=>{
              if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&e.keyCode!==229){
                e.preventDefault();void send();
              }
            }} onChange={e=>setValue(e.target.value)}/>}
          <div className="yz-actions">
            <input type="file" hidden ref={upload} accept="image/png,image/jpeg,image/webp,image/bmp"
              onChange={e=>{void attach(e.target.files?.[0]);e.target.value=''}}/>
            <button className="yz-scan" aria-label="截图提问" title="框选当前页面" disabled={working||capturing} onClick={()=>void capture()}>
              {capturing?<LoaderCircle className="yz-spin"/>:<ScanLine/>}{capturing?'取图中':'截图'}
            </button>
            <button aria-label="添加图片" title="添加图片" disabled={working||capturing} onClick={()=>upload.current?.click()}><ImagePlus/></button>
            <div style={{flex:1}}/>
            <button aria-label={recording==='record'?'结束录音':'语音输入'}
              aria-pressed={recording==='record'} title={recording==='record'?'结束录音并转写':'语音输入 · 最长 30 秒'}
              disabled={sending||recording==='asking'||recording==='recognize'}
              onClick={()=>recording==='record'?void finishRecording():void beginRecording()}>
              {recording==='record'?<><Check/>完成</>:<Mic/>}
            </button>
            {sending?<button className="yz-submit" aria-label="停止回答" onClick={stop}><Square fill="currentColor"/></button>:
              <button className="yz-submit" disabled={!ready||working||capturing} aria-label="发送问题" title="发送问题" onClick={()=>void send()}><ArrowUp/></button>}
          </div>
        </div>
        <div className="yz-info">{warming?'本机语音准备中 · 文字可用':
          health?.voice.asr==='missing'||health?.voice.tts==='missing'?'本机语音环境不完整':
          '发送时附当前页数据 · 语音在本机处理'}</div>
      </footer>
    </aside>
    {enlarged&&<button data-no-capture="" aria-label="关闭图片预览" className="yz-zoom" onClick={()=>preview('')}>
      <img src={enlarged} alt="图片预览"/><X/>
    </button>}
  </>;
}
