import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, session } from "electron";
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { readFile, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { VAULTS } from "./engine.js";
import { dataFolder } from "./paths.js";
import { createStore } from "./store.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const web = join(root, "web");
const PAGES = new Set(["index.html", "app.css", "app.js", "icons/mark.svg", "fonts/syne.woff2", "fonts/inter.woff2", "fonts/jetbrains-mono.woff2"]);
const home = homedir();
const kinds = JSON.parse(readFileSync(join(web, "kinds.json"), "utf8"));
const store = createStore(dataFolder(), kinds);
app.setName("symbiote-sorter");
app.setDesktopName?.("symbiote-sorter.desktop");
app.setPath("userData", join(process.env.XDG_CONFIG_HOME?.startsWith("/") ? process.env.XDG_CONFIG_HOME : join(home, ".config"), "symbiote-sorter"));
// This app needs no internet. Chromium would still fetch a spelling dictionary, so no host name resolves in here.
for (const off of ["disable-component-update", "disable-background-networking", "no-proxy-server"]) app.commandLine.appendSwitch(off);
app.commandLine.appendSwitch("host-resolver-rules", "MAP * ~NOTFOUND");
protocol.registerSchemesAsPrivileged([{ scheme: "sorter", privileges: { standard: true, secure: true } }]);

let window = null;
let planned = null; // the last preview: a run does exactly what was shown
let stop = false;
let running = false;

function handle(name, action) {
  ipcMain.handle(`sorter:${name}`, async (event, ...args) => {
    try {
      if (!window || event.senderFrame !== window.webContents.mainFrame) throw new Error("Not available here.");
      return { value: await action(...args) };
    } catch (error) { return { error: error.message || String(error) }; }
  });
}

/** The timer is on only while a rule has a schedule. It belongs to this account and needs no password. */
function setTimer() {
  if (!app.isPackaged) return Promise.resolve();
  const on = store.state().rules.some((r) => r.schedule.every !== "off");
  return new Promise((done, fail) => execFile("systemctl", ["--user", on ? "enable" : "disable", "--now", "symbiote-sorter.timer"], (error) => (error && on ? fail(new Error("The rule is saved, but the timer could not be started. The rule only runs from Preview for now.")) : done())));
}
const xdg = (name) => { try { const p = app.getPath(name); if (p !== home && existsSync(p)) return p; } catch { /* not set up */ } const plain = join(home, name[0].toUpperCase() + name.slice(1)); return existsSync(plain) ? plain : ""; };

function registerCalls() {
  handle("info", () => ({
    home, homeName: "~", kinds, picker: "native", openVaults: VAULTS, access: false, version: app.getVersion(),
    starters: { downloads: xdg("downloads"), pictures: xdg("pictures"), camera: "" },
    autoNote: "It runs while you are signed in, also with this window closed. A run that was missed happens the next time you sign in.",
  }));
  handle("state", () => { const s = store.state(); return { ...s, rules: s.rules.map((r) => ({ ...r, crossings: store.crossings(r) })) }; });
  handle("vault", (vault, path) => store.setVault(vault, path));
  handle("save", async (rule) => { store.saveRule(rule); await setTimer(); });
  handle("remove", async (id) => { store.deleteRule(id); await setTimer(); });
  handle("preview", (rule) => {
    if (running) throw new Error("Wait until the run is done.");
    const p = store.plan(rule);
    planned = { id: String(Date.now()), plan: p };
    const go = p.files.filter((f) => f.go);
    return { id: planned.id, total: p.files.length, go: go.length, bytes: go.reduce((n, f) => n + f.size, 0), files: p.files.slice(0, 500), notes: p.notes, crossings: p.crossings };
  });
  handle("run", async (id, allowCrossing) => {
    if (!planned || planned.id !== id) throw new Error("Preview the rule again first.");
    const { plan } = planned;
    planned = null;
    stop = false;
    running = true;
    try {
      const work = store.execute(plan, { allowCrossing: allowCrossing === true, stopped: () => stop });
      let shown = 0;
      for (;;) {
        const step = work.next();
        if (step.done) return step.value;
        if (Date.now() - shown > 60) { // show progress, and let Stop through
          window?.webContents.send("sorter:event", { kind: "progress", done: step.value.done, file: step.value.line.from });
          await new Promise(setImmediate);
          shown = Date.now();
        }
      }
    } finally { running = false; }
  });
  handle("stop", () => { stop = true; });
  handle("runs", () => store.runs());
  handle("files", (id) => store.run(id).files);
  handle("undo", (id, only) => store.undo(id, only));
  handle("pick", async (start) => {
    const { canceled, filePaths } = await dialog.showOpenDialog(window, { title: "Choose a folder", defaultPath: typeof start === "string" && existsSync(start) ? start : home, properties: ["openDirectory", "createDirectory"] });
    return canceled ? "" : filePaths[0];
  });
  handle("export", async () => {
    const { canceled, filePath } = await dialog.showSaveDialog(window, { defaultPath: join(home, "symbiote-sorter-rules.json") });
    if (canceled) return false;
    await writeFile(filePath, store.exportRules());
    return true;
  });
  handle("import", async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(window, { defaultPath: home, filters: [{ name: "Rules", extensions: ["json"] }], properties: ["openFile"] });
    if (canceled) return null;
    if ((await stat(filePaths[0])).size > 5e6) throw new Error(`${basename(filePaths[0])} is too large to be a rules file.`);
    return store.importRules(await readFile(filePaths[0], "utf8"));
  });
  handle("exit", () => window.close());
}

function createWindow() {
  window = new BrowserWindow({
    width: 1040, height: 820, minWidth: 380, minHeight: 480, title: "Symbiote Leafcutter", backgroundColor: "#070709", autoHideMenuBar: true, show: false,
    webPreferences: { preload: join(root, "src", "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  window.once("ready-to-show", () => window.show());
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.on("close", (event) => {
    if (running) { event.preventDefault(); stop = true; dialog.showMessageBox(window, { message: "Stopping after this file.", detail: "Close the window again in a moment. What was sorted is in History." }); }
  });
  window.on("closed", () => { window = null; });
  window.loadURL("sorter://app/index.html");
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => { if (window?.isMinimized()) window.restore(); window?.focus(); });
  app.whenReady().then(() => {
    protocol.handle("sorter", (request) => {
      const path = new URL(request.url).pathname.slice(1);
      return PAGES.has(path) ? net.fetch(pathToFileURL(join(web, path)).href) : new Response("", { status: 404 });
    });
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, allow) => allow(false));
    session.defaultSession.setSpellCheckerEnabled(false);
    Menu.setApplicationMenu(null);
    registerCalls();
    store.cleanUp();
    createWindow();
  });
  app.on("window-all-closed", () => app.quit());
}
