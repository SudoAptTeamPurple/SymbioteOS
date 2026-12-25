// Embedded check: Reader inside a parent page that provides __sosDk (as Symbiote Hypha does).
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const OUT = path.join(__dirname, '../src/out');
const srv = http.createServer((q, r) => { if (q.url === '/') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end('<script>window.__sosDk={fs:{exists:async()=>false,readdir:async()=>[]},childProcess:{},os:{homedir:async()=>"/home/u"},permissions:{state:async()=>"granted"},shell:{}}</script><iframe id=f src="/apps/reader/index.html" style="width:1200px;height:800px"></iframe>'); } const f = path.join(OUT, q.url.replace(/^\/apps\/reader\//, '')); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html' }); fs.createReadStream(f).pipe(r); }).listen(8772);
(async () => { const b = await chromium.launch(); const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8772/'); await p.waitForTimeout(1500); const fr = p.frames()[1];
  await fr.click('#vbtn'); await p.waitForTimeout(400);
  console.log('emb:', await fr.evaluate(() => document.documentElement.classList.contains('emb')), '| piper state:', (await fr.textContent('#pstate')).slice(0, 90), '| banner hidden:', await fr.evaluate(() => document.getElementById('banner').hidden));
  console.log('errors', errs); await b.close(); srv.close(); })();
