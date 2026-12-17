const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push('pageerror ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('http://localhost:8765/apps/docs.html'); await p.waitForTimeout(800);
  console.log('docs:', await p.$$eval('.dcard .n', a => a.map(x => x.textContent)));
  await p.screenshot({ path: process.argv[2] + '/s-lib.png' });
  await p.click('.dcard:has-text("Budget")'); await p.waitForTimeout(600);
  const cell = (r, c) => p.$eval(`td[data-r="${r}"][data-c="${c}"]`, e => e.textContent);
  console.log('E6', await cell(5, 4), 'B6', await cell(5, 1));
  // edit B2 to 1300
  await p.click('td[data-r="1"][data-c="1"]'); await p.keyboard.type('1300'); await p.keyboard.press('Enter');
  console.log('E2 after', await cell(1, 4), 'E6', await cell(5, 4));
  // formula with error and function
  await p.click('td[data-r="8"][data-c="0"]'); await p.keyboard.type('=AVERAGE(B2:B5)*2'); await p.keyboard.press('Enter');
  await p.click('td[data-r="9"][data-c="0"]'); await p.keyboard.type('=1/0'); await p.keyboard.press('Enter');
  await p.click('td[data-r="10"][data-c="0"]'); await p.keyboard.type('=A11'); await p.keyboard.press('Enter');
  await p.click('td[data-r="11"][data-c="0"]'); await p.keyboard.type('=VLOOKUP("food",A2:E5,5,FALSE)&" total"'); await p.keyboard.press('Enter');
  console.log('A9..A12', await cell(8, 0), await cell(9, 0), await cell(10, 0), await cell(11, 0));
  await p.click('td[data-r="1"][data-c="1"]'); await p.keyboard.down('Shift'); await p.click('td[data-r="4"][data-c="3"]'); await p.keyboard.up('Shift');
  console.log('selinfo', await p.textContent('#selinfo'));
  await p.click('#tabs button:has-text("Notes")'); await p.waitForTimeout(200);
  console.log('Notes A1/B1/B2', await cell(0, 0), await cell(0, 1), await cell(1, 1));
  await p.screenshot({ path: process.argv[2] + '/s-sheet.png' });
  // fake Claude
  await p.evaluate(() => { S.sample = async (prompt, o) => { const t = prompt.includes('Create a table') ? 'Here you go.\n```csv\nName,Qty,Total\nPens,3,=B1*2\n```' : 'Use this:\n```formula\n=SUM(B2:D2)\n```\nAdds the row.'; o.onText?.({ text: t }); return { text: t }; }; });
  await p.click('#tabs button:has-text("Monthly")'); await p.click('td[data-r="14"][data-c="1"]');
  await p.click('[data-a="formula"]'); await p.fill('#aiq', 'sum rent'); await p.click('#aigo'); await p.waitForTimeout(300);
  console.log('ai buttons', await p.$$eval('.ans .acts button', a => a.map(x => x.textContent)));
  await p.click('.ans .acts button.pri'); console.log('B15', await cell(14, 1));
  console.log('pre-back', await p.evaluate(() => JSON.stringify([Sheet.si, S.doc.sheets[0].cells.slice(0,2).map(r=>r.slice(0,3)), S.doc.path])));
  // save + roundtrip
  await p.click('#back'); await p.waitForTimeout(500); console.log('dbg', await p.evaluate(async () => { const raw = Mem.get('/home/you/Documents/Symbiote Docs/Budget.xlsx').data; const z = await Office.unzip(raw); const t = new TextDecoder().decode(z.get('xl/worksheets/sheet1.xml')); const d = new DOMParser().parseFromString(t, 'application/xml'); const sh = await Office.readXlsx(raw); return [sh.map(s => s.name + ':' + s.cells.length + JSON.stringify(s.cells.slice(0,2)))]; })); await p.click('.dcard:has-text("Budget")'); await p.waitForTimeout(500);
  console.log('post', await p.evaluate(() => JSON.stringify([Sheet.si, S.doc.sheets.map(s=>s.name), S.doc.sheets[0].cells.slice(0,2).map(r=>r.slice(0,3)), S.doc.path, [...Mem.keys()]])));
  console.log('after reopen B2', await cell(1, 1), 'E6', await cell(5, 4), 'A12', await cell(11, 0), 'B15', await cell(14, 1), 'tabs', await p.$$eval('#tabs button[data-i]', a => a.map(x => x.textContent)));
  await p.click('#back'); await p.waitForTimeout(300);
  await p.click('.dcard:has-text("Welcome")'); await p.waitForTimeout(400);
  console.log('prev h1', await p.textContent('#prev h1'), 'checkboxes', await p.$$eval('#prev input', a => a.map(x => x.disabled)));
  await p.evaluate(() => { const s = document.getElementById('src'); s.setSelectionRange(2, 9); });
  await p.click('[data-f="b"]'); console.log('src start', JSON.stringify((await p.inputValue('#src')).slice(0, 30)));
  await p.evaluate(() => { S.sample = async (prompt, o) => { const t = 'Better words here.'; o.onText?.({ text: t }); return { text: t }; }; });
  await p.evaluate(() => { const s = document.getElementById('src'); s.focus(); s.setSelectionRange(0, 13); });
  await p.click('[data-a="improve"]'); await p.waitForTimeout(300);
  console.log('ai buttons', await p.$$eval('.ans .acts button', a => a.map(x => x.textContent)));
  await p.click('.ans .acts button.pri'); console.log('src start2', JSON.stringify((await p.inputValue('#src')).slice(0, 40)));
  await p.screenshot({ path: process.argv[2] + '/s-doc.png' });
  await p.click('#back'); await p.click('#nav [data-s="drive"]'); await p.waitForTimeout(600);
  console.log('drive rows', await p.$$eval('.drow', a => a.map(x => x.textContent.trim().replace(/\s+/g, ' '))));
  console.log('links', await p.$$eval('.drow a', a => a.map(x => x.href)));
  await p.click('[data-get]'); await p.waitForTimeout(600); console.log('opened', await p.inputValue('#title'));
  await p.screenshot({ path: process.argv[2] + '/s-drive.png' });
  console.log('errors', errs);
  await b.close();
})();
