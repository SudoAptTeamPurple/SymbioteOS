import assert from "node:assert/strict";
import { after, test } from "node:test";
import { bare, fixture, office, stop } from "./page.js";
after(stop);
const part = async (bytes, name) => { const p = await bare(); const t = await p.evaluate(async ([b, n]) => { const { unzip, toText } = await import("/core/zip.js"); const m = await unzip(Uint8Array.from(atob(b), (c) => c.charCodeAt(0))); return toText(m.get(n) ?? new Uint8Array()); }, [Buffer.from(bytes).toString("base64"), name]); await p.close(); return t; };
const body = async (bytes) => (await part(bytes, "word/document.xml")).replace(/^[^]*<w:body[^>]*>/, "");
const plain = (xml) => [...xml.matchAll(/<w:p[ >][^]*?<\/w:p>/g)].map((m) => [...m[0].matchAll(/<w:t(?: [^>]*)?>([^<]*)/g)].map((t) => t[1]).join(""));
const doc = async (o = {}) => { const p = await office({ launch: { create: "document" }, ...o }); await p.waitForSelector(".ProseMirror"); return p; };
const saved = async (p, id, stamp) => { await p.click("button.save"); await p.waitForFunction(([id, s]) => (window.disk.get(id)?.stamp ?? 0) >= s, [id, stamp]); return p.saved(id); };

test("a document that was only opened and saved keeps every block", async () => {
  const p = await doc({ files: { "work/report.docx": await fixture("report.docx") }, launch: "work/report.docx" });
  const was = await part(await fixture("report.docx"), "word/document.xml");
  await p.locator(".ProseMirror p", { hasText: "The last words" }).click(); await p.keyboard.press("End"); await p.keyboard.type("x"); await p.keyboard.press("Backspace"); await p.keyboard.type("!");
  const now = await part(await saved(p, "work/report.docx", 2), "word/document.xml");
  const blocks = (x) => x.replace(/ xmlns:\w+="[^"]*"/g, "").match(/<w:p[ >][^]*?<\/w:p>/g);
  const a = blocks(was), b = blocks(now);
  assert.equal(a.length, b.length); assert.deepEqual(a.slice(0, -1).filter((x, i) => x !== b[i]), []); assert.match(b.at(-1), /The last words\.!/);
  assert.deepEqual(p.problems, []);
});

test("writing: styles, bold, lists, links, tables, page breaks, undo", async () => {
  const p = await doc();
  await p.keyboard.type("# My plan"); await p.keyboard.press("Enter");
  await p.keyboard.type("Plain "); await p.keyboard.press("Control+b"); await p.keyboard.type("strong"); await p.keyboard.press("Control+b"); await p.keyboard.type(" end"); await p.keyboard.press("Enter");
  await p.keyboard.type("- one"); await p.keyboard.press("Enter"); await p.keyboard.type("two"); await p.keyboard.press("Enter"); await p.keyboard.press("Tab"); await p.keyboard.type("deeper"); await p.keyboard.press("Enter"); await p.keyboard.press("Enter"); await p.keyboard.press("Enter");
  await p.keyboard.press("Control+k"); await p.fill("dialog input", "example.org"); await p.keyboard.press("Enter"); await p.keyboard.press("Enter");
  await p.click('[aria-label="Table"]'); await p.fill("dialog input >> nth=0", "2"); await p.fill("dialog input >> nth=1", "2"); await p.click("dialog button.main");
  await p.waitForSelector(".ProseMirror td"); await p.keyboard.type("a1"); await p.keyboard.press("Tab"); await p.waitForTimeout(800); await p.keyboard.type("b1");
  await p.keyboard.press("Control+z"); assert.equal(await p.locator(".ProseMirror td").nth(1).textContent(), ""); await p.keyboard.press("Control+y");
  await p.click("button.save"); assert.equal(await p.inputValue("dialog input"), "My plan"); await p.keyboard.press("Enter");
  await p.waitForFunction(() => window.disk.has("os/My plan.docx"));
  const file = await p.saved("os/My plan.docx"), xml = await body(file);
  assert.deepEqual(plain(xml).filter(Boolean), ["My plan", "Plain strong end", "one", "two", "deeper", "https://example.org", "a1", "b1"]);
  assert.match(xml, /<w:pStyle w:val="Heading1"\/>/); assert.match(xml, /<w:b\/>[^]*?strong/); assert.match(xml, /<w:ilvl w:val="1"\/>/); assert.match(xml, /<w:hyperlink [^>]*r:id=/); assert.equal(xml.match(/<w:tr[ >]/g).length, 2);
  const again = await doc({ files: { "work/a.docx": file }, launch: "work/a.docx" });
  assert.equal(await again.locator(".ProseMirror td").count(), 4); assert.equal(await again.locator(".ProseMirror a").getAttribute("href"), "https://example.org");
  assert.deepEqual([...p.problems, ...again.problems], []);
});

test("find and replace, color, size and alignment", async () => {
  const p = await doc();
  await p.keyboard.type("red cat, red dog"); await p.keyboard.press("Control+f"); await p.fill('[aria-label="Find"]', "red"); await p.fill('[aria-label="Replace with"]', "blue"); await p.click("text=Replace all"); await p.click('[aria-label="Close find"]');
  assert.equal(await p.locator(".ProseMirror").innerText(), "blue cat, blue dog");
  await p.keyboard.press("Control+a"); await p.selectOption('[aria-label="Text size"]', "20"); await p.selectOption('[aria-label="Font"]', "Georgia"); await p.click('[aria-label="Alignment"]'); await p.locator(".menu button", { hasText: "Center" }).click();
  await p.click("button.save"); await p.keyboard.press("Enter"); await p.waitForFunction(() => window.disk.size === 1);
  const xml = await body(await p.saved("os/blue cat, blue dog.docx"));
  assert.match(xml, /<w:jc w:val="center"\/>/); assert.match(xml, /<w:sz w:val="40"\/>/); assert.match(xml, /w:ascii="Georgia"/);
  assert.deepEqual(p.problems, []);
});

test("pasting a web page brings text and looks, not scripts", async () => {
  const p = await doc();
  await p.evaluate(() => { const d = new DataTransfer(); d.setData("text/html", '<h2>Head</h2><p onclick="x()">Hi <b>you</b><script>window.bad=1</script><img src=x onerror="window.bad=1"></p><ul><li>item</li></ul><table><tr><td>t</td></tr></table><a href="javascript:alert(1)">no</a>'); d.setData("text/plain", "x"); document.querySelector(".ProseMirror").dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true })); });
  const html = await p.innerHTML(".ProseMirror");
  assert.match(html, /<strong>you|<b>you/); assert.match(html, /item/); assert.match(html, /<td/); assert.doesNotMatch(html, /javascript:|onclick/); assert.equal(await p.evaluate(() => window.bad), undefined);
});

test("a picture can be pasted, saved and read again", async () => {
  const p = await doc();
  await p.evaluate(async () => { const c = document.createElement("canvas"); c.width = 60; c.height = 30; c.getContext("2d").fillRect(0, 0, 60, 30); const blob = await new Promise((r) => c.toBlob(r)); const d = new DataTransfer(); d.items.add(new File([blob], "a.png", { type: "image/png" })); document.querySelector(".ProseMirror").dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true })); });
  await p.waitForSelector(".ProseMirror .kept img");
  await p.click("button.save"); await p.fill("dialog input", "pic"); await p.keyboard.press("Enter"); await p.waitForFunction(() => window.disk.size === 1);
  const again = await doc({ files: { "work/pic.docx": await p.saved("os/pic.docx") }, launch: "work/pic.docx" });
  assert.equal(await again.evaluate(() => document.querySelector(".ProseMirror .kept img")?.naturalWidth), 60);
});

test("Markdown and text keep their line endings; Read shows no scripts", async () => {
  const p = await office({ files: { "work/n.md": Buffer.from("---\r\ntype: note\r\n---\r\n# Hi\r\n\r\n- [x] done\r\n<img src=x onerror='window.bad=1'>[a](javascript:alert(1))\r\n") }, launch: "work/n.md" });
  await p.waitForSelector(".preview"); assert.match(await p.innerText(".preview"), /^Hi\n+\s*☑ done/); assert.equal(await p.evaluate(() => window.bad), undefined); assert.equal(await p.locator('.preview a[href^="javascript"]').count(), 0);
  await p.click("text=Write"); await p.locator("textarea").press("Control+End"); await p.keyboard.type("more");
  assert.equal((await saved(p, "work/n.md", 2)).toString(), "---\r\ntype: note\r\n---\r\n# Hi\r\n\r\n- [x] done\r\n<img src=x onerror='window.bad=1'>[a](javascript:alert(1))\r\nmore");
  await p.keyboard.press("Control+f"); await p.locator('[aria-label="Find"]').fill("done"); assert.match(await p.textContent(".findbar"), /Line 6/);
  assert.deepEqual(p.problems, []);
});

test("changed elsewhere, crossing vaults, and unsaved work that comes back", async () => {
  const p = await office({ files: { "colony/a.txt": Buffer.from("one") }, launch: "colony/a.txt" });
  await p.waitForSelector("textarea"); await p.locator("textarea").fill("mine"); await p.evaluate(() => { window.disk.get("colony/a.txt").stamp = 9; });
  await p.click("button.save"); assert.match(await p.textContent("dialog"), /changed by another app/); await p.getByRole("button", { name: "Save a copy" }).click();
  await p.waitForSelector("dialog:has-text('crosses the Membrane')"); await p.click("dialog button:not(.main)"); assert.equal(await p.evaluate(() => window.disk.size), 1);
  await p.waitForFunction(() => window.world.drafts.size === 1);
  const d = await p.evaluate(() => { const [x] = window.world.drafts.values(); return { key: x.key, meta: x.meta, text: new TextDecoder().decode(x.bytes) }; }); assert.equal(d.text, "mine");
  await p.click('[aria-label="All files"]'); assert.match(await p.textContent("dialog"), /Save the changes/); await p.getByRole("button", { name: "Don’t save" }).click(); await p.waitForSelector("#vaults");
  assert.equal(await p.evaluate(() => window.world.drafts.size), 0);
});

test("the library: search, kinds, favorites and new files on the phone", async () => {
  const p = await office({ phone: true, files: { "colony/Plan.docx": await fixture("report.docx"), "colony/List.csv": Buffer.from("a,b\n"), "colony/form.pdf": await fixture("form.pdf"), "work/x.md": Buffer.from("x") } });
  await p.waitForSelector(".files .file"); assert.equal(await p.locator(".files .file").count(), 3);
  await p.getByRole("button", { name: "PDF", exact: true }).tap(); assert.equal(await p.locator(".files .file").count(), 1); await p.getByRole("button", { name: "All", exact: true }).tap();
  await p.getByLabel("Favorite List.csv").tap(); assert.match(await p.locator(".files .file").first().textContent(), /List\.csv/);
  await p.getByLabel("Search by name").fill("plan"); assert.equal(await p.locator(".files .file").count(), 1); await p.locator(".files .file").tap(); await p.waitForSelector(".ProseMirror");
  await p.evaluate(() => window.world.tell({ kind: "back" })); await p.waitForSelector(".files");
  await p.getByRole("tab", { name: "Recent" }).tap(); await p.waitForFunction(() => document.querySelectorAll(".files .file").length === 4);
  assert.deepEqual(p.problems, []);
});
