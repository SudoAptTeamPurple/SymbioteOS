// Playwright test: serve src/out at /apps/reader/, then
// 1) preview mode: import EPUB, PDF, TXT; open; check chapters and sentence spans;
// 2) fake desktop + fake Piper: install engine and voice (scripted), play, check highlight moves and stdin lines.
// Usage: node test.js <dir with garden.epub garden.pdf story.txt>
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const OUT = path.join(__dirname, '../src/out'), FIX = process.argv[2];
const srv = http.createServer((q, r) => { const f = path.join(OUT, decodeURIComponent(q.url.replace(/^\/apps\/reader\//, '').split('?')[0]) || 'index.html'); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html' }); fs.createReadStream(f).pipe(r); }).listen(8771);
const URL0 = 'http://localhost:8771/apps/reader/index.html';
const fakeDesktop = () => {
  const files = new Map(), calls = [], lines = []; window.__calls = calls; window.__lines = lines; window.__files = files;
  const ev = () => { const h = {}; return { on: (k, f) => (h[k] ||= []).push(f), emit: (k, ...a) => (h[k] || []).forEach(f => f(...a)) }; };
  const wav = n => { const sr = 8000, len = Math.max(800, n * 120), b = new ArrayBuffer(44 + len * 2), v = new DataView(b), s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    s(0, 'RIFF'); v.setUint32(4, 36 + len * 2, true); s(8, 'WAVE'); s(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, len * 2, true); return new Uint8Array(b); };
  let n = 0;
  const spawn = (cmd, args) => {
    calls.push([cmd, ...args]); const o = ev(), e = ev(), pr = ev(); let alive = true;
    const D = '/home/u/.local/share/symbiote-reader';
    if (cmd === 'bash') setTimeout(() => {
      const sc = args[1];
      if (/uname -m/.test(sc)) { e.emit('data', '######  42.0%'); files.set(D + '/piper/piper', { data: 'bin' }); }
      else if (/voices/.test(sc)) { const id = args[5]; e.emit('data', '####### 77.5%'); files.set(D + '/voices/' + id + '.onnx', { data: 'm' }); files.set(D + '/voices/' + id + '.onnx.json', { data: id.includes('cori') ? JSON.stringify({num_speakers:3,speaker_id_map:{normal:0,joy:1,storytelling:2},phoneme_id_map:{a:[1]}}) : '{}' }); }
      pr.emit('exit', 0, null);
    }, 50);
    const stdin = { write: async t => { if (!alive) throw new Error('ESRCH'); lines.push(t); const p = D + '/tmp/' + (++n) + '.wav'; files.set(p, { data: wav(t.length) }); setTimeout(() => alive && o.emit('data', p + '\n'), 30); }, end: async () => { } };
    return { stdout: o, stderr: e, stdin, on: pr.on, kill: async () => { alive = false; pr.emit('exit', null, 'SIGTERM'); } };
  };
  const fsx = {
    readdir: async d => { const out = new Map(); for (const k of files.keys()) if (k.startsWith(d + '/')) { const r = k.slice(d.length + 1); out.set(r.split('/')[0], !r.includes('/')); } if (!out.size) throw new Error('ENOENT'); return [...out].map(([name, f]) => ({ name, isFile: f, isDirectory: !f })); },
    readFile: async p => { const f = files.get(p); if (!f) throw new Error('ENOENT: ' + p); return f.data; },
    exists: async p => files.has(p), rm: async p => { files.delete(p); }, mkdir: async () => { },
  };
  const dk = { fs: fsx, childProcess: { spawn }, os: { homedir: async () => '/home/u' }, permissions: { state: async () => 'granted' }, shell: { trashItem: async p => files.delete(p) }, app: { dock: { setIcon: async () => ({}) } } };
  window.claude = { use: async k => k === 'desktop' ? dk : null };
};
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  // 1) preview
  let p = await b.newPage({ viewport: { width: 1280, height: 860 } }); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto(URL0); await p.waitForTimeout(800);
  console.log('seeded books:', await p.$$eval('.book .t', x => x.map(e => e.textContent)));
  await p.setInputFiles('#file', ['garden.epub', 'garden.pdf', 'story.txt'].map(f => path.join(FIX, f)));
  await p.waitForFunction(() => document.querySelectorAll('.book').length >= 4, null, { timeout: 20000 });
  console.log('books:', await p.$$eval('.book', x => x.map(e => e.querySelector('.t').textContent + ' [' + e.querySelector('.fmt').textContent + ']' + (e.querySelector('.a')?.textContent ? ' by ' + e.querySelector('.a').textContent : ''))));
  for (const fmt of ['epub', 'pdf', 'txt']) {
    await p.click(`.book:has(.fmt:text-is("${fmt}")) .open`); await p.waitForTimeout(400);
    console.log(fmt, 'toc:', await p.$$eval('#tocl button', x => x.map(e => e.textContent)), '| sentences:', await p.$$eval('.s', x => x.slice(0, 4).map(e => e.textContent)));
    await p.click('#back'); await p.waitForTimeout(300);
  }
  await p.screenshot({ path: path.join(FIX, 'lib.png') });
  await p.close();
  // 2) fake desktop with Piper
  p = await b.newPage({ viewport: { width: 1280, height: 860 } }); p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(fakeDesktop);
  await p.goto(URL0); await p.waitForTimeout(800);
  await p.click('.book .open'); await p.waitForTimeout(300);
  await p.click('#play'); await p.waitForTimeout(400);
  console.log('dialog open with no voice:', await p.evaluate(() => document.getElementById('vdlg').open), '|', await p.textContent('#vmsg'));
  await p.click('#pinst'); await p.waitForTimeout(500);
  await p.click('button[data-get="en_US-amy-medium"]'); await p.waitForTimeout(500);
  console.log('voice rows:', await p.$$eval('.vrow .vn b', x => x.map(e => e.textContent)).then(a => a.slice(0, 3)), '| label:', await p.textContent('#vname'));
  await p.screenshot({ path: path.join(FIX, 'voices.png') });
  await p.evaluate(() => __files.set('/home/u/Downloads/en_GB-cori-medium.onnx', { data: 'm' })); await p.click('#vclose'); await p.click('#vbtn2'); await p.waitForTimeout(400);
  console.log('found rows:', await p.$$eval('[data-add]', x => x.map(e => e.dataset.add)));
  await p.click('[data-add]'); await p.waitForTimeout(500);
  console.log('after add:', await p.textContent('#vname'), '| bash args:', await p.evaluate(() => __calls.filter(c => c[0] === 'bash').pop().slice(3)));
  await p.selectOption('select[data-spk]', '2'); await p.waitForTimeout(300);
  console.log('styles:', await p.$$eval('select[data-spk] option', x => x.map(o => o.textContent)));
  await p.click('#vclose');
  await p.click('.s[data-i="2"]'); await p.waitForTimeout(250);
  const a = await p.evaluate(() => [document.querySelector('.s.on')?.dataset.i, document.querySelector('.s.on .w.on')?.textContent]);
  await p.screenshot({ path: path.join(FIX, 'reading.png') });
  await p.waitForTimeout(2500);
  const c = await p.evaluate(() => document.querySelector('.s.on')?.dataset.i);
  console.log('playing from 2:', a, '-> later at', c, '| paused button label:', await p.getAttribute('#play', 'aria-label'));
  await p.click('#play'); await p.waitForTimeout(200);
  console.log('after pause:', await p.getAttribute('#play', 'aria-label'), '| pct:', await p.textContent('#tpct'));
  console.log('piper calls:', await p.evaluate(() => __calls.filter(c => c[0] !== 'bash').map(c => c.join(' '))));
  console.log('stdin lines:', await p.evaluate(() => __lines.slice(0, 3)));
  await p.click('#back'); await p.waitForTimeout(300);
  console.log('progress kept:', await p.$eval('.book .bar', e => e.title));
  console.log('errors:', errs);
  await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
