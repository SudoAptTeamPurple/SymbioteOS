// Drives the real window on made-up notes. Needs a display: xvfb-run -a node --test test/window.test.js
import assert from "node:assert/strict";
import * as fs from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { shiftDay } from "../ui/src/plan.js";
import { dayOf } from "../ui/src/text.js";
import { sample } from "./sample.js";

const require = createRequire(import.meta.url);
let electron;
try { ({ _electron: electron } = require("playwright")); } catch { /* Playwright is optional */ }
const skip = !electron || !process.env.DISPLAY, SHOTS = process.env.SHOTS;

async function open(t, prepare) {
  const home = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "notes-home-")));
  const paths = prepare(home), config = join(home, ".config", "symbiote-notes"), errors = [];
  if (paths) { fs.mkdirSync(config, { recursive: true }); fs.writeFileSync(join(config, "vaults.json"), JSON.stringify(paths)); }
  const scale = SHOTS ? ["--force-device-scale-factor=2"] : [];
  const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: "", XDG_DATA_HOME: "" };
  const app = await electron.launch(process.env.APP ? { executablePath: process.env.APP, args: ["--no-sandbox", ...scale], env } : { executablePath: require("electron"), args: ["--no-sandbox", ...scale, process.cwd()], env });
  t.after(async () => { await app.close().catch(() => {}); fs.rmSync(home, { recursive: true, force: true }); });
  const page = await app.firstWindow();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => errors.push(e.stack));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  return {
    app, page, home, paths, errors, side: (name) => page.locator("#side").getByRole("button", { name, exact: true }).click(),
    shot: async (name) => { if (SHOTS) { await page.waitForTimeout(250); await page.screenshot({ path: join(SHOTS, `${name}.png`) }); } },
    file: (v, path) => fs.readFileSync(join(paths[v], path), "utf8"),
    until: async (what, check) => { for (let i = 0; i < 60; i++) { try { if (check()) return; } catch { /* not there yet */ } await page.waitForTimeout(100); } assert.fail(`Never happened: ${what}`); },
  };
}

test("first start: make a folder, write a note, find it on disk", { skip }, async (t) => {
  const { page, home, errors, until, shot } = await open(t, () => null);
  await page.getByText("Symbiote OS needs a folder").waitFor();
  await shot("first-start");
  await page.getByRole("button", { name: /^Make / }).click();
  await page.getByText("Nothing planned").first().waitFor();
  await page.keyboard.press("Control+n");
  await page.keyboard.type("# Tide tables\nHigh water at noon.\n");
  const root = fs.readdirSync(home, { recursive: true }).find((p) => String(p).endsWith("Symbiote OS"));
  await until("the note is saved", () => fs.readFileSync(join(home, root, "Tide tables.md"), "utf8").includes("High water at noon."));
  assert.deepEqual(errors, []);
});

test("brief, to-do, calendar and scheduler write plain lines into notes", { skip }, async (t) => {
  const { page, errors, side, shot, file, until } = await open(t, sample), now = dayOf(new Date());
  await page.getByText("3 events · 3 to-dos (1 late)").waitFor();
  await shot("today");
  // to-do: add one for today, tick another
  await page.getByLabel("Add a to-do").fill("Oil the gate");
  await page.locator(".quick").getByRole("button", { name: "Add" }).click();
  await page.getByText("Oil the gate").waitFor();
  assert.match(file("os", "0.Inbox/To Do.md"), new RegExp(`- \\[ \\] Oil the gate 📅 ${now}\\n`));
  await page.getByLabel("Fix the squeaky door").click();
  await until("the to-do is done", () => file("os", "0.Inbox/To Do.md").includes("- [x] Fix the squeaky door"));
  await side("To do");
  await page.getByRole("heading", { name: "No day yet" }).waitFor();
  await shot("todo");
  // calendar: a new event
  await side("Calendar");
  await shot("calendar");
  await page.getByRole("button", { name: "Add at 11:00" }).click();
  await page.getByLabel("What").fill("Seed order call");
  await page.getByLabel("Repeat").selectOption("weekly");
  await shot("event");
  await page.getByRole("button", { name: "Save" }).click();
  await page.locator(".slot", { hasText: "Seed order call" }).waitFor();
  assert.ok(file("os", "1.Home/Calendar.md").includes(`- ${now} 11:00-12:00 Seed order call 🔁 weekly 🔔 10\n`));
  // scheduler: drag a to-do to 16:00, then another by its button
  await page.locator(".tosched .task", { hasText: "Sharpen the pruning shears" }).dragTo(page.getByRole("button", { name: "Add at 16:00" }));
  await until("the to-do has its hour", () => file("os", "0.Inbox/To Do.md").includes(`- [ ] Sharpen the pruning shears 📅 ${now} 16:00`));
  await page.locator(".tosched .task", { hasText: "Draw the layout" }).getByRole("button", { name: "Schedule" }).click();
  await page.getByLabel("Day").fill(shiftDay(now, 1));
  await page.getByLabel("From").fill("08:30");
  await page.getByRole("button", { name: "Save" }).click();
  await until("the other one too", () => file("os", "2.Projects/Garden Plan.md").includes(`- [ ] Draw the layout 📅 ${shiftDay(now, 1)} 08:30`));
  // change and delete an event
  await page.locator(".slot", { hasText: "Seed order call" }).click();
  await page.getByRole("button", { name: "Delete" }).click();
  await until("the event is gone", () => !file("os", "1.Home/Calendar.md").includes("Seed order call"));
  assert.deepEqual(errors, []);
});

test("links, renames, reminders, conflicts and the Membrane", { skip }, async (t) => {
  const { app, page, paths, errors, side, shot, file, until } = await open(t, sample);
  const more = async (item) => { await page.locator("#notebar").getByRole("button", { name: "More" }).click(); await page.getByRole("button", { name: item, exact: true }).click(); };
  await side("Notes");
  await shot("notes");
  await page.locator(".card", { has: page.locator("b", { hasText: "Garden Plan" }) }).click();
  await page.locator("#right").getByText("Shelf Build").waitFor(); // named there, not linked
  await shot("note");
  await page.locator("#right").getByRole("button", { name: "Link", exact: true }).first().click();
  await until("the mention is a link", () => file("os", "2.Projects/Shelf Build.md").includes("[[Garden Plan]] needs"));
  // rename: the links follow
  await page.locator("#title").fill("Balcony Plan");
  await page.keyboard.press("Enter");
  await until("the links follow", () => file("os", "1.Home/Home.md").includes("[[Balcony Plan]]") && file("os", "2.Projects/Balcony Plan.md"));
  assert.ok(!fs.existsSync(join(paths.os, "2.Projects/Garden Plan.md")));
  // read, and tick a box there
  await page.keyboard.press("Control+e");
  await page.locator("#read table").waitFor();
  await shot("read");
  await page.locator("#read li.task", { hasText: "Draw the layout" }).getByRole("checkbox").click();
  await until("the box is ticked", () => file("os", "2.Projects/Balcony Plan.md").includes("- [x] Draw the layout"));
  await page.keyboard.press("Control+e");
  // a reminder, as properties of the note
  await page.locator("#notebar").getByRole("button", { name: "Reminder" }).click();
  await shot("remind");
  await page.getByRole("button", { name: "Tomorrow morning" }).click();
  await page.getByLabel("Repeat").selectOption("weekly");
  await page.getByRole("button", { name: "Set reminder" }).click();
  await until("the reminder is saved", () => new RegExp(`remind: ${shiftDay(dayOf(new Date()), 1)}T09:00\\nrepeat: weekly`).test(file("os", "2.Projects/Balcony Plan.md")));
  // another app writes the same note while it is being edited here
  const path = join(paths.os, "2.Projects/Balcony Plan.md");
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
  fs.writeFileSync(path, "Written elsewhere.\n");
  await page.keyboard.type("Written here.");
  await page.getByText("This note also changed in another app.").waitFor();
  await page.getByRole("button", { name: "Keep both" }).click();
  await until("both are kept", () => fs.readdirSync(join(paths.os, "2.Projects")).some((f) => f.includes("my changes")));
  assert.equal(fs.readFileSync(path, "utf8"), "Written elsewhere.\n");
  // across vaults only with a yes
  await more("Move");
  await shot("move");
  await page.locator("dialog").getByRole("button", { name: "Symbiote Colony" }).click();
  await page.locator("form.membrane").waitFor();
  await shot("membrane");
  await page.locator("form.membrane").getByRole("button", { name: "Cancel" }).click();
  assert.ok(fs.existsSync(path));
  // search stays in its vault
  await page.keyboard.press("Control+Shift+F");
  await page.locator("#sq").fill("moss");
  await page.locator("#side").getByText("Nothing found.").waitFor();
  await side("Symbiote Colony");
  await page.getByText("Waiting for you").waitFor();
  await shot("colony");
  await page.getByRole("button", { name: "Done" }).click();
  await until("the reminder is done", () => !file("colony", "River Walk.md").includes("remind:"));
  await side("Work/Personal");
  assert.equal(await page.locator("#side").getByRole("button", { name: "GitHub" }).count(), 0);
  const refused = await page.evaluate(() => window.notesShell.call("spawn", "x", "work", "git", ["status"]).then(() => "", (e) => e.message));
  assert.match(refused, /stays on this computer/);
  assert.equal(await page.evaluate(() => fetch("https://example.com").then(() => "sent", () => "refused")), "refused");
  // what is typed right before closing is kept
  await page.keyboard.press("Control+n");
  await page.keyboard.type("Last words");
  errors.splice(0, errors.length, ...errors.filter((e) => !/example\.com|Failed to load|Content Security/.test(e)));
  const gone = app.waitForEvent("close");
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); });
  await gone;
  assert.equal(file("work", "Last words.md"), "Last words");
  assert.deepEqual(errors, []);
});

// A picture of 2 by 1 points, made here so that no file has to be added.
const DOT = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAD0lEQVR4nGNgYGD4D8UQAAAOBAEAVtgfUgAAAABJRU5ErkJggg==", "base64");
test("boards, cards, page icon and cover", { skip }, async (t) => {
  const { page, paths, errors, side, shot, file, until } = await open(t, (home) => {
    const p = sample(home), put = (path, data) => { fs.mkdirSync(join(p.colony, path, ".."), { recursive: true }); fs.writeFileSync(join(p.colony, path), data); };
    put("Media/moss.png", DOT);
    put("Walks/Fen.md", '---\nstatus: To do\nicon: 🌿\ncover: "[[moss.png]]"\n---\n\nWet feet.\n');
    put("Walks/Hill.md", "---\nkeep: this line\nstatus: Doing\n---\n\nSteep.\n");
    put("Walks/Shore.md", "No properties yet.\n");
    return p;
  });
  const col = (name) => page.locator(".bcol", { has: page.locator("h4", { hasText: name }) }), card = (name) => page.locator(".bcard", { hasText: name });
  await page.getByText("3 events · 3 to-dos (1 late)").waitFor();
  await side("Symbiote Colony");
  // a folder becomes a board
  await page.locator("#side .dir", { hasText: "Walks" }).click({ button: "right" });
  await page.getByRole("button", { name: "Show as a board" }).click();
  await col("To do").getByText("Fen").waitFor();
  assert.ok(file("colony", "Walks/Walks.base").includes("type: kanban"));
  assert.equal(await col("Done").locator(".bcard").count(), 0);
  await col("No status").getByText("Shore").waitFor();
  await page.waitForFunction(() => document.querySelector(".bcard img")?.naturalWidth === 2);
  await shot("board");
  // moving a card changes one property, by mouse and by its button
  await card("Hill").dragTo(col("Done"));
  await until("the card moved", () => file("colony", "Walks/Hill.md") === "---\nkeep: this line\nstatus: Done\n---\n\nSteep.\n");
  await col("Done").getByText("Hill").waitFor();
  await page.getByRole("button", { name: "Move Shore" }).click();
  await page.locator("dialog").getByRole("button", { name: "Doing" }).click();
  await until("the other one too", () => file("colony", "Walks/Shore.md") === "---\nstatus: Doing\n---\nNo properties yet.\n");
  await page.getByRole("button", { name: "Move Shore" }).click();
  await page.locator("dialog").getByRole("button", { name: "None" }).click();
  await until("no status again", () => file("colony", "Walks/Shore.md") === "No properties yet.\n");
  // a new card lands in its column
  await col("Doing").getByRole("button", { name: "New" }).click();
  await page.getByLabel("Name").fill("Old mill");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await col("Doing").getByText("Old mill").waitFor();
  assert.match(file("colony", "Walks/Old mill.md"), /\nstatus: Doing\n---\n/);
  // another app changes a note: the board follows
  fs.writeFileSync(join(paths.colony, "Walks/Fen.md"), file("colony", "Walks/Fen.md").replace("To do", "Done"));
  await col("Done").getByText("Fen").waitFor({ timeout: 15000 });
  // the other views, and the text behind them
  await page.getByRole("button", { name: "Cards", exact: true }).click();
  await page.locator(".gallery .bcard").first().waitFor();
  await shot("cards");
  await page.getByRole("button", { name: "Table", exact: true }).click();
  assert.equal(await page.locator("#read tbody tr").count(), 4);
  await page.keyboard.press("Control+e");
  await page.locator(".cm-content", { hasText: "groupOrder" }).waitFor();
  await page.keyboard.press("Control+e");
  // a card opens its note, with icon and cover
  await page.getByRole("button", { name: "Cards", exact: true }).click();
  await card("Fen").locator("a").click();
  await page.locator("#cover img").waitFor();
  assert.equal(await page.locator("#icon").textContent(), "🌿");
  assert.equal(await page.locator("#title").inputValue(), "Fen");
  await shot("cover");
  await page.keyboard.press("Control+e"); // reading: the properties about the subject, not the app's own
  assert.equal(await page.locator("#read .facts").innerText(), "status\nDone");
  await page.keyboard.press("Control+e");
  const more = async (item) => { await page.locator("#notebar").getByRole("button", { name: "More" }).click(); await page.getByRole("button", { name: item, exact: true }).click(); };
  await more("Change the icon");
  await page.locator("dialog").getByRole("button", { name: "◈" }).click();
  await until("the icon is saved", () => file("colony", "Walks/Fen.md").includes("\nicon: ◈\n"));
  await more("Change the cover");
  await page.locator("dialog").getByRole("button", { name: "Take off" }).click();
  await until("the cover is off", () => !file("colony", "Walks/Fen.md").includes("cover:"));
  await page.locator("#cover").waitFor({ state: "hidden" });
  await more("Add a cover");
  await page.locator(".picks button", { hasText: "moss.png" }).click();
  await until("the cover is back", () => file("colony", "Walks/Fen.md").includes('\ncover: "[[moss.png]]"\n'));
  // the start of a new board
  await side("Notes");
  await page.locator("#screen").getByRole("button", { name: "Board" }).click();
  await page.getByLabel("Name").fill("Trips");
  await page.getByRole("button", { name: "Make the board" }).click();
  await col("To do").waitFor();
  assert.ok(fs.existsSync(join(paths.colony, "Trips/Trips.base")));
  assert.deepEqual(errors, []);
});
