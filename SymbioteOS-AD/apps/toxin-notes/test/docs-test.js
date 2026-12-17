const { chromium } = require('playwright');
const BINS = require('./fx/bins.json');
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
  await ctx.addInitScript(BINS => {
    if (window.top !== window) return;
    const files = new Map(Object.entries({ 'Home.md': '# Home\n', '3.Resources/Docs/Market notes.md': '# Market notes\n\nhi', '3.Resources/budget.csv': 'Item,Cost\nDecks,200\n"Cloth, red",15\n', '0.Inbox/readme.txt': 'plain text here', '3.Resources/page.html': '<h1>Hello</h1><p onclick="x()">safe <a href="javascript:alert(1)">bad</a> <a href="https://e.org">good</a></p><script>window.__pwned=1</script>' }));
    const bins = new Map(Object.entries(BINS));
    const all = () => new Set([...files.keys(), ...bins.keys()]);
    const mt = new Map([...all()].map(k => [k, 1000])); let t = 2000;
    window.__files = files;
    const dirs = () => { const s = new Set(['']); for (const k of all()) { const p = k.split('/'); for (let i = 1; i < p.length; i++) s.add(p.slice(0, i).join('/')); } return s; };
    window.ToxinAndroid = {
      version: () => '1', startView: () => '', isHome: () => false, homeSettings: () => {}, openUrl: () => {}, single: () => false,
      vaultName: () => 'Mobile', pickVault: () => {}, forget: () => {},
      list: r => { if (!dirs().has(r)) return 'null'; const pre = r ? r + '/' : ''; const m = new Map(); for (const k of all()) if (k.startsWith(pre)) { const rest = k.slice(pre.length); m.set(rest.split('/')[0], rest.includes('/')); } return JSON.stringify([...m].map(([name, dir]) => ({ name, dir, mtime: dir ? 0 : mt.get(pre + name), size: 10 }))); },
      stat: r => all().has(r) ? JSON.stringify({ dir: false, mtime: mt.get(r), size: 10 }) : dirs().has(r) ? JSON.stringify({ dir: true, mtime: 0, size: 0 }) : 'null',
      read: r => files.has(r) ? files.get(r) : null, readB64: r => bins.has(r) ? bins.get(r) : files.has(r) ? btoa(files.get(r)) : null,
      write: (r, x) => { if (!/\.(md|csv|txt)$/.test(r)) return 'nope'; files.set(r, x); mt.set(r, ++t * 1000); return ''; },
      mkdirs: () => '', rename: () => '', httpGetAsync: () => {}, ttsReady: () => false, speak: () => {}, stopSpeaking: () => {},
      apps: () => '[]', icon: () => '', iconPack: () => false, hasWallpapers: () => true, openMap: u => { (window.__maps ||= []).push(u); return true; }, openObsidian: u => { (window.__obs ||= []).push(u); return true; }, setWallpaper: w => { window.__wall = w; return ''; }, launch: () => {}, appInfo: () => {},
      pendingFile: () => window.__pending ? (() => { const x = window.__pending; window.__pending = null; return x; })() : '',
    };
  }, BINS);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  const shot = n => p.screenshot({ path: '/tmp/d-' + n + '.png' });
  await p.goto('http://localhost:8766/index.html'); await p.waitForTimeout(1500);
  await p.click('.grid .app[aria-label="Docs & Sheets"]'); await p.waitForTimeout(800);
  console.log('library:', await p.$$eval('.drowi .row b', a => a.map(x => x.textContent).join(' | ')));
  await shot('lib');
  await p.click('.chip:text-is("PDF")'); console.log('pdf filter:', await p.$$eval('.drowi .row b', a => a.map(x => x.textContent).join(' | ')));
  await p.click('.chip:text-is("All")'); await p.fill('.dsearch', 'bud'); console.log('search bud:', await p.$$eval('.drowi .row b', a => a.map(x => x.textContent).join(' | ')));
  await p.fill('.dsearch', ''); await p.click('.drowi:has-text("plan") .dstar'); console.log('fav sec:', await p.$$eval('.sec', a => a.map(x => x.textContent).join(' | ')));
  await p.click('.drowi:has-text("plan") .row >> nth=0'); await p.waitForTimeout(800);
  console.log('docx:', await p.$eval('.docx', e => e.innerHTML.slice(0, 600)));
  await shot('docx');
  await p.click('#back'); await p.waitForTimeout(300);
  console.log('after back secs:', await p.$$eval('.sec', a => a.map(x => x.textContent).join(' | ')));
  await p.click('.drowi:has-text("test") .row'); await p.waitForTimeout(2500);
  console.log('pdf pages:', await p.$$eval('canvas.pdfpage', a => a.map(c => c.width + 'x' + c.height)));
  await shot('pdf'); await p.click('#back'); await p.waitForTimeout(300);
  await p.click('.drowi:has-text("budget") .row'); await p.waitForTimeout(500);
  console.log('csv cells:', await p.$$eval('.dtable.csv tr', a => a.map(r => [...r.children].map(c => c.textContent).join('/')).join(' ; ')));
  await p.click('text=Edit'); await p.click('text=Add row'); const cells = await p.$$('.dtable.csv td'); await cells[cells.length - 2].click(); await p.keyboard.type('Tea'); await p.click('button.btn:text-is("Save")'); await p.waitForTimeout(300);
  console.log('csv saved:', JSON.stringify(await p.evaluate(() => __files.get('3.Resources/budget.csv'))));
  await shot('csv');
  await p.click('text=Make a sheet'); await p.waitForTimeout(400); console.log('sheet view:', await p.evaluate(() => S.view.view + ' ' + S.view.arg));
  await p.click('#back'); await p.click('#back'); await p.waitForTimeout(300);
  await p.click('.drowi:has-text("page") .row'); await p.waitForTimeout(400);
  console.log('html:', await p.$eval('.docbody', e => e.innerHTML), 'pwned:', await p.evaluate(() => window.__pwned));
  await p.click('#back'); await p.click('.drowi:has-text("readme") .row'); await p.waitForTimeout(400);
  await p.fill('.doctext', 'changed text'); await p.click('button.btn:text-is("Save")'); await p.waitForTimeout(200);
  console.log('txt saved:', await p.evaluate(() => __files.get('0.Inbox/readme.txt')));
  // shared from another app
  await p.evaluate(b => { window.__pending = JSON.stringify({ name: 'shared.docx', b64: b }); __toxinPending(); }, BINS['3.Resources/plan.docx']); await p.waitForTimeout(600);
  console.log('shared opened:', await p.evaluate(() => S.view.view), await p.$eval('#atitle', e => e.textContent));
  await p.evaluate(() => { S.hist = []; go('settings'); }); await p.waitForTimeout(300); await p.click('text=Set home and lock screen'); console.log('wallpaper:', await p.evaluate(() => window.__wall)); await shot('settings');
  await p.evaluate(() => { S.hist = []; go('maps'); }); await p.waitForTimeout(200); await p.fill('.addev input', 'Library Lafayette'); await p.click('text=Search in Maps'); console.log('maps:', await p.evaluate(() => window.__maps));
  await p.evaluate(() => { S.hist = []; go('folder', ''); }); await p.waitForTimeout(200); await p.click('[aria-label="Open vault in Obsidian"]'); await p.waitForTimeout(300);
  await p.evaluate(() => openNote('3.Resources/Docs/Market notes.md')); await p.waitForTimeout(200); await p.click('[aria-label="Open in Obsidian"]'); await p.waitForTimeout(300);
  await p.evaluate(async () => { S.settings.obsidianOpen = true; S.hist = []; go('folder', '3.Resources/Docs'); }); await p.waitForTimeout(200); await p.click('.list .row'); await p.waitForTimeout(300);
  console.log('obsidian:', await p.evaluate(() => [window.__obs, S.view.view]));
  await p.evaluate(() => { S.hist = []; go('settings'); }); await p.waitForTimeout(200); console.log('settings has obsidian:', await p.$$eval('.sec', a => a.map(x => x.textContent).join('|')));
  console.log('errors', errs); await b.close();
})();
