import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, session, shell } from "electron";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { APPS, parseArgs } from "./apps.js";
import { createFiles } from "./files.js";
import { createPrograms } from "./programs.js";
import { checkPath, checkProgram, checkShow, real } from "./rules.js";
import { createServer } from "./serve.js";
import { createStore } from "./store.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const start = parseArgs(process.argv);
const current = APPS[start.name];
const config = process.env.XDG_CONFIG_HOME?.startsWith("/") ? process.env.XDG_CONFIG_HOME : join(homedir(), ".config");
const sharedFile = join(config, "symbiote-apps", "shared.json");

app.setName(current.id);
app.setDesktopName?.(`${start.name === "calendar" ? "symbiote-calendar" : current.id}.desktop`);
app.setPath("userData", join(config, "symbiote-apps", current.id));
protocol.registerSchemesAsPrivileged([{ scheme: "sos", privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

let window = null;
let programs = null;
const context = { home: homedir(), tmp: tmpdir(), vault: "", mailHelper: join(root.replace(/app\.asar$/, "app.asar.unpacked"), "web", "mail", "bridge_helper.py") }; // python3 reads it, so it is a plain file

// ---------- the vault folder, shared by Notes and Code ----------
const looksLikeVault = (p) => existsSync(join(p, "1.Home", "Home.md"));
const guesses = () => ["SymbioteOS", "SymioteOSSystem", "Documents/SymbioteOS-main", ""].map((p) => join(context.home, p));
function readVault() {
  try {
    const { vault } = JSON.parse(readFileSync(sharedFile, "utf8"));
    if (typeof vault === "string" && vault.startsWith("/") && existsSync(vault)) return vault;
  } catch { /* not chosen yet */ }
  return "";
}
async function useVault(path) {
  const target = real(path);
  if (target === "/" || !target.startsWith("/")) throw new Error("Choose a folder of notes, not the whole computer.");
  await mkdir(dirname(sharedFile), { recursive: true, mode: 0o700 });
  await writeFile(`${sharedFile}.tmp`, JSON.stringify({ vault: target }), { mode: 0o600 });
  await rename(`${sharedFile}.tmp`, sharedFile);
  context.vault = target;
  return target;
}

// ---------- calls from the page ----------
function handle(name, action) {
  ipcMain.handle(`sos:${name}`, async (event, ...args) => {
    try {
      if (!window || event.sender !== window.webContents || event.senderFrame !== event.sender.mainFrame) throw new Error("Not available here.");
      return { ok: true, value: await action(...args) };
    } catch (error) {
      return { ok: false, error: error.message, code: error.code };
    }
  });
}

function registerCalls() {
  const files = createFiles((path) => checkPath(current.policy, path, context));
  const store = createStore(join(app.getPath("userData"), "items.json"));
  programs = createPrograms((id, type, data) => { if (!window?.isDestroyed()) window?.webContents.send("sos:event", { kind: "program", id, type, data }); });

  handle("info", () => ({ app: start.name, home: context.home, mailHelper: context.mailHelper, version: app.getVersion(), path: start.path }));
  handle("fs", (name, ...args) => {
    if (!Object.hasOwn(files, name)) throw new Error("Unknown file call.");
    return files[name](...args);
  });
  handle("spawn", (id, command, args, cwd) => programs.spawn(id, command, args, checkProgram(current.policy, command, args, cwd, context)));
  handle("terminal", (id, cwd, size) => {
    if (current.policy !== "code") throw new Error("Only Symbiote Genome has a terminal.");
    programs.terminal(id, typeof cwd === "string" && existsSync(cwd) ? cwd : context.home, size || {});
  });
  handle("input", (id, data) => programs.input(id, data));
  handle("end", (id) => programs.end(id));
  handle("kill", (id) => programs.kill(id));
  handle("resize", (id, cols, rows) => programs.resize(id, cols, rows));
  handle("trash", (path) => shell.trashItem(checkPath(current.policy, path, context)));
  handle("show", (path) => shell.showItemInFolder(checkShow(current.policy, path, context)));
  handle("menu", (items) => new Promise((done) => {
    let picked = -1;
    const template = items.slice(0, 40).map((item, index) => (item.type === "separator" ? { type: "separator" } : { label: String(item.label), click: () => { picked = index; } }));
    Menu.buildFromTemplate(template).popup({ window, callback: () => setTimeout(() => done(picked)) }); // the click can arrive after the close
  }));
  handle("save", async (filename, data) => {
    if (typeof data !== "string") throw new Error("Nothing to save.");
    const { canceled, filePath } = await dialog.showSaveDialog(window, { defaultPath: join(app.getPath("downloads"), basename(String(filename))) });
    if (canceled) return false;
    await writeFile(filePath, data);
    return true;
  });
  handle("db", (action, ...args) => {
    if (!["list", "set", "delete"].includes(action)) throw new Error("Unknown data call.");
    return store[action](...args);
  });
  handle("vault", async (action, path) => {
    if (!["notes", "code"].includes(current.policy)) throw new Error("This app has no vault.");
    if (action === "get") {
      context.vault = readVault();
      return { path: context.vault, guess: context.vault ? "" : guesses().find(looksLikeVault) || "" };
    }
    // Notes can open only what the person picks in the system's own dialog, or the vault this package found.
    if (action === "use" && (current.policy === "code" || guesses().some((g) => g === path && looksLikeVault(g)))) return useVault(path);
    if (action !== "pick") throw new Error("Choose the folder with the Choose folder button.");
    const { canceled, filePaths } = await dialog.showOpenDialog(window, { title: "Choose your notes folder", defaultPath: context.vault || context.home, properties: ["openDirectory", "createDirectory"] });
    return canceled ? "" : useVault(filePaths[0]);
  });
  handle("open-code", (path) => {
    const target = checkPath(current.policy, path, context);
    const args = [...(app.isPackaged ? [] : [app.getAppPath()]), "--app=code", target];
    spawn(process.execPath, args, { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
  });
}

// ---------- window ----------
const host = current.web;
const pageUrl = `sos://${host}/index.html`;
const viewHash = (name) => (APPS[name]?.view === "mail" ? "#mail" : "");

function createWindow() {
  window = new BrowserWindow({
    width: 1320, height: 860, minWidth: 420, minHeight: 480, title: current.title, backgroundColor: "#070709", autoHideMenuBar: true, show: false,
    icon: join(root, "page", "icons", `${start.name === "calendar" ? "symbiote-calendar" : current.id}.png`),
    webPreferences: { preload: join(root, "src", "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  window.once("ready-to-show", () => window.show());
  window.on("page-title-updated", (event) => event.preventDefault());
  const contents = window.webContents;
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url).catch(() => {});
    return { action: "deny" };
  });
  contents.on("will-navigate", (event, url) => { if (url.split("#")[0] !== pageUrl) event.preventDefault(); });
  contents.on("will-frame-navigate", (event) => { if (!event.url.startsWith(`sos://${host}/`)) event.preventDefault(); });
  contents.on("render-process-gone", () => programs.stopAll());
  contents.on("will-prevent-unload", (event) => {
    const choice = dialog.showMessageBoxSync(window, { type: "warning", message: "Close without saving?", detail: "Some files have changes that are not saved.", buttons: ["Keep open", "Close without saving"], defaultId: 0, cancelId: 0 });
    if (choice === 1) event.preventDefault();
  });
  window.on("closed", () => { programs.stopAll(); window = null; });
  window.loadURL(pageUrl + viewHash(start.name));
}

if (!app.requestSingleInstanceLock(start)) {
  app.quit();
} else {
  app.on("second-instance", (_event, _argv, _cwd, other) => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
    window.webContents.send("sos:event", { kind: "open", app: other?.name, path: other?.path || "" });
  });
  app.whenReady().then(() => {
    protocol.handle("sos", createServer({ web: join(root, "web", current.web), page: join(root, "page"), host }));
    session.defaultSession.setPermissionRequestHandler((_contents, permission, allow) => allow(permission === "clipboard-sanitized-write"));
    session.defaultSession.setPermissionCheckHandler((_contents, permission) => permission === "clipboard-sanitized-write");
    session.defaultSession.setSpellCheckerEnabled(false); // it would download dictionaries
    Menu.setApplicationMenu(null);
    registerCalls();
    context.vault = readVault();
    createWindow();
  });
  app.on("window-all-closed", () => app.quit());
}
