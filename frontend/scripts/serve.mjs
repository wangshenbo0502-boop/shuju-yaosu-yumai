/** Local presentation. Static chapters work offline. Assistant requests are opt-in. */
import { assistantRoutes, closeAssistant } from './ai/api.mjs';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile, realpath, stat } from 'node:fs/promises';
import { dirname, extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';

const root = await realpath(join(dirname(fileURLToPath(import.meta.url)), '../dist'));
const dataRoot=await realpath(join(root,'../public'));
const index = await readFile(join(root, 'index.html'), 'utf8');
const check = process.argv.includes('--check');
const host = '127.0.0.1', port = check ? 0 : Number(process.env.YUMAI_PORT || 4173);
const url = 'http://' + host + ':' + port + '/';
const types = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.json':'application/json; charset=utf-8',
  '.md':'text/plain; charset=utf-8', '.mp4':'video/mp4', '.svg':'image/svg+xml',
  '.jpg':'image/jpeg', '.png':'image/png', '.webp':'image/webp', '.woff2':'font/woff2'
};

function ready() {
  const assistant=url+'?assistant=1#insights';
  const start=process.argv.includes('--assistant') ? assistant : url+'#home';
  console.log('渝脉 CQ-v7.0   ' + url + '#home');
  console.log('渝知 AI 助手   ' + assistant);
  if (process.argv.includes('--open') && process.platform === 'win32') {
    const browser = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', start],
      { stdio:'ignore', windowsHide:true, detached:true });
    browser.on('error', () => console.log('请在浏览器中打开上面的网址。'));
    browser.unref();
  }
}

const server = createServer(async (req,res) => {
  function stop(status, headers = {}) { res.writeHead(status, headers).end(); }
  if (req.url.startsWith('/api/yuzhi/')) return assistantRoutes(req,res,()=>stop(404));
  if (!['GET','HEAD'].includes(req.method)) return stop(405, { Allow:'GET, HEAD' });
  if (req.headers.host !== host + ':' + req.socket.localPort && req.headers.host !== 'localhost:' + req.socket.localPort) return stop(400);
  try {
    const route = decodeURIComponent(req.url.split('?')[0]);
    const path = route === '/' ? 'index.html' : route.slice(1);
    if (!/^(index\.html|(?:assets|visual|cq53|analysis-data|terrain)\/[\w.-]+)$/.test(path)) return stop(404);
    const baseDir=/^(cq53|analysis-data|terrain|visual)\//.test(path)?dataRoot:root;
    const file = await realpath(join(baseDir, path));
    if (!file.startsWith(baseDir + sep)) return stop(404);
    const info = await stat(file);
    if (!info.isFile()) return stop(404);
    const tag = '"' + info.size + '-' + info.mtimeMs + '"';
    res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cache-Control','no-cache');
    res.setHeader('ETag',tag);
    res.setHeader('Accept-Ranges','bytes');
    if (req.headers['if-none-match'] === tag && !req.headers.range) return stop(304);
    const size = info.size;
    let start=0, end=size-1, status=200;
    // Single byte ranges let the film seek immediately without reading the whole MP4.
    if (req.headers.range && (!req.headers['if-range'] || req.headers['if-range']===tag)) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      const invalid = () => stop(416,{'Content-Range':'bytes */'+size});
      if (!m || (!m[1] && !m[2])) return invalid();
      if (!m[1]) start = Math.max(0,size-Number(m[2]));
      else {
        start=Number(m[1]);
        if (m[2]) end=Math.min(end,Number(m[2]));
      }
      if (start>end || start>=size) return invalid();
      status=206;
      res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size);
    }
    res.writeHead(status, {'Content-Length':end-start+1});
    if (req.method==='HEAD' || size===0) return res.end();
    await pipeline(createReadStream(file,{start,end}), res);
  } catch (error) {
    if (res.headersSent || res.destroyed) return res.destroy();
    stop(error instanceof URIError ? 400 : 404);
  }
});
server.once('close',closeAssistant);
server.on('error', async error => {
  if (error.code==='EADDRINUSE') {
    try {
      const response=await fetch(url, {redirect:'error',signal:AbortSignal.timeout(2500)});
      if (response.ok && await response.text()===index) { ready();return; }
    } catch {}
    console.error('本机 '+port+' 端口正被其他服务占用，请先确认并关闭对应服务。');
  } else console.error(error.message);
  process.exitCode=1;
});
server.listen(port,host,async ()=>{
  if(check){
    try {
      const {default:assert}=await import('node:assert/strict');
      const local='http://'+host+':'+server.address().port+'/';
      assert.equal(await (await fetch(local)).text(),index);
      const parts=[...index.matchAll(/(?:href|src)="\.\/(assets\/[^"]+)"/g)].map(m=>m[1]);
      assert.ok(parts.length>0);
      for(const file of [...parts,'cq53/scene.json','cq53/geometry-00.bin','visual/ink.png','analysis-data/manifest.json',
         'terrain/cq_municipality_dem.json','terrain/cq_core_dem.json',
         ...['insights','forecast','allocation'].map(page=>'visual/river-'+page+'.png')]){
        const response=await fetch(local+file,{method:'HEAD'});
        assert.equal(response.status,200,file);
        assert.ok(Number(response.headers.get('content-length'))>0,file);
      }
      const video=local+'visual/chongqing-film.mp4';
      for(const range of ['bytes=42-141','bytes=-100']){
        const res=await fetch(video,{headers:{Range:range}});
        assert.equal(res.status,206);
        assert.equal((await res.arrayBuffer()).byteLength,100);
      }
      assert.equal((await fetch(video,{headers:{Range:'bytes=800-1'}})).status,416);
      assert.equal((await fetch(local+'package.json')).status,404);
      assert.equal((await fetch(local+'scripts/ai/gateway.mjs')).status,404);
      assert.equal((await fetch(local+'gateway.key')).status,404);
      const status = await fetch(local+'api/yuzhi/status');
      assert.equal(status.status,200);
      assert.equal(status.headers.get('cache-control'),'no-store');
      const state=await status.json();
      assert.deepEqual(Object.keys(state).sort(),['configured','modes','voice']);
      assert.deepEqual(state.modes,{standard:'gpt-6.2-sol',deep:'gpt-6.3-astra'});
      assert.equal((await fetch(local+'api/yuzhi/chat',{method:'POST'})).status,403);
      assert.equal((await fetch(local+'api/yuzhi/status',{headers:{origin:'https://example.invalid'}})).status,403);
      assert.equal((await fetch(local+'?assistant=1')).status,200);
      console.log('通过　首页与助手入口、同源校验、三维数据、地形背景及视频分段播放');
    } finally {server.close();}
    return;
  }
  ready();
  console.log('请保留此窗口。按 Ctrl+C 可停止演示服务。');
});
