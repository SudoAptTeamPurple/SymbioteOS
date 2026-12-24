import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, protocol, session, shell } from "electron";
import { existsSync, renameSync } from "node:fs";
import { readFile, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { extname, join } from "node:path";
import { createYouTube, readAddress } from "./youtube.js";
import { createStore, readChannels, writeChannels } from "./store.js";

const root = app.getAppPath();
const web = join(root, "web");
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const PAGES = new Set(["index.html", "app.css", "controls.css", "app.js", "icons/mark.svg", "fonts/syne.woff2", "fonts/inter.woff2", "fonts/jetbrains-mono.woff2"]);
const PAGE = "symstylet://app";
const home = homedir();
/** This app's folder. Until 1.1.0 it was called Symbiote Tube, so a folder with that name moves over, once. */
const base = (name, rest) => {
  const parent = process.env[name]?.startsWith("/") ? process.env[name] : join(home, rest);
  const [now, before] = ["symbiote-stylet", "symbiote-tube"].map((n) => join(parent, n));
  if (!existsSync(now) && existsSync(before)) renameSync(before, now);
  return now;
};

app.setName("symbiote-stylet");
app.setDesktopName?.("symbiote-stylet.desktop");
app.setPath("userData", base("XDG_CONFIG_HOME", ".config"));
for (const off of ["disable-component-update", "disable-background-networking"]) app.commandLine.appendSwitch(off);
protocol.registerSchemesAsPrivileged([{ scheme: "symstylet", privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

let window = null;
let tube = null;
let store = null;
let official = false; // YouTube's own player is on the page, because the person chose it
const send = (message) => window?.webContents.send("tube:event", message);

// ---- What may go over the network ----
const under = (host, names) => names.some((n) => host === n || host.endsWith(`.${n}`));
const HOSTS = ["youtube.com", "ytimg.com", "ggpht.com", "googleusercontent.com", "googlevideo.com"];
const OFFICIAL = ["www.google.com", "www.gstatic.com", "jnn-pa.googleapis.com"];
function mayLoad(address, withOfficial) {
  let url;
  try { url = new URL(address); } catch { return false; }
  if (["symstylet:", "data:", "blob:"].includes(url.protocol)) return true;
  return url.protocol === "https:" && (under(url.hostname, HOSTS) || (withOfficial && OFFICIAL.includes(url.hostname)));
}

/** Without this, each session asks Google for a spelling dictionary, and no request filter sees it. */
function noDictionary(ses) {
  ses.setSpellCheckerLanguages([]);
  ses.setSpellCheckerEnabled(false);
}
function guard(ses) {
  noDictionary(ses);
  ses.setUserAgent(ses.getUserAgent().replace(/ (symbiote-stylet|Electron)\/\S+/g, ""));
  ses.setPermissionRequestHandler((_contents, permission, allow) => allow(permission === "fullscreen"));
  ses.setPermissionCheckHandler((_contents, permission) => permission === "fullscreen");
  ses.on("will-download", (event) => event.preventDefault());
  ses.webRequest.onBeforeRequest((details, answer) => answer({ cancel: !mayLoad(details.url, official) }));
  // The page and the app's own calls look like YouTube's site and carry no cookies. YouTube's own player is left alone.
  const inOfficial = (details) => { try { return details.frame?.origin === "https://www.youtube.com"; } catch { return false; } };
  ses.webRequest.onBeforeSendHeaders({ urls: ["https://*/*"] }, (details, answer) => {
    const h = details.requestHeaders;
    if (details.resourceType === "subFrame") h.Referer = "https://os.symbiote.stylet/"; // YouTube wants apps to name themselves here
    else if (!inOfficial(details)) {
      for (const k of Object.keys(h)) if (["cookie", "x-client-data"].includes(k.toLowerCase())) delete h[k];
      if (/^https:\/\/www\.youtube\.com\/(watch\?|$)/.test(details.url)) { // opened like a page; the fixed cookie only says "no" to the consent question
        for (const k of Object.keys(h)) if (["referer", "origin"].includes(k.toLowerCase())) delete h[k];
        Object.assign(h, { Cookie: "SOCS=CAI", "Sec-Fetch-Dest": "document", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Site": "none", "Sec-Fetch-User": "?1" });
      } else {
        h.Referer = "https://www.youtube.com/";
        h.Origin = "https://www.youtube.com";
      }
    }
    answer({ requestHeaders: h });
  });
  ses.webRequest.onHeadersReceived({ urls: ["https://*/*"] }, (details, answer) => {
    if (details.resourceType === "subFrame" || inOfficial(details)) return answer({});
    const h = Object.fromEntries(Object.entries(details.responseHeaders || {}).filter(([k]) => !["set-cookie", "access-control-allow-origin", "cross-origin-resource-policy"].includes(k.toLowerCase())));
    answer({ responseHeaders: { ...h, "Access-Control-Allow-Origin": [PAGE] } });
  });
}

// ---- YouTube's player script ----
let cage = null;
/** Runs a piece of YouTube's script in a hidden page that has no network, no files and no way to reach the app. */
async function run(script) {
  if (!cage || cage.isDestroyed()) {
    const ses = session.fromPartition("script");
    noDictionary(ses);
    ses.webRequest.onBeforeRequest((_details, answer) => answer({ cancel: true }));
    ses.setPermissionRequestHandler((_contents, _permission, allow) => allow(false));
    cage = new BrowserWindow({ show: false, webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, webgl: false, spellcheck: false } });
    cage.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    await cage.loadURL("about:blank");
  }
  const here = cage;
  let timer;
  const slow = new Promise((_, no) => { timer = setTimeout(() => { if (!here.isDestroyed()) here.destroy(); no(new Error("YouTube's script took too long.")); }, 15000); });
  try { return JSON.parse(await Promise.race([here.webContents.executeJavaScript(`JSON.stringify((() => {${script}\n})() ?? null)`), slow])); } finally { clearTimeout(timer); }
}

// ---- YouTube's "not a bot" check ----
const PROOF = [/^https:\/\/www\.google\.com\/js\//, /^https:\/\/www\.youtube\.com\/youtubei\/v1\/att\/get\?/, /^https:\/\/www\.youtube\.com\/api\/jnn\/v1\/GenerateIT$/];
let proofs = Promise.resolve();
let proofPage = null;
/** YouTube's site makes a browser run a script before it sends video. It runs here in a hidden page that is thrown away after each video. */
function prove(ask) {
  const mine = proofs.then(async () => {
    const ses = session.fromPartition("proof", { cache: false });
    if (!proofPage) {
      noDictionary(ses);
      ses.setUserAgent(session.fromPartition("tube").getUserAgent());
      ses.setPermissionRequestHandler((_contents, _permission, allow) => allow(false));
      ses.setPermissionCheckHandler(() => false);
      ses.on("will-download", (event) => event.preventDefault());
      ses.webRequest.onBeforeRequest((details, answer) => answer({ cancel: !(details.url.startsWith("data:") || PROOF.some((p) => p.test(details.url))) }));
      ses.webRequest.onBeforeSendHeaders({ urls: ["https://*/*"] }, (details, answer) => {
        const h = details.requestHeaders;
        for (const k of Object.keys(h)) if (["cookie", "x-client-data"].includes(k.toLowerCase())) delete h[k];
        h.Referer = "https://www.youtube.com/";
        if (details.url.startsWith("https://www.youtube.com/")) Object.assign(h, { Origin: "https://www.youtube.com", "Sec-Fetch-Site": "same-origin" });
        answer({ requestHeaders: h });
      });
      ses.webRequest.onHeadersReceived({ urls: ["https://*/*"] }, (details, answer) => {
        const h = Object.fromEntries(Object.entries(details.responseHeaders || {}).filter(([k]) => !["set-cookie", "access-control-allow-origin", "access-control-allow-headers", "cross-origin-resource-policy"].includes(k.toLowerCase())));
        answer({ responseHeaders: { ...h, "Access-Control-Allow-Origin": ["*"], "Access-Control-Allow-Headers": ["*"] }, ...(details.method === "OPTIONS" && { statusLine: "HTTP/1.1 200 OK" }) });
      });
      proofPage = await readFile(join(root, "dist", "proof.js"), "utf8");
    }
    const page = new BrowserWindow({ show: false, width: 1920, height: 1080, webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false } });
    let timer;
    const slow = new Promise((_, no) => { timer = setTimeout(() => no(new Error("YouTube's check took too long.")), 20000); });
    try {
      page.webContents.setAudioMuted(true);
      page.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      page.webContents.on("will-navigate", (event) => event.preventDefault());
      await page.loadURL("data:text/html,<!DOCTYPE html><html lang=en><title></title><body></body></html>", { baseURLForDataURL: "https://www.youtube.com/" });
      const token = await Promise.race([page.webContents.executeJavaScript(`${proofPage}\nprove(${JSON.stringify(ask)})`), slow]);
      if (typeof token !== "string" || !/^[\w\-=]{20,2000}$/.test(token)) throw new Error("YouTube's check gave no proof.");
      return token;
    } finally {
      clearTimeout(timer);
      if (!page.isDestroyed()) page.destroy();
      ses.clearStorageData().catch(() => {});
    }
  });
  proofs = mine.catch(() => {});
  return mine;
}

// ---- The "New" page ----
const FRESH = 15 * 60e3;
const feeds = new Map(); // channel -> { at, items }
async function newest(force) {
  const channels = store.channels();
  const now = Date.now();
  const todo = channels.filter((c) => force || now - (feeds.get(c.id)?.at || 0) > FRESH);
  let failed = 0;
  let done = 0;
  const work = async () => {
    for (let c = todo.shift(); c; c = todo.shift()) {
      try { feeds.set(c.id, { at: Date.now(), items: await tube.newest(c.id) }); } catch { failed++; }
      send({ kind: "feed", done: ++done, of: channels.length });
    }
  };
  await Promise.all(Array.from({ length: 6 }, work));
  const items = channels.flatMap((c) => feeds.get(c.id)?.items || []).filter((i) => store.state().settings.shorts || !i.short);
  return { items: items.sort((a, b) => b.at - a.at).slice(0, 300), failed };
}

// ---- What the page may ask for ----
const webLink = (address) => { const url = new URL(address); if (!["https:", "http:"].includes(url.protocol)) throw new Error("That link can't be opened."); return url.href; };
const VIDEO = /^[\w-]{11}$/;
const videoUrl = (id, at) => { if (!VIDEO.test(id)) throw new Error("That is not a video."); return `https://www.youtube.com/watch?v=${id}${at > 0 ? `&t=${Math.floor(at)}s` : ""}`; };
const calls = {
  info: () => ({ version: app.getVersion(), start: asked(process.argv) }),
  state: () => store.state(),
  address: (words) => readAddress(words),
  search: (words, filters) => tube.search(words, filters),
  suggest: (words) => tube.suggest(words),
  more: (token) => tube.more(token),
  video: async (id) => ({ ...(await tube.video(id)), spot: store.spot(id) }),
  reload: (id, context, proven) => tube.reload(id, context, proven),
  comments: (id, sort) => tube.comments(id, sort),
  channel: (id, tab) => tube.channel(id, tab),
  playlist: (id) => tube.playlist(id),
  find: (handle) => tube.find(handle),
  newest: (force) => newest(force === true),
  history: () => store.history(),
  watched: (v, spot, of) => store.watched(v, spot, of),
  forget: (id) => store.forget(id),
  follow: (channel, on) => store.follow(channel, on === true),
  list: (id) => store.list(id),
  makeList: (name) => store.makeList(name),
  dropList: (id) => store.dropList(id),
  keep: (id, video, on) => store.keep(id, video, on === true),
  set: (key, value) => store.set(key, value),
  official: (on) => { official = on === true; if (!official) window.webContents.session.clearStorageData(); },
  copyLink: (id, at) => clipboard.writeText(videoUrl(id, at)),
  openVideo: (id, at) => shell.openExternal(videoUrl(id, at)),
  openLink: (address) => shell.openExternal(webLink(address)),
  importChannels: async () => {
    const { filePaths: [path] } = await dialog.showOpenDialog(window, { title: "Bring in subscriptions", filters: [{ name: "Subscriptions", extensions: ["csv", "json", "opml", "xml", "db"] }], properties: ["openFile"] });
    if (!path) return null;
    if ((await stat(path)).size > 20e6) throw new Error("That file is too large to be a list of subscriptions.");
    const found = readChannels(await readFile(path, "utf8"));
    if (!found.length) throw new Error("No YouTube channels were found in that file.");
    return { found: found.length, added: store.followAll(found) };
  },
  exportChannels: async () => {
    const { filePath } = await dialog.showSaveDialog(window, { title: "Save subscriptions", defaultPath: join(home, "symbiote-stylet-subscriptions.json") });
    if (!filePath) return null;
    await writeFile(filePath, writeChannels(store.channels()));
    return store.channels().length;
  },
};
for (const [name, action] of Object.entries(calls)) {
  ipcMain.handle(`tube:${name}`, async (event, ...args) => {
    try {
      if (!window || event.senderFrame !== window.webContents.mainFrame) throw new Error("Not available here.");
      return { value: await action(...args) };
    } catch (error) {
      const offline = /ERR_(INTERNET|NAME_NOT|NETWORK|CONNECTION|ADDRESS|PROXY|TIMED)|fetch failed/i.test(`${error.message} ${error.cause?.message || ""} ${error.info?.message || ""}`);
      return { error: offline ? "YouTube can't be reached. Check the internet connection." : error.message || String(error) };
    }
  });
}

/** A YouTube address given on the command line. */
function asked(args) {
  for (const a of args.slice(1)) { const at = a.startsWith("-") ? null : readAddress(a); if (at) return at; }
  return null;
}

async function serve(request) {
  const url = new URL(request.url);
  const path = url.pathname.slice(1);
  if (url.host !== "app" || !PAGES.has(path)) return new Response("", { status: 404 });
  return new Response(await readFile(join(web, path)), { headers: { "content-type": TYPES[extname(path)] } });
}

function createWindow(ses) {
  window = new BrowserWindow({
    width: 1280, height: 840, minWidth: 420, minHeight: 480, title: "Symbiote Stylet", backgroundColor: "#130A22", autoHideMenuBar: true, show: false,
    webPreferences: { preload: join(root, "dist", "preload.cjs"), session: ses, contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  window.once("ready-to-show", () => window.show());
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.webContents.on("will-frame-navigate", (event) => { if (!event.isMainFrame && !event.url.startsWith("https://www.youtube.com/embed/")) event.preventDefault(); });
  window.on("app-command", (_event, command) => { if (command === "browser-backward") send({ kind: "back" }); });
  window.on("closed", () => { window = null; app.quit(); }); // the hidden script page must not keep the app alive
  window.loadURL(`${PAGE}/index.html`);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", (_event, args) => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
    const at = asked(args);
    if (at) send({ kind: "go", at });
  });
  app.whenReady().then(() => {
    // Not "persist:", so cookies and caches live in memory and are gone when the app closes.
    const ses = session.fromPartition("tube");
    guard(ses);
    guard(session.defaultSession);
    ses.protocol.handle("symstylet", serve);
    store = createStore(base("XDG_DATA_HOME", ".local/share"));
    tube = createYouTube({ fetch: (input, init) => ses.fetch(input instanceof URL ? input.href : input, { ...init, credentials: "omit" }), run, prove, country: app.getLocaleCountryCode() || "US" });
    Menu.setApplicationMenu(null);
    createWindow(ses);
  });
  app.on("window-all-closed", () => app.quit());
}
