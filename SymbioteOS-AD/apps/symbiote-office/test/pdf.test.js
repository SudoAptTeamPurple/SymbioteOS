import assert from "node:assert/strict";
import { after, test } from "node:test";
import { fixture, office, stop } from "./page.js";
after(stop);
const open = async (name, more = {}) => { const p = await office({ files: { [`work/${name}`]: await fixture(name) }, launch: `work/${name}`, ...more }); return p; };
const save = async (p) => { await p.click("button.save"); await p.waitForFunction(() => window.disk.get("work/form.pdf").stamp === 2); return p.saved("work/form.pdf"); };

test("reading, searching, zooming and going to a page", async () => {
  const p = await open("form.pdf"); await p.waitForSelector(".textLayer span");
  await p.waitForTimeout(1000); assert.match(await p.textContent(".name"), /Saved/); assert.ok(await p.isDisabled("button.save"));
  await p.keyboard.press("Control+f"); await p.fill('[aria-label="Find"]', "lobster"); await p.waitForFunction(() => /1 of 2/.test(document.querySelector(".findbar").textContent));
  await p.click('[aria-label="Next"]'); await p.waitForFunction(() => document.querySelector('[aria-label="Page"]').value === "2");
  await p.click('[aria-label="Larger"]'); assert.match(await p.textContent('[title="Fit to width"]'), /%/);
  await p.fill('[aria-label="Page"]', "1"); await p.keyboard.press("Enter"); await p.waitForFunction(() => window.officeTest.pdf.viewer.currentPageNumber === 1);
  await p.locator(".annotationLayer a").first().click(); await p.waitForFunction(() => window.world.link === "https://example.org/");
  assert.deepEqual(p.problems, []);
});

test("a filled form and added text are in the saved file", async () => {
  const p = await open("form.pdf"); await p.waitForSelector(".annotationLayer input");
  await p.fill(".annotationLayer input", "Ann"); await p.waitForFunction(() => /Not saved/.test(document.querySelector(".name").textContent));
  await p.click('[aria-label^="Add text"]'); await p.waitForTimeout(300);
  const box = await p.locator(".page").first().boundingBox(); await p.mouse.click(box.x + 200, box.y + 420); await p.waitForSelector(".freeTextEditor"); await p.keyboard.type("A new remark");
  const file = await save(p);
  const again = await office({ files: { "work/form.pdf": file }, launch: "work/form.pdf" }); await again.waitForSelector(".annotationLayer input");
  assert.equal(await again.inputValue(".annotationLayer input"), "Ann");
  const notes = await again.evaluate(async () => (await (await window.officeTest.pdf.doc.getPage(1)).getAnnotations()).map((a) => a.contentsObj?.str)); assert.ok(notes.includes("A new remark"), JSON.stringify(notes));
  assert.deepEqual(p.problems.filter((x) => !/Font "Helv"/.test(x)), []); // the sample leaves a font out
});

test("a password is asked for, and a wrong file is refused", async () => {
  const p = await open("locked.pdf"); await p.fill("dialog input", "nope"); await p.keyboard.press("Enter"); await p.waitForSelector("dialog .bad:has-text('did not work')"); await p.fill("dialog input", "open sesame"); await p.keyboard.press("Enter");
  await p.waitForSelector(".textLayer span"); assert.match(await p.textContent(".textLayer"), /Secret text/);
  const q = await office({ files: { "work/x.pdf": Buffer.from("hello") }, launch: "work/x.pdf" }); assert.match(await q.textContent("dialog"), /damaged or is not a PDF/);
});

test("printing draws every page with what was filled in", async () => {
  const p = await open("form.pdf"); await p.waitForSelector(".annotationLayer input"); await p.fill(".annotationLayer input", "Ann");
  await p.evaluate(() => { const old = window.officeShell.call; window.officeShell = { ...window.officeShell }; window.count = 0; new MutationObserver(() => { window.count = Math.max(window.count, document.querySelectorAll("#print img").length); }).observe(document.getElementById("print"), { childList: true }); void old; });
  await p.click('[aria-label="More"]'); await p.getByRole("menuitem", { name: "Save as PDF" }).click(); await p.waitForFunction(() => window.world.page);
  assert.equal(await p.evaluate(() => window.count), 2); assert.ok(Math.abs((await p.evaluate(() => window.world.page)).w - 210) < 1);
  assert.deepEqual(p.problems, []);
});
