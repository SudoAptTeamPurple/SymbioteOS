// The phone's window at phone size, on a stand-in for the Java side (android/test covers that one).
import assert from "node:assert/strict";
import * as fs from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createVaults } from "../desktop/vaults.js";
import { boardFile } from "../ui/src/boards.js";
import { dayOf } from "../ui/src/text.js";
import { sample } from "./sample.js";

let chromium, devices;
try { ({ chromium, devices } = createRequire(import.meta.url)("playwright")); } catch { /* Playwright is optional */ }
const SHOTS = process.env.SHOTS;

test("the phone window: brief, to-do, calendar, notes, back", { skip: !chromium }, async (t) => {
  const home = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "notes-phone-"))), paths = sample(home), errors = [], calls = [];
  const vaults = createVaults({ home, file: join(home, "vaults.json") });
  vaults.use("colony", paths.colony);
  fs.mkdirSync(join(paths.colony, "Walks"));
  fs.writeFileSync(join(paths.colony, "Walks/Walks.base"), boardFile("Walks"));
  fs.writeFileSync(join(paths.colony, "Walks/Fen.md"), "---\nstatus: To do\nicon: 🌿\n---\n\nWet feet.\n");
  const real = {
    info: () => ({ platform: "phone", version: "1.0.0", home, access: false, notify: true, alarms: true, keep: true, briefAt: "07:30", vaults: [{ id: "os", name: "Symbiote OS", path: "", suggested: "", guess: "", away: true }, { id: "colony", name: "Symbiote Colony", path: paths.colony, suggested: "", guess: "", away: false }, { id: "work", name: "Work/Personal", path: vaults.roots().work || "", suggested: paths.work, guess: "", away: false }] }),
    list: vaults.list, read: vaults.read, write: vaults.write, picture: vaults.picture, move: vaults.move, folder: vaults.folder, use: (v, p) => vaults.use(v, p),
    trash: (v, p) => { fs.rmSync(join(paths[v], p)); return true; },
  };
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); fs.rmSync(home, { recursive: true, force: true }); });
  const page = await (await browser.newContext({ ...devices["Pixel 7"] })).newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => errors.push(e.stack));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.exposeFunction("nativeCall", async (name, args) => { calls.push([name, ...args]); try { return { ok: true, value: (await (real[name] || (() => true))(...args)) ?? null }; } catch (e) { return { ok: false, error: e.message }; } });
  await page.addInitScript(() => { let hear; window.notesShell = { call: async (name, ...args) => { const r = await window.nativeCall(name, args); if (!r.ok) throw new Error(r.error); return r.value; }, on: (f) => { hear = f; } }; window.tell = (m) => hear(m); });
  await page.route("http://notes.test/**", (r) => r.fulfill({ path: join("web", new URL(r.request().url()).pathname) }));
  await page.goto("http://notes.test/index.html");
  const shot = async (name) => { if (SHOTS) { await page.waitForTimeout(300); await page.screenshot({ path: join(SHOTS, `phone-${name}.png`) }); } };
  const nav = (name) => page.locator("#nav").getByRole("button", { name }).click(), back = () => page.evaluate(() => window.tell({ kind: "back" }));
  const fits = async (where) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector("#screen").scrollWidth <= innerWidth), `${where} is wider than the phone`);

  await page.getByText("Waiting for you").waitFor();
  await fits("today"); await shot("today");
  await page.getByLabel("Add a to-do").fill("Pack the notebook");
  await page.keyboard.press("Enter");
  await page.getByText("Pack the notebook").waitFor();
  assert.ok(fs.readFileSync(join(paths.colony, "To Do.md"), "utf8").includes(`- [ ] Pack the notebook 📅 ${dayOf(new Date())}\n`));
  await nav("To do"); await fits("to-do"); await shot("todo");
  await nav("Calendar"); await fits("calendar"); await shot("calendar");
  await page.locator(".tosched").getByRole("button", { name: "Schedule" }).first().click();
  await shot("schedule");
  await back();
  await page.locator("dialog").waitFor({ state: "detached" });
  await nav("Reminders"); await fits("reminders"); await shot("reminders");
  await nav("Notes"); await fits("notes"); await shot("notes");
  // a board: no dragging here, each card has a button
  await page.locator(".chips").getByRole("button", { name: "Walks" }).click();
  await page.locator('.chips [data-do="open"]').click();
  await page.locator(".bcol", { hasText: "Fen" }).waitFor();
  assert.ok(await page.evaluate(() => document.querySelector("#page").scrollWidth <= innerWidth), "the board pushes the page wider than the phone");
  await shot("board");
  await page.getByRole("button", { name: "Move Fen" }).click();
  await page.locator("dialog").getByRole("button", { name: "Done" }).click();
  await page.locator(".bcol", { has: page.locator("h4", { hasText: "Done" }) }).getByText("Fen").waitFor();
  assert.match(fs.readFileSync(join(paths.colony, "Walks/Fen.md"), "utf8"), /^status: Done$/m);
  await back();
  await page.locator(".chips").getByRole("button", { name: "Walks" }).first().click();
  await page.locator(".card", { hasText: "River Walk" }).last().click();
  await page.locator(".cm-content").click();
  await page.getByRole("button", { name: "Bold" }).waitFor();
  await fits("a note"); await shot("note");
  await back();
  await page.getByRole("button", { name: "New note" }).click();
  await page.locator("#meta", { hasText: "New note" }).waitFor();
  await page.locator(".cm-content:focus").waitFor();
  await page.keyboard.type("Fern at the gate");
  await back(); // going back saves it
  await page.locator(".card", { hasText: "Fern at the gate" }).waitFor();
  assert.equal(fs.readFileSync(join(paths.colony, "Fern at the gate.md"), "utf8"), "Fern at the gate");
  // the other two vaults
  await page.getByRole("button", { name: "Symbiote OS" }).click();
  await page.getByText("Symbiote OS stays on the computer").waitFor();
  await page.getByRole("button", { name: "Work/Personal" }).click();
  await page.getByText("Work/Personal needs a folder").waitFor();
  await shot("choose");
  await page.getByRole("button", { name: /^Make / }).click();
  await page.getByText("Plan the week").first().waitFor();
  await shot("work");
  // text shared from another app asks for the vault
  await page.evaluate(() => { window.tell({ kind: "open", text: "A shared line", title: "" }); });
  await page.getByText("Save to").waitFor();
  await page.locator("dialog").getByRole("button", { name: "Symbiote Colony" }).click();
  await page.locator(".cm-content", { hasText: "A shared line" }).waitFor();
  await page.evaluate(() => window.tell({ kind: "pause" }));
  await page.waitForFunction(() => document.querySelector("#title").value === "A shared line");
  await back();
  await page.getByRole("button", { name: "Settings" }).click();
  await fits("settings"); await shot("settings");
  // the phone gets the reminders, the event alerts and a brief without names
  const sent = calls.filter((c) => c[0] === "reminders").at(-1)[1];
  assert.ok(sent.some((r) => r.title === "River Walk"));
  assert.ok(sent.filter((r) => r.kind === "brief").every((r) => !/moss|week/i.test(r.body)));
  assert.deepEqual(errors, []);
});
