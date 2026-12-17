const { chromium } = require('playwright'); const cp = require('child_process'); const fs = require('fs'); const path = require('path');
const T = __dirname, HOME = T + '/home', APP = 'file://' + T + '/../drive/out/index.html';
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1280, height: 860 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await pg.exposeFunction('__run', (cmd, args) => { const r = cp.spawnSync(cmd, args, { encoding: 'utf8' }); return { code: r.error ? null : r.status, out: r.stdout || '', err: r.stderr || '', e: r.error ? r.error.code : null }; });
  await pg.exposeFunction('__fs', (op, a, b2) => { try {
    if (op === 'exists') return { v: fs.existsSync(a) }; if (op === 'stat') { const s = fs.statSync(a); return { v: { size: s.size, mtimeMs: s.mtimeMs, isFile: s.isFile(), isDirectory: s.isDirectory() } }; }
    if (op === 'mkdir') { fs.mkdirSync(a, { recursive: true }); return {}; } if (op === 'rm') { fs.rmSync(a, { recursive: true, force: true }); return {}; }
    if (op === 'write') { fs.writeFileSync(a, Buffer.from(b2, 'base64')); return {}; }
    if (op === 'readdir') return { v: fs.readdirSync(a, { withFileTypes: true }).map(d => ({ name: d.name, isFile: d.isFile(), isDirectory: d.isDirectory() })) };
  } catch (e) { return { err: (e.code || 'E') + ': ' + e.message }; } });
  await pg.addInitScript(([HOME, CLI]) => {
    localStorage.setItem('symbiote-drive.v1', JSON.stringify({ cli: CLI }));
    const F = async (...a) => { const r = await window.__fs(...a); if (r.err) throw new Error(r.err); return r.v; };
    const dk = { permissions: { state: async () => 'granted' }, app: { dock: { setIcon: async () => ({}) } }, os: { homedir: async () => HOME },
      shell: { showItemInFolder: async p => { window.__shown = p; } },
      fs: { exists: p => F('exists', p), stat: p => F('stat', p), mkdir: p => F('mkdir', p), rm: p => F('rm', p), readdir: p => F('readdir', p),
        writeFile: (p, d) => F('write', p, btoa(String.fromCharCode(...d))), copyFile: async () => { }, rename: async () => { } },
      childProcess: { spawn(cmd, args) { const L = { data: [], edata: [], exit: [], error: [] }; window.__calls = (window.__calls || []).concat([[cmd, ...args]]);
        const p = { stdout: { on: (e, f) => L.data.push(f) }, stderr: { on: (e, f) => L.edata.push(f) }, on: (e, f) => L[e].push(f), kill: async () => { }, stdin: { write: async () => { }, end: async () => { } } };
        setTimeout(async () => { const r = await window.__run(cmd, args); if (r.e) return L.error.forEach(f => f(new Error(r.e + ': spawn'))); r.out && L.data.forEach(f => f(r.out)); r.err && L.edata.forEach(f => f(r.err)); L.exit.forEach(f => f(r.code, null)); }, 10);
        return p; } } };
    window.claude = { use: async n => n === 'desktop' ? dk : null };
  }, [HOME, T + '/fake-proton-drive']);
  const shot = n => pg.screenshot({ path: T + '/' + n + '.png' });
  const log = () => fs.existsSync(T + '/calls.log') ? fs.readFileSync(T + '/calls.log', 'utf8').trim().split('\n').slice(-1)[0] : '';
  fs.rmSync(T + '/calls.log', { force: true });
  // signed out first
  fs.writeFileSync(T + '/signedout', '');
  await pg.goto(APP); await pg.waitForSelector('#login', { timeout: 8000 }); await shot('1-login');
  await pg.click('#login'); await pg.waitForSelector('#rows tr', { timeout: 8000 }); await shot('2-myfiles');
  console.log('rows', await pg.$$eval('#rows tr', r => r.map(x => x.innerText.replace(/\s+/g, ' ').trim())));
  // open folder
  await pg.click('[data-open="0"]'); await pg.waitForFunction(() => document.querySelector('#crumbs').innerText.includes('Projects')); await pg.waitForSelector('#rows tr'); console.log('list:', log());
  await pg.click('#crumbs button[data-i="-1"]'); await pg.waitForSelector('[data-open="0"]');
  // download item 2 (slash name)
  await pg.click('[data-act="download"][data-i="2"]'); await pg.waitForSelector('.job.done', { timeout: 8000 }); console.log('dl:', log()); console.log('job:', await pg.innerText('#joblist'));
  // rename
  await pg.click('[data-act="more"][data-i="2"]'); await pg.click('#mlist button:has-text("Rename")'); await pg.fill('#rn', 'renamed.md'); await pg.click('#dok'); await pg.waitForTimeout(600); console.log('rename:', log());
  // share
  await pg.click('[data-act="share"][data-i="2"]'); await pg.waitForSelector('#lrole'); await shot('3-share'); await pg.click('#dok'); await pg.waitForSelector('#lnk'); console.log('share:', log(), await pg.inputValue('#lnk')); await shot('4-link'); await pg.click('#dno');
  // select 2, trash
  await pg.check('[data-ck="2"]'); await pg.check('[data-ck="1"]'); await shot('5-sel'); await pg.click('[data-sel="trash"]'); await pg.waitForTimeout(800); console.log('trash:', log());
  // move
  await pg.check('[data-ck="2"]'); await pg.click('[data-sel="move"]'); await pg.waitForSelector('#mvlist button'); await pg.click('#mvlist button'); await pg.waitForTimeout(500); await pg.click('#dok'); await pg.waitForTimeout(600); console.log('move:', log());
  // new folder
  await pg.click('#mkdir'); await pg.fill('#mk', 'New stuff'); await pg.click('#dok'); await pg.waitForTimeout(600); console.log('mkdir:', log());
  // upload from path
  fs.writeFileSync(HOME + '/big.bin', 'x'); await pg.click('#uppath'); await pg.fill('#upth', '~/big.bin'); await pg.selectOption('#urule', 'skip'); await pg.click('#dok'); await pg.waitForTimeout(1200); console.log('up:', log());
  // upload picked file
  await pg.setInputFiles('#picker', { name: 'hello.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') }); await pg.click('#dok'); await pg.waitForTimeout(1500); console.log('pick:', log(), 'staging left:', fs.existsSync(HOME + '/.cache/symbiote-drive/staging') ? fs.readdirSync(HOME + '/.cache/symbiote-drive/staging') : 'none');
  // trash view + delete
  await pg.click('#nav [data-s="trash"]'); await pg.waitForSelector('#rows tr'); await pg.check('[data-ck="0"]'); await pg.click('[data-sel="delete"]'); await shot('6-delete'); await pg.click('#dok'); await pg.waitForTimeout(600); console.log('delete:', log());
  // devices
  await pg.click('#nav [data-s="devices"]'); await pg.waitForSelector('[data-open="0"]'); await pg.click('[data-open="0"]'); await pg.waitForTimeout(700); console.log('device:', log());
  await shot('7-devices');
  console.log('errors', errs);
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
