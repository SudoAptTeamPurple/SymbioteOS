// Opens the interface in Chromium with a pretend computer or phone behind it: files live in memory.
// Needs Playwright (any recent version) where Node can find it.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const need = createRequire(import.meta.url);
let playwright;
try { playwright = need("playwright"); } catch { playwright = need(join(execSync("npm root -g").toString().trim(), "playwright")); }
export const home = fileURLToPath(new URL("..", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".wasm": "application/wasm" };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)), from = path.startsWith("/core/") || path.startsWith("/test/") ? join(home, path) : join(home, "out/web", path);
  try { const body = await readFile(from); res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" }); res.end(body); } catch { res.writeHead(path === "/blank" ? 200 : 404, { "content-type": "text/html" }); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
export const origin = `http://127.0.0.1:${server.address().port}`;
export const browser = await playwright.chromium.launch();
export const stop = async () => { await browser.close(); server.close(); };

/** A page with the core modules but no interface. */
export async function bare() { const page = await browser.newPage(); page.setDefaultTimeout(8000); await page.goto(`${origin}/blank`); return page; }

/** The whole interface. files: { "work/Name.docx": Buffer } */
export async function office({ files = {}, phone = false, launch = null, clip = "", drafts = [], size } = {}) {
  const context = await browser.newContext(phone ? { viewport: size ?? { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: size ?? { width: 1200, height: 800 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.problems = [];
  page.on("pageerror", (e) => page.problems.push(e.stack));
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) page.problems.push(m.text()); });
  await page.addInitScript(({ files, phone, launch, clip, drafts }) => {
    const bytes = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
    const disk = window.disk = new Map(Object.entries(files).map(([id, b], i) => [id, { bytes: bytes(b), stamp: 1, time: Date.now() - 6e4 * (i + 1) }]));
    const say = [];
    const w = window.world = { calls: [], clip, saveTo: null, drafts: new Map(drafts.map((d) => [d.key, d])), stars: new Set(), folders: phone ? { colony: 1, work: 1 } : { os: 1, colony: 1, work: 1 }, tell: (e) => say.forEach((f) => f(e)), dirty: false, openNext: null };
    const info = (id) => ({ id, name: id.split("/").pop(), vault: id.split("/")[0], time: disk.get(id).time, size: disk.get(id).bytes.length, folder: "", star: w.stars.has(id) });
    const api = {
      info: () => ({ phone, version: "test", vaults: (phone ? ["colony", "work"] : ["os", "colony", "work"]).map((id) => ({ id, name: { os: "Symbiote OS", colony: "Symbiote Colony", work: "Work/Personal" }[id], folder: !!w.folders[id], label: `~/${id}` })) }),
      launch: () => launch, folder: (v) => (w.folders[v] = 1), list: (v) => ({ files: [...disk.keys()].filter((k) => k.startsWith(`${v}/`)).map(info), more: false }), recent: () => [...disk.keys()].map(info), star: (id, on) => { if (on) w.stars.add(id); else w.stars.delete(id); }, open: () => w.openNext,
      read: (id) => { const f = disk.get(id); if (!f) throw new Error("This file is gone."); return { name: id.split("/").pop(), vault: id.split("/")[0], bytes: f.bytes.slice(), stamp: f.stamp, readonly: !!f.readonly }; },
      write: (id, b, stamp) => { const f = disk.get(id); if (f && stamp !== null && f.stamp !== stamp) return { changed: true }; const s = (f?.stamp ?? 0) + 1; disk.set(id, { bytes: b.slice(), stamp: s, time: Date.now() }); return { stamp: s }; },
      create: (v, name, b) => { const id = `${v}/${name}`; disk.set(id, { bytes: b.slice(), stamp: 1, time: Date.now() }); return { id, name, stamp: 1 }; }, saveAs: (name) => { const id = w.saveTo ? w.saveTo : `work/${name}`; w.asked = name; return { id, name: id.split("/").pop(), vault: id.split("/")[0] }; }, cancelSave: () => {},
      drafts: () => [...w.drafts.values()].map((d) => ({ key: d.key, name: d.meta.name, time: Date.now() })), draft: (key, meta, b) => { w.drafts.set(key, { key, meta, bytes: b }); }, readDraft: (k) => w.drafts.get(k), dropDraft: (k) => { w.drafts.delete(k); }, dirty: (d) => { w.dirty = d; },
      pdf: (stem, page) => { w.page = page; return phone ? "" : `${stem}.pdf`; }, print: (_, page) => { w.page = page; }, share: () => {}, reveal: () => {}, link: (u) => { w.link = u; }, exit: () => { w.exit = true; }, stay: () => { w.stay = true; }, clip: (t) => { w.clip = t; }, paste: () => w.clip,
    };
    window.officeShell = { call: async (name, ...args) => { w.calls.push(name); if (!api[name]) throw new Error(`No call ${name}`); return api[name](...args); }, on: (f) => say.push(f) };
  }, { files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, Buffer.from(v).toString("base64")])), phone, launch: launch ? (launch.create ? launch : { id: launch }) : null, clip, drafts });
  await page.goto(`${origin}/index.html?test`);
  page.saved = async (id) => Buffer.from(await page.evaluate((id) => { const b = window.disk.get(id).bytes; let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); }, id), "base64");
  return page;
}
export const fixture = (name) => readFile(join(home, "test/files", name));
