const { chromium } = require('playwright');
const VAULT = {
 'Home.md': '---\ntype: home\ntags: [home]\n---\n# Home\n\n## Quick\n- [[Inbox]] · [[To Do]] · [[Shopping]]\n\n## Setup\n- [ ] Choose a sync method\n- [ ] Test conflicts\n',
 'AGENTS.md': '# Agent rules\nPhone-safe.\n', 'README.md': '# Mobile\n',
 '0.Inbox/Inbox.md': '---\ntype: inbox\ncreated: 2026-11-30\ntags: [inbox]\n---\n# Inbox\n',
 '1.Projects/Projects.md': '# Projects\n', '2.Areas/Areas.md': '# Areas\n',
 '2.Areas/To Do.md': '---\ntype: list\ncreated: 2026-11-30\ntags: [area, list]\n---\n# To Do\n\n- [ ] Book dentist\n- [x] Pay phone bill\n- [ ] Call mom #family\n',
 '2.Areas/Shopping.md': '# Shopping\n\n- [ ] Oat milk\n- [ ] Batteries\n', '2.Areas/Health Log.md': '# Health Log\n',
 '3.Resources/Resources.md': '# Resources\n', '3.Resources/Watch & Read.md': '# Watch & Read\n',
 '4.Archive/Archive.md': '# Archive\n',
 '9.Templates/Daily Template.md': '---\ntype: daily\ntags: [daily]\n---\n# {{date}}\n\n- \n',
 '9.Templates/Capture Template.md': '---\ntype: capture\ncreated: {{date}}\ntags: [capture]\n---\n# {{title}}\n',
 '3.Resources/Templates/Capture.md': '# stray\n',
};
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, colorScheme: 'dark' });
  await ctx.addInitScript(v => {
    const files = new Map(Object.entries(v)); let t = 1000; const mt = new Map([...files.keys()].map(k => [k, t]));
    const R = '/home/user/Downloads/Toxin/Vaults/Mobile'; const rel = p => p === R ? '' : p.slice(R.length + 1);
    window.__vault = files; window.__mt = mt;
    const fs = {
      exists: async p => p === R || files.has(rel(p)) || [...files.keys()].some(k => k.startsWith(rel(p) + '/')),
      readdir: async p => { const r = rel(p); const pre = r ? r + '/' : ''; const s = new Map(); for (const k of files.keys()) if (k.startsWith(pre)) { const rest = k.slice(pre.length); const n = rest.split('/')[0]; s.set(n, rest.includes('/')); } return [...s].map(([name, d]) => ({ name, isDirectory: d })); },
      stat: async p => ({ mtimeMs: mt.get(rel(p)) || 0, isDirectory: !files.has(rel(p)) }),
      readFile: async p => { if (!files.has(rel(p))) throw new Error('ENOENT ' + p); return files.get(rel(p)); },
      writeFile: async (p, d) => { files.set(rel(p), d); mt.set(rel(p), ++t * 1000); },
      mkdir: async () => {}, rename: async (a, c) => { files.set(rel(c), files.get(rel(a))); files.delete(rel(a)); mt.set(rel(c), mt.get(rel(a))); },
    };
    window.claude = { use: async n => n === 'desktop' ? { fs, install: { state: async () => 'installed' } } : null };
  }, VAULT);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  const shot = n => p.screenshot({ path: process.argv[2] + '/' + n + '.png' });
  await p.goto('http://localhost:8766/index.html'); await p.waitForTimeout(500);
  await shot('1-launcher-empty');
  await p.click('.grid .app[aria-label=Sync]'); await p.click('text=Sync now'); await p.waitForTimeout(500);
  console.log('sync log:', (await p.textContent('.log')).trim().split('\n').slice(-1)[0]);
  await shot('2-sync');
  await p.click('#home'); await p.waitForTimeout(200);
  console.log('grid:', await p.$$eval('.grid .lbl', a => a.map(x => x.textContent).join(', ')));
  console.log('tasks widget:', await p.$$eval('#wtasks li', a => a.map(x => x.textContent).join(' | ')));
  await shot('3-launcher');
  await p.fill('#lsearch', 'milk'); await p.waitForTimeout(100); console.log('search:', await p.$$eval('#lresults button', a => a.map(x => x.textContent))); await shot('4-search');
  await p.click('#lresults button'); await p.waitForTimeout(200); await shot('5-note-read');
  // tick a task in read view
  const host = await p.$('.readwrap > div'); await p.evaluate(h => h.shadowRoot.querySelector('input[type=checkbox]').click(), host); await p.waitForTimeout(200);
  console.log('Shopping now:', JSON.stringify(await p.evaluate(() => S.notes.get('2.Areas/Shopping.md').body)));
  await p.click('#home'); await p.click('.dock .app[aria-label=Today]'); await p.waitForTimeout(200);
  console.log('today:', await p.evaluate(() => [...S.notes.keys()].filter(k => k.startsWith('5.Daily'))), JSON.stringify(await p.evaluate(() => S.notes.get(dailyPath()).body)));
  await shot('6-today');
  await p.click('#home'); await p.click('.dock .app[aria-label=Capture]'); await p.fill('.cap textarea', 'Idea for the bayou chapter'); await p.click('text=Add to inbox'); await p.waitForTimeout(150);
  await p.fill('.cap textarea', 'Gift list for winter\nscarf, tea'); await p.click('text=Save as new note'); await p.waitForTimeout(150);
  console.log('inbox:', JSON.stringify(await p.evaluate(() => S.notes.get('0.Inbox/Inbox.md').body.split('\n').slice(-2)[0])));
  console.log('captures:', await p.evaluate(() => [...S.notes.keys()].filter(k => /^0\.Inbox\/\d{4}/.test(k)).map(k => [k, S.notes.get(k).body])));
  await shot('7-capture');
  await p.click('#back'); await p.click('.grid .app[aria-label=Notes]'); await p.waitForTimeout(150); await shot('8-notes');
  await p.click('.row:has-text("2.Areas")'); await p.click('.row:has-text("To Do")'); await p.click('[aria-label=Edit]');
  await p.fill('.ed textarea', '# To Do\n\n- [ ] Router at 192.168.1.1\n'); await p.waitForTimeout(1100); await shot('9-edit-warning');
  console.log('warn:', await p.textContent('.warn'));
  await p.click('[aria-label=Read]'); await p.click('#back');
  // conflict: change vault and app
  await p.evaluate(() => { __vault.set('2.Areas/Shopping.md', '# Shopping\n\n- [ ] Eggs\n'); __mt.set('2.Areas/Shopping.md', 9e15); });
  await p.evaluate(async () => { await putNote('2.Areas/Shopping.md', '# Shopping\n\n- [ ] Bread\n'); });
  await p.click('#home'); await p.click('.grid .app[aria-label=Sync]'); await p.click('text=Sync now'); await p.waitForTimeout(500);
  console.log('sync2:', (await p.textContent('.log')).trim());
  console.log('vault keys:', await p.evaluate(() => [...__vault.keys()].filter(k => /5\.Daily|0\.Inbox|conflict/.test(k))));
  // rename + archive
  await p.click('#home'); await p.evaluate(() => openNote('1.Projects/Projects.md')); await p.click('[aria-label=Archive]'); await p.waitForTimeout(150);
  await p.click('.grid .app[aria-label=Sync]'); await p.click('text=Sync now'); await p.waitForTimeout(400);
  console.log('sync3:', (await p.textContent('.log')).trim());
  await p.click('#home'); await p.click('.grid .app[aria-label=Tasks]'); await shot('10-tasks');
  await p.emulateMedia({ colorScheme: 'light' }); await p.evaluate(() => openNote('Home.md')); await shot('11-light-home');
  console.log('errors:', errs);
  await b.close();
})();
