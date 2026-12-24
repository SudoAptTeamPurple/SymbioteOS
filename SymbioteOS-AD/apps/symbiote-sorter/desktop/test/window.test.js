// Drives the real window. Needs a display: xvfb-run -a node --test test/window.test.js
import assert from "node:assert/strict";
import * as fs from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

let electron;
try { ({ _electron: electron } = createRequire(import.meta.url)("playwright")); } catch { /* Playwright is optional */ }
const skip = !electron || !process.env.DISPLAY;

test("make a rule, preview, run, undo, and meet the Membrane", { skip }, async (t) => {
  const home = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "sorter-home-")));
  for (const d of ["Downloads", "Work", "Colony"]) fs.mkdirSync(join(home, d));
  for (const f of ["beach.jpg", "report.pdf", "song.mp3", "notes.txt"]) fs.writeFileSync(join(home, "Downloads", f), f);
  const shots = process.env.SHOTS;
  const app = await electron.launch({ executablePath: createRequire(import.meta.url)("electron"), args: ["--no-sandbox", process.cwd()], env: { ...process.env, HOME: home, XDG_DATA_HOME: "", XDG_CONFIG_HOME: "", XDG_DOWNLOAD_DIR: "" } });
  t.after(async () => { await app.close(); fs.rmSync(home, { recursive: true, force: true }); });
  const page = await app.firstWindow();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  const shot = async (name) => { if (shots) await page.screenshot({ path: join(shots, `${name}.png`) }); };
  const choose = (path) => app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, join(home, path));
  const press = (name) => page.getByRole("button", { name, exact: true }).click();

  await page.getByText("No rules in this vault yet").waitFor();
  await shot("1-empty");
  await choose("Work"); await press("Choose folder");
  await page.getByText("~/Work").waitFor();
  await press("New rule");
  await page.getByLabel("Name", { exact: true }).fill("Sort my downloads");
  await choose("Downloads"); await press("Add folder");
  await page.getByLabel("Pictures").check();
  await page.getByLabel("Documents").check();
  await choose("Work"); await press("Choose folder");
  await page.getByLabel("Arrange them").selectOption("kind");
  await shot("2-editor");
  await press("Save rule");
  await page.getByRole("button", { name: "Preview Sort my downloads" }).click();
  await page.getByText("3 files").first().waitFor();
  await shot("3-preview");
  assert.ok(fs.existsSync(join(home, "Downloads", "beach.jpg")));
  await press("Move 3 files");
  await page.getByRole("heading", { name: "History" }).waitFor();
  assert.ok(fs.existsSync(join(home, "Work", "pictures", "beach.jpg")));
  assert.ok(fs.existsSync(join(home, "Downloads", "song.mp3")));
  await page.locator("summary", { hasText: "Files" }).click();
  await page.getByRole("button", { name: "Put back notes.txt" }).waitFor();
  await shot("4-history");
  await page.getByRole("button", { name: "Put back notes.txt" }).click();
  await page.getByText("1 file put back.").waitFor();
  await page.getByRole("button", { name: /^Undo Sort/ }).click();
  await page.getByText("2 files put back.").waitFor();
  assert.deepEqual(fs.readdirSync(join(home, "Downloads")).length, 4);

  // Colony claims a folder that this Work rule then aims at.
  await page.getByRole("tab", { name: "Symbiote Colony" }).click();
  await press("Rules");
  await choose("Colony"); await press("Choose folder");
  await page.getByText("~/Colony").waitFor();
  await shot("5-colony");
  await page.getByRole("tab", { name: "Work/Personal" }).click();
  await page.getByRole("button", { name: "Edit Sort my downloads" }).click();
  await choose("Colony"); await press("Choose folder");
  await page.getByLabel(/^Run/).selectOption("day");
  await press("Save rule");
  await page.getByText(/cannot run by itself/).waitFor();
  await page.getByLabel(/^Run/).selectOption("off");
  await press("Save rule");
  await page.getByText(/Crosses the Membrane into Symbiote Colony/).waitFor();
  await page.getByRole("button", { name: "Preview Sort my downloads" }).click();
  await page.getByText(/only runs if you approve/).waitFor();
  await shot("6-membrane");
  await press("Approve crossing and move 3 files");
  await page.getByRole("heading", { name: "History" }).waitFor();
  assert.ok(fs.existsSync(join(home, "Colony", "pictures", "beach.jpg")));

  await page.setViewportSize({ width: 390, height: 780 });
  await press("Rules");
  await shot("7-narrow");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
});
