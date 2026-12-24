import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, protocol, session, shell } from "electron";
import { spawn } from "node:child_process";
import { existsSync, readFileSync, statSync, watch } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createEngine, VAULTS } from "./engine.js";
import { desktopPlace, drives, homeFolders, space } from "./place.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const web = join(root, "web");
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const PAGES = new Set(["index.html", "app.css", "app.js", "icons.js", "shell.js", "icons/mark.svg", "fonts/syne.woff2", "fonts/inter.woff2", "fonts/jetbrains-mono.woff2"]);
const PICTURES = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".gif": "image/gif", ".webp": "image/webp", ".avif": "image/avif", ".bmp": "image/bmp", ".svg": "image/svg+xml" };
const SORTER = "/opt/symbiote-sorter/symbiote-sorter";
const home = homedir();
const read = (name) => JSON.parse(readFileSync(join(web, name), "utf8"));
const place = desktopPlace(read("kinds.json"), read("folders.json"));
const engine = createEngine(place);

app.setName("symbiote-files");
app.setDesktopName?.("symbiote-files.desktop");
app.setPath("userData", join(process.env.XDG_CONFIG_HOME?.startsWith("/") ? process.env.XDG_CONFIG_HOME : join(home, ".config"), "symbiote-files"));
// This app needs no internet. Chromium would still fetch a spelling dictionary, so no host name resolves in here.
for (const off of ["disable-component-update", "disable-background-networking", "no-proxy-server"]) app.commandLine.appendSwitch(off);
app.commandLine.appendSwitch("host-resolver-rules", "MAP * ~NOTFOUND");
protocol.registerSchemesAsPrivileged([{ scheme: "symfiles", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);

let window = null;
let watcher = null;
const send = (message) => window?.webContents.send("files:event", message);
const progress = (p) => send({ kind: "progress", ...p });

/** The first start takes over the vault folders that were chosen in Symbiote Sorter. */
function adoptVaults() {
  if (existsSync(join(place.folder, "state.json"))) return;
  try {
    const { vaults } = JSON.parse(readFileSync(join(dirname(place.folder), "symbiote-sorter", "rules.json"), "utf8"));
    for (const v of VAULTS) if (vaults?.[v]) try { engine.setVault(v, vaults[v]); } catch { /* that folder is gone */ }
  } catch { /* the Sorter is not used here */ }
}

/** Tells the page when something else changes the open folder. */
function follow(path) {
  watcher?.close();
  watcher = null;
  let timer = null;
  try {
    watcher = watch(path, () => { clearTimeout(timer); timer = setTimeout(() => send({ kind: "changed", path }), 250); });
    watcher.on("error", () => {});
  } catch { /* some drives cannot be watched */ }
}

/** A folder given on the command line or by another app. */
function asked(args, cwd) {
  for (const a of args.slice(1)) {
    if (a.startsWith("-") || a === app.getAppPath()) continue;
    let path;
    try { path = a.startsWith("file://") ? fileURLToPath(a) : a.startsWith("/") ? a : join(cwd, a); } catch { continue; }
    try { return statSync(path).isDirectory() ? path : dirname(path); } catch { /* not there */ }
  }
  return "";
}

const calls = {
  info: () => ({ phone: false, home, version: app.getVersion(), openVaults: VAULTS, kinds: place.kinds, sorter: existsSync(SORTER), access: true, start: asked(process.argv, process.cwd()), binDays: 0 }),
  places: () => ({ folders: [{ key: "home", name: "Home", path: home }, ...homeFolders(home)], drives: [{ name: "Computer", path: "/", ...space("/") }, ...drives().map((d) => ({ ...d, ...space(d.path) }))] }),
  state: () => engine.state(),
  view: (view) => engine.setView(view),
  star: (path, on) => engine.star(path, on === true),
  vault: (vault, path) => engine.setVault(vault, path),
  list: async (path) => { const l = await engine.list(path); follow(l.path); return l; },
  search: (path, words, hidden) => engine.search(path, String(words).slice(0, 200), hidden === true),
  stopSearch: () => engine.stopSearch(),
  details: (paths) => engine.details(paths),
  text: (path) => engine.text(path),
  make: (dir, name, folder) => engine.make(dir, name, folder === true),
  rename: (path, name) => engine.rename(path, name),
  check: (action, paths, dest) => engine.checkTransfer(action, paths, dest),
  transfer: (action, paths, dest, options) => engine.transfer(action, paths, dest, options, progress),
  tidyList: (dir, by) => engine.previewTidy(dir, by),
  tidy: (id) => engine.tidy(id, progress),
  bin: (paths) => engine.bin(paths, progress),
  binList: () => engine.binList(),
  restore: (ids) => engine.restore(ids, progress),
  erase: (ids) => engine.erase(ids, progress),
  history: () => engine.history(),
  record: (id) => engine.record(id),
  undo: (id, only) => engine.undo(id, only, progress),
  stop: () => engine.stop(),
  open: async (path) => {
    if ((await stat(engine.allowed(path))).isDirectory()) throw new Error("That is a folder.");
    const wrong = await shell.openPath(path);
    if (wrong) throw new Error("No app could open this file.");
  },
  copyPath: (paths) => clipboard.writeText(paths.map((p) => engine.allowed(p)).join("\n")),
  sorter: () => { if (!existsSync(SORTER)) throw new Error("Symbiote Sorter is not installed."); spawn(SORTER, [], { detached: true, stdio: "ignore" }).unref(); },
  exit: () => window.close(),
};

for (const [name, action] of Object.entries(calls)) {
  ipcMain.handle(`files:${name}`, async (event, ...args) => {
    try {
      if (!window || event.senderFrame !== window.webContents.mainFrame) throw new Error("Not available here.");
      return { value: await action(...args) };
    } catch (error) { return { error: error.message || String(error) }; }
  });
}

/** The page itself, and pictures for thumbnails. Nothing else on the computer is served. */
async function serve(request) {
  const url = new URL(request.url);
  const none = new Response("", { status: 404 });
  try {
    if (url.host === "app") {
      const path = url.pathname.slice(1);
      return PAGES.has(path) ? new Response(await readFile(join(web, path)), { headers: { "content-type": TYPES[extname(path)] } }) : none;
    }
    const path = decodeURIComponent(url.pathname);
    const type = PICTURES[extname(path).toLowerCase()];
    if (url.host !== "picture" || !type) return none;
    const st = await stat(path);
    if (!st.isFile() || st.size > 80e6) return none;
    return new Response(await readFile(path), { headers: { "content-type": type, "x-content-type-options": "nosniff", "access-control-allow-origin": "symfiles://app", "cache-control": "no-store" } });
  } catch { return none; }
}

function createWindow() {
  window = new BrowserWindow({
    width: 1180, height: 800, minWidth: 380, minHeight: 480, title: "Symbiote Files", backgroundColor: "#070709", autoHideMenuBar: true, show: false,
    webPreferences: { preload: join(root, "src", "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  window.once("ready-to-show", () => window.show());
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.on("close", (event) => {
    if (engine.isBusy()) { event.preventDefault(); engine.stop(); dialog.showMessageBox(window, { message: "Stopping the job.", detail: "Close the window again in a moment. What was done is in History." }); }
  });
  window.on("closed", () => { window = null; watcher?.close(); });
  window.loadURL("symfiles://app/index.html");
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", (_event, args, cwd) => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
    const path = asked(args, cwd);
    if (path) send({ kind: "go", path });
  });
  app.whenReady().then(() => {
    protocol.handle("symfiles", serve);
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, allow) => allow(false));
    session.defaultSession.setSpellCheckerEnabled(false);
    Menu.setApplicationMenu(null);
    adoptVaults();
    createWindow();
  });
  app.on("window-all-closed", () => app.quit());
}
