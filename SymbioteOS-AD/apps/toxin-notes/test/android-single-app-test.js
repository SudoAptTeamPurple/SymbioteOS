const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
  await ctx.addInitScript(() => {
    if (window.top !== window) return;
    const files = new Map(Object.entries({ 'Home.md': '# Home\n\n- [ ] Water plants\n', '2.Areas/To Do.md': '# To Do\n\n- [ ] Call bank\n', '3.Resources/Feeds.md': '# Feeds\n\n- https://bayou.example/rss\n', '2.Areas/Places.md': '# Places\n\n- Library — Main St Library, Lafayette\n', '2.Areas/Small Business Vault Calendar.md': '# G\n\n- 2026-12-20 20:00 Sunday letter: Roots (Sunday letter)\n' }));
    const mt = new Map([...files.keys()].map(k => [k, 1000])); let t = 2000; let picked = '';
    window.__files = files; window.__opened = [];
    const dirs = () => { const s = new Set(['']); for (const k of files.keys()) { const p = k.split('/'); for (let i = 1; i < p.length; i++) s.add(p.slice(0, i).join('/')); } return s; };
    window.ToxinAndroid = {
      version: () => '1', startView: () => 'calendar', single: () => true, openToxinApp: () => false, isHome: () => false, homeSettings: () => window.__opened.push('home-settings'), openUrl: u => window.__opened.push(u),
      vaultName: () => picked, pickVault: () => { picked = 'Documents/Mobile'; setTimeout(() => window.__toxinVault('Documents/Mobile'), 10); }, forget: () => {},
      list: r => { if (!dirs().has(r)) return 'null'; const pre = r ? r + '/' : ''; const m = new Map(); for (const k of files.keys()) if (k.startsWith(pre)) { const rest = k.slice(pre.length); const n = rest.split('/')[0]; m.set(n, rest.includes('/')); } return JSON.stringify([...m].map(([name, dir]) => ({ name, dir, mtime: dir ? 0 : mt.get(pre + name), size: 1 }))); },
      stat: r => files.has(r) ? JSON.stringify({ dir: false, mtime: mt.get(r), size: 1 }) : dirs().has(r) ? JSON.stringify({ dir: true, mtime: 0, size: 0 }) : 'null',
      read: r => files.has(r) ? files.get(r) : null,
      write: (r, x) => { if (!r.endsWith('.md')) return 'only Markdown'; files.set(r, x); mt.set(r, ++t * 1000); return ''; },
      mkdirs: () => '', rename: (a, c) => { files.set(c, files.get(a)); files.delete(a); mt.set(c, mt.get(a)); return ''; },
      httpGetAsync: (u, id) => setTimeout(() => window.__toxinHttp(id, '<?xml version="1.0"?><rss><channel><title>Bayou Gazette</title><item><title>Lights</title><link>https://e.org/a</link><guid>1</guid><description>Hi there.</description></item></channel></rss>'), 20),
      ttsReady: () => true, speak: (x, r, id) => { (window.__spoken ||= []).push(x); setTimeout(() => window.__toxinSpoke(id, ''), 10); }, stopSpeaking: () => {},
      apps: () => JSON.stringify([{ label: 'Firefox', pkg: 'org.mozilla.firefox', cls: 'App' }, { label: 'Proton Mail', pkg: 'ch.protonmail.android', cls: 'Main' }, { label: 'Syncthing', pkg: 'syncthing', cls: 'M' }]),
      icon: () => '', launch: (p) => window.__opened.push('launch:' + p), appInfo: () => {},
    };
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  const shot = n => p.screenshot({ path: process.argv[2] + '/' + n + '.png' });
  await p.goto('http://localhost:8766/index.html'); await p.waitForTimeout(800);
  console.log('errs', errs); console.log('view:', await p.evaluate(() => S.view?.view), 'launcher hidden:', await p.evaluate(() => document.getElementById('launcher').hidden), 'back hidden:', await p.evaluate(() => document.getElementById('back').hidden));
  console.log('actions:', await p.$$eval('#aactions button', a => a.map(x => x.getAttribute('aria-label'))));
  console.log('back at root:', await p.evaluate(() => __toxinBack()));
  await p.click('[aria-label="Vault folder and sync"]'); await p.click('text=Choose vault folder'); await p.waitForTimeout(700);
  console.log('in sync, back:', await p.evaluate(() => __toxinBack()), 'now view:', await p.evaluate(() => S.view?.view));
  await shot('s1-single');
  console.log('errors', errs); await b.close();
})();
