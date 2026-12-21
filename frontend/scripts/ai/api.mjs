import {chat, publicError, modes, isConfigured} from './gateway.mjs';
import {closeVoices, speak, voiceStatus, warmVoice} from './speech.mjs';
import {closeChannel} from './transport.mjs';

const prefix = '/api/yuzhi/';
const sizes = {chat:3400000, prepare:128, listen:960000, speak:1200};
let inflight = 0;
class Invalid extends Error {
  constructor(status, message) {super(message);this.status=status}
}
async function read(req, limit) {
  const large=()=>new Invalid(413,'内容过大，请缩小图片或缩短录音。');
  if (Number(req.headers['content-length']) > limit) throw large();
  let total=0;
  const parts=[];
  for await(const data of req){
    total+=data.length;
    if(total>limit) throw large();
    parts.push(data);
  }
  return Buffer.concat(parts);
}
async function assistant(req,res) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  res.removeHeader('Access-Control-Allow-Origin');
  const json = (status, obj)=>res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(obj));
  const fail = (status,error)=>json(status,{error});
  const {host,origin} = req.headers;
  const port=req.socket.localPort;
  if (!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
    !['127.0.0.1:'+port,'localhost:'+port].includes(host) ||
    (origin && origin!=='http://'+host) ||
    (req.headers['sec-fetch-site'] && !['same-origin','none'].includes(req.headers['sec-fetch-site'])))
    return fail(403,'只允许本机页面访问。');
  const action=req.url.slice(prefix.length);
  const status=()=>({configured:isConfigured(),modes,voice:voiceStatus()});
  if (action==='status' && req.method==='GET') return json(200,status());
  if (!Object.hasOwn(sizes,action)) return fail(404,'没有这个入口。');
  if (req.method!=='POST') return fail(405,'请使用 POST。');
  if (req.headers['x-yumai']!=='1' || origin!=='http://'+host) return fail(403,'请从渝脉页面发起请求。');
  if(req.headers['content-type']?.split(';')[0] !== (action==='listen'?'audio/pcm':'application/json'))
    return fail(415,'提交的格式不受支持。');
  if(inflight>=5) return fail(429,'本机正在处理其他提问，请稍候。');
  const stop = new AbortController();
  res.once('close',()=>stop.abort());
  const signal=AbortSignal.any([stop.signal, AbortSignal.timeout(180000)]);
  function send(obj) {
    if (res.destroyed || res.writableEnded) return;
    if (!res.headersSent) res.writeHead(200, {'Content-Type':'application/x-ndjson; charset=utf-8','X-Accel-Buffering':'no'});
    res.write(JSON.stringify(obj)+'\n');
  }
  inflight++;
  try {
    const bytes=await read(req,sizes[action]);
    signal.throwIfAborted();
    if (action==='listen') {
      if (bytes.length<8000 || bytes.length%2) return fail(422,'录音太短，请再说一遍。');
      const {text} = await speak('asr',bytes.toString('base64'),signal);
      return json(200,{text});
    }
    let body;
    try {body=JSON.parse(bytes.toString('utf8'))} catch {}
    if(!body || typeof body!=='object') return fail(400,'请求格式有误。');
    if (action==='prepare'){
      for(const kind of ['asr','tts']) if(body.kind===kind || body.kind==='both') warmVoice(kind);
      return json(200,status());
    }
    if(action==='speak'){
      if (typeof body.text!=='string' || !body.text.trim() || body.text.length>180) return fail(422,'请提交 1 至 180 字的朗读片段。');
      await speak('tts',body.text.trim(),signal,send);
    } else {
      await chat(body,signal,send);
    }
    send({done:true});
    res.end();
  } catch (e) {
    if (res.destroyed || res.writableEnded) return;
    const message=e instanceof Invalid ? e.message :
      action==='chat' ? publicError(e) :
      /^(本机语音|语音处理|千问正在)/.test(e.message) ? e.message : '语音处理超时，请重试。';
    if (!res.headersSent) fail(e.status || 502,message);
    else {send({error:message});res.end()}
  } finally {inflight--}
}
export function assistantRoutes(req,res,next) {
  if (!req.url.startsWith(prefix)) return next();
  return assistant(req,res).catch(()=>{
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
}
export function attachAssistant(server) {
  server.middlewares.use(assistantRoutes);
  server.httpServer?.once('close',closeAssistant);
}
export function closeAssistant(){
  closeVoices();
  closeChannel();
}

