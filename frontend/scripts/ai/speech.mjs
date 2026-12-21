import {spawn} from 'node:child_process';
import {existsSync, cpSync, mkdtempSync} from 'node:fs';
import {createInterface} from 'node:readline';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const base = resolve(process.env.YUMAI_QWEN_ROOT || './voice-models');
const cache = join(base, 'tmp');
const script = fileURLToPath(new URL('speech.py', import.meta.url));
const pool = new Map();
let fallbackDir;

function runtime(kind) {
  const venv = join(cache, 'qwen-' + kind + '-runtime');
  const exe = join(venv, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  const model = join(cache, 'qwen-models', kind);
  return {exe, model, venv, available:existsSync(exe) && existsSync(join(model,'model.safetensors'))};
}

function environment(kind, venv) {
  // Don't pass project credentials to the Python processes.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) =>
    /^(?:PATH|SYSTEMROOT|LOCALAPPDATA|APPDATA|PROGRAMDATA|USERPROFILE|HOMEDRIVE|HOMEPATH|TEMP|TMP|COMSPEC|WINDIR|LANG|HOME|CUDA_PATH|YUMAI_VOICE_DEVICE)$/i.test(k)));
  Object.assign(env,{HF_HUB_OFFLINE:'1', TRANSFORMERS_OFFLINE:'1', TOKENIZERS_PARALLELISM:'false',
    HF_HUB_DISABLE_TELEMETRY:'1', PYTHONNOUSERSITE:'1'});
  const cuda = join(cache, 'qwen-cuda126');
  if (kind === 'tts' && ['torch','torchaudio'].every(module => existsSync(join(cuda,module,'__init__.py'))))
    env.PYTHONPATH = cuda;
  // On Windows, nagisa opens a data file with a narrow-character API.
  if (kind === 'asr' && process.platform === 'win32' && /[^\x00-\x7f]/.test(venv)) {
    const prev = join(tmpdir(), 'zhiyan-asr-dependencies');
    if (existsSync(join(prev,'nagisa','__init__.py'))) env.PYTHONPATH = prev;
    else {
      if (!fallbackDir) {
        fallbackDir = mkdtempSync(join(tmpdir(), 'ym-nagisa-'));
        cpSync(join(venv, 'Lib/site-packages/nagisa'), join(fallbackDir, 'nagisa'), {recursive:true});
      }
      env.PYTHONPATH = fallbackDir;
    }
  }
  return env;
}

function pauseAfterUse(worker) {
  clearTimeout(worker.idle);
  worker.idle = setTimeout(() => { if (!worker.job) shutdown(worker) }, 15 * 60 * 1000);
  worker.idle.unref();
}

function shutdown(worker) {
  if (pool.get(worker.kind) !== worker) return;
  pool.delete(worker.kind);
  clearTimeout(worker.idle);
  worker.proc.stdin.end();
}

const unavailable = '本机语音服务暂不可用，请确认千问运行环境及权重。';
function load(kind) {
  if (pool.has(kind)) return pool.get(kind);
  const {exe,model,venv,available} = runtime(kind);
  if (!available) throw Error(unavailable);
  const proc = spawn(exe,['-u','-B','-X','utf8',script,kind,model,join(base,'scripts')],{
    windowsHide:true, stdio:['pipe','pipe',process.env.YUMAI_VOICE_DEBUG ? 'inherit' : 'ignore'],
    env:environment(kind,venv)
  });
  const worker = {proc,kind,state:'loading'};
  pool.set(kind,worker);
  worker.ready = new Promise((ok, bad) => {
    const timer = setTimeout(()=>fail(), 150_000);
    const fail = () => {
      clearTimeout(timer);
      const e = Error(unavailable);
      bad(e);
      worker.job?.finish(e);
      shutdown(worker);
    };
    proc.on('error', fail);
    proc.on('exit', fail);
    proc.stdin.on('error', fail);
    createInterface({input:proc.stdout, crlfDelay:Infinity}).on('line',line=>{
      let msg;
      try { msg = JSON.parse(line) } catch { return fail() }
      if (msg.ready) {
        worker.state = msg.device; clearTimeout(timer); pauseAfterUse(worker); ok(); return;
      }
      const job = worker.job;
      if (!job) {if (msg.error) fail(); return}
      if (msg.error) {
        if(process.env.YUMAI_VOICE_DEBUG) console.warn(kind, msg.error);
        job.finish(Error('语音处理失败，请稍后重试。'));
      } else if (msg.done) job.finish(null, msg);
      else if (!job.signal.aborted && msg.pcm) job.emit(msg);
    });
  });
  return worker;
}
export function voiceStatus() {
  return Object.fromEntries(['asr','tts'].map(k=>[k,pool.get(k)?.state || (runtime(k).available ? 'idle' : 'missing')]));
}
export function warmVoice(kind) {
  try { load(kind).ready.catch(()=>{}) } catch {}
}
export async function speak(kind, input, signal, emit=()=>{}) {
  const worker = load(kind);
  await worker.ready;
  signal.throwIfAborted();
  // Allow an interrupted utterance to leave the model before starting the next one.
  if (worker.job?.signal.aborted) await Promise.race([worker.job.settled,new Promise(r=>setTimeout(r,2000))]);
  signal.throwIfAborted();
  if (worker.job) throw Error('千问正在处理另一段语音，稍后再试。');
  clearTimeout(worker.idle);
  return new Promise((resolve, reject) => {
    const stop = () => {
      if (worker.proc.stdin.writable) worker.proc.stdin.write('{"stop":true}\n');
      reject(signal.reason);
    };
    let release;
    const settled = new Promise(r=>{release=r});
    function finish(err, result) {
      release();
      signal.removeEventListener('abort',stop);
      worker.job = null;
      pauseAfterUse(worker);
      if (err) reject(err);
      else resolve(result);
    }
    worker.job = {signal,emit,finish,settled};
    signal.addEventListener('abort',stop,{once:true});
    worker.proc.stdin.write(JSON.stringify({input})+'\n');
  });
}
export function closeVoices() {
  for (const worker of pool.values()) shutdown(worker);
}

