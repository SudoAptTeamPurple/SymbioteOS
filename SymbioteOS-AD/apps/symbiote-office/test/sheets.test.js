import assert from "node:assert/strict";
import { after, test } from "node:test";
import { bare, fixture, office, stop } from "./page.js";
after(stop);
const b64 = (b) => Buffer.from(b).toString("base64");
const state = (p, fn, arg) => p.evaluate(fn, arg);
const shown = (p, cell) => p.evaluate((c) => window.officeTest.sheets.shown(c), cell);
const go = async (p, cell) => { await p.fill('[aria-label="Go to cell"]', cell); await p.keyboard.press("Enter"); };
const type = async (p, cell, text) => { await go(p, cell); await p.keyboard.type(text); await p.keyboard.press("Enter"); };
/** Opens bytes with the core only and gives back plain values. */
const read = async (bytes) => { const p = await bare(); const out = await p.evaluate(async (b) => { const { Workbook } = await import("/core/xlsx.js"); const w = await Workbook.open(Uint8Array.from(atob(b), (c) => c.charCodeAt(0))); const book = w.calc(); return { parts: [...w.pkg.parts.keys()], sheets: w.state.sheets.map((s, i) => ({ name: s.name, merges: s.merges, freeze: s.freeze, filter: s.filter, lines: s.lines, cells: Object.fromEntries(s.rows.flatMap((row, r) => (row ?? []).map((c, k) => [`${String.fromCharCode(65 + k)}${r + 1}`, c && { f: c.f, v: (() => { const v = book.value(i, r, k); return v?.code ?? v; })(), was: c.was?.code ?? c.was, look: w.styles.look(c.s) }]))) })) }; }, b64(bytes)); await p.close(); return out; };

test("typing, formulas, formats and undo", async () => {
  const p = await office({ launch: { create: "spreadsheet" } });
  await p.waitForSelector(".grid");
  await p.locator(".grid").focus();
  for (const line of [["Item", "Cost"], ["Tea", "2.5"]]) { await p.keyboard.type(line[0]); await p.keyboard.press("Tab"); await p.keyboard.type(line[1]); await p.keyboard.press("Enter"); await p.keyboard.press("Home"); }
  await type(p, "B3", "$4.25");
  await type(p, "B4", "=sum(B2:B3");
  assert.equal(await shown(p, "B4"), "$6.75");
  await type(p, "C1", "50%"); assert.equal(await shown(p, "C1"), "50%");
  await type(p, "C2", "2026-03-04"); assert.equal(await shown(p, "C2"), "2026-03-04");
  await type(p, "C3", "=C2+30"); assert.equal(await shown(p, "C3"), "2026-04-03");
  await type(p, "D1", "007"); assert.equal(await shown(p, "D1"), "7");
  await type(p, "D2", "'007"); assert.equal(await shown(p, "D2"), "007");
  await go(p, "B2"); await p.keyboard.press("Delete"); assert.equal(await shown(p, "B4"), "$4.25");
  await p.keyboard.press("Control+z"); assert.equal(await shown(p, "B4"), "$6.75");
  await p.keyboard.press("Control+y"); assert.equal(await shown(p, "B4"), "$4.25");
  await type(p, "E1", "=1/0"); assert.equal(await shown(p, "E1"), "#DIV/0!");
  await type(p, "E2", "=E2+1"); assert.equal(await shown(p, "E2"), "#CIRC!");
  await go(p, "F1"); await p.keyboard.type("=1+*"); await p.keyboard.press("Enter");
  assert.match(await p.textContent("#toast"), /can't be read/); await p.keyboard.press("Escape");
  assert.equal(await shown(p, "F1"), "");
  await go(p, "A1"); await p.keyboard.press("Control+b");
  await p.keyboard.press("Control+s"); await p.fill("dialog input", "Shop"); await p.keyboard.press("Enter");
  await p.waitForFunction(() => window.disk.size === 1);
  const got = await read(await p.saved("os/Shop.xlsx"));
  assert.equal(got.sheets[0].cells.B4.f, "sum(B2:B3)"); assert.equal(got.sheets[0].cells.B4.was, 4.25); assert.equal(got.sheets[0].cells.A1.look.bold, true); assert.equal(got.sheets[0].cells.D2.v, "007");
  assert.deepEqual(p.problems, []);
});

test("picking cells for a formula with the mouse and the keys", async () => {
  const p = await office({ launch: { create: "spreadsheet" } });
  await p.waitForSelector(".grid");
  for (const [c, v] of [["A1", "1"], ["A2", "2"], ["A3", "3"]]) await type(p, c, v);
  await go(p, "C1"); await p.keyboard.type("=sum(");
  const box = await p.locator(".grid").boundingBox(), at = (r, c) => [box.x + 48 + 96 * c + 20, box.y + 24 + 22 * r + 10];
  await p.mouse.move(...at(0, 0)); await p.mouse.down(); await p.mouse.move(...at(1, 0)); await p.mouse.move(...at(2, 0)); await p.mouse.up();
  assert.equal(await p.inputValue('[aria-label="Cell content"]'), "=sum(A1:A3");
  await p.keyboard.press("Enter"); assert.equal(await shown(p, "C1"), "6");
  await go(p, "C2"); await p.keyboard.type("="); await p.keyboard.press("ArrowLeft"); await p.keyboard.press("ArrowLeft"); await p.keyboard.type("*10"); await p.keyboard.press("Enter");
  assert.equal(await shown(p, "C2"), "20");
  await go(p, "D1"); await p.keyboard.type("=aver"); await p.waitForSelector(".hints:not([hidden])"); await p.keyboard.press("Tab"); await p.keyboard.type("A1:A3)"); await p.keyboard.press("Enter");
  assert.equal(await shown(p, "D1"), "2");
  await go(p, "A1:A3"); await p.waitForFunction(() => /Sum 6 {2}Average 2 {2}Count 3/.test(document.querySelector(".sums").textContent));
  const knob = await p.locator(".grid > .inner > div:last-child .knob").boundingBox();
  await p.mouse.move(knob.x + 4, knob.y + 4); await p.mouse.down(); await p.mouse.move(...at(4, 0)); await p.mouse.move(...at(5, 0)); await p.mouse.up();
  assert.equal(await shown(p, "A6"), "6");
  await go(p, "C2:C5"); await p.keyboard.press("Control+d"); assert.equal(await shown(p, "C5"), "50");
  assert.deepEqual(p.problems, []);
});

test("copy, cut and paste move formulas and take text from elsewhere", async () => {
  const p = await office({ launch: { create: "spreadsheet" } });
  await p.waitForSelector(".grid");
  const clip = (kind, text) => p.evaluate(([kind, text]) => { const d = new DataTransfer(); if (text !== undefined) d.setData("text/plain", text); const e = new ClipboardEvent(kind, { clipboardData: d, bubbles: true, cancelable: true }); document.querySelector(".grid").dispatchEvent(e); return d.getData("text/plain"); }, [kind, text]);
  await go(p, "A1"); await clip("paste", 'a\t1\nb\t2\n"two\nlines"\t3');
  assert.equal(await shown(p, "A3"), "two\nlines"); assert.equal(await shown(p, "B3"), "3");
  await type(p, "C1", "=B1*2"); await go(p, "C1");
  const text = await clip("copy"); assert.equal(text, "2");
  await go(p, "C2:C3"); await clip("paste", text); assert.equal(await shown(p, "C3"), "6");
  await go(p, "C3"); const cut = await clip("cut"); await go(p, "E5"); await clip("paste", cut);
  assert.equal(await shown(p, "C3"), ""); assert.equal(await shown(p, "E5"), "6");
  assert.equal(await p.inputValue('[aria-label="Cell content"]'), "=B3*2");
});

test("rows, columns, sorting, filtering, merging and freezing survive saving", async () => {
  const p = await office({ files: { "work/budget.xlsx": await fixture("budget.xlsx") }, launch: "work/budget.xlsx" });
  await p.waitForSelector(".grid");
  assert.equal(await shown(p, "D7"), "1,405.97");
  const act = async (name) => { await p.click('[aria-label="Rows, columns and cells"]'); await p.getByRole("menuitem", { name }).click(); };
  await go(p, "A3"); await act("Insert row above");
  assert.equal(await shown(p, "D8"), "1,405.97");
  await type(p, "A3", "Water"); await type(p, "B3", "10"); await type(p, "C3", "2"); await type(p, "D3", "=B3*C3");
  assert.equal(await shown(p, "D8"), "1,425.97");
  await go(p, "B2"); await act("Insert column left"); assert.equal(await shown(p, "E8"), "1,425.97");
  await p.keyboard.press("Control+z");
  await go(p, "A1:E6"); await p.click('[aria-label="Sort"]'); await p.selectOption("dialog select >> nth=0", { label: "B – Cost" }); await p.click("dialog button.main");
  for (let i = 0; i < 40 && await shown(p, "A6") !== "Rent"; i++) await p.waitForTimeout(25); // the sort runs just after the window closes
  assert.deepEqual([await shown(p, "A2"), await shown(p, "A3"), await shown(p, "A6"), await shown(p, "D6")], ["Bus & tram", "Water", "Rent", "850.00"]);
  await go(p, "A1:E6"); await p.click('[aria-label="Filter"]'); await p.click('[data-filter="0"]');
  await p.locator("dialog .choices label", { hasText: "Rent" }).click(); await p.click("dialog button.main");
  await p.click('[aria-label="Save"], button.save'); await p.waitForFunction(() => window.disk.get("work/budget.xlsx").stamp === 2);
  const got = await read(await p.saved("work/budget.xlsx")), s = got.sheets[0];
  assert.equal(s.cells.D8.f, "SUM(D2:D6)"); assert.equal(s.lines[5].hidden, "1"); assert.deepEqual(s.freeze, { r: 1, c: 1 });
  assert.equal(got.sheets[1].cells.B1.f, "Budget!D8"); assert.equal(got.sheets[1].cells.B2.v, (850 + 10 + 12.5 + 2.75 + 19.99) / 5);
  for (const part of ["xl/charts/chart1.xml", "xl/tables/table1.xml", "xl/comments/comment1.xml"]) assert.ok(got.parts.includes(part), part);
  assert.equal(got.sheets[1].cells.B3.v, "'0012");
  await p.getByRole("tab", { name: "Table" }).click(); await go(p, "A2"); await act("Insert row above"); assert.match(await p.textContent("#toast"), /a table/);
  assert.deepEqual(p.problems, []);
});

test("sheets can be added, renamed and deleted, and formulas follow", async () => {
  const p = await office({ files: { "work/budget.xlsx": await fixture("budget.xlsx") }, launch: "work/budget.xlsx" });
  await p.waitForSelector(".grid");
  await p.getByRole("tab", { name: "Budget" }).click(); await p.getByRole("menuitem", { name: "Rename" }).click(); await p.fill("dialog input", "My money"); await p.keyboard.press("Enter");
  await p.getByRole("tab", { name: "Other Sheet" }).click(); await go(p, "B1");
  assert.equal(await p.inputValue('[aria-label="Cell content"]'), "='My money'!D7"); assert.equal(await shown(p, "B1"), "1405.97");
  await p.click('[aria-label="Add sheet"]'); await type(p, "A1", "='other sheet'!B1*2"); assert.equal(await shown(p, "A1"), "2811.94");
  await p.getByRole("tab", { name: "My money" }).click(); await p.getByRole("tab", { name: "My money" }).click(); await p.getByRole("menuitem", { name: "Delete" }).click(); await p.click("dialog button.main");
  await p.getByRole("tab", { name: "Other Sheet" }).click(); assert.equal(await shown(p, "B1"), "#REF!");
  await p.click("button.save"); await p.waitForFunction(() => window.disk.get("work/budget.xlsx").stamp === 2);
  const got = await read(await p.saved("work/budget.xlsx")); assert.deepEqual(got.sheets.map((s) => s.name), ["Other Sheet", "Table", "Sheet4"]);
  assert.deepEqual(p.problems, []);
});

test("a CSV keeps the cells nobody touched exactly as they were", async () => {
  const text = 'Name;Age;Note\r\n"Smith; J";42;"said ""hi"""\r\nLee;007;1,50\r\n';
  const p = await office({ files: { "work/a.csv": Buffer.from(`\ufeff${text}`) }, launch: "work/a.csv" });
  await p.waitForSelector(".grid");
  assert.equal(await shown(p, "A2"), "Smith; J"); assert.equal(await shown(p, "B3"), "007");
  await type(p, "B2", "43"); await p.click("button.save"); await p.waitForFunction(() => window.disk.get("work/a.csv").stamp === 2);
  assert.equal((await p.saved("work/a.csv")).toString(), `\ufeff${text.replace("42", "43")}`);
  await p.click('[aria-label="More"]'); await p.getByRole("menuitem", { name: "Save as a workbook" }).click(); await p.waitForFunction(() => window.disk.has("work/a.xlsx"));
  assert.equal((await read(await p.saved("work/a.xlsx"))).sheets[0].cells.B2.v, 43);
  assert.match(await p.textContent(".name"), /a\.xlsx/);
});

test("the phone: tap, type in the bar, grips and copy buttons", async () => {
  const p = await office({ phone: true, launch: { create: "spreadsheet" } });
  await p.waitForSelector(".grid");
  const box = await p.locator(".grid").boundingBox(), tap = (r, c) => p.touchscreen.tap(box.x + 48 + 113 * c + 30, box.y + 24 + 26 * r + 12);
  await tap(1, 1); assert.equal(await p.inputValue('[aria-label="Go to cell"]'), "B2");
  await p.tap('[aria-label="Cell content"]'); await p.keyboard.type("12"); await p.keyboard.press("Enter");
  assert.equal(await shown(p, "B2"), "12"); assert.equal(await p.inputValue('[aria-label="Go to cell"]'), "B3");
  await p.tap('[aria-label="Cell content"]'); await p.keyboard.type("=2*"); await tap(1, 1); assert.equal(await p.inputValue('[aria-label="Cell content"]'), "=2*B2"); await p.keyboard.press("Enter");
  assert.equal(await shown(p, "B3"), "24");
  await tap(2, 1); await p.tap('[aria-label="Copy"]'); await tap(2, 2); await p.tap('[aria-label="Paste"]');
  await p.waitForFunction(() => window.officeTest.sheets.shown("C3") === "0");
  assert.equal(await state(p, () => window.world.clip), "24");
  assert.deepEqual(p.problems, []);
});

test("number formats, dates and formula errors", async () => {
  const p = await bare();
  const out = await p.evaluate(async () => {
    const { format, decimals } = await import("/core/numfmt.js"), { Book, translate, shift, typed, problem, toFile } = await import("/core/calc.js");
    const f = (v, c) => format(v, c).text, one = (src) => { const v = new Book([{ name: "S", rows: [[{ f: src }]] }]).value(0, 0, 0); return v?.code ?? v; };
    return { f: [f(1234.5, "#,##0.00"), f(-3, '0;(0);"-"'), f(0, '0;(0);"-"'), f(0.125, "0.0%"), f(45000.5, "yyyy-mm-dd hh:mm"), f(0.75, "h:mm AM/PM"), f(1.5, "[h]:mm"), f(12345, "0.00E+00"), f(1.25, "# ?/?"), f("x", '"<"@">"'), f(1e21), f(0.1 + 0.2), f(true)], d: [decimals("General", 1, 3), decimals("0.00", -1), decimals("0%", 1)], t: [translate("$A1+B$2+C3", 1, 1), shift("A1+SUM(A3:A9)", "S", "S", "r", 3, 2), shift("A4", "S", "S", "r", 3, -1)], e: ["1/0", "NOPE(1)", '"a"*1', "0.1+0.2=0.3", "SUM(1,)", "1=1=TRUE"].map(one), ty: [typed("1,234.5"), typed("3/4/2026"), typed("10:30"), typed("abc"), typed("1e3"), typed("-5%")], p: [problem("SUM(A1"), problem("A1+B1")], x: toFile('XLOOKUP(1,A1,B1)&"XLOOKUP("') };
  });
  assert.deepEqual(out.f, ["1,234.50", "(3)", "-", "12.5%", "2023-03-15 12:00", "6:00 PM", "36:00", "1.23E+04", "1 1/4", "<x>", "1E+21", "0.3", "TRUE"]);
  assert.deepEqual(out.d, ["0.0", "0.0", "0.0%"]);
  assert.deepEqual(out.t, ["$A2+C$2+D4", "A1+SUM(A3:A11)", "#REF!"]);
  assert.deepEqual(out.e, ["#DIV/0!", "#NAME?", "#VALUE!", true, 1, true]);
  assert.equal(out.ty[0].v, 1234.5); assert.equal(out.ty[2].v, 0.4375); assert.equal(out.ty[4].v, 1000); assert.equal(out.ty[5].v, -0.05);
  assert.ok(out.p[0]); assert.equal(out.p[1], ""); assert.equal(out.x, '_xlfn.XLOOKUP(1,A1,B1)&"XLOOKUP("');
});
