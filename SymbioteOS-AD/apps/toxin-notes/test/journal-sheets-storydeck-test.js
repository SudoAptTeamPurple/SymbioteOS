const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
  await ctx.addInitScript(() => { if (window.top !== window) return; localStorage.setItem('toxin.notes', JSON.stringify({ notes: { 'Home.md': { body: '# Home', mtime: 1 } } })); window.claude = { use: async () => null }; });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  const shot = n => p.screenshot({ path: process.argv[2] + '/' + n + '.png' });
  await p.goto('http://localhost:8766/index.html'); await p.waitForTimeout(400);
  console.log('grid:', await p.$$eval('.grid .lbl', a => a.map(x => x.textContent).join(', ')));
  await p.click('.grid .app[aria-label=Journal]'); await p.click('.seg >> nth=0 >> text=Good'); await p.click('.seg >> nth=1 >> text=High');
  await p.fill('.cap input', 'warm tea'); await p.fill('.cap textarea', 'Wrote two pages.'); await p.click('text=Save check-in'); await p.waitForTimeout(200);
  console.log('daily:', JSON.stringify(await p.evaluate(() => S.notes.get(dailyPath()).body)));
  await shot('j1');
  await p.click('#home'); await p.click('.grid .app[aria-label="Docs & Sheets"]'); await p.click('.crumbs button:text-is("Sheets")'); await p.click('.fab'); await p.waitForTimeout(200);
  const set = async (lab, v) => { await p.click(`.sgrid input[aria-label="${lab}"]`); await p.fill(`.sgrid input[aria-label="${lab}"]`, v); };
  await set('A2', 'Rent'); await set('B2', '1200'); await set('A3', 'Food'); await set('B3', '300'); await p.click('.sgrid input[aria-label="A1"]'); await p.waitForTimeout(900);
  console.log('B4 shows:', await p.$eval('.sgrid input[aria-label="B4"]', e => e.value));
  console.log('sheet note:', JSON.stringify(await p.evaluate(() => S.notes.get('3.Resources/Sheets/Untitled sheet.md').body)));
  await shot('j2');
  await p.click('#home'); await p.click('.grid .app[aria-label=StoryDeck]'); await p.waitForTimeout(1500);
  const fr = p.frames().find(f => f.url().includes('storydeck')); console.log('frame:', !!fr, fr && (await fr.evaluate(() => [typeof Vault !== 'undefined' && Vault.live, Vault.root, document.title])));
  await shot('j3');
  // try draw + save reading
  if (fr) { const btns = await fr.$$eval('button', a => a.map(x => x.textContent.trim()).filter(Boolean).slice(0, 25)); console.log('sd buttons:', btns.join(' | ')); }
  if (fr) { await fr.click('text=Shuffle and draw'); await fr.waitForTimeout(500); await fr.click('text=Save reading'); await fr.waitForTimeout(300); await fr.fill('input[placeholder*="Example"]', 'Bayou'); await fr.press('input[placeholder*="Example"]', 'Enter'); await fr.waitForTimeout(600); await shot('j4');
    const btns2 = await fr.$$eval('button', a => a.map(x => x.textContent.trim()).filter(t => /save|keep|confirm/i.test(t))); console.log('save btns', btns2);
    console.log('notes now:', await p.evaluate(() => [...S.notes.keys()])); }
  console.log('errors', errs); await b.close();
})();
