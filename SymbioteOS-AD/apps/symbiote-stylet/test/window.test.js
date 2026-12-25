// Drives the real window against fake-youtube.js. Needs a display, ffmpeg, openssl and Playwright:
// NODE_PATH=$(npm root -g) xvfb-run -a npm test. With REAL_SCRIPT=1 it also runs YouTube's real player script.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fakeYouTube, FILMS } from "./fake-youtube.js";

const need = createRequire(import.meta.url);
let electron;
try { ({ _electron: electron } = need("playwright")); } catch { /* Playwright is optional */ }
const has = (cmd) => { try { execFileSync("which", [cmd]); return true; } catch { return false; } };
const skip = !electron || !process.env.DISPLAY || !has("ffmpeg") || !has("openssl");
const real = process.env.REAL_SCRIPT === "1";

test("search, subscribe, play, seek, go on later, and say so when YouTube refuses", { skip, timeout: 180000 }, async (t) => {
  const yt = await fakeYouTube({ script: real && (async (url) => Buffer.from(await (await fetch(url)).arrayBuffer())) });
  const home = realpathSync(mkdtempSync(join(tmpdir(), "tube-home-")));
  const start = async (...more) => {
    const app = await electron.launch({ executablePath: process.env.APP || need("electron"), args: ["--no-sandbox", `--host-resolver-rules=MAP * 127.0.0.1:${yt.port}`, "--ignore-certificate-errors", "--no-proxy-server", "--autoplay-policy=no-user-gesture-required", ...(process.env.APP ? [] : [process.cwd()]), ...more], env: { ...process.env, HOME: home, XDG_DATA_HOME: "", XDG_CONFIG_HOME: "" } });
    const page = await app.firstWindow();
    page.setDefaultTimeout(15000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); if (process.env.TALK) console.log(m.text()); });
    return { app, page };
  };
  const errors = [];
  let { app, page } = await start();
  t.after(async () => { await app.close().catch(() => {}); yt.close(); rmSync(home, { recursive: true, force: true }); });
  const shot = async (name) => { if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `${name}.png`) }); };
  const press = (name) => page.getByRole("button", { name, exact: true }).first().click();
  const film = () => page.evaluate(() => { const v = document.querySelector("video"); return !v ? { at: 0 } : { at: v.currentTime, of: v.duration, height: v.videoHeight, paused: v.paused, ready: v.readyState }; });
  const until = async (ok, what) => { for (let i = 0; i < 100; i++) { const f = await film(); if (ok(f)) return f; await page.waitForTimeout(200); } assert.fail(`${what}: ${JSON.stringify(await film())} ${errors.join(" | ")} ${yt.seen.error?.stack || ""} ${JSON.stringify(yt.seen.sabr.slice(-6))} ${await page.locator(".cover").allTextContents()}`); };

  await page.getByRole("heading", { name: "Watch without an account" }).waitFor();
  await shot("1-start");
  await page.locator("#words").fill("moss");
  await page.keyboard.press("Enter");
  await page.locator(".title", { hasText: FILMS[0][1] }).waitFor();
  assert.equal(await page.locator(".card").count(), FILMS.length);
  await page.waitForTimeout(400);
  await shot("2-search");

  // Play through SABR, with the redirect the server sends first.
  await page.locator(".title", { hasText: FILMS[0][1] }).click();
  const f = await until((v) => v.at > 1 && v.height > 0, "did not play");
  assert.ok(Math.abs(f.of - 40) < 1);
  assert.equal(await page.locator(".cover").count(), 0);
  assert.ok(yt.seen.addresses.some((a) => a.includes("rr2---test")), "followed the redirect");
  assert.ok(yt.seen.proofs > 0 && yt.seen.waited === 2);
  assert.ok(yt.seen.sabr.some((s) => s.itag === 140) && yt.seen.sabr.some((s) => s.itag !== 140));
  if (real) assert.ok(yt.seen.addresses[0].includes("n=") && !yt.seen.addresses[0].includes("n=abcdefghijklmnop"), yt.seen.addresses[0]);
  await page.keyboard.press("c");
  await page.getByText("Moss takes its time.").first().waitFor();
  await shot("3-watch");
  await page.locator(".about a", { hasText: "0:25" }).click();
  await until((v) => v.at >= 25 && v.ready > 2, "did not jump");
  await press("Subscribe");
  await page.getByRole("button", { name: "Subscribed" }).waitFor();
  await page.locator(".owner").getByRole("button", { name: "Save" }).click();
  await page.locator("#menu").getByRole("button", { name: "Watch later" }).click();
  await page.getByText("Saved to Watch later.").waitFor();
  await page.locator("main").focus();
  await page.keyboard.press("k");
  await until((v) => v.paused, "did not pause");

  // The New page, the saved list, and history with the place where it stopped.
  await page.locator("#places").getByRole("link", { name: "New" }).click();
  await page.locator(".title", { hasText: `${FILMS[0][1]} & more` }).waitFor();
  assert.equal(await page.locator(".card").count(), 4);
  await shot("4-new");
  await page.locator("#places").getByRole("link", { name: "Watch later (1)" }).click();
  await page.locator(".title", { hasText: FILMS[0][1] }).waitFor();
  await page.locator("#places").getByRole("link", { name: "Settings" }).click();
  await page.getByText("Shorts on the New page").click();
  await shot("5-settings");
  await page.locator("#places").getByRole("link", { name: "New" }).click();
  await page.waitForFunction(() => document.querySelectorAll(".card").length === 3);
  await app.close();
  const kept = JSON.parse(readFileSync(join(home, ".local/share/symbiote-stylet/stylet.json"), "utf8"));
  assert.ok(kept.history[0].spot >= 25, JSON.stringify(kept.history));

  // The same data as Symbiote Tube 1.0 left it: it moves to the new name.
  for (const d of [".local/share", ".config"]) renameSync(join(home, d, "symbiote-stylet"), join(home, d, "symbiote-tube"));
  renameSync(join(home, ".local/share/symbiote-tube/stylet.json"), join(home, ".local/share/symbiote-tube/tube.json"));

  // Started again with an address: the video goes on where it stopped.
  ({ app, page } = await start(`https://youtu.be/${FILMS[0][0]}`));
  await until((v) => v.at > 24.5 && v.ready > 2, "did not go on");
  await page.getByText(/Going on from 0:2/).waitFor();
  await page.locator("#places").getByRole("link", { name: "History" }).click();
  await page.locator(".seen").waitFor();
  await page.locator("#places").getByRole("link", { name: "Watch later (1)" }).waitFor();
  assert.deepEqual(JSON.parse(readFileSync(join(home, ".local/share/symbiote-stylet/stylet.json"), "utf8")).channels, kept.channels);
  assert.ok(kept.channels.length === 1 && !existsSync(join(home, ".local/share/symbiote-tube")) && !existsSync(join(home, ".config/symbiote-tube")));

  // The first address no longer works, as after a change of network: the app asks again by itself.
  yt.seen.stale = 2;
  await page.evaluate((id) => { location.hash = `#/watch/${id}`; }, FILMS[2][0]);
  await until((v) => v.at > 1 && v.height > 0, "did not ask again");
  assert.equal(yt.seen.stale, 0);

  // YouTube refuses: the app says why and offers other ways.
  yt.seen.mode = "refuse";
  await page.evaluate((id) => { location.hash = `#/watch/${id}`; }, FILMS[1][0]);
  await page.getByText("This video could not be played here.").waitFor({ timeout: 60000 });
  await shot("6-refused");
  yt.seen.mode = "bot";
  await press("Try again");
  await page.getByText(/thinks this connection is a bot/).waitFor();
  await press("Use YouTube's own player");
  await page.frameLocator("iframe").getByText("official player").waitFor();
  assert.ok(yt.seen.calls.some((c) => c.path.startsWith("/embed/") && c.referer === "https://os.symbiote.stylet/"));

  // What went over the network.
  const others = [...new Set(yt.seen.calls.map((c) => c.host))].filter((h) => !/(^|\.)(youtube|ytimg|googlevideo|ggpht)\.com$/.test(h));
  assert.deepEqual(others, ["www.google.com"]);
  assert.ok(yt.seen.calls.filter((c) => c.host === "www.google.com").every((c) => c.path === "/js/th/made-up.js"));
  assert.equal(yt.seen.cookies, 0);
  assert.ok(yt.seen.calls.every((c) => !/Electron|symbiote/i.test(c.agent)));
  assert.ok(yt.seen.calls.filter((c) => c.host.endsWith("googlevideo.com")).every((c) => c.origin === "https://www.youtube.com"));
  assert.equal(existsSync(join(home, ".config/symbiote-stylet/Partitions")), false);
  assert.deepEqual(errors.filter((e) => !/403|status of 404/.test(e)), []);
});
