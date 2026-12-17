const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
  await ctx.addInitScript(() => { const d = new Date(); const p = n => String(n).padStart(2, '0'); const t = `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`; localStorage.setItem('toxin.notes', JSON.stringify({ notes: { '2.Areas/To Do.md': { body: `# To Do\n\n- [ ] Pay rent 📅 ${t}\n- [ ] Reply to landlord #mail\n`, mtime: 1 }, ['5.Daily/' + t + '.md']: { body: '# today', mtime: 2 } } })); window.claude = { use: async () => null }; });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8766/index.html'); await p.waitForTimeout(400);
  await p.click('.grid .app[aria-label=Calendar]'); await p.waitForTimeout(100);
  await p.fill('.addev input[type=time]', '15:30'); await p.fill('.addev input:not([type])', 'Dentist'); await p.click('.addev .btn');
  await p.fill('.addev input:not([type])', 'Call mom'); await p.click('.addev .btn'); await p.waitForTimeout(150);
  console.log('cal note:', JSON.stringify(await p.evaluate(() => S.notes.get('2.Areas/Calendar.md').body)));
  console.log('agenda:', await p.$$eval('.task .tx', a => a.map(x => x.textContent)));
  await p.screenshot({ path: process.argv[2] + '/c1.png' });
  await p.click('#home'); await p.click('.grid .app[aria-label=Mail]'); await p.fill('.addev input:not([type])', 'Bank about card'); await p.click('.addev .btn'); await p.waitForTimeout(150);
  console.log('mail:', await p.$$eval('.task .tx span', a => a.map(x => x.textContent)));
  await p.screenshot({ path: process.argv[2] + '/c2.png' });
  await p.click('#home'); await p.waitForTimeout(100); console.log('coming up:', await p.$$eval('#wcal li', a => a.map(x => x.textContent)));
  await p.screenshot({ path: process.argv[2] + '/c3.png' });
  console.log('errors', errs); await b.close();
})();
