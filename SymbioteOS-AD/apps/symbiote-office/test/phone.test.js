// The page as it is packed in the Android app: its own address, its own script (android/shell.js), and answers in the form MainActivity gives.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { after, test } from "node:test";
import { browser, fixture, home, stop } from "./page.js";
after(stop);
const SITE = "https://symbiote-office.invalid/";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".wasm": "application/wasm" };

test("the phone's page opens, changes and saves files through Android", async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  const p = await context.newPage(), problems = [], once = new Map(), outside = [];
  p.setDefaultTimeout(8000);
  p.on("pageerror", (e) => problems.push(e.stack)); p.on("console", (m) => { if (["error", "warning"].includes(m.type())) problems.push(m.text()); });
  await context.route("**/*", async (route) => {
    const url = route.request().url(), path = url.startsWith(SITE) ? new URL(url).pathname.slice(1) : null;
    if (path === null) { outside.push(url); return route.abort(); }
    if (path.startsWith("bytes/")) { const body = once.get(path.slice(6)); once.delete(path.slice(6)); return route.fulfill(body ? { status: 200, contentType: "application/octet-stream", body } : { status: 404, body: "" }); }
    let body = await readFile(path === "shell.js" ? join(home, "android/shell.js") : join(home, "out/web", path));
    if (path === "index.html") body = String(body).replace('<script type="module" src="office.js">', '<script src="shell.js"></script>\n$&');
    return route.fulfill({ status: 200, contentType: TYPES[extname(path)] ?? "application/octet-stream", body });
  });
  const disk = { "content://x/Plan.docx": await fixture("report.docx"), "content://x/form.pdf": await fixture("form.pdf") }, stamps = {};
  const about = (id) => ({ id, name: id.split("/").pop(), size: disk[id].length, time: Date.now(), folder: "", star: false });
  const answers = {
    info: () => ({ phone: true, version: "1.0.0", vaults: [{ id: "colony", name: "Symbiote Colony", folder: true, label: "Phone/Colony" }, { id: "work", name: "Work/Personal", folder: false, label: "" }] }),
    launch: () => null, list: (v) => ({ files: v === "colony" ? Object.keys(disk).map(about) : [], more: false }), recent: () => [], drafts: () => [], draft: () => true, dropDraft: () => true, dirty: () => true, stay: () => true,
    read: (id) => { once.set("k" + once.size, disk[id]); return { name: about(id).name, vault: "colony", stamp: stamps[id] ?? "1", readonly: false, bytesAt: `${SITE}bytes/k${once.size - 1}` }; },
    write: (id, data) => { disk[id] = Buffer.from(data.base64, "base64"); return { stamp: (stamps[id] = "2") }; },
  };
  await p.exposeFunction("toAndroid", async (id, name, json) => {
    let reply; try { if (!answers[name]) throw new Error(`No call ${name}`); reply = { value: answers[name](...JSON.parse(json)) }; } catch (e) { reply = { error: e.message }; }
    await p.evaluate(([i, r]) => window.officeReply(i, r), [id, reply]);
  });
  await p.addInitScript(() => { window.OfficePhone = { call: (...a) => { window.toAndroid(...a); } }; });
  await p.goto(`${SITE}index.html`);
  await p.locator(".files .file", { hasText: "Plan.docx" }).tap();
  await p.locator(".ProseMirror p", { hasText: "The last words" }).tap(); await p.keyboard.press("End"); await p.keyboard.type(" From the phone.");
  await p.locator("button.save").tap();
  for (let i = 0; i < 80 && !stamps["content://x/Plan.docx"]; i++) await p.waitForTimeout(50);
  assert.equal(stamps["content://x/Plan.docx"], "2"); assert.equal(disk["content://x/Plan.docx"].subarray(0, 2).toString(), "PK");
  // Android's back button leaves the file, and the saved one opens again with the change in it.
  await p.evaluate(() => window.officeEvent({ kind: "back" })); await p.locator(".files .file", { hasText: "Plan.docx" }).tap();
  await p.locator(".ProseMirror p", { hasText: "The last words. From the phone." }).waitFor();
  await p.evaluate(() => window.officeEvent({ kind: "back" })); await p.locator(".files .file", { hasText: "form.pdf" }).tap(); await p.locator("canvas").first().waitFor();
  await p.waitForFunction(() => { const c = document.querySelector("canvas"); return c.width > 100 && c.getContext("2d").getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 < 3 && v < 100); });
  assert.deepEqual(problems, []); assert.deepEqual(outside, []);
  await context.close();
});
