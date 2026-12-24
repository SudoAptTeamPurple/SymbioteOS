// Drives the real window. Needs a display and Playwright: NODE_PATH=$(npm root -g) xvfb-run -a npm test
import assert from "node:assert/strict";
import * as fs from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

let electron;
try { ({ _electron: electron } = createRequire(import.meta.url)("playwright")); } catch { /* Playwright is optional */ }
const skip = !electron || !process.env.DISPLAY;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC", "base64");

test("browse, copy, cross the Membrane, undo, tidy, bin and search in the real window", { skip }, async (t) => {
  const home = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "files-home-")));
  const at = (p) => join(home, p);
  const put = (p, data = p) => { fs.mkdirSync(dirname(at(p)), { recursive: true }); fs.writeFileSync(at(p), data); };
  for (const f of ["Documents/Garden/plan.md", "Documents/budget.csv", "Downloads/report.pdf", "Downloads/song.mp3", "Downloads/notes 2.txt", "Downloads/notes 10.txt", "Colony/server.conf", "Colony/shared/readme.md", "Work/invoice.pdf", "Work/.secret", "Music/a.flac"]) put(f);
  for (const f of ["Downloads/beach.png", "Pictures/one.png", "Pictures/two.png"]) put(f, process.env.PHOTO ? fs.readFileSync(process.env.PHOTO) : PNG);
  put(".local/share/symbiote-sorter/rules.json", JSON.stringify({ vaults: { colony: at("Colony"), work: "" } }));
  const app = await electron.launch({ executablePath: createRequire(import.meta.url)("electron"), args: ["--no-sandbox", process.cwd()], env: { ...process.env, HOME: home, XDG_DATA_HOME: "", XDG_CONFIG_HOME: "" } });
  t.after(async () => { await app.close(); fs.rmSync(home, { recursive: true, force: true }); });
  const page = await app.firstWindow();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  const shot = async (name) => { if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `${name}.png`) }); };
  const item = (name) => page.getByRole("option").filter({ has: page.getByText(name, { exact: true }) });
  const place = (name) => page.locator("#places").getByRole("button", { name }).first();
  const press = (name) => page.getByRole("button", { name, exact: true }).click();

  await item("Downloads").waitFor();
  await place(/^Symbiote Colony/).getByText("Colony", { exact: true }).waitFor(); // taken over from the Sorter
  await shot("1-home");
  await item("Work").click();
  assert.equal(await page.locator("#picked b").textContent(), "1 chosen");
  await item("Work").dblclick();
  await item("invoice.pdf").waitFor();
  assert.equal(await item(".secret").count(), 0);
  await page.keyboard.press("Control+h");
  await item(".secret").waitFor();
  await page.keyboard.press("Control+h");
  await place(/^Work/).click();
  await press("Use Work");
  await page.getByText("This folder is now the Work/Personal vault.").waitFor();
  assert.equal(await page.evaluate(() => document.body.dataset.vault), "work");

  // Copy into another vault: refused without the approval, done with it, then undone.
  await item("invoice.pdf").click();
  await page.keyboard.press("Control+c");
  await place(/^Symbiote Colony/).click();
  await item("server.conf").waitFor();
  await page.keyboard.press("Control+v");
  await page.getByRole("heading", { name: "Cross the Membrane?" }).waitFor();
  await shot("2-membrane");
  await page.locator("#sheet").getByRole("button", { name: "Cancel" }).click();
  assert.equal(fs.existsSync(at("Colony/invoice.pdf")), false);
  await press("Copy here");
  await press("Approve crossing and copy 1 item");
  await page.getByText("1 item copied.").waitFor();
  await item("invoice.pdf").waitFor();
  await page.locator("#toast").getByRole("button", { name: "Undo" }).click();
  await page.getByText("1 item put back.").waitFor();
  assert.equal(fs.existsSync(at("Colony/invoice.pdf")), false);

  // Numbers sort like numbers; keys choose, rename and bin.
  await place("Downloads").click();
  await item("notes 2.txt").waitFor();
  assert.deepEqual(await page.locator(".item .name").allTextContents(), ["beach.png", "notes 2.txt", "notes 10.txt", "report.pdf", "song.mp3"]);
  await page.locator("#list").focus();
  await page.keyboard.type("note");
  await page.keyboard.press("Shift+ArrowDown");
  assert.equal(await page.locator("#picked b").textContent(), "2 chosen");
  await page.keyboard.press("Delete");
  await page.getByText("2 items binned.").waitFor();
  assert.deepEqual(fs.readdirSync(at(".local/share/Trash/files")).length, 3); // with the undone copy
  await page.locator("#toast").getByRole("button", { name: "Undo" }).click();
  await item("notes 10.txt").waitFor();
  await item("report.pdf").click();
  await page.keyboard.press("F2");
  await page.getByRole("textbox", { name: "Rename" }).fill("<b>report</b>.pdf".replace("/", "")); // names are only ever text
  await page.keyboard.press("Enter");
  await item("<b>report<b>.pdf").waitFor();

  // A change from outside shows up by itself.
  put("Downloads/arrived.zip");
  await item("arrived.zip").waitFor();

  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Tidy this folder" }).click();
  await page.getByRole("button", { name: "Move 6 files" }).waitFor();
  await shot("3-tidy");
  await press("Move 6 files");
  await page.getByText("6 items tidied.").waitFor();
  assert.ok(fs.existsSync(at("Downloads/Pictures/beach.png")));
  await place("History").click();
  await page.locator(".entry b", { hasText: "6 items tidied" }).waitFor();
  await shot("4-history");
  await page.getByRole("button", { name: "Undo: 6 items tidied" }).click();
  await page.getByText("6 items put back.").waitFor();
  assert.ok(fs.existsSync(at("Downloads/beach.png")));
  assert.equal(fs.existsSync(at("Downloads/Pictures")), false);

  // Search stays out of the vaults when it starts outside them.
  await place("Home").click();
  await item("Pictures").waitFor();
  await page.keyboard.press("Control+f");
  await page.keyboard.type("pl md");
  await item("plan.md").waitFor();
  await page.getByText("Did not look inside the Symbiote Colony vault.").waitFor();
  await page.keyboard.press("Escape");

  // Pictures: thumbnails and the quick look.
  await place("Pictures").click();
  await page.getByRole("button", { name: "Sort and view" }).click();
  await page.getByRole("menuitemradio", { name: "Large pictures" }).click();
  await page.locator(".face img").nth(1).waitFor();
  await shot("5-pictures");
  await item("one.png").click();
  await page.keyboard.press(" ");
  await page.waitForFunction(() => document.querySelector("img.look")?.naturalWidth > 0);
  await page.keyboard.press("ArrowRight");
  await page.getByRole("heading", { name: "two.png" }).waitFor();
  await shot("6-look");
  await page.keyboard.press("Escape");

  // The bin: delete for good asks first.
  await item("two.png").click();
  await page.keyboard.press("Delete");
  await page.getByText("1 item binned.").waitFor();
  await place("Bin").click();
  await item("two.png").waitFor();
  await shot("7-bin");
  await press("Empty bin");
  await press("Delete for good");
  await page.getByText("deleted for good.").waitFor();
  await page.getByRole("heading", { name: "The bin is empty" }).waitFor();

  await place("Downloads").click();
  await item("song.mp3").waitFor();
  await page.setViewportSize({ width: 390, height: 780 });
  await item("song.mp3").waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await shot("8-narrow");
  assert.deepEqual(errors, []);
});
