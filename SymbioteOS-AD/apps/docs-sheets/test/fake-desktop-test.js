const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 850 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => {
    const files = new Map(), calls = []; window.__calls = calls; window.__files = files;
    const ev = () => { const h = {}; return { on: (k, f) => (h[k] ||= []).push(f), emit: (k, ...a) => (h[k] || []).forEach(f => f(...a)) }; };
    const spawn = (cmd, args) => {
      calls.push([cmd, ...args]); const o = ev(), e = ev(), pr = ev();
      setTimeout(() => {
        let out = '', code = 0;
        if (cmd === 'bash') out = '/home/u/.local/bin/proton-drive\n';
        else if (args[0] === 'version') out = 'proton-drive 1.2.0\n';
        else if (args[0] === 'filesystem' && args[1] === 'list') out = JSON.stringify(args[2] === '/my-files' ? [{ uid: 'V~f1', name: { ok: true, value: 'Work' }, type: 'folder' }, { uid: 'V~m1', name: { ok: true, value: 'Plan.md' }, type: 'file', mediaType: 'text/markdown' }, { uid: 'V~d1', name: { ok: true, value: 'Minutes' }, type: 'file', mediaType: 'application/vnd.proton.doc' }] : []);
        else if (args[1] === 'download') { files.set(args[3] + '/Plan.md', { data: '# Plan from Drive\n', mtime: Date.now() }); out = JSON.stringify({ transferredItems: 1, failedItems: 0 }); }
        else if (args[1] === 'upload') out = JSON.stringify({ transferredItems: 1, failedItems: 0 });
        else { e.emit('data', 'Unknown'); code = 2; }
        if (out) o.emit('data', out); pr.emit('exit', code, null);
      }, 20);
      return { stdout: o, stderr: e, on: pr.on, kill: async () => { } };
    };
    const fs = {
      readdir: async d => { const seen = new Map(); for (const k of files.keys()) if (k.startsWith(d + '/')) { const rest = k.slice(d.length + 1); const n = rest.split('/')[0]; seen.set(n, !rest.includes('/')); } if (!seen.size && ![...files.keys()].some(k => k.startsWith(d))) throw new Error('ENOENT: no such dir'); return [...seen].map(([name, f]) => ({ name, isFile: f, isDirectory: !f, isSymbolicLink: false })); },
      stat: async p => { const f = files.get(p); if (!f) throw new Error('ENOENT'); return { size: f.data.length, mtimeMs: f.mtime, isFile: true }; },
      readFile: async (p, enc) => { const f = files.get(p); if (!f) throw new Error('ENOENT: ' + p); return f.data; },
      writeFile: async (p, d) => { files.set(p, { data: d, mtime: Date.now() }); },
      exists: async p => files.has(p), mkdir: async () => { }, rm: async () => { }, rename: async (a, c) => { files.set(c, files.get(a)); files.delete(a); },
    };
    const dk = { fs, childProcess: { spawn }, os: { homedir: async () => '/home/u' }, permissions: { state: async () => 'granted' }, shell: { openPath: async () => { } }, app: { dock: { setIcon: async () => ({}) } } };
    window.claude = { use: async n => n === 'desktop' ? dk : null };
  });
  await p.goto('http://localhost:8765/apps/docs.html'); await p.waitForTimeout(600);
  console.log('empty lib:', await p.textContent('#libgrid'));
  await p.click('#newdoc'); await p.fill('#nn', 'Trip plan'); await p.click('#dok'); await p.waitForTimeout(300);
  await p.fill('#src', '# Trip plan\n\nDay one'); await p.dispatchEvent('#src', 'input');
  await p.click('#toproton'); await p.waitForTimeout(400);
  console.log('toast', await p.textContent('#tmsg'));
  await p.click('#back'); await p.waitForTimeout(300);
  await p.click('#nav [data-s="drive"]'); await p.waitForTimeout(400);
  await p.click('button[data-get]'); await p.waitForTimeout(500);
  console.log('opened', await p.inputValue('#title'), JSON.stringify(await p.inputValue('#src')));
  await p.click('#toproton'); await p.waitForTimeout(400); console.log('toast2', await p.textContent('#tmsg'));
  await p.click('#back'); await p.waitForTimeout(300);
  await p.click('#newsheet'); await p.fill('#nn', 'Costs'); await p.selectOption('#nx', 'csv'); await p.click('#dok'); await p.waitForTimeout(300);
  await p.click('td[data-r="0"][data-c="0"]'); await p.keyboard.type('a'); await p.keyboard.press('Tab'); await p.keyboard.type('=2*3'); await p.keyboard.press('Enter');
  await p.click('#save'); await p.waitForTimeout(200);
  console.log('files', await p.evaluate(() => [...__files].map(([k, v]) => k + ' => ' + JSON.stringify(typeof v.data === 'string' ? v.data : '[bin ' + v.data.length + ']'))));
  console.log('calls', await p.evaluate(() => __calls.filter(c => c[1] !== 'version').map(c => c.join(' '))));
  console.log('errors', errs);
  await b.close();
})();
