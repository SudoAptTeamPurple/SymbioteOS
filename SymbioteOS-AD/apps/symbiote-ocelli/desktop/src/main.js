// The window around the photo pages. The pages are Immich's web app with our look, kept in this
// package (pages/). They run at the server's own address, so sign-in, uploads, live updates and
// video go straight from the page to the server, and nothing passes through this file.
import { app, BrowserWindow, ipcMain, Menu, nativeTheme, session, shell } from "electron";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, normalize, extname } from "node:path";
import { complete } from "./address.js";

const ROOT = join(import.meta.dirname, "..");
const PAGES = join(ROOT, "pages");
const ABOUT = JSON.parse(readFileSync(join(PAGES, "about.json"), "utf8")); // name, version, immich
const ICON = join(ROOT, "art/icon.png");
// The folder keeps this name even if the app's name changes, so the sign-in survives.
app.setPath("userData", process.env.OCELLI_DATA || join(app.getPath("appData"), "symbiote-photos"));
app.setName(ABOUT.name);
const SETTINGS = join(app.getPath("userData"), "settings.json");

let settings = {};
try { settings = JSON.parse(readFileSync(SETTINGS, "utf8")); } catch { /* first start */ }
function save(change) {
  settings = { ...settings, ...change };
  mkdirSync(app.getPath("userData"), { recursive: true });
  writeFileSync(`${SETTINGS}.new`, JSON.stringify(settings, null, 2), { mode: 0o600 });
  renameSync(`${SETTINGS}.new`, SETTINGS);
}

// The copy buttons and moving photos only work on pages the browser trusts. http://localhost is
// trusted, but the Tailscale address is not, although Tailscale encrypts it. So it is named here.
if (settings.server?.startsWith("http:")) app.commandLine.appendSwitch("unsafely-treat-insecure-origin-as-secure", settings.server);
app.commandLine.appendSwitch("disable-features", "MediaRouter,OptimizationHints");

// --- The pages in this package

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".ttf": "font/ttf", ".woff2": "font/woff2", ".wasm": "application/wasm", ".webp": "image/webp", ".avif": "image/avif", ".jpg": "image/jpeg", ".txt": "text/plain" };
const HASHES = JSON.parse(readFileSync(join(PAGES, ".csp.json"), "utf8"));
const MAPS = "https://tiles.immich.cloud https://static.immich.cloud";
const policy = (origin) => {
  const live = origin.replace(/^http/, "ws");
  return [
    "default-src 'self'", `script-src 'self' 'wasm-unsafe-eval' ${HASHES["script-src"].join(" ")}`,
    `style-src 'self' ${HASHES["style-src"].join(" ")}`, "style-src-attr 'unsafe-inline'", `img-src 'self' data: blob: ${MAPS}`, "media-src 'self' blob:", "font-src 'self' data:",
    `connect-src 'self' blob: data: ${live} ${MAPS}`, "worker-src 'self' blob:", "object-src 'none'", "base-uri 'self'",
    "form-action 'self'", "frame-src 'none'", "frame-ancestors 'none'",
  ].join("; ");
};

// Answers the window's requests for pages, scripts and pictures of the app from pages/. Requests to
// the server's own part (/api) are never held up here.
async function serveOurPages(contents, origin) {
  const files = readdirSync(PAGES).filter((name) => name !== "index.html" && name !== "about.json" && !name.startsWith(".") && /\.\w+$/.test(name));
  const patterns = [
    { urlPattern: `${origin}/_app/*` }, { urlPattern: `${origin}/*`, resourceType: "Document" },
    ...files.map((name) => ({ urlPattern: `${origin}/${name}` })),
  ];
  const cdp = contents.debugger;
  cdp.attach("1.3");
  cdp.on("message", async (_event, method, { requestId, request }) => {
    if (method !== "Fetch.requestPaused") return;
    const send = (command, params) => cdp.sendCommand(command, { requestId, ...params }).catch(() => {}); // the page has gone
    const path = decodeURIComponent(new URL(request.url).pathname);
    if (/^\/(api|\.well-known)\//.test(path) || request.method !== "GET") return send("Fetch.continueRequest");
    const file = normalize(join(PAGES, path));
    const found = file.startsWith(`${PAGES}/`) && extname(file) && existsSync(file) && !path.endsWith("/index.html");
    if (path.startsWith("/_app/") && !found) return send("Fetch.fulfillRequest", { responseCode: 404 });
    const from = found ? file : join(PAGES, "index.html");
    const type = TYPES[extname(from)] ?? "application/octet-stream";
    return send("Fetch.fulfillRequest", {
      responseCode: 200,
      responseHeaders: [
        { name: "Content-Type", value: type }, { name: "X-Content-Type-Options", value: "nosniff" }, { name: "Referrer-Policy", value: "same-origin" },
        { name: "Cache-Control", value: "no-store" }, ...(found ? [] : [{ name: "Content-Security-Policy", value: policy(origin) }]),
      ],
      body: readFileSync(from).toString("base64"),
    });
  });
  await cdp.sendCommand("Fetch.enable", { patterns });
}

// --- The server

async function ask(origin, path) {
  // A session of its own: the window's session refuses every address but the chosen server.
  const response = await session.fromPartition("check").fetch(`${origin}${path}`, { signal: AbortSignal.timeout(10_000), credentials: "omit", cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

// Returns the server's version, or throws an Error whose message is shown to the person.
async function check(origin) {
  let pong;
  try {
    pong = await ask(origin, "/api/server/ping");
  } catch (error) {
    if (/CERT/.test(error.message)) throw new Error("The server's security certificate is not valid, so the app did not connect.");
    throw new Error(`No Immich server answers at ${origin}. Is that computer on, and is Tailscale connected on both?`);
  }
  if (pong?.res !== "pong") throw new Error(`Something answers at ${origin}, but it is not Immich.`);
  return ask(origin, "/api/server/version");
}

// --- Windows

let main, server, ours, problem;
const outside = (address) => { if (/^(https?|mailto):/.test(address)) shell.openExternal(address); };

// Without this, Chromium fetches a spelling dictionary from Google. Turning the checker off is not enough.
function quiet(ses) {
  ses.setSpellCheckerLanguages([]);
  ses.setSpellCheckerEnabled(false);
}

function lockDown() {
  const ses = session.defaultSession;
  quiet(ses);
  quiet(session.fromPartition("check"));
  ses.setPermissionRequestHandler((_contents, permission, done) => done(["clipboard-sanitized-write", "fullscreen"].includes(permission)));
  ses.setPermissionCheckHandler((_contents, permission) => ["clipboard-sanitized-write", "fullscreen"].includes(permission));
  // The pages reach the photo server and the two hosts that draw Immich's map. Nothing else.
  ses.webRequest.onBeforeRequest(({ url }, done) => {
    const { protocol, origin, host } = new URL(url);
    const own = server && (origin === server || (/^wss?:$/.test(protocol) && host === new URL(server).host));
    const map = protocol === "https:" && ["tiles.immich.cloud", "static.immich.cloud"].includes(host);
    done({ cancel: !(own || map || ["file:", "data:", "blob:", "devtools:", "chrome:"].includes(protocol)) });
  });
}

function open(extra = {}) {
  const win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 420, minHeight: 480, ...settings.bounds, ...extra, backgroundColor: "#070709", icon: ICON, title: ABOUT.name, autoHideMenuBar: true,
    webPreferences: { preload: join(import.meta.dirname, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  const { webContents } = win;
  webContents.setWindowOpenHandler(({ url, postBody }) => {
    let address;
    try { address = new URL(url); } catch { return { action: "deny" }; }
    if (address.origin !== server) { outside(url); return { action: "deny" }; }
    // Downloads as a .zip open a window of their own. It stays hidden, and closes when the save question comes.
    if (address.pathname.startsWith("/api/")) return { action: "allow", overrideBrowserWindowOptions: { show: false } };
    if (!postBody) photos(open({ x: undefined, y: undefined }), address.pathname + address.search);
    return { action: "deny" };
  });
  webContents.on("did-create-window", (child) => {
    child.webContents.session.once("will-download", () => setImmediate(() => child.isDestroyed() || child.destroy()));
    setTimeout(() => child.isDestroyed() || child.destroy(), 120_000);
  });
  for (const event of ["will-navigate", "will-redirect"]) webContents.on(event, (details) => {
    if (details.url.startsWith("file:") || new URL(details.url).origin === server) return;
    details.preventDefault();
    outside(details.url);
  });
  webContents.on("page-title-updated", (event, title) => { if (!ours) { event.preventDefault(); win.setTitle(title.replace(/ - Immich$/, ` - ${ABOUT.name}`)); } });
  return win;
}

async function photos(win, path = "/") {
  if (ours) await serveOurPages(win.webContents, server);
  // The server is of another release line: its own pages fit it better than ours. They get our colors.
  else win.webContents.on("dom-ready", () => win.webContents.insertCSS(readFileSync(join(ROOT, "colony.css"), "utf8")));
  // Seen in tests on a busy computer: the first page never came. Loading it again, past the cache, helps.
  const late = setTimeout(() => win.isDestroyed() || win.webContents.reloadIgnoringCache(), 10_000);
  win.webContents.once("did-navigate", () => clearTimeout(late));
  await win.loadURL(`${server}${path}`).catch(() => {}); // the page itself says when the server is gone
}

function replaceMain(show) {
  const old = main;
  main = open();
  const win = main;
  win.on("close", () => { if (!win.isMaximized() && !win.isFullScreen()) save({ bounds: win.getBounds() }); });
  show(win);
  old?.destroy();
}
const connectPage = () => replaceMain((win) => win.loadFile(join(import.meta.dirname, "connect.html")));

function enter(origin, version) {
  server = origin;
  ours = `${version.major}.${version.minor}` === ABOUT.immich.split(".").slice(0, 2).join(".");
  replaceMain((win) => photos(win));
}

ipcMain.handle("state", () => ({ name: ABOUT.name, server: settings.server, error: problem }));
ipcMain.handle("connect", async (event, typed) => {
  if (!event.senderFrame.url.startsWith("file:")) return "Not allowed.";
  try {
    const origin = complete(String(typed));
    const version = await check(origin);
    const same = origin === settings.server;
    save({ server: origin });
    // An http address only counts as trusted from the start of the app (see the top of this file).
    if (!same && origin.startsWith("http:") && !process.env.OCELLI_NO_RESTART) { app.relaunch(); app.exit(); return ""; }
    setImmediate(() => enter(origin, version));
    return "";
  } catch (error) {
    return error.message;
  }
});

function menu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: "File", submenu: [{ label: "Change server", click: () => { server = undefined; problem = undefined; connectPage(); } }, { type: "separator" }, { role: "quit" }] },
    { role: "editMenu" },
    { label: "View", submenu: [{ role: "reload" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" }] },
    { label: "Go", submenu: [
      { label: "Back", accelerator: "Alt+Left", click: (_item, win) => win?.webContents.navigationHistory.goBack() },
      { label: "Forward", accelerator: "Alt+Right", click: (_item, win) => win?.webContents.navigationHistory.goForward() },
    ] },
    { label: "Help", submenu: [
      { label: `About ${ABOUT.name}`, click: () => app.showAboutPanel() },
      { label: "Source code", click: () => outside("https://github.com/SudoAptTeamPurple/SymbioteOS/tree/main/SymbioteOS-AD/apps/symbiote-ocelli") },
    ] },
  ]));
  app.setAboutPanelOptions({ applicationName: ABOUT.name, applicationVersion: ABOUT.version, iconPath: ICON,
    copyright: `Built from Immich ${ABOUT.immich} (AGPL-3.0), changed. Not made or supported by the Immich project.` });
}

async function start() {
  nativeTheme.themeSource = "dark"; // the page can still be set to light
  lockDown();
  menu();
  try {
    if (settings.server) {
      const origin = complete(settings.server);
      return enter(origin, await check(origin));
    }
  } catch (error) {
    problem = error.message;
  }
  connectPage();
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => { if (main?.isMinimized()) main.restore(); main?.focus(); });
  app.on("window-all-closed", () => app.quit());
  app.whenReady().then(start); // no "await" here: Electron is only ready once this file has run
}
