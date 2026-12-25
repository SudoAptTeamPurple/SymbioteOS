// Starts the real desktop app. Needs a screen: xvfb-run -a npm test on a machine without one.
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, before, test } from "node:test";
import { fileURLToPath } from "node:url";
const need = createRequire(import.meta.url), root = fileURLToPath(new URL("..", import.meta.url));
let playwright; try { playwright = need("playwright"); } catch { playwright = need(join(execSync("npm root -g").toString().trim(), "playwright")); }
const skip = process.env.DISPLAY || process.env.WAYLAND_DISPLAY ? false : "no screen";
let d, env, app;
before(async () => {
  if (skip) return;
  d = await realpath(await mkdtemp(join(tmpdir(), "office-win-"))); await mkdir(join(d, "home/Work"), { recursive: true }); await mkdir(join(d, "data/symbiote-office"), { recursive: true });
  await writeFile(join(d, "data/symbiote-office/library.json"), JSON.stringify({ folders: { work: join(d, "home/Work") } }));
  for (const f of ["report.docx", "budget.xlsx", "form.pdf"]) await writeFile(join(d, "home/Work", f), await readFile(join(root, "test/files", f)));
  env = { ...process.env, HOME: join(d, "home"), XDG_DATA_HOME: join(d, "data"), XDG_CONFIG_HOME: join(d, "config") };
});
afterEach(async () => { const child = app?.process(); app = null; if (child && child.exitCode === null && child.signalCode === null) { const gone = new Promise((ok) => child.once("exit", ok)); child.kill("SIGKILL"); await gone; } });
after(async () => { if (d) await rm(d, { recursive: true, force: true }); });
const start = async (...args) => { app = await playwright._electron.launch({ executablePath: process.env.OFFICE_APP ?? need("electron"), args: [...(process.getuid?.() === 0 ? ["--no-sandbox"] : []), ...(process.env.OFFICE_APP ? [] : [join(root, "out/app")]), ...args], env }); const p = await app.firstWindow(); p.setDefaultTimeout(10000); p.problems = []; p.on("pageerror", (e) => p.problems.push(e.message)); return p; };

test("the library opens a PDF, and nothing reaches the internet", { skip, timeout: 40000 }, async () => {
  const p = await start(); await p.getByRole("tab", { name: "Work/Personal" }).click(); await p.waitForSelector(".file"); assert.equal(await p.locator(".file").count(), 3);
  await p.locator(".file", { hasText: "form.pdf" }).click(); await p.waitForSelector(".textLayer span");
  assert.equal(await p.evaluate(() => fetch("https://example.org/").then(() => "reached", () => "blocked")), "blocked");
  assert.equal(await p.evaluate(() => typeof require), "undefined"); await assert.rejects(p.evaluate(() => window.officeShell.call("read", "/etc/passwd")), /kind of file/);
  assert.deepEqual(p.problems, []);
});
test("a file from the command line is edited, saved, exported and asked about on closing", { skip, timeout: 40000 }, async () => {
  const path = join(d, "home/Work/report.docx"), p = await start(path); await p.waitForSelector(".ProseMirror");
  await p.locator(".ProseMirror p", { hasText: "The last words" }).click(); await p.keyboard.press("End"); await p.keyboard.type(" Typed here."); await p.keyboard.press("Control+s"); await p.waitForFunction(() => /^Saved/.test(document.querySelector(".name small").textContent));
  const was = (await readFile(path)).length; assert.ok(was > 10000);
  const pdf = join(d, "out"); await app.evaluate(({ dialog }, pdf) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: pdf }); }, pdf);
  await p.click('[aria-label="More"]'); await p.getByRole("menuitem", { name: "Save as PDF" }).click(); await p.waitForFunction(() => /Saved as out.pdf/.test(document.querySelector("#toast").textContent)); assert.equal((await readFile(`${pdf}.pdf`)).subarray(0, 5).toString(), "%PDF-");
  await p.locator(".ProseMirror").click(); await p.keyboard.type("x"); await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await p.waitForSelector("dialog:has-text('Save the changes')"); await p.getByRole("button", { name: "Cancel" }).click(); assert.equal(app.windows().length, 1); await p.waitForTimeout(300);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()); await p.waitForSelector("dialog"); const child = app.process(), gone = new Promise((ok) => child.once("exit", ok)); await p.getByRole("button", { name: "Don’t save" }).click().catch(() => {}); await gone; app = null;
  assert.equal((await readFile(path)).length, was);
});
test("work that was not saved is offered after a crash", { skip, timeout: 40000 }, async () => {
  let p = await start("--new-spreadsheet"); await p.waitForSelector(".grid"); await p.locator(".grid").focus(); await p.keyboard.type("lost?"); await p.keyboard.press("Enter");
  await p.waitForTimeout(2500); app.process().kill("SIGKILL"); await new Promise((r) => setTimeout(r, 700));
  p = await start(); await p.waitForSelector("text=Not saved"); await p.locator(".wall li button").first().click(); await p.waitForSelector(".grid"); assert.equal(await p.inputValue('[aria-label="Cell content"]'), "lost?");
  await p.keyboard.press("Control+s"); await p.fill("dialog input", "Found"); await p.keyboard.press("Enter").catch(() => {});
});
