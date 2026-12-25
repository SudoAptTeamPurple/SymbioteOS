// Drives the real window on made-up notes. Needs a display: xvfb-run -a node --test test/window.test.js
// APP=/opt/symbiote-storydeck/symbiote-storydeck tests the installed app. SHOTS=folder keeps pictures.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import * as fs from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import { fake, GOOD } from "./fake-claude.js";
import { CURLY, files, home, STRAIGHT } from "./helpers.js";

const require = createRequire(import.meta.url);
let electron;
try { ({ _electron: electron } = require("playwright")); } catch { /* Playwright is optional */ }
const skip = !electron || !process.env.DISPLAY, SHOTS = process.env.SHOTS, box = process.getuid?.() === 0 || process.env.NO_SANDBOX ? ["--no-sandbox"] : [];

async function open(t, h, args = [], size = [1280, 860], more = {}) {
  const bin = join(h.home, "bin"), log = join(h.home, "opened.txt"), errors = [];
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(join(bin, "xdg-open"), `#!/bin/sh\nprintf '%s\\n' "$1" >> "${log}"\n`, { mode: 0o755 }); // stands in for the program that opens notes
  const scale = SHOTS ? ["--force-device-scale-factor=2"] : [];
  const env = { ...process.env, HOME: h.home, XDG_CONFIG_HOME: "", PATH: `${bin}:${process.env.PATH}`, NODE_OPTIONS: "", ...more };
  const app = await electron.launch(process.env.APP ? { executablePath: process.env.APP, args: [...box, ...scale, ...args], env } : { executablePath: require("electron"), args: [...box, ...scale, process.cwd(), ...args], env });
  t.after(() => app.close().catch(() => {}));
  const page = await app.firstWindow();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => errors.push(e.stack || String(e))); page.on("console", (m) => { if (m.type() === "error") errors.push(`${m.text()} ${JSON.stringify(m.location())}`); });
  await app.evaluate(({ BrowserWindow }, [w, x]) => BrowserWindow.getAllWindows()[0].setContentSize(w, x), size);
  await page.locator("body[data-ready]").waitFor();
  return {
    again: (more) => spawn(process.env.APP || require("electron"), [...box, ...(process.env.APP ? [] : [process.cwd()]), ...more], { env, stdio: "ignore" }),
    app, page, errors, tab: (n) => page.locator("#tabs").getByRole("button", { name: n }).click(), opened: () => fs.readFileSync(log, "utf8").trim().split("\n"),
    shot: async (n) => { if (SHOTS) { await page.waitForTimeout(600); await page.screenshot({ path: join(SHOTS, `${n}.png`) }); } },
    quit: async () => { const gone = app.waitForEvent("close"); await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); }).catch(() => {}); await gone; },
    until: async (what, check) => { for (let i = 0; i < 60; i++) { try { if (await check()) return; } catch { /* not there yet */ } await new Promise((r) => setTimeout(r, 100)); } assert.fail(`Never happened: ${what}`); },
  };
}

test("connect, draw, write, save, reopen, change by hand, save again", { skip }, async (t) => {
  const h = home(t);
  fs.writeFileSync(join(h.folder, "Chapter 1.md"), "# Mine\n");
  let w = await open(t, h, [`--folder=${h.folder}`]);
  await w.page.getByText(`Connected to ${STRAIGHT}.`).waitFor();
  assert.equal(await w.page.locator("#folder").innerText(), STRAIGHT);
  assert.equal(await w.page.locator("#table .card").count(), 3);
  assert.equal(await w.page.locator("#keep").isVisible(), false);
  await w.page.locator("#table .card").first().click();
  await w.page.locator(".say textarea").first().fill("The ferry never came back.");
  await w.page.getByRole("button", { name: "Turn them all over" }).click();
  assert.equal(await w.page.locator(".say").count(), 3);
  assert.equal(await w.page.locator(".say textarea").first().inputValue(), "The ferry never came back.");
  await w.shot("draw");
  await w.page.getByRole("button", { name: `Save to ${STRAIGHT}` }).click();
  await w.page.getByRole("heading", { name: "Saved as a note" }).waitFor();
  const day = new Date(), date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`, path = `StoryDeck/${date} The Scene Seed.md`;
  assert.deepEqual(Object.keys(files(h.folder)).sort(), ["Chapter 1.md", path]);
  assert.match(files(h.folder)[path], /\*\*Notes:\*\* The ferry never came back\./);
  assert.match(files(h.folder)[path], /^project: "Mira's Harbor"$/m);
  await w.shot("saved");
  await w.page.getByRole("button", { name: "Open the note" }).click();
  await w.until("the note is handed over with its exact name", () => w.opened()[0] === join(h.folder, path));
  // close right after typing: nothing is lost
  await w.page.locator(".say textarea").first().fill("The ferry came back empty.");
  await w.quit();
  assert.deepEqual(w.errors, []);
  // started from the menu this time, without the folder
  w = await open(t, h);
  assert.equal(await w.page.locator("#folder").innerText(), STRAIGHT);
  assert.equal(await w.page.locator(".say textarea").first().inputValue(), "The ferry came back empty.");
  await w.page.keyboard.press("Control+s");
  await w.page.getByRole("heading", { name: "Note updated" }).waitFor();
  await w.page.getByRole("button", { name: "Done" }).click();
  assert.match(files(h.folder)[path], /came back empty/);
  // changed by hand elsewhere: kept, and the next save makes a second note
  fs.appendFileSync(join(h.folder, path), "\nMy own ending.\n");
  await w.page.locator(".say textarea").first().fill("Third thought.");
  await w.page.locator("#save").click();
  await w.page.getByRole("heading", { name: "Saved as a note" }).waitFor();
  await w.page.getByRole("button", { name: "Done" }).click();
  assert.match(files(h.folder)[path], /came back empty[\s\S]*My own ending\.\n$/);
  assert.match(files(h.folder)[`StoryDeck/${date} The Scene Seed 2.md`], /Third thought/);
  // read them, and add a line
  await w.tab("Readings");
  await w.page.locator(".item").nth(1).click();
  await w.page.locator(".paper").getByText("My own ending.").waitFor();
  await w.page.getByRole("button", { name: "Add a line" }).click();
  await w.page.getByLabel("Your line").fill("Use this in chapter two.");
  await w.page.getByRole("button", { name: "Add it" }).click();
  await w.page.locator(".paper").getByText("Use this in chapter two.").waitFor();
  assert.match(files(h.folder)[path], /My own ending\.\n\n\*\*Note \(.*\):\*\* Use this in chapter two\.\n$/);
  await w.shot("readings");
  await w.page.locator(".item").first().click();
  assert.equal(files(h.folder)["Chapter 1.md"], "# Mine\n");
  assert.deepEqual(w.errors, []);
});

test("the other kind of apostrophe, a folder that goes away, and one that comes back", { skip }, async (t) => {
  const h = home(t, CURLY), w = await open(t, h, ["--folder", join(h.home, "Vault.Of Mine", STRAIGHT)]);
  await w.page.getByText(`Connected to ${CURLY}.`).waitFor();
  await w.page.getByRole("button", { name: "Turn them all over" }).click();
  await w.page.locator(".say textarea").first().fill("Keep me.");
  fs.renameSync(h.folder, `${h.folder} away`);
  await w.page.locator("#save").click();
  await w.page.locator("#notice").getByText("isn't there right now").first().waitFor();
  assert.ok(!fs.existsSync(h.folder));
  await w.shot("missing");
  assert.equal(await w.page.locator(".say textarea").first().inputValue(), "Keep me.");
  fs.renameSync(`${h.folder} away`, h.folder);
  await w.page.getByRole("button", { name: "Look again" }).click();
  await w.page.locator("#notice").waitFor({ state: "hidden" });
  await w.page.locator("#save").click();
  await w.page.getByRole("heading", { name: "Saved as a note" }).waitFor();
  assert.equal(Object.keys(files(h.folder)).length, 1);
  await w.page.getByRole("button", { name: "Done" }).click();
  // the start command while StoryDeck is open: a wrong folder changes nothing, a right one connects
  w.again([`--folder=${h.folder} typo`]);
  await w.page.getByText("There is no folder at").waitFor();
  assert.equal(await w.page.locator("#folder").innerText(), CURLY);
  fs.mkdirSync(join(h.home, "Second Book"));
  w.again(["--folder", join(h.home, "Second Book")]);
  await w.page.getByText("Connected to Second Book.").waitFor();
  assert.equal(await w.page.locator("#folder").innerText(), "Second Book");
  assert.deepEqual(w.errors, []);
});

test("first start without a folder, picking one, and drawing again asks first", { skip }, async (t) => {
  const h = home(t), w = await open(t, h);
  assert.equal(await w.page.locator("#folder").innerText(), "Pick a folder");
  await w.app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, h.folder);
  await w.page.locator("#table .card").first().click();
  await w.page.locator(".say textarea").fill("Words.");
  await w.page.getByRole("button", { name: "Shuffle and draw" }).click();
  await w.page.getByRole("heading", { name: "Clear the table?" }).waitFor();
  await w.page.getByRole("button", { name: "Save it first" }).click();
  await w.page.getByRole("heading", { name: "Saved as a note" }).waitFor();
  assert.equal(Object.keys(files(h.folder)).length, 1);
  await w.page.getByRole("button", { name: "Done" }).click();
  await w.page.getByRole("button", { name: "The Novel Cross" }).click(); // saved, so no question
  assert.equal(await w.page.locator("#table .card").count(), 10);
  await w.page.getByRole("button", { name: "Turn them all over" }).click();
  await w.page.waitForTimeout(600);
  assert.equal(await w.page.evaluate(() => [...document.querySelectorAll("#table .card")].filter((c) => getComputedStyle(c.querySelector(".back")).visibility === "visible" || getComputedStyle(c.querySelector(".face")).visibility !== "visible").length), 0);
  await w.shot("cross");
  await w.page.getByRole("button", { name: "The Masquerade" }).click();
  assert.equal(await w.page.locator("#table .card").count(), 5);
  await w.page.getByLabel(/^Characters/).fill("");
  await w.page.getByRole("button", { name: "Shuffle and draw" }).click();
  await w.page.getByText("Type at least one character's name first.").waitFor();
  await w.tab("Cards");
  await w.shot("cards");
  await w.page.getByLabel("Search the cards").fill("harbor");
  await w.page.getByRole("button", { name: "Quills", exact: true }).click();
  await w.page.getByRole("button", { name: "All", exact: true }).click();
  await w.page.getByLabel("Search the cards").fill("queen");
  await w.page.locator("#library .card").first().click();
  await w.page.locator("dialog").getByText("Upright:").waitFor();
  await w.shot("card");
  assert.deepEqual(w.errors, []);
});

test("talk to Claude about the cards, stop, save the chat, and take the key out", { skip }, async (t) => {
  const h = home(t), f = await fake(t), env = { STORYDECK_TEST_CLAUDE: f.base };
  fs.writeFileSync(join(h.folder, "Secret chapter.md"), "Nobody may read this.\n");
  let w = await open(t, h, [`--folder=${h.folder}`], undefined, env);
  await w.page.locator("#table .card").first().click();
  await w.page.locator(".say textarea").first().fill("The ferry never came back.");
  await w.page.getByRole("button", { name: "Claude", exact: true }).click();
  await w.page.getByText("Claude needs a key of your own").waitFor();
  assert.equal(await w.page.locator("#keep").isVisible(), false); assert.equal(await w.page.locator("#ask").isVisible(), false);
  await w.shot("claude-key");
  await w.page.getByLabel("Your Claude API key").fill("sk-ant-wrong-0123456789abcdef");
  await w.page.getByRole("button", { name: "Use this key" }).click();
  await w.page.getByText("Claude doesn't accept this key.").waitFor();
  await w.page.getByLabel("Your Claude API key").fill(GOOD);
  await w.page.getByRole("button", { name: "Use this key" }).click();
  await w.page.getByText("The key works.").waitFor();
  assert.ok(!(await w.page.content()).includes(GOOD));
  await w.shot("claude-start");
  await w.page.getByRole("button", { name: "What story do these cards tell together?" }).click();
  await w.page.locator(".msg.claude").getByText("Who rang the bell?").waitFor();
  assert.equal(await w.page.locator(".msg.claude li").count(), 2); assert.equal(await w.page.locator(".msg.claude strong").innerText(), "late");
  assert.equal(await w.page.locator(".msg.claude").getByText("lies <b>twice</b>").count(), 1); // shown as typed, never run as a page
  const sent = JSON.stringify(f.asked[0].q);
  const names = await w.page.locator("#table .card").evaluateAll((l) => l.map((c) => [c.dataset.up, c.querySelector(".face b").textContent]));
  for (const [up, name] of names) assert.equal(sent.includes(`Card: ${name}`), up === "true", name);
  assert.match(sent, /The ferry never came back/); assert.equal(sent.match(/Still face down/g).length, 2);
  for (const no of [STRAIGHT, "Secret chapter", "Nobody may", h.home]) assert.ok(!sent.includes(no), no);
  await w.page.getByLabel("Your message to Claude").fill("this is slow");
  await w.page.keyboard.press("Enter");
  await w.page.locator(".msg.claude").nth(1).getByText("word word word").waitFor();
  await w.page.getByRole("button", { name: "Stop" }).click();
  await w.page.getByText("You stopped this answer.").waitFor();
  assert.equal(JSON.stringify(f.asked[1].q.messages.at(-1)).includes("<table>"), false);
  await w.page.getByLabel("Your message to Claude").fill("my words, then busy");
  await w.page.getByRole("button", { name: "Send" }).click();
  await w.page.getByText("Claude is very busy right now.").waitFor();
  assert.equal(await w.page.getByLabel("Your message to Claude").inputValue(), "my words, then busy");
  assert.equal(await w.page.locator(".msg").count(), 4);
  await w.page.getByRole("button", { name: "Save chat" }).click();
  await w.page.getByRole("heading", { name: "Chat saved as a note" }).waitFor();
  await w.page.getByRole("button", { name: "Done" }).click();
  const kept = Object.keys(files(h.folder)).find((n) => n.endsWith("Chat with Claude.md"));
  assert.match(files(h.folder)[kept], /^---\ntype: storydeck-chat\n[\s\S]*\*\*You:\*\*\n\nWhat story[\s\S]*\*\*Claude:\*\*\n\nAnswer 1/);
  await w.page.getByLabel("Your message to Claude").fill("One more");
  await w.page.keyboard.press("Enter");
  await w.page.locator(".msg.claude").nth(2).getByText("Who rang the bell?").waitFor();
  await w.page.keyboard.press("Control+s");
  await w.page.getByRole("heading", { name: "Chat updated" }).waitFor();
  await w.page.getByRole("button", { name: "Done" }).click();
  assert.equal(Object.keys(files(h.folder)).length, 2); assert.match(files(h.folder)[kept], /One more/);
  await w.tab("Readings"); await w.page.getByText("No readings yet.").waitFor(); await w.tab("Draw");
  await w.shot("claude-chat");
  await w.quit();
  assert.deepEqual(w.errors, []);
  // this account has no keyring here: the chat is still there, the key isn't
  w = await open(t, h, [], undefined, env);
  await w.page.getByRole("button", { name: "Claude", exact: true }).click();
  await w.page.getByText("Your chat is still here").waitFor();
  for (const [n, text] of Object.entries(files(join(h.home, ".config", "symbiote-storydeck")))) assert.ok(!text.includes(GOOD), n);
  await w.page.getByLabel("Your Claude API key").fill(GOOD);
  await w.page.keyboard.press("Enter");
  await w.page.locator(".msg").nth(5).waitFor();
  await w.page.getByRole("button", { name: "New chat" }).click();
  await w.page.locator("dialog").getByRole("button", { name: "New chat" }).click();
  await w.page.getByText("Talk the cards over with Claude.").waitFor();
  await w.page.getByRole("button", { name: "Key", exact: true }).click();
  await w.page.getByRole("button", { name: "Take the key out" }).click();
  await w.page.getByText("Claude needs a key of your own").waitFor();
  assert.deepEqual(w.errors, []);
});

test("a small window has no sideways scrolling and nothing cut off", { skip }, async (t) => {
  const h = home(t);
  const w = await open(t, h, [`--folder=${h.folder}`], [430, 760]);
  await w.page.getByRole("button", { name: "Turn them all over" }).click();
  for (const n of ["Draw", "Cards", "Readings"]) { await w.tab(n); assert.ok(await w.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await w.shot(`small-${n}`); }
  await w.tab("Draw");
  await w.page.getByRole("button", { name: "Claude", exact: true }).click();
  assert.ok(await w.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await w.shot("small-claude");
  assert.deepEqual(w.errors, []);
});

test("every card's words stay inside the card", { skip }, async (t) => {
  const w = await open(t, home(t));
  await w.tab("Cards");
  const bad = await w.page.evaluate(() => [...document.querySelectorAll("#library .card")].filter((c) => { const r = c.getBoundingClientRect(); return [...c.querySelectorAll("b, i")].some((x) => { const y = x.getBoundingClientRect(); return y.bottom > r.bottom - r.width * 0.05 || y.left < r.left + r.width * 0.04 || y.right > r.right - r.width * 0.04 || x.scrollWidth > x.clientWidth + 1; }) || c.querySelector("svg").getBoundingClientRect().height < r.height * 0.4; }).map((c) => c.getAttribute("aria-label")));
  assert.deepEqual(bad, []);
  // no card lies over another
  assert.equal(await w.page.evaluate(() => { const r = [...document.querySelectorAll("#library .card")].map((c) => c.getBoundingClientRect()); return r.filter((a, i) => r.some((b, k) => k > i && a.left < b.right && b.left < a.right && a.top < b.bottom - 1 && b.top < a.bottom - 1)).length; }), 0);
});
