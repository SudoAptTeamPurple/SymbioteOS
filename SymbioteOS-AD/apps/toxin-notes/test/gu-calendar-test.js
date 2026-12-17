const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light' });
  await ctx.addInitScript(() => {
    const d = new Date(); const p = n => String(n).padStart(2, '0'); const t = `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;
    const files = { '/home/user/.config/gun-mail/data.json': JSON.stringify({ items: { a: { id: 'a', title: 'Sunday letter: Roots', d: t, tm: '20:00', ch: 'letter', notes: 'secret draft' }, b: { id: 'b', title: 'Threads post', d: t, tm: '', ch: 'threads' } } }) };
    const fs = { exists: async p => p in files || p === '/v', readFile: async p => files[p], readdir: async () => [], stat: async () => ({ mtimeMs: 1 }), mkdir: async () => {}, writeFile: async () => {} };
    localStorage.setItem('toxin.vault', '/v');
    window.claude = { use: async n => n === 'desktop' ? { fs, os: { homedir: async () => '/home/user' } } : null };
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8766/index.html'); await p.waitForTimeout(400);
  await p.click('.grid .app[aria-label=Sync]'); await p.click('text=Sync now'); await p.waitForTimeout(500);
  console.log('log:', (await p.textContent('.log')).trim());
  console.log('gu stored:', JSON.stringify(await p.evaluate(() => S.gu.items)));
  await p.click('#home'); await p.click('.grid .app[aria-label=Calendar]'); await p.waitForTimeout(200);
  console.log('agenda:', await p.$$eval('.task .tx', a => a.map(x => x.textContent)));
  await p.screenshot({ path: process.argv[2] + '/gu.png' });
  console.log('errors', errs); await b.close();
})();
