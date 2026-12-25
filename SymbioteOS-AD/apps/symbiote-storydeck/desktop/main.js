// Symbiote StoryDeck for the computer: the window, and the few things it may ask for.
// Copyright (C) 2026 the SymbioteOS authors. SPDX-License-Identifier: GPL-3.0-or-later
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, net, protocol, safeStorage, session, shell } from "electron";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createClaude, KEYS } from "./claude.js";
import { createFolder } from "./folder.js";
import { added, chatNote } from "../web/reading.js";

const root = join(dirname(fileURLToPath(import.meta.url)), ".."), web = join(root, "web"), home = homedir();
const config = process.env.XDG_CONFIG_HOME?.startsWith("/") ? process.env.XDG_CONFIG_HOME : join(home, ".config");
const MYCELIUM = "/opt/symbiote-mycelium/symbiote-mycelium";

app.setName("symbiote-storydeck");
app.setDesktopName?.("symbiote-storydeck.desktop");
app.setPath("userData", join(config, "symbiote-storydeck"));
// The window never uses the internet: no name can be looked up, also not through a proxy, and nothing is fetched on the side.
// Only the chat does, in claude.js, and only after the person put in a key and sent a message.
app.commandLine.appendSwitch("host-resolver-rules", "MAP * ~NOTFOUND");
for (const s of ["no-proxy-server", "disable-component-update", "disable-background-networking"]) app.commandLine.appendSwitch(s);
protocol.registerSchemesAsPrivileged([{ scheme: "storydeck", privileges: { standard: true, secure: true } }]);

const data = app.getPath("userData"), table = join(data, "table.json");
const folder = createFolder({ home, file: join(data, "settings.json") });

// The key is locked with the account's own keyring (GNOME Keyring). Without one, it is only used until the app closes.
const seal = {
  ready: () => { try { return safeStorage.isEncryptionAvailable() && safeStorage.getSelectedStorageBackend() !== "basic_text"; } catch { return false; } },
  close: (text) => safeStorage.encryptString(text),
  open: (bytes) => { if (!seal.ready()) throw new Error("No keyring."); return safeStorage.decryptString(bytes); },
};
let claude = null; // made once the app is ready, because the keyring isn't there before
const pretend = /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.STORYDECK_TEST_CLAUDE || "") ? process.env.STORYDECK_TEST_CLAUDE : undefined; // the tests answer for Claude on this computer

/** --folder=/path or --folder /path: connects StoryDeck to that folder. It is kept for the next start. */
function given(argv) {
  const i = argv.findIndex((a) => a === "--folder" || a.startsWith("--folder="));
  if (i < 0) return "";
  const v = argv[i] === "--folder" ? argv[i + 1] || "" : argv[i].slice(9);
  return v ? resolve(v.startsWith("~/") ? join(home, v.slice(2)) : v) : "";
}
let window = null, closing = false, said = "";
const send = (message) => { if (window && !window.isDestroyed()) window.webContents.send("storydeck:event", message); };
async function connect(path) {
  if (!path) return;
  try { const f = await folder.use(path, { typed: true }); said = f.state === "ok" ? `Connected to ${f.name}.` : ""; } catch (error) { said = error.message; }
}

const calls = {
  async info() {
    const say = said; said = "";
    let kept = null;
    try { kept = JSON.parse(readFileSync(table, "utf8")); } catch { /* a new reading is dealt */ }
    return { version: app.getVersion(), home, deck: JSON.parse(readFileSync(join(web, "deck.json"), "utf8")), table: kept, folder: await folder.look(), mycelium: existsSync(MYCELIUM), say };
  },
  look: () => folder.look(),
  async choose() {
    const now = await folder.look();
    const { canceled, filePaths } = await dialog.showOpenDialog(window, { title: "Pick the folder for your readings", buttonLabel: "Use this folder", defaultPath: now.state === "ok" ? now.path : home, properties: ["openDirectory", "createDirectory"] });
    return canceled ? null : folder.use(filePaths[0]);
  },
  /** The reading on the table, so it is still there after a restart. */
  remember(value) {
    const text = JSON.stringify(value);
    if (text.length > 1024 * 1024) throw new Error("That is too much text for one table.");
    mkdirSync(data, { recursive: true, mode: 0o700 });
    const t = `${table}.${randomBytes(4).toString("hex")}.tmp`;
    writeFileSync(t, text, { mode: 0o600 });
    renameSync(t, table);
    return true;
  },
  list: () => folder.list(),
  save: (r) => folder.save(r),
  add: (path, date, words) => { if (typeof words !== "string" || !words.trim() || !/^\d{4}-\d\d-\d\d$/.test(date)) throw new Error("There is nothing to add."); return folder.add(path, added(date, words)); },
  /** Opens the note in the program that this account uses for notes. */
  async openNote(path) { const why = await shell.openPath(await folder.where(path)); if (why) throw new Error("No program on this account opens notes yet. Use Show in Files."); return true; },
  async showNote(path) { shell.showItemInFolder(await folder.where(path)); return true; },
  mycelium() { spawn(MYCELIUM, [], { detached: true, stdio: "ignore" }).on("error", () => {}).unref(); return true; },
  claude: () => claude.look(),
  claudeKey: (key) => claude.use(key),
  claudeForget: () => claude.forget(),
  claudeKeys() { shell.openExternal(KEYS); return true; },
  claudeSay: (text, table) => claude.say(text, table),
  claudeStop: () => claude.stop(),
  claudeNew: () => claude.fresh(),
  /** Keeps the chat as a note of its own beside the readings. */
  async claudeSave(project, date) {
    const text = chatNote(project, date, claude.look().chat), was = claude.note;
    const r = await folder.save({ text, project, date, spread: "Chat with Claude", path: was.path, was: was.was });
    claude.note = { path: r.path, was: text };
    return r;
  },
  copy(text) { clipboard.writeText(String(text)); return true; },
  saved() { closing = true; window?.close(); return true; },
};
ipcMain.handle("storydeck:call", async (event, name, ...args) => {
  try {
    if (!window || event.senderFrame !== window.webContents.mainFrame || !Object.hasOwn(calls, name)) throw new Error("Not available here.");
    return { ok: true, value: (await calls[name](...args)) ?? null };
  } catch (error) {
    const why = { ENOSPC: "The disk is full, so nothing was saved.", EACCES: "This account may not write there.", EPERM: "This account may not write there.", EROFS: "That drive can only be read.", ENOENT: "That note isn't there any more." }[error.code];
    return { ok: false, error: why || error.message };
  }
});

function focus() { if (!window) return; if (window.isMinimized()) window.restore(); window.show(); window.focus(); }
function createWindow() {
  window = new BrowserWindow({
    width: 1280, height: 860, minWidth: 420, minHeight: 520, title: "Symbiote StoryDeck", backgroundColor: "#070709", autoHideMenuBar: true, show: false,
    icon: join(web, "icons", "symbiote-storydeck.png"),
    webPreferences: { preload: join(root, "desktop", "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  window.once("ready-to-show", () => window.show());
  const contents = window.webContents;
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  contents.on("will-navigate", (event) => event.preventDefault());
  contents.on("render-process-gone", () => { closing = true; });
  window.on("close", (event) => {
    if (closing) return;
    event.preventDefault(); // the page keeps the table first, then answers with "saved"
    send({ kind: "closing" });
    setTimeout(() => { closing = true; window?.close(); }, 3000);
  });
  window.on("closed", () => { window = null; });
  window.on("focus", () => send({ kind: "resume" }));
  window.loadURL("storydeck://app/index.html");
}

const wanted = given(process.argv);
if (!app.requestSingleInstanceLock({ folder: wanted })) app.quit();
else {
  app.on("second-instance", async (_event, _argv, _cwd, more) => {
    if (typeof more?.folder === "string" && more.folder) { await connect(more.folder); send({ kind: "folder", say: said }); said = ""; }
    focus();
  });
  app.whenReady().then(async () => {
    protocol.handle("storydeck", (request) => {
      const url = new URL(request.url), file = join(web, decodeURIComponent(url.pathname));
      if (url.host !== "app" || !file.startsWith(web + sep) || basename(file).startsWith(".")) return new Response("Not found", { status: 404 });
      return net.fetch(pathToFileURL(file).href);
    });
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, allow) => allow(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    session.defaultSession.setSpellCheckerLanguages([]); // it would download dictionaries
    session.defaultSession.setSpellCheckerEnabled(false);
    Menu.setApplicationMenu(null);
    claude = createClaude({ keyFile: join(data, "claude.key"), chatFile: join(data, "chat.json"), seal, send, base: pretend });
    await connect(wanted);
    createWindow();
  });
  app.on("window-all-closed", () => app.quit());
}
