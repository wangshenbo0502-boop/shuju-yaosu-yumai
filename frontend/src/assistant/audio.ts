import {api,stream} from './bridge';

export type Microphone = {end:()=>ArrayBuffer};
export async function microphone(onLimit:()=>void,signal:AbortSignal):Promise<Microphone> {
  if (!navigator.mediaDevices?.getUserMedia) throw Error('请用本机地址并允许浏览器使用麦克风。');
  const context=new AudioContext({sampleRate:16000});
  let mic:MediaStream|undefined, recorder:AudioWorkletNode|undefined;
  const chunks:Int16Array[]=[];
  let size=0, ended=false;
  function clean(){
    if(ended)return;
    ended=true;
    signal.removeEventListener('abort',clean);
    mic?.getTracks().forEach(t=>t.stop());
    if(recorder){recorder.port.close();recorder.disconnect()}
    void context.close();
  }
  signal.addEventListener('abort',clean,{once:true});
  try{
    await context.resume();
    signal.throwIfAborted();
    mic=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,noiseSuppression:true,echoCancellation:true,autoGainControl:true}});
    if(signal.aborted){mic.getTracks().forEach(t=>t.stop());signal.throwIfAborted()}
    await context.audioWorklet.addModule(new URL('./microphone.js',import.meta.url));
    signal.throwIfAborted();
    const source=context.createMediaStreamSource(mic);
    recorder=new AudioWorkletNode(context,'yumai-mono-pcm');
    source.connect(recorder).connect(context.destination);
    recorder.port.onmessage=({data}:{data:Int16Array})=>{
      if(ended)return;
      chunks.push(data);size+=data.length;
      if(size>=480000)onLimit();
    };
    return {end(){
      clean();
      const pcm=new Int16Array(size);
      let i=0;
      for(const block of chunks){pcm.set(block,i);i+=block.length}
      return pcm.slice(0,480000).buffer;
    }};
  }catch(e){
    clean();
    if(e instanceof DOMException && e.name==='NotAllowedError')throw Error('麦克风未获授权。请在浏览器地址栏允许，或直接打字。');
    throw Error('麦克风暂不可用，请检查设备或权限。');
  }
}
export async function transcribe(samples:ArrayBuffer,signal:AbortSignal) {
  if(samples.byteLength<8000)throw Error('录音过短，请再说一遍。');
  const {text}=await (await api('listen',samples,signal)).json();
  if(!text?.trim())throw Error('没有听清，请靠近麦克风再说一次。');
  return text.trim() as string;
}

export function sentences(text:string) {
  const clean=text.replace(/[\x60*_>#|~]/g,'').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1')
    .replace(/https?:\/\/\S+/g,'').replace(/(\d+(\.\d+)?)%/g,'百分之$1')
    .replace(/\n+/g,'。').replace(/([。！？；])。+/g,'$1').trim();
  const parts:string[]=[];
  for(const s of clean.match(/[^。！？；]+[。！？；]?/g)||[]){
    if(parts.length&&parts.at(-1)!.length+s.length<=92)parts[parts.length-1]+=s;
    else {
      let pending=s;
      while(pending.length>132) {
        const cut=pending.lastIndexOf('，',122);
        const n=cut>38?cut+1:122;
        parts.push(pending.slice(0,n));pending=pending.slice(n);
      }
      if (pending.trim())parts.push(pending);
    }
  }
  return parts;
}

export async function readAloud(text:string, ctx:AudioContext, signal:AbortSignal, playing:()=>void) {
  let next=0,first=true;
  const parts=sentences(text);
  let last:Promise<void>|undefined;
  for(const part of parts){
    signal.throwIfAborted();
    await stream('speak',{text:part},signal,msg=>{
      if(!msg.pcm||!msg.rate||signal.aborted)return;
      const raw=atob(msg.pcm), samples=raw.length/2;
      const audio=ctx.createBuffer(1,samples,msg.rate);
      const channel=audio.getChannelData(0);
      for(let i=0;i<samples;i++){
        const n=raw.charCodeAt(2*i)+(raw.charCodeAt(2*i+1)<<8);
        channel[i]=(n>32767?n-65536:n)/32768;
      }
      const node=ctx.createBufferSource();node.buffer=audio;node.connect(ctx.destination);
      const start=Math.max(ctx.currentTime+(first?.28:.025),next);
      last=new Promise<void>(resolve=>{node.onended=()=>{node.disconnect();resolve()}});
      node.start(start);next=start+audio.duration;
      if(first){playing();first=false}
    });
  }
  if(first)throw Error('未收到可播放的语音。');
  if(last&&!signal.aborted)await Promise.race([last,new Promise<void>(r=>signal.addEventListener('abort',()=>r(),{once:true}))]);
}

