import { app, BrowserWindow, dialog, ipcMain, Menu, net, Notification, protocol, session, shell } from "electron";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createPrograms } from "./gen/programs.js";
import { checkProgram } from "./gen/rules.js";
import { createReminders } from "./reminders.js";
import { createVaults, VAULTS } from "./vaults.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const web = join(root, "web"), page = "notes://app/index.html";
const home = homedir();
const config = process.env.XDG_CONFIG_HOME?.startsWith("/") ? process.env.XDG_CONFIG_HOME : join(home, ".config");
const CODE = "/opt/symbiote-apps/symbiote-apps"; // Symbiote Genome, when its package is installed

// Version 1.0.0 was called Symbiote Notes. These names stay, so an update keeps its settings and menu entry.
app.setName("symbiote-notes");
app.setDesktopName?.("symbiote-notes.desktop");
app.setPath("userData", join(config, "symbiote-notes"));
app.commandLine.appendSwitch("host-resolver-rules", "MAP * ~NOTFOUND"); // the window never uses the internet
protocol.registerSchemesAsPrivileged([{ scheme: "notes", privileges: { standard: true, secure: true } }]);

let window = null;
const send = (message) => { if (window && !window.isDestroyed()) window.webContents.send("notes:event", message); };
const vaults = createVaults({ home, file: join(app.getPath("userData"), "vaults.json") });
const programs = createPrograms((id, type, data) => send({ kind: "program", id, type, data }));

const reminders = createReminders((items, atStart) => {
  if (!Notification.isSupported()) return;
  const show = (title, body, target) => {
    const n = new Notification({ title, body, icon: join(web, "icons", "symbiote-mycelium.png") });
    n.on("click", () => { focus(); send({ kind: "open", ...target }); });
    n.show();
  };
  if (atStart && items.length > 1) return show(`${items.length} reminders are waiting`, items.slice(0, 5).map((r) => r.title).join("\n"), { view: "reminders" });
  for (const r of items.slice(0, 10)) show(r.title, r.body || VAULTS[r.v], r.kind === "event" ? { v: r.v, view: "calendar" } : { v: r.v, path: r.path });
});

/** Folders that look like a vault already: the one Symbiote Genome uses, or the usual places. */
function guess(v) {
  if (v !== "os") return "";
  let shared = "";
  try { shared = JSON.parse(readFileSync(join(config, "symbiote-apps", "shared.json"), "utf8")).vault; } catch { /* not installed */ }
  const places = [shared, ...["SymbioteOS", "SymioteOSSystem", "Documents/SymbioteOS-main", ""].map((p) => join(home, p))];
  return places.find((p) => typeof p === "string" && p.startsWith("/") && existsSync(join(p, "1.Home", "Home.md")))?.replace(/\/+$/, "") || "";
}
const suggested = (v) => join(app.getPath("documents"), v === "work" ? "Work-Personal" : VAULTS[v]);
const absolute = (v, path) => vaults.check(v, path, { folder: true });

const calls = {
  info: () => ({
    platform: "desktop", version: app.getVersion(), home, code: existsSync(CODE),
    vaults: Object.keys(VAULTS).map((id) => { const path = vaults.roots()[id] || ""; return { id, name: VAULTS[id], path, guess: path ? "" : guess(id), suggested: suggested(id) }; }),
  }),
  async choose(v, how) {
    if (!Object.hasOwn(VAULTS, v)) throw new Error("Unknown vault.");
    if (how === "guess") return vaults.use(v, guess(v) || suggested(v));
    if (how === "make") { await mkdir(suggested(v), { recursive: true }); return vaults.use(v, suggested(v)); }
    const { canceled, filePaths } = await dialog.showOpenDialog(window, { title: `Choose the folder for ${VAULTS[v]}`, defaultPath: vaults.roots()[v] || home, properties: ["openDirectory", "createDirectory"] });
    return canceled ? "" : vaults.use(v, filePaths[0]);
  },
  list: vaults.list, read: vaults.read, write: vaults.write, picture: vaults.picture, addPicture: vaults.addPicture, folder: vaults.folder, move: vaults.move,
  async trash(v, path) { await shell.trashItem(absolute(v, path)); return true; },
  show(v, path) { shell.showItemInFolder(absolute(v, path)); return true; },
  openCode(v, path) {
    if (v === "work") throw new Error("Work/Personal notes stay in Symbiote Mycelium.");
    spawn(CODE, ["--app=code", absolute(v, path)], { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
    return true;
  },
  async web(url) {
    if (!/^(https?|mailto):/i.test(url)) throw new Error("Only web and mail addresses can be opened.");
    await shell.openExternal(url);
    return true;
  },
  reminders(list) { reminders.set(Array.isArray(list) ? list.filter((r) => Object.hasOwn(VAULTS, r?.v)) : []); return true; },
  // Git and RHEL AI use the same short list of allowed commands as the package with Symbiote Genome.
  spawn(id, v, command, args) {
    if (v === "work") throw new Error("Work/Personal stays on this computer: no GitHub and no AI.");
    const vault = vaults.roots()[v] || "";
    const cwd = checkProgram("notes", command, args, vault, { vault, home, tmp: tmpdir() });
    if (command === "git" && ["add", "commit"].includes(args[0])) for (const f of args.slice(args.indexOf("--") + 1)) absolute(v, f.slice(vault.length + 1)); // never another vault's files
    programs.spawn(id, command, args, cwd);
    return true;
  },
  input: (id, data) => programs.input(id, data), end: (id) => programs.end(id), kill: (id) => programs.kill(id),
  ready: () => true,
  saved() { closing = true; window?.close(); return true; },
};
ipcMain.handle("notes:call", async (event, name, ...args) => {
  try {
    if (!window || event.senderFrame !== window.webContents.mainFrame || !Object.hasOwn(calls, name)) throw new Error("Not available here.");
    return { ok: true, value: (await calls[name](...args)) ?? null };
  } catch (error) { return { ok: false, error: error.message }; }
});

let closing = false;
function focus() { if (!window) return; if (window.isMinimized()) window.restore(); window.show(); window.focus(); }
function createWindow() {
  window = new BrowserWindow({
    width: 1320, height: 860, minWidth: 380, minHeight: 480, title: "Symbiote Mycelium", backgroundColor: "#070709", autoHideMenuBar: true, show: false,
    icon: join(web, "icons", "symbiote-mycelium.png"),
    webPreferences: { preload: join(root, "desktop", "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  window.once("ready-to-show", () => window.show());
  const contents = window.webContents;
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  contents.on("will-navigate", (event) => event.preventDefault());
  contents.on("will-frame-navigate", (event) => event.preventDefault());
  contents.on("render-process-gone", () => { closing = true; programs.stopAll(); });
  window.on("close", (event) => {
    if (closing) return;
    event.preventDefault(); // the page saves first, then answers with "saved"
    send({ kind: "closing" });
    setTimeout(() => { if (!window || closing) return; closing = dialog.showMessageBoxSync(window, { type: "warning", message: "The last changes are not saved yet.", buttons: ["Keep open", "Close anyway"], defaultId: 0, cancelId: 0 }) === 1; if (closing) window.close(); }, 5000);
  });
  window.on("closed", () => { programs.stopAll(); window = null; });
  window.on("focus", () => { send({ kind: "resume" }); reminders.look(); });
  window.loadURL(page);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", focus);
  app.whenReady().then(() => {
    protocol.handle("notes", (request) => {
      const url = new URL(request.url), file = join(web, decodeURIComponent(url.pathname));
      if (url.host !== "app" || !file.startsWith(web + sep) || basename(file).startsWith(".")) return new Response("Not found", { status: 404 });
      return net.fetch(pathToFileURL(file).href);
    });
    const allowed = ["clipboard-sanitized-write"];
    session.defaultSession.setPermissionRequestHandler((_contents, permission, allow) => allow(allowed.includes(permission)));
    session.defaultSession.setPermissionCheckHandler((_contents, permission) => allowed.includes(permission));
    session.defaultSession.setSpellCheckerLanguages([]); // it would download dictionaries
    session.defaultSession.setSpellCheckerEnabled(false);
    Menu.setApplicationMenu(null);
    createWindow();
  });
  app.on("window-all-closed", () => app.quit());
}
