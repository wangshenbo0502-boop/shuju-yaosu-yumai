import {connect} from 'node:http2';
import {Readable} from 'node:stream';
import {setTimeout as delay} from 'node:timers/promises';

const endpoint = new URL('https://sub.wanzhao.top/v1/chat/completions');
let channel;
function openChannel() {
  if (channel && !channel.closed && !channel.destroyed) return channel;
  const session = connect(endpoint.origin);
  const disconnect = () => {
    if (channel === session) channel = null;
  };
  session.on('error',disconnect);
  session.once('close',disconnect);
  session.once('goaway',()=>{disconnect();session.close()});
  session.once('connect',()=>{
    if (session.alpnProtocol!=='h2') session.destroy();
  });
  session.setTimeout(90_000,()=>session.close());
  channel=session;
  return session;
}

// The gateway supports HTTP/2. Keep its TLS connection during a conversation,
// while each question has its own cancellation signal and response stream.
async function requestH2(options) {
  options.signal.throwIfAborted();
  const session = openChannel();
  return new Promise((resolve,reject)=>{
    const req=session.request({
      ':method':'POST',':path':endpoint.pathname,
      ...options.headers,'content-length':Buffer.byteLength(options.body)
    },{signal:options.signal});
    req.on('error', reject);
    req.once('close',()=>reject(new Error('Stream closed before headers')));
    req.once('response',headers=>{
      const status=Number(headers[':status']);
      const type=headers['content-type']||'text/event-stream';
      if(status!==200){
        req.resume();
        resolve(new Response(null,{status:status>=200&&status<600?status:502}));
        return;
      }
      resolve(new Response(Readable.toWeb(req),{status,headers:{'Content-Type':type}}));
    });
    req.end(options.body);
  });
}

// Use a fresh HTTPS connection if the negotiated protocol is unavailable.
// Never retry a rejected request, a cancelled task or a partial user-visible answer.
export async function askGateway(options,consume,mayRetry) {
  try {
    await consume(await requestH2(options));
    return;
  } catch (e) {
    if(options.signal.aborted || !mayRetry(e)) throw e;
    if (channel && !channel.closed) channel.close();
  }
  await delay(280,undefined,{signal:options.signal});
  await consume(await fetch(endpoint,options));
}

export function closeChannel(){
  channel?.close();
  channel=null;
}
