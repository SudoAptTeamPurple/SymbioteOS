// Runs the real window against a real Immich server. Use an EMPTY test server: this uploads to it.
//   OCELLI_TEST_SERVER=http://localhost:2283 OCELLI_TEST_EMAIL=.. OCELLI_TEST_PASSWORD=.. OCELLI_TEST_PHOTOS=folder npm test
// The folder needs a few photos and one .mp4 named *big*. Needs Playwright (npm i --no-save playwright) and a screen (or xvfb-run).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createServer, request as httpRequest } from "node:http";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

const { OCELLI_TEST_SERVER: SERVER, OCELLI_TEST_EMAIL: email, OCELLI_TEST_PASSWORD: password, OCELLI_TEST_PHOTOS: PHOTOS, OCELLI_TEST_SHOTS: SHOTS } = process.env;
const need = createRequire(import.meta.url);
let electron;
try { ({ _electron: electron } = need("playwright")); } catch { /* Playwright is optional */ }
const skip = !SERVER ? "no test server given" : !electron ? "Playwright is not installed" : false;

const ROOT = join(import.meta.dirname, "..");
const work = mkdtempSync(join(tmpdir(), "ocelli-"));
const netlog = join(work, "net.json");
const sha1 = (file) => createHash("sha1").update(readFileSync(file)).digest("base64");
const until = async (what, check, ms = 30_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 200))) { const found = await check(); if (found) return found; }
  assert.fail(`waited too long for ${what}`);
};

let app, page, token;
const errors = [];
const api = async (path, body, method = body ? "POST" : "GET") => {
  const form = body instanceof FormData;
  const response = await fetch(`${SERVER}/api${path}`, { method, body: form ? body : body && JSON.stringify(body), headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body && !form && { "content-type": "application/json" }) } });
  assert.ok(response.ok, `${path}: ${response.status}`);
  return response.json();
};
const everything = async () => (await api("/search/metadata", { size: 1000 })).assets.items;

async function start(data, ...flags) {
  app = await electron.launch({
    executablePath: process.env.OCELLI_TEST_APP || need("electron"), colorScheme: null,
    args: [...(process.env.OCELLI_TEST_APP ? [] : [ROOT]), ...(process.getuid() === 0 ? ["--no-sandbox"] : []), ...flags],
    env: { ...process.env, OCELLI_DATA: join(work, data), OCELLI_NO_RESTART: "1" },
  });
  mkdirSync(join(work, "saved"), { recursive: true });
  // No one is there to answer the save question.
  await app.evaluate(({ session }, folder) => {
    globalThis.saved = [];
    session.defaultSession.on("will-download", (_event, item) => {
      const path = `${folder}/${item.getFilename()}`;
      item.setSavePath(path);
      item.once("done", (_e, state) => globalThis.saved.push({ path, state }));
    });
  }, join(work, "saved"));
  page = await app.firstWindow();
  watch();
}
function watch() {
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (/Content Security Policy|Refused to/.test(message.text())) errors.push(message.text()); });
}
async function connect(address) {
  await page.fill("#address", address);
  const next = app.waitForEvent("window");
  await page.click("button");
  page = await next;
  watch();
}
async function signIn() {
  await page.fill("input[type=email]", email);
  await page.fill("input[type=password]", password);
  await page.click("button[type=submit]");
  await page.waitForURL(/\/photos/);
}
const saved = (n) => until("the download", () => app.evaluate((_e, count) => globalThis.saved.length >= count && globalThis.saved, n));
const shot = async (name) => { if (SHOTS) { await page.waitForTimeout(900); await page.screenshot({ path: join(SHOTS, `${name}.png`) }); } };

before(async () => {
  if (skip) return;
  token = (await api("/auth/login", { email, password })).accessToken;
  await start("one", `--log-net-log=${netlog}`);
}, { timeout: 60_000 });
after(async () => { await app?.close().catch(() => {}); rmSync(work, { recursive: true, force: true }); });

test("the first page refuses unsafe and wrong addresses", { skip }, async () => {
  await shot("connect");
  for (const [address, answer] of [["http://example.com", /open internet/], ["localhost:1", /No Immich server/]]) {
    await page.fill("#address", address);
    await page.click("button");
    await page.waitForFunction(() => document.querySelector("#message").textContent && !document.querySelector("button").disabled);
    assert.match(await page.textContent("#message"), answer);
  }
});

test("signs in with our pages and our look", { skip }, async () => {
  await connect(SERVER);
  await page.waitForURL(/\/auth\/login/);
  await page.waitForSelector("input[type=password]");
  await shot("login");
  assert.equal(await page.evaluate(() => typeof window.ocelli), "undefined"); // the app's own bridge stays on the first page
  await signIn();
  assert.match(await page.title(), /Symbiote/);
  assert.ok(await page.evaluate(() => document.documentElement.classList.contains("dark")));
});

test("uploads every photo and a big video unchanged", { skip, timeout: 120_000 }, async () => {
  const files = readdirSync(PHOTOS).map((name) => join(PHOTOS, name));
  const choose = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Upload" }).first().click();
  await (await choose).setFiles(files);
  const sums = new Set(files.map(sha1));
  await until("the uploads", async () => new Set((await everything()).map((asset) => asset.checksum)).isSupersetOf(sums), 90_000);
  const kept = (await everything()).map((asset) => asset.checksum);
  assert.equal(kept.length, new Set(kept).size); // and nothing twice
});

test("shows a photo that another device adds", { skip }, async () => {
  await page.goto(`${SERVER}/photos`);
  await page.waitForSelector("[data-asset]");
  const form = new FormData(), name = readdirSync(PHOTOS).sort().findLast((file) => file.endsWith(".jpg")); // the newest is in view
  // A few more bytes at the end make it a new photo for the server.
  form.append("assetData", new Blob([readFileSync(join(PHOTOS, name)), String(Date.now())]), "from-phone.jpg");
  form.append("fileCreatedAt", new Date().toISOString());
  form.append("fileModifiedAt", new Date().toISOString());
  const { id } = await api("/assets", form);
  await page.waitForSelector(`[data-asset="${id}"]`); // it appears by itself
  await page.goto(`${SERVER}/photos/${id}`);
  await until("the photo", () => page.evaluate(() => [...document.images].some((image) => image.naturalWidth > 200)));
  await shot("photo");
});

test("saves an original unchanged, and several as a .zip", { skip, timeout: 60_000 }, async () => {
  const big = (await everything()).find((asset) => /big/.test(asset.originalFileName));
  await page.goto(`${SERVER}/photos/${big.id}`);
  await page.waitForSelector("video");
  await page.keyboard.press("Shift+D");
  const [one] = await saved(1);
  assert.deepEqual([one.state, sha1(one.path)], ["completed", big.checksum]);

  await page.goto(`${SERVER}/photos`);
  const thumbs = page.locator("[data-asset]");
  await thumbs.first().waitFor();
  for (const n of [1, 2]) { await thumbs.nth(n).hover(); await thumbs.nth(n).getByRole("checkbox").first().click(); }
  await page.keyboard.press("Shift+D");
  const zip = (await saved(2))[1];
  assert.equal(zip.state, "completed");
  assert.match(execFileSync("python3", ["-m", "zipfile", "-t", zip.path], { encoding: "utf8" }), /Done/);
  assert.equal(execFileSync("python3", ["-m", "zipfile", "-l", zip.path], { encoding: "utf8" }).trim().split("\n").length, 3); // a heading and two files
  await until("the hidden download window to close", () => app.windows().length === 1);
  await page.keyboard.press("Escape");
});

test("plays a video and jumps in it", { skip }, async () => {
  const video = (await everything()).find((asset) => asset.type === "VIDEO" && !/big/.test(asset.originalFileName));
  await page.goto(`${SERVER}/photos/${video.id}`);
  await page.waitForSelector("video");
  await until("the video", () => page.evaluate(() => document.querySelector("video").readyState >= 2));
  await page.evaluate(() => { const v = document.querySelector("video"); v.muted = true; v.currentTime = 4; return v.play(); });
  await until("the video to go on from 4 s", () => page.evaluate(() => { const v = document.querySelector("video"); return !v.error && v.currentTime > 4.2; }));
});

test("the pages open one by one", { skip }, async () => {
  for (const path of ["photos", "explore", "map", "albums", "sharing", "favorites", "archive", "trash", "utilities", "user-settings", "admin/system-settings"]) {
    await page.goto(`${SERVER}/${path}`);
    await page.waitForSelector("header, nav, #asset-grid, main");
    await shot(path.replace("/", "-"));
  }
  assert.deepEqual(errors, []);
});

test("nothing but the photo server can be reached", { skip }, async () => {
  assert.equal(await page.evaluate(() => fetch("https://example.com").then(() => "reached", () => "blocked")), "blocked");
  assert.equal(await app.evaluate(({ session }) => session.defaultSession.fetch("https://example.com").then(() => "reached", () => "blocked")), "blocked");
  const before = page.url();
  await app.evaluate(({ shell }) => { globalThis.opened = []; shell.openExternal = async (url) => { globalThis.opened.push(url); }; });
  await page.evaluate(() => { window.open("https://example.com/a"); location.href = "https://example.com/b"; });
  await until("the links to go to the browser", () => app.evaluate(() => globalThis.opened.length === 2));
  assert.equal(page.url(), before);
});

test("stays signed in, and contacts no other host", { skip }, async () => {
  await app.close();
  const hosts = new Set([...readFileSync(netlog, "utf8").matchAll(/"url":"(?:https?|wss?):\/\/([^"/]+)/g)].map((match) => match[1]));
  for (const known of [new URL(SERVER).host, "localhost:1", "example.com", "tiles.immich.cloud", "static.immich.cloud"]) hosts.delete(known);
  assert.deepEqual([...hosts], []);
  await start("one");
  await page.waitForURL(/\/photos/);
});

test("uses the server's own pages when its version differs", { skip }, async () => {
  await app.close();
  const target = new URL(SERVER);
  let pages = 0;
  const other = createServer((from, to) => {
    if (from.url === "/api/server/version") return to.setHeader("content-type", "application/json").end('{"major":5,"minor":0,"patch":0}');
    if (from.url.startsWith("/_app/")) pages++;
    from.pipe(httpRequest({ host: target.hostname, port: target.port, path: from.url, method: from.method, headers: from.headers }, (answer) => { to.writeHead(answer.statusCode, answer.headers); answer.pipe(to); }).on("error", () => to.destroy()));
  });
  await new Promise((done) => other.listen(0, "127.0.0.1", done));
  try {
    await start("two");
    await connect(`127.0.0.1:${other.address().port}`);
    await page.waitForSelector("input[type=password]");
    assert.ok(pages > 0);
    await until("our color", () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--immich-dark-primary").trim() !== ""));
  } finally { other.closeAllConnections(); other.close(); }
});

test("says so when the server is gone, and can change server", { skip }, async () => {
  await app.close();
  await start("two"); // its server has just stopped
  await page.waitForSelector("#message:not(:empty)");
  assert.match(await page.textContent("#message"), /No Immich server/);
  await connect(SERVER);
  await page.waitForSelector("input[type=password]");
  const next = app.waitForEvent("window");
  await app.evaluate(({ Menu }) => Menu.getApplicationMenu().items[0].submenu.items[0].click());
  page = await next;
  await page.waitForSelector("#address");
});
