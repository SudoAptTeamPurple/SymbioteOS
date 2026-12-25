import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, protocol, session, shell } from "electron";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, extname, isAbsolute, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { TYPES, VAULTS, createFiles } from "./files.js";

const NAME = "symbiote-office";
const web = join(dirname(fileURLToPath(import.meta.url)), "web"), home = homedir();
const place = (variable, other) => join(process.env[variable]?.startsWith("/") ? process.env[variable] : join(home, other), NAME);
app.setName(NAME);
app.setDesktopName?.(`${NAME}.desktop`);
app.setPath("userData", place("XDG_CONFIG_HOME", ".config"));
// This app needs no internet. No host name resolves in here, so nothing in a file can call home.
for (const off of ["disable-component-update", "disable-background-networking", "no-proxy-server"]) app.commandLine.appendSwitch(off);
app.commandLine.appendSwitch("host-resolver-rules", "MAP * ~NOTFOUND");
protocol.registerSchemesAsPrivileged([{ scheme: "office", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".wasm": "application/wasm", ".gif": "image/gif", ".txt": "text/plain" };

let files;
const windows = new Map(); // web contents id -> {win, launch, dirty, path, drafts, leaving}
const of = (event) => { const w = windows.get(event.sender.id); if (!w || event.senderFrame !== event.sender.mainFrame) throw new Error("Not available here."); return w; };
const handle = (name, action) => ipcMain.handle(`office:${name}`, async (event, ...args) => { try { return { value: await action(of(event), ...args) }; } catch (e) { return { error: e.message || String(e) }; } });
const bytesOf = (b) => { if (!(b instanceof Uint8Array)) throw new Error("Nothing to save."); return b; };
const inches = (mm) => Math.max(0, Math.min(2000, Number(mm) || 0)) / 25.4;
const filters = (ext) => [{ name: { ".docx": "Document", ".xlsx": "Spreadsheet", ".xlsm": "Spreadsheet", ".csv": "Comma separated values", ".tsv": "Tab separated values", ".md": "Markdown", ".pdf": "PDF", ".html": "Web page" }[ext] ?? "Text", extensions: [ext.slice(1)] }];
const startIn = (w) => (w.path ? dirname(w.path) : files.folderOf(w.vault) ?? (existsSync(join(home, "Documents")) ? join(home, "Documents") : home));

function calls() {
  handle("info", () => ({ phone: false, version: app.getVersion(), vaults: files.vaults() }));
  handle("launch", (w) => { const l = w.launch; w.launch = null; return l; });
  handle("folder", async (w, vault) => {
    if (!VAULTS[vault]) throw new Error("Unknown vault.");
    const { canceled, filePaths } = await dialog.showOpenDialog(w.win, { title: `Choose the ${VAULTS[vault]} folder`, defaultPath: files.folderOf(vault) ?? home, properties: ["openDirectory", "createDirectory"] });
    return !canceled && files.setFolder(vault, filePaths[0]);
  });
  handle("list", (w, vault) => { w.vault = vault; w.path = null; return files.list(vault); });
  handle("recent", (w) => { w.path = null; return files.recent(); });
  handle("star", (_, id, on) => files.star(id, on));
  handle("open", async (w) => {
    const { canceled, filePaths } = await dialog.showOpenDialog(w.win, { title: "Open a file", defaultPath: startIn(w), filters: [{ name: "Documents, spreadsheets, PDF and text", extensions: TYPES.map((t) => t.slice(1)) }], properties: ["openFile"] });
    return canceled ? null : files.grant(filePaths[0]);
  });
  handle("read", async (w, id) => { const { path, ...got } = await files.read(id); w.path = path; app.addRecentDocument(path); return got; });
  handle("write", async (w, id, bytes, stamp) => { const got = await files.write(id, bytesOf(bytes), stamp); if (got.stamp) w.path = id; return got; });
  handle("create", async (w, vault, name, bytes) => { const got = await files.create(vault, name, bytesOf(bytes)); w.path = got.id; return got; });
  handle("saveAs", async (w, name) => {
    const ext = extname(String(name)).toLowerCase();
    if (!files.known(ext ? `x${ext}` : "")) throw new Error("This app can’t save that kind of file.");
    const { canceled, filePath } = await dialog.showSaveDialog(w.win, { title: "Save", defaultPath: join(startIn(w), basename(name)), filters: filters(ext), properties: ["showOverwriteConfirmation", "createDirectory"] });
    if (canceled) return null;
    if (extname(filePath).toLowerCase() === ext) return files.target(filePath);
    if (existsSync(filePath + ext) && (await dialog.showMessageBox(w.win, { type: "question", message: `Replace ${basename(filePath + ext)}?`, detail: "A file with this name is already there.", buttons: ["Cancel", "Replace"], defaultId: 0, cancelId: 0 })).response !== 1) return null;
    return files.target(filePath + ext);
  });
  handle("cancelSave", (_, id) => files.untarget(id));
  handle("drafts", (w) => files.drafts(new Set([...windows.values()].filter((o) => o !== w).flatMap((o) => [...o.drafts]))));
  handle("draft", (w, key, meta, bytes) => { w.drafts.add(key); return files.draft(key, meta, bytesOf(bytes)); });
  handle("readDraft", (w, key) => { w.drafts.add(key); return files.readDraft(key); });
  handle("dropDraft", (w, key) => { w.drafts.delete(key); return files.dropDraft(key); });
  handle("dirty", (w, on) => { w.dirty = on === true; });
  handle("pdf", async (w, stem, page) => {
    const { canceled, filePath } = await dialog.showSaveDialog(w.win, { title: "Save as PDF", defaultPath: join(startIn(w), `${basename(String(stem))}.pdf`), filters: filters(".pdf"), properties: ["showOverwriteConfirmation", "createDirectory"] });
    if (canceled) return null;
    const to = /\.pdf$/i.test(filePath) ? filePath : `${filePath}.pdf`;
    const pdf = await w.win.webContents.printToPDF({ printBackground: true, landscape: page.landscape === true, pageSize: { width: inches(page.w), height: inches(page.h) }, margins: { top: inches(page.top), right: inches(page.right), bottom: inches(page.bottom), left: inches(page.left) } });
    await writeFile(to, pdf);
    return basename(to);
  });
  handle("print", (w, _stem, page) => new Promise((ok, no) => {
    const px = (mm) => Math.round(inches(mm) * 96);
    w.win.webContents.print({ printBackground: true, landscape: page.landscape === true, pageSize: { width: Math.round(inches(page.w) * 25400), height: Math.round(inches(page.h) * 25400) }, margins: { marginType: "custom", top: px(page.top), right: px(page.right), bottom: px(page.bottom), left: px(page.left) } }, (done, why) => (done || /cancel/i.test(why) ? ok(done) : no(new Error("Printing did not work. Check that a printer is set up, or save as PDF."))));
  }));
  handle("reveal", async (_, id) => shell.showItemInFolder(await files.allowed(id)));
  handle("link", (_, url) => { if (!/^(https?|mailto):/i.test(url)) throw new Error("That link can’t be opened."); return shell.openExternal(url); });
  handle("clip", (_, text) => clipboard.writeText(String(text)));
  handle("paste", () => clipboard.readText());
  handle("exit", (w) => { w.leaving = true; w.win.close(); });
  handle("stay", (w) => { w.asked = false; });
}

function createWindow(launch) {
  const win = new BrowserWindow({
    width: 1200, height: 860, minWidth: 380, minHeight: 480, title: "Symbiote Folium", backgroundColor: "#070709", autoHideMenuBar: true, show: false,
    webPreferences: { preload: join(dirname(web), "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  const w = { win, launch, dirty: false, path: null, vault: null, drafts: new Set(), leaving: false, asked: false }, { id } = win.webContents;
  windows.set(id, w);
  win.once("ready-to-show", () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  win.webContents.on("before-input-event", (event, key) => {
    if (key.type !== "keyDown" || !key.control || key.alt) return;
    const now = win.webContents.getZoomLevel(), to = { "+": now + 0.5, "=": now + 0.5, "-": now - 0.5, 0: 0 }[key.key];
    if (to !== undefined && !(key.shift && key.key === "-")) { win.webContents.setZoomLevel(Math.max(-3, Math.min(5, to))); event.preventDefault(); }
    if (key.key.toLowerCase() === "n" && !key.shift) { createWindow({ create: extname(w.path ?? "").startsWith(".xls") ? "spreadsheet" : "document" }); event.preventDefault(); }
    if (key.key.toLowerCase() === "w" || key.key.toLowerCase() === "q") { win.close(); event.preventDefault(); }
  });
  win.on("close", (event) => {
    if (!w.dirty || w.leaving) return;
    event.preventDefault();
    if (w.asked) { // it was asked before and nothing came back
      if (dialog.showMessageBoxSync(win, { type: "warning", message: "Close without saving?", detail: "The last changes are kept and offered the next time you start Symbiote Folium.", buttons: ["Go back", "Close"], defaultId: 0, cancelId: 0 }) === 1) { w.leaving = true; setImmediate(() => win.destroy()); } else w.asked = false;
      return;
    }
    w.asked = true;
    win.focus();
    win.webContents.send("office:event", { kind: "close" });
  });
  win.on("closed", () => windows.delete(id));
  win.webContents.on("render-process-gone", (_, { reason }) => { if (reason !== "clean-exit" && !win.isDestroyed()) { w.leaving = true; dialog.showMessageBox({ message: "Symbiote Folium had to close this window.", detail: "The last changes are kept and offered the next time you start it." }); win.destroy(); } });
  win.loadURL("office://app/index.html");
}
/** What the command line asks for: a file, a new file, or the library. */
async function start(argv, cwd) {
  const args = argv.filter((a) => !a.startsWith("-") || a.startsWith("--new-"));
  const make = args.find((a) => /^--new-(document|spreadsheet)$/.test(a));
  if (make) return createWindow({ create: make.slice(6) });
  const paths = args.filter((a) => !a.startsWith("--")).map((a) => (a.startsWith("file://") ? fileURLToPath(a) : isAbsolute(a) ? a : resolve(cwd, a)));
  if (!paths.length) { const free = [...windows.values()].find((w) => !w.path && !w.dirty); if (free) { if (free.win.isMinimized()) free.win.restore(); free.win.focus(); } else createWindow(null); return undefined; }
  for (const path of paths.slice(0, 20)) {
    try {
      const id = await files.grant(path), open = [...windows.values()].find((w) => w.path === id);
      if (open) { if (open.win.isMinimized()) open.win.restore(); open.win.focus(); } else createWindow({ id });
    } catch (e) { if (!windows.size) createWindow(null); dialog.showMessageBox({ type: "warning", message: "This file can’t be opened", detail: e.message }); }
  }
  return undefined;
}

const own = (argv) => argv.slice(app.isPackaged ? 1 : argv.findIndex((a) => resolve(a) === app.getAppPath()) + 1);
if (!app.requestSingleInstanceLock({ args: own(process.argv) })) app.quit();
else {
  let ready;
  const set = new Promise((ok) => { ready = ok; });
  app.on("second-instance", (_, __, cwd, more) => set.then(() => start(more?.args ?? [], cwd)));
  app.whenReady().then(async () => {
    files = await createFiles(place("XDG_DATA_HOME", ".local/share"));
    protocol.handle("office", async (request) => {
      const path = normalize(join(web, decodeURIComponent(new URL(request.url).pathname)));
      const type = MIME[extname(path)] ?? "application/octet-stream";
      if (!path.startsWith(web + sep)) return new Response("", { status: 404 });
      return readFile(path).then((b) => new Response(b, { headers: { "content-type": type } }), () => new Response("", { status: 404 }));
    });
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, allow) => allow(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    session.defaultSession.setSpellCheckerEnabled(false);
    session.defaultSession.on("will-download", (event) => event.preventDefault());
    Menu.setApplicationMenu(null);
    calls();
    await start(own(process.argv), process.cwd());
    ready();
  });
  app.on("window-all-closed", () => app.quit());
}
