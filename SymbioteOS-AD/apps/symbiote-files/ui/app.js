// The whole interface, the same on the computer and the phone. It never touches files itself:
// every call goes to the shell, which checks it again.
"use strict";
const shell = window.filesShell;
const call = (name, ...args) => shell.call(name, ...args);
const $ = (id) => document.getElementById(id);
const VAULTS = { os: "Symbiote OS", colony: "Symbiote Colony", work: "Work/Personal" };
const TEXT = /\.(txt|md|markdown|json|jsonl|csv|tsv|log|js|cjs|mjs|ts|tsx|jsx|py|sh|bash|yml|yaml|toml|ini|conf|cfg|css|html|xml|java|kt|c|h|cpp|hpp|rs|go|rb|php|sql|srt|vtt|desktop|service|spec|diff|patch)$/i;
const STEP = 300; // rows drawn at a time
const ui = { info: null, state: null, places: null, view: "folder", path: "", entries: [], shown: [], drawn: 0, chosen: new Set(), at: -1, anchor: -1, back: [], ahead: [], clip: null, writable: true, vault: "", up: "", hits: null };

// ---------- small helpers ----------
function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (k in node && !k.includes("-")) node[k] = v;
    else node.setAttribute(k, v);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false && c !== ""));
  return node;
}
const button = (label, onclick, className = "", more = {}) => h("button", { type: "button", className, onclick, ...more }, label);
const iconButton = (name, label, onclick, more = {}) => h("button", { type: "button", className: "plain icon", title: label, "aria-label": label, onclick, ...more }, icon(name));
const count = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
const size = (b) => { for (const u of ["B", "KB", "MB", "GB"]) { if (b < 1000) return `${b < 10 && u !== "B" ? b.toFixed(1) : Math.round(b)} ${u}`; b /= 1000; } return `${b.toFixed(1)} TB`; };
const date = (ms) => { const d = new Date(ms); const now = new Date(); return d.toDateString() === now.toDateString() ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString([], { day: "numeric", month: "short", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" }); };
const leaf = (p) => p.slice(p.lastIndexOf("/") + 1) || "/";
const inside = (p, f) => p === f || p.startsWith(f.endsWith("/") ? f : `${f}/`);
const ext = (name) => { const dot = name.lastIndexOf("."); return dot > 0 ? name.slice(dot + 1).toLowerCase() : ""; };
const kind = (e) => (e.dir ? "folder" : Object.keys(ui.info.kinds).find((k) => ui.info.kinds[k].includes(ext(e.name))) || "file");
const narrow = () => matchMedia("(max-width:760px)").matches;
const compare = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }).compare;
/** The way a person would write it: below a vault, home or a drive. */
function near(path) {
  const root = roots().find((r) => inside(path, r.path));
  return !root || root.path === "/" ? path : path === root.path ? root.name : `${root.name}/${path.slice(root.path.length + 1)}`;
}
function roots() {
  const { vaults } = ui.state;
  return [...Object.keys(VAULTS).filter((v) => vaults[v]).map((v) => ({ path: vaults[v], name: VAULTS[v] })), ...ui.places.folders.filter((f) => f.key === "home"), ...ui.places.drives].sort((a, b) => b.path.length - a.path.length);
}

let toastTimer;
function toast(message, action) {
  clearTimeout(toastTimer);
  $("toast").replaceChildren(h("span", {}, message), ...(action ? [button(action[0], () => { $("toast").replaceChildren(); action[1](); }, "plain")] : []));
  toastTimer = setTimeout(() => $("toast").replaceChildren(), action ? 9000 : 5000);
}
/** Runs something and says what went wrong, if anything did. */
async function attempt(work) { try { return await work(); } catch (e) { toast(e.message); return undefined; } }

// ---------- sheets and menus ----------
let closeSheet = () => {};
/** Opens the dialog. Resolves to the value of the button that was pressed, or null. */
function sheet(title, body, buttons, { wide = false, className = "", top = [], onkey } = {}) {
  closeSheet(null);
  const d = $("sheet");
  return new Promise((done) => {
    const finish = (value) => { closeSheet = () => {}; d.onkeydown = null; if (d.open) d.close(); d.replaceChildren(); done(value); $("list").focus({ preventScroll: true }); };
    closeSheet = finish;
    d.className = wide ? "wide" : "";
    const form = h("form", { method: "dialog", hidden: true });
    d.replaceChildren(form,
      h("div", { className: "top" }, h("h2", { id: "sheetTitle", className: "grow" }, title), ...top, iconButton("close", "Close", () => finish(null))),
      h("div", { className: `body ${className}` }, ...[body].flat()),
      ...(buttons.length ? [h("div", { className: "foot" }, buttons.map(([label, value, cls]) => button(label, () => { const v = typeof value === "function" ? value() : value; if (v !== undefined) finish(v); }, cls)))] : []));
    d.oncancel = (e) => { e.preventDefault(); finish(null); };
    d.onclick = (e) => { if (e.target === d) finish(null); };
    d.onkeydown = onkey || null;
    d.showModal();
    (d.querySelector("[autofocus]") || d.querySelector(".foot button:last-child") || d).focus();
  });
}
async function askName(title, value, action, { stem = false } = {}) {
  const input = h("input", { value, "aria-label": title, autocomplete: "off", spellcheck: false, maxLength: 255 });
  input.setAttribute("autofocus", "");
  const wrong = h("p", { role: "alert", className: "muted" });
  const answer = () => {
    const name = input.value.trim();
    if (!name || name === "." || name === ".." || name.includes("/")) { wrong.textContent = name.includes("/") ? "A name cannot contain /." : "Type a name."; input.focus(); return undefined; }
    return name;
  };
  const wait = sheet(title, [input, wrong], [["Cancel", null], [action, answer, "main"]]);
  input.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); const v = answer(); if (v) closeSheet(v); } };
  input.setSelectionRange(0, stem && ext(value) ? value.length - ext(value).length - 1 : value.length);
  return wait;
}
function menu(items, x, y) {
  const m = $("menu");
  m.replaceChildren(...items.filter(Boolean).map((i) => (i === "-" ? h("hr") : h("button", { type: "button", role: i.on === undefined ? "menuitem" : "menuitemradio", "aria-checked": i.on === undefined ? undefined : String(i.on), onclick: () => { m.hidePopover(); i.do(); } }, i.on !== undefined && (() => { const c = icon("check", 18); if (!i.on) c.classList.add("off"); return c; })(), i.label, i.key && !ui.info.phone && h("kbd", {}, i.key)))));
  m.showPopover();
  m.style.left = `${Math.max(8, Math.min(x, innerWidth - m.offsetWidth - 8))}px`;
  m.style.top = `${Math.max(8, Math.min(y, innerHeight - m.offsetHeight - 8))}px`;
  m.querySelector("button")?.focus();
}
const below = (e) => { const r = e.currentTarget.getBoundingClientRect(); return [r.left, r.bottom + 4]; };
$("menu").onkeydown = (e) => {
  const all = [...$("menu").querySelectorAll("button")];
  const i = all.indexOf(document.activeElement);
  if (e.key === "ArrowDown") { e.preventDefault(); all[(i + 1) % all.length].focus(); }
  if (e.key === "ArrowUp") { e.preventDefault(); all[(i - 1 + all.length) % all.length].focus(); }
};

// ---------- going places ----------
async function go(view, path = "", { remember = true, quiet = false, focus = "" } = {}) {
  const from = { view: ui.view, path: ui.path };
  let data = null;
  try {
    if (view === "folder") data = await call("list", path);
    if (view === "bin") data = { entries: await call("binList"), vault: "", up: "", writable: false, path: "" };
    if (view === "history") data = { entries: await call("history"), vault: "", up: "", writable: false, path: "" };
    if (view === "places") data = { entries: [], vault: "", up: "", writable: false, path: "" };
  } catch (e) { if (!quiet) toast(e.message); return false; }
  const same = from.view === view && from.path === data.path;
  if (remember && !same && from.path + from.view !== "folder") { ui.back.push(from); ui.ahead = []; }
  if (!same || ui.hits) { ui.hits = null; $("words").value = ""; call("stopSearch"); }
  const kept = same ? ui.chosen : new Set();
  const mark = same && ui.shown[ui.at]?.path;
  Object.assign(ui, { view, ...data, notes: [] });
  ui.chosen = new Set(ui.entries.filter((e) => kept.has(e.path)).map((e) => e.path));
  draw({ keep: same });
  if (focus || mark) { ui.at = ui.shown.findIndex((e) => e.path === (focus || mark)); if (focus && ui.at >= 0) { choose([focus]); reveal(); } }
  return true;
}
const refresh = () => (ui.hits ? find(true) : go(ui.view, ui.path, { remember: false, quiet: true }));
async function step(from, to) {
  const target = from.pop();
  if (!target) return;
  to.push({ view: ui.view, path: ui.path });
  if (!(await go(target.view, target.path, { remember: false }))) to.pop();
}
const goBack = () => step(ui.back, ui.ahead);

let findTimer;
async function find(again = false) {
  const words = $("words").value.trim();
  if (!words) { if (ui.hits) go(ui.view, ui.path, { remember: false }); return; }
  if (ui.view !== "folder") return;
  if (!again) $("notes").replaceChildren(h("p", {}, "Looking…"));
  const at = ui.path;
  const found = await attempt(() => call("search", at, words, ui.state.view.hidden));
  if (!found || ui.path !== at) return; // a newer search took over
  ui.hits = found.hits;
  ui.notes = found.notes;
  if (!again) ui.chosen.clear();
  draw({ keep: again });
}
$("find").onsubmit = (e) => { e.preventDefault(); clearTimeout(findTimer); find(); $("list").focus(); };
$("words").oninput = () => { clearTimeout(findTimer); findTimer = setTimeout(find, 300); };
$("words").onkeydown = (e) => { if (e.key === "Escape") { $("words").value = ""; find(); $("list").focus(); } };

// ---------- drawing ----------
function sorted(entries) {
  const { sort, down, hidden } = ui.state.view;
  const list = entries.filter((e) => hidden || !e.name.startsWith("."));
  const by = { name: () => 0, date: (a, b) => b.mtime - a.mtime, size: (a, b) => (a.dir ? 0 : b.size - a.size), kind: (a, b) => compare(ext(a.name), ext(b.name)) }[sort];
  list.sort((a, b) => Number(b.dir) - Number(a.dir) || (by(a, b) || compare(a.name, b.name) || (a.name < b.name ? -1 : 1)) * (down ? -1 : 1));
  return list;
}

function drawPlaces() {
  const { vaults, stars } = ui.state;
  const here = (view, path) => (ui.view === view && (view !== "folder" || path === ui.path) ? "page" : undefined);
  const place = (name, label, path, { view = "folder", note, vault, on } = {}) => h("button", { type: "button", className: "place", "data-vault": vault, "aria-current": here(view, path), onclick: on || (() => go(view, path)), oncontextmenu: (e) => { if (view !== "folder" || !path) return; e.preventDefault(); menu([stars.includes(path) ? { label: "Remove star", do: () => star(path, false) } : { label: "Add star", do: () => star(path, true) }, vault && { label: `Take ${VAULTS[vault]} off this folder`, do: () => setVault(vault, "") }], e.clientX, e.clientY); } }, icon(name), h("span", {}, label, note && h("small", {}, note)));
  const free = (d) => (d.all ? `${size(d.free)} free of ${size(d.all)}` : "");
  $("places").replaceChildren(
    h("section", { className: "vaults", "aria-label": "Vaults" }, ui.info.openVaults.map((v) => place("vault", VAULTS[v], vaults[v], { vault: v, note: vaults[v] ? near2(vaults[v]) : "No folder yet", on: vaults[v] ? undefined : () => offerVault(v) }))),
    stars.length ? h("section", { "aria-label": "Starred" }, h("div", { className: "label" }, "Starred"), stars.map((s) => place("star", leaf(s), s))) : "",
    h("section", { "aria-label": "Folders" }, h("div", { className: "label" }, "Folders"), ui.places.folders.filter((f) => !ui.info.phone || f.key !== "home").map((f) => place(f.key, f.name, f.path))),
    h("section", { "aria-label": "Drives" }, h("div", { className: "label" }, "Drives"), ui.places.drives.map((d) => place("drive", d.name, d.path, { note: free(d) }))),
    h("section", { "aria-label": "This app" }, place("bin", "Bin", "", { view: "bin" }), place("history", "History", "", { view: "history" }), ui.info.sorter && place("installers", "Open Symbiote Sorter", "", { view: "", on: () => attempt(() => call("sorter")) })));
}
/** Where a vault is, written from home, since its own name is already on the button. */
function near2(path) {
  const root = [...ui.places.folders.filter((f) => f.key === "home"), ...ui.places.drives].filter((r) => r.path !== "/").find((r) => inside(path, r.path));
  return root ? (path === root.path ? root.name : path.slice(root.path.length + 1)) : path;
}

function drawTools() {
  const crumbs = h("div", { className: "crumbs" });
  if (ui.view === "folder") {
    const root = roots().find((r) => inside(ui.path, r.path)) || { path: "/", name: "Computer" };
    let at = root.path;
    const add = (name, path) => { if (narrow() && path !== ui.path) return; if (crumbs.childElementCount) crumbs.append(h("i", { "aria-hidden": "true" }, "/")); crumbs.append(button(name, () => (path === ui.path ? refresh() : go("folder", path)), "plain", { "aria-current": path === ui.path ? "location" : undefined })); };
    add(root.name, root.path);
    for (const part of ui.path.slice(root.path.length).split("/").filter(Boolean)) { at = at === "/" ? `/${part}` : `${at}/${part}`; add(part, at); }
  } else crumbs.append(button(ui.view === "bin" ? "Bin" : "History", refresh, "plain"));
  const folder = ui.view === "folder";
  $("tools").replaceChildren(...[
    !(ui.info.phone && folder) && iconButton("back", "Back", goBack, { disabled: !ui.back.length }),
    !narrow() && iconButton("next", "Forward", () => step(ui.ahead, ui.back), { disabled: !ui.ahead.length }),
    folder && iconButton("up", "Up one folder", () => go("folder", ui.up, { focus: ui.path }), { disabled: !ui.up }),
    crumbs,
    folder && iconButton("add", "New", (e) => menu([{ label: "New folder", key: "Ctrl Shift N", do: () => make(true) }, { label: "New text file", do: () => make(false) }], ...below(e)), { disabled: !ui.writable }),
    folder && iconButton("view", "Sort and view", viewMenu),
    folder && iconButton("more", "More", (e) => menu(folderMenu(), ...below(e))),
    ui.view === "bin" && ui.entries.length > 0 && button("Empty bin", () => erase(ui.entries)),
  ].filter(Boolean));
  crumbs.scrollLeft = crumbs.scrollWidth;
}
function viewMenu(e) {
  const { view } = ui.state;
  const set = (change) => async () => { Object.assign(view, change); await attempt(() => call("view", change)); draw({ keep: true }); };
  menu([...[["name", "Name"], ["date", "Date"], ["size", "Size"], ["kind", "Kind"]].map(([k, label]) => ({ label: `Sort by ${label.toLowerCase()}`, on: view.sort === k, do: set({ sort: k }) })), { label: "Reverse the order", on: view.down, do: set({ down: !view.down }) }, "-",
    { label: "List", on: !view.grid, do: set({ grid: false }) }, { label: "Large pictures", on: view.grid, do: set({ grid: true }) }, "-", { label: "Show hidden files", on: view.hidden, do: set({ hidden: !view.hidden }) }], ...below(e));
}
function folderMenu() {
  const starred = ui.state.stars.includes(ui.path);
  const mine = Object.keys(VAULTS).find((v) => ui.state.vaults[v] === ui.path);
  return [
    ui.clip && ui.writable && { label: `Paste ${count(ui.clip.paths.length, "item")}`, key: "Ctrl V", do: paste },
    { label: "Select all", key: "Ctrl A", do: () => choose(ui.shown.map((e) => e.path)) },
    ui.writable && { label: "Tidy this folder", do: tidy }, "-",
    { label: starred ? "Remove star" : "Add star", do: () => star(ui.path, !starred) },
    ...(mine ? [{ label: `Take ${VAULTS[mine]} off this folder`, do: () => setVault(mine, "") }] : ui.info.openVaults.map((v) => ({ label: `Use as ${VAULTS[v]}`, do: () => setVault(v, ui.path) }))), "-",
    { label: "Folder details", do: () => details([ui.path]) }, { label: "Refresh", key: "F5", do: refresh }];
}

const pictures = { waiting: [], open: 0, urls: new Set() };
const watcher = new IntersectionObserver((seen) => { for (const s of seen) if (s.isIntersecting) { watcher.unobserve(s.target); pictures.waiting.push(s.target); } feed(); }, { root: $("list"), rootMargin: "200px" });
async function feed() {
  while (pictures.open < 3 && pictures.waiting.length) {
    const face = pictures.waiting.shift();
    if (!face.isConnected) continue;
    pictures.open++;
    shell.picture(face.dataset.path, true).then((url) => { if (url.startsWith("blob:")) pictures.urls.add(url); if (face.isConnected) { const img = h("img", { src: url, alt: "", draggable: false }); img.onerror = () => {}; img.onload = () => face.replaceChildren(img); } }, () => {}).finally(() => { pictures.open--; feed(); });
  }
}

function row(e, i) {
  const k = kind(e);
  const face = h("span", { className: `face ${e.dir ? "folder" : ""}` }, icon(e.vault && ui.view === "folder" ? "vault" : e.link ? "link" : k));
  if (!e.dir && !e.broken && (shell.canThumb || shell.canPicture).test(e.name) && ui.view === "folder") { face.dataset.path = e.path; watcher.observe(face); }
  const small = ui.view === "bin" ? (e.from ? near(e.from.slice(0, e.from.lastIndexOf("/")) || "/") : "Old place not known") : ui.hits ? near(e.path.slice(0, e.path.lastIndexOf("/")) || "/") : e.broken ? "Link to something that is gone" : e.vault ? `${VAULTS[e.vault]} vault` : narrow() ? date(e.mtime) : "";
  return h("div", { className: `item${i === ui.at ? " at" : ""}${e.name.startsWith(".") ? " dim" : ""}${ui.clip?.action === "move" && ui.clip.paths.includes(e.path) ? " cut" : ""}`, id: `i${i}`, role: "option", "aria-selected": String(ui.chosen.has(e.path)), "data-vault": e.vault || undefined, "data-i": i, title: e.name },
    face, h("span", { className: "name" }, h("span", {}, e.name), small && h("small", {}, small)), h("time", {}, date(e.mtime)), h("span", { className: "size" }, e.dir ? "" : size(e.size)));
}
function drawMore() {
  const box = $("list").querySelector(".items");
  if (!box || ui.drawn >= ui.shown.length) return;
  const next = ui.shown.slice(ui.drawn, ui.drawn + STEP);
  box.append(...next.map((e, i) => row(e, ui.drawn + i)));
  ui.drawn += next.length;
}
$("list").addEventListener("scroll", () => { const l = $("list"); if (l.scrollTop + l.clientHeight > l.scrollHeight - 800) drawMore(); }, { passive: true });

function draw({ keep = false } = {}) {
  const list = $("list");
  const top = keep ? list.scrollTop : 0;
  const many = keep ? ui.drawn : 0;
  for (const url of pictures.urls) URL.revokeObjectURL(url);
  pictures.urls.clear();
  pictures.waiting = [];
  watcher.disconnect();
  document.body.dataset.vault = ui.vault;
  document.body.classList.toggle("at-places", ui.view === "places");
  document.title = ui.view === "folder" ? `${leaf(ui.path)} - Symbiote Files` : "Symbiote Files";
  $("find").hidden = ui.view !== "folder";
  drawPlaces();
  drawBars();
  if (ui.view === "places") return;
  drawTools();
  if (!keep) { ui.at = -1; ui.anchor = -1; }
  ui.drawn = 0;
  if (ui.view === "history") { ui.shown = []; list.className = ""; list.removeAttribute("role"); $("notes").replaceChildren(h("p", {}, "The last 200 jobs. Undo puts files back where they were.")); list.replaceChildren(...(ui.entries.length ? ui.entries.map(pastJob) : [empty("Nothing has happened yet", "What you copy, move, rename, tidy or bin shows up here.")])); list.scrollTop = top; return; }
  ui.shown = ui.view === "bin" ? ui.entries : sorted(ui.hits || ui.entries);
  $("notes").replaceChildren(...[
    ui.hits && h("p", {}, `${count(ui.shown.length, "result")} below ${near(ui.path)}.`), ...(ui.notes || []).map((n) => h("p", {}, n)),
    ui.view === "bin" && ui.shown.length && h("p", {}, ui.info.binDays ? `Files are deleted for good after ${ui.info.binDays} days.` : "This is the computer's own bin, shared with your other file managers."),
    ui.view === "folder" && !ui.hits && !ui.writable && h("p", {}, "You can look here, but not change anything."),
  ].filter(Boolean));
  list.className = ui.state.view.grid && !ui.hits && ui.view === "folder" ? "grid" : "";
  if (!ui.shown.length) {
    list.removeAttribute("role");
    const hidden = ui.entries.length && !ui.hits && ui.view === "folder";
    list.replaceChildren(ui.view === "bin" ? empty("The bin is empty", "Files you bin wait here until you delete them for good.") : ui.hits ? empty("Nothing found", "Try fewer words, or search from a folder further up.") : empty(hidden ? "Only hidden files here" : "This folder is empty", hidden ? "Turn on Show hidden files under Sort and view to see them." : "", !hidden && ui.writable && button("New folder", () => make(true), "main")));
  } else {
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-multiselectable", "true");
    list.setAttribute("aria-label", ui.view === "bin" ? "Files in the bin" : "Files");
    list.replaceChildren(h("div", { className: "items", role: "presentation" }));
    do drawMore(); while (ui.drawn < Math.min(many, ui.shown.length));
  }
  list.scrollTop = top;
}
const empty = (title, text, action) => h("div", { className: "empty" }, h("h2", {}, title), text && h("p", { className: "muted" }, text), action);

const WORDS = { copy: "copied", move: "moved", bin: "binned", rename: "renamed", make: "made", tidy: "tidied", undo: "put back", restore: "restored", erase: "deleted for good" };
function pastJob(r) {
  const title = r.action === "rename" || r.action === "make" ? `${leaf(r.first)} ${WORDS[r.action]}` : `${count(r.count, "item")} ${WORDS[r.action]}`;
  return h("div", { className: "entry" }, h("div", { className: "grow" }, h("b", {}, title), h("p", { className: "muted" }, new Date(r.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }), r.dest && ` · ${near(r.dest)}`, r.crossed && " · crossed the Membrane, approved", r.undone > 0 && ` · ${r.undone === r.count ? "undone" : `${r.undone} undone`}`)),
    button("Files", () => pastFiles(r), "plain"), r.open && button("Undo", () => undo(r.id), "", { "aria-label": `Undo: ${title}` }));
}
async function pastFiles(r) {
  const files = await attempt(() => call("record", r.id));
  if (!files) return;
  const line = (f, i) => h("li", {}, h("div", { className: "grow" }, h("div", { className: "path" }, near(f.from || f.to)), f.from && r.action !== "bin" && h("div", { className: "path muted" }, `to ${near(f.to)}`), f.note && h("div", { className: "muted" }, f.note)), f.undone ? h("span", { className: "muted" }, "Undone") : files.length > 1 && button("Undo", () => { closeSheet(null); undo(r.id, [i]); }, "plain", { "aria-label": `Undo ${leaf(f.from || f.to)}` }));
  await sheet("Files in this job", h("ul", { className: "lines" }, files.slice(0, 500).map(line), files.length > 500 && h("li", { className: "muted" }, `and ${files.length - 500} more`)), [["Close", null]]);
}

// ---------- choosing ----------
const chosen = () => ui.shown.filter((e) => ui.chosen.has(e.path));
function choose(paths) {
  ui.chosen = new Set(paths);
  for (const node of $("list").querySelectorAll(".item")) node.setAttribute("aria-selected", String(ui.chosen.has(ui.shown[node.dataset.i].path)));
  drawBars();
}
function moveTo(i, { extend = false, keep = false } = {}) {
  if (!ui.shown.length) return;
  i = Math.max(0, Math.min(ui.shown.length - 1, i));
  while (ui.drawn <= i) drawMore();
  document.getElementById(`i${ui.at}`)?.classList.remove("at");
  ui.at = i;
  if (!extend) ui.anchor = i;
  if (extend) { const a = Math.max(0, ui.anchor); choose(ui.shown.slice(Math.min(a, i), Math.max(a, i) + 1).map((e) => e.path)); } else if (!keep) choose([ui.shown[i].path]);
  reveal();
}
function reveal() {
  while (ui.drawn <= ui.at && ui.drawn < ui.shown.length) drawMore();
  const node = document.getElementById(`i${ui.at}`);
  if (!node) return;
  node.classList.add("at");
  node.scrollIntoView({ block: "nearest" });
  $("list").setAttribute("aria-activedescendant", node.id);
}
const toggle = (path) => { const next = new Set(ui.chosen); if (!next.delete(path)) next.add(path); choose(next); };
const itemOf = (e) => { const node = e.target.closest?.(".item"); return node ? { node, i: Number(node.dataset.i), entry: ui.shown[node.dataset.i] } : null; };

$("list").addEventListener("click", (e) => {
  const x = itemOf(e);
  if (!x) { if (ui.view !== "history") choose([]); return; }
  if (e.pointerType === "touch" || ui.info.phone) {
    if (ui.chosen.size || e.target.closest(".face")) { toggle(x.entry.path); ui.at = ui.anchor = x.i; } else openEntry(x.entry);
    return;
  }
  if (e.shiftKey) moveTo(x.i, { extend: true });
  else if (e.ctrlKey || e.metaKey) { moveTo(x.i, { keep: true }); toggle(x.entry.path); } else moveTo(x.i);
});
$("list").addEventListener("focus", () => { if (ui.at < 0 && ui.shown.length && $("list").matches(":focus-visible")) { ui.at = ui.anchor = 0; reveal(); } });
$("list").addEventListener("dblclick", (e) => { const x = itemOf(e); if (x && !ui.info.phone) openEntry(x.entry); });
$("list").addEventListener("contextmenu", (e) => {
  if (ui.view === "history") return;
  e.preventDefault();
  const x = itemOf(e);
  if (ui.info.phone || e.pointerType === "touch") { if (x && !ui.chosen.has(x.entry.path)) { toggle(x.entry.path); ui.at = ui.anchor = x.i; navigator.vibrate?.(10); } return; }
  if (x && !ui.chosen.has(x.entry.path)) moveTo(x.i);
  if (!x) choose([]);
  const items = x ? actions() : ui.view === "folder" ? [ui.writable && { label: "New folder", key: "Ctrl Shift N", do: () => make(true) }, ...folderMenu()] : [];
  if (items.length) menu(items, e.clientX, e.clientY);
});

// ---------- what can be done with the chosen files ----------
function actions() {
  const list = chosen();
  const one = list.length === 1 ? list[0] : null;
  if (!list.length) return [];
  if (ui.view === "bin") return [{ label: "Put back", do: () => restore(list) }, { label: "Delete for good", do: () => erase(list), key: "Del" }];
  const files = list.every((e) => !e.dir);
  return [
    one && { label: "Open", key: "Enter", do: () => openEntry(one) },
    one && canLook(one) && !ui.info.phone && { label: "Look", key: "Space", do: () => look(one) },
    ui.info.phone && files && { label: "Share", do: () => attempt(() => call("share", list.map((e) => e.path))) },
    { label: "Copy", key: "Ctrl C", do: () => clip("copy") },
    { label: "Move", key: "Ctrl X", do: () => clip("move") },
    { label: "Bin", key: "Del", do: () => bin(list) },
    one && { label: "Rename", key: "F2", do: () => rename(one) },
    one?.dir && { label: ui.state.stars.includes(one.path) ? "Remove star" : "Add star", do: () => star(one.path, !ui.state.stars.includes(one.path)) },
    ui.hits && one && { label: "Show in its folder", do: () => go("folder", one.path.slice(0, one.path.lastIndexOf("/")) || "/", { focus: one.path }) },
    !ui.info.phone && { label: list.length > 1 ? "Copy paths" : "Copy path", do: async () => { await attempt(() => call("copyPath", list.map((e) => e.path))); toast("Copied."); } },
    { label: "Details", key: "Alt Enter", do: () => details(list.map((e) => e.path)) }].filter(Boolean);
}
function drawBars() {
  const list = chosen();
  $("picked").hidden = !list.length || ui.view === "places";
  if (list.length) {
    const all = actions().filter((a) => !["Open", "Look", "Copy path", "Copy paths"].includes(a.label));
    const first = narrow() ? 3 : 6;
    $("picked").replaceChildren(iconButton("close", "Choose nothing", () => choose([])), h("b", { className: "grow" }, narrow() ? String(list.length) : `${list.length} chosen`), ...all.slice(0, first).map((a) => button(a.label, a.do, "plain")), ...(all.length > first ? [iconButton("more", "More for these files", (e) => { const r = e.currentTarget.getBoundingClientRect(); menu(all.slice(first), r.left, r.top - 48 * (all.length - first) - 24); })] : []));
  }
  $("paste").hidden = !ui.clip;
  if (ui.clip) $("paste").replaceChildren(h("span", { className: "grow" }, h("b", {}, count(ui.clip.paths.length, "item")), ` to ${ui.clip.action}. Open the folder where ${ui.clip.paths.length === 1 ? "it goes" : "they go"}.`), button("Cancel", () => { ui.clip = null; draw({ keep: true }); }, "plain"), button(ui.clip.action === "copy" ? "Copy here" : "Move here", paste, "main", { disabled: ui.view !== "folder" || !ui.writable }));
}

const canLook = (e) => !e.dir && !e.broken && !e.special && (shell.canPicture.test(e.name) || (TEXT.test(e.name) || !ext(e.name)));
function openEntry(e) {
  if (ui.view === "bin") { toast("Put it back first to open it."); return; }
  if (e.dir) { go("folder", e.path); return; }
  if (e.broken || e.special) { toast(e.broken ? "This link points to something that is gone." : "This is a device or socket, not a file."); return; }
  if (ui.info.phone && canLook(e)) look(e);
  else attempt(() => call("open", e.path));
}
/** Quick look: pictures, one after the other, and the start of a text file. */
async function look(e) {
  const other = ["Open in another app", () => { attempt(() => call("open", e.path)); }];
  if (!shell.canPicture.test(e.name)) {
    const t = await attempt(() => call("text", e.path));
    if (t) await sheet(e.name, [t.cut && h("p", { className: "muted" }, "This is the first part of a long file."), h("pre", { tabIndex: 0 }, t.text || "This file is empty.")].filter(Boolean), [other, ["Close", null]], { wide: true });
    return;
  }
  const all = ui.shown.filter((x) => !x.dir && !x.broken && shell.canPicture.test(x.name));
  let i = all.indexOf(e);
  const img = h("img", { className: "look", alt: "" });
  const show = async (n) => {
    if (n < 0 || n >= all.length) return;
    i = n;
    e = all[i];
    const mine = e;
    img.alt = e.name;
    const title = $("sheetTitle");
    if (title) title.textContent = e.name;
    const url = await attempt(() => shell.picture(e.path, false));
    if (url && mine === e) img.src = url;
  };
  const wait = sheet(e.name, img, [other, ["Close", null]], { wide: true, className: "photo", top: all.length > 1 ? [iconButton("back", "Previous picture", () => show(i - 1)), iconButton("next", "Next picture", () => show(i + 1))] : [], onkey: (k) => { if (k.key === "ArrowLeft") show(i - 1); if (k.key === "ArrowRight") show(i + 1); } });
  show(i);
  await wait;
}

// ---------- jobs ----------
let working = false;
/** Runs a job with the progress bar, then says how it went. */
async function job(label, work) {
  if (working) { toast("Wait until the other job is done, or stop it."); return null; }
  working = true;
  const bar = h("progress", { max: 1, "aria-label": label });
  const text = h("span", {}, `${label}…`);
  $("job").replaceChildren(h("div", { className: "grow" }, text, bar), button("Stop", () => { text.textContent = "Stopping…"; call("stop"); }));
  const timer = setTimeout(() => { $("job").hidden = false; }, 250); // quick jobs do not flash a bar
  ui.progress = (p) => { bar.value = p.all ? Math.min(1, p.bytes / p.all) : p.total ? p.done / p.total : 0; text.textContent = `${label} ${p.name}${p.all ? ` · ${size(p.bytes)} of ${size(p.all)}` : p.total > 1 ? ` · ${p.done} of ${p.total}` : ""}`; };
  let r = null;
  try { r = await work(); } catch (e) { toast(e.message); }
  clearTimeout(timer);
  ui.progress = null;
  $("job").hidden = true;
  working = false;
  await refresh();
  if (r) report(r);
  return r;
}
function report(r) {
  const said = `${count(r.done, "item")} ${WORDS[r.action]}${r.stopped ? ", then stopped" : ""}${r.skipped ? `, ${r.skipped} skipped` : ""}.`;
  const back = r.id ? ["Undo", () => undo(r.id)] : null;
  const wrong = [...r.failed, ...r.notes];
  if (!wrong.length) { toast(said, back); return; }
  sheet(r.failed.length ? `${count(r.failed.length, "item")} left alone` : "Done, with a note", [h("p", {}, said), h("ul", { className: "lines" }, wrong.slice(0, 200).map((f) => h("li", {}, h("div", { className: "grow" }, h("div", { className: "path" }, near(f.path)), h("div", { className: "muted" }, f.note)))))], [...(r.id ? [["Undo the rest", () => { undo(r.id); return null; }]] : []), ["Close", null, "main"]]);
}

function clip(action) {
  ui.clip = { action, paths: chosen().map((e) => e.path) };
  ui.chosen.clear();
  draw({ keep: true });
}
async function paste() {
  if (!ui.clip || ui.view !== "folder" || !ui.writable) return;
  const { action, paths } = ui.clip;
  const dest = ui.path;
  const plan = await attempt(() => call("check", action, paths, dest));
  if (!plan) return;
  if (!plan.items.length) { report({ action, done: 0, skipped: 0, failed: plan.refused, notes: [], id: "" }); return; }
  let clash = "both";
  const verb = `${action === "copy" ? "Copy" : "Move"} ${count(plan.items.length, "item")}`;
  if (plan.crossings.length || plan.clashes.length) {
    const from = [...new Set(plan.crossings.flatMap((c) => c.from))].map((v) => VAULTS[v]).join(" and ");
    const pick = (value, label) => h("label", { className: "pick" }, h("input", { type: "radio", name: "clash", value, checked: value === "both", onchange: () => { clash = value; } }), label);
    const yes = await sheet(plan.crossings.length ? "Cross the Membrane?" : "Same name is already there", [
      plan.crossings.length > 0 && h("div", { className: "wall" }, h("b", {}, `${from} to ${VAULTS[plan.to]}`), h("p", {}, `${count(plan.crossings.length, "item")} would leave one vault and enter another. This approval is for this time only.`)),
      plan.clashes.length > 0 && h("fieldset", {}, h("legend", {}, `${count(plan.clashes.length, "item")} with a name that is taken: ${plan.clashes.slice(0, 3).join(", ")}${plan.clashes.length > 3 ? "…" : ""}`), pick("both", "Keep both, and number the new one"), pick("skip", "Leave these out"), pick("replace", "Replace, and put the old one in the bin")),
    ].filter(Boolean), [["Cancel", null], plan.crossings.length ? [`Approve crossing and ${verb.toLowerCase()}`, true, "gold"] : [verb, true, "main"]]);
    if (!yes) return;
  }
  const r = await job(action === "copy" ? "Copying" : "Moving", () => call("transfer", action, paths, dest, { clash, allowCrossing: plan.crossings.length > 0 }));
  if (r && action === "move") ui.clip = null;
  if (r && action === "copy" && !r.stopped) ui.clip = null;
  drawBars();
}
const bin = (list) => job("Binning", () => call("bin", list.map((e) => e.path)));
const undo = (id, only) => job("Putting back", () => call("undo", id, only || null));
const restore = (list) => job("Putting back", () => call("restore", list.map((e) => e.id)));
async function erase(list) {
  if (await sheet(`Delete ${count(list.length, "item")} for good?`, h("p", {}, "This cannot be undone."), [["Cancel", null], ["Delete for good", true, "main"]])) job("Deleting", () => call("erase", list.map((e) => e.id)));
}
async function rename(e) {
  const name = await askName("Rename", e.name, "Rename", { stem: !e.dir });
  if (!name || name === e.name) return;
  const r = await attempt(() => call("rename", e.path, name));
  if (!r) return;
  await go(ui.view, ui.path, { remember: false, focus: `${e.path.slice(0, e.path.lastIndexOf("/"))}/${name}` });
  toast(`Renamed to ${name}.`, ["Undo", () => undo(r.id)]);
}
async function make(folder) {
  if (!ui.writable || ui.view !== "folder") return;
  const name = await askName(folder ? "New folder" : "New text file", folder ? "New folder" : "New file.txt", "Make", { stem: true });
  if (!name) return;
  const r = await attempt(() => call("make", ui.path, name, folder));
  if (r) go("folder", ui.path, { remember: false, focus: r.path });
}
async function star(path, on) { await attempt(() => call("star", path, on)); ui.state = await call("state"); draw({ keep: true }); }
async function setVault(vault, path) {
  const r = await attempt(async () => { await call("vault", vault, path); return true; });
  if (!r) return;
  ui.state = await call("state");
  await refresh();
  toast(path ? `This folder is now the ${VAULTS[vault]} vault.` : `${VAULTS[vault]} has no folder now. The files stay where they are.`);
}
async function offerVault(vault) {
  const here = ui.view === "folder" && ui.up;
  const yes = await sheet(`${VAULTS[vault]} has no folder yet`, h("p", {}, here ? `Use the folder that is open now, ${near(ui.path)}? No files are moved.` : `Open the folder that holds this vault. Then choose Use as ${VAULTS[vault]} from the More button.`), here ? [["Cancel", null], [`Use ${leaf(ui.path)}`, true, "main"]] : [["Close", null, "main"]]);
  if (yes) setVault(vault, ui.path);
}
async function details(paths) {
  const d = await attempt(() => call("details", paths));
  if (!d) return;
  const facts = [d.path && ["Place", h("span", { className: "path" }, d.path)], ["Size", `${size(d.bytes)}${d.dir || paths.length > 1 ? ` in ${count(d.files, "file")} and ${count(d.folders, "folder")}` : ` (${d.bytes.toLocaleString()} bytes)`}${d.cut ? ", still counting when it stopped" : ""}`], d.closed && ["Not counted", `${count(d.closed, "item")} could not be opened`], d.mtime && ["Changed", new Date(d.mtime).toLocaleString()], d.path && ["Vault", d.vault ? VAULTS[d.vault] : "None"], d.mode && ["Permissions", d.mode], d.target && ["Links to", h("span", { className: "path" }, d.target)]].filter(Boolean);
  sheet(d.name || count(paths.length, "item"), h("dl", {}, facts.flatMap(([a, b]) => [h("dt", {}, a), h("dd", {}, b)])), [["Close", null, "main"]]);
}
/** One-time sorting of the open folder. Rules and schedules are what Symbiote Sorter is for. */
async function tidy() {
  let by = "kind";
  const box = h("div", {});
  let plan = null;
  const fill = async () => {
    const mine = by;
    box.replaceChildren(h("p", { className: "muted" }, "Looking…"));
    const p = await attempt(() => call("tidyList", ui.path, by));
    if (mine !== by) return;
    if (!p) { closeSheet(null); return; }
    plan = p;
    const go = $("sheet").querySelector(".foot button:last-child");
    go.disabled = !p.files.length;
    go.textContent = p.files.length ? `Move ${count(p.files.length, "file")}` : "Nothing to move";
    const groups = Map.groupBy ? Map.groupBy(p.files, (f) => f.to) : p.files.reduce((m, f) => m.set(f.to, [...(m.get(f.to) || []), f]), new Map());
    box.replaceChildren(h("ul", { className: "lines" }, [...groups].map(([to, files]) => h("li", {}, h("div", { className: "grow" }, h("b", {}, to), h("div", { className: "muted" }, `${files.slice(0, 4).map((f) => f.name).join(", ")}${files.length > 4 ? ` and ${files.length - 4} more` : ""}`)), h("span", { className: "muted" }, count(files.length, "file")))),
      p.stay.length > 0 && h("li", {}, h("div", { className: "grow" }, h("b", {}, "Left where they are"), p.stay.slice(0, 6).map((s) => h("div", { className: "muted" }, `${s.name}: ${s.note.toLowerCase()}`)), p.stay.length > 6 && h("div", { className: "muted" }, `and ${p.stay.length - 6} more`)))));
  };
  const pick = (value, label) => h("label", { className: "pick" }, h("input", { type: "radio", name: "by", value, checked: value === by, onchange: () => { by = value; fill(); } }), label);
  const wait = sheet("Tidy this folder", [h("fieldset", {}, h("legend", {}, "Move the files here into folders by"), pick("kind", "Kind, such as Pictures and Documents"), pick("month", "Month, such as 2026-12")), box, ui.info.sorter && h("p", { className: "muted" }, "For rules that run by themselves, use Symbiote Sorter.")].filter(Boolean), [["Cancel", null], ["Looking…", () => plan?.id, "main"]]);
  fill();
  const id = await wait;
  if (id) job("Tidying", () => call("tidy", id));
}

// ---------- keys, back button and events ----------
document.addEventListener("keydown", (e) => {
  if ($("sheet").open || $("menu").matches(":popover-open")) return;
  const typing = e.target.matches("input,select");
  const ctrl = e.ctrlKey || e.metaKey;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const hit = (f) => { e.preventDefault(); f(); };
  if (ctrl && key === "f") return hit(() => { $("words").focus(); $("words").select(); });
  if (e.altKey && key === "ArrowLeft") return hit(goBack);
  if (e.altKey && key === "ArrowRight") return hit(() => step(ui.ahead, ui.back));
  if (e.altKey && key === "ArrowUp") return hit(() => ui.up && go("folder", ui.up, { focus: ui.path }));
  if (key === "F5" || (ctrl && key === "r")) return hit(refresh);
  if (typing || ui.view === "history" || ui.view === "places") return undefined;
  const one = chosen().length === 1 ? chosen()[0] : null;
  if (ctrl && e.shiftKey && key === "n") return hit(() => make(true));
  if (ctrl && key === "a") return hit(() => choose(ui.shown.map((x) => x.path)));
  if (ctrl && key === "h") return hit(async () => { ui.state.view.hidden = !ui.state.view.hidden; await call("view", { hidden: ui.state.view.hidden }); draw({ keep: true }); });
  if (ui.view === "folder" && ctrl && key === "c" && ui.chosen.size) return hit(() => clip("copy"));
  if (ui.view === "folder" && ctrl && key === "x" && ui.chosen.size) return hit(() => clip("move"));
  if (ctrl && key === "v") return hit(paste);
  if (key === "Delete" && ui.chosen.size) return hit(() => (ui.view === "bin" ? erase(chosen()) : bin(chosen())));
  if (key === "F2" && one && ui.view === "folder") return hit(() => rename(one));
  if (key === "Backspace") return hit(() => ui.up && go("folder", ui.up, { focus: ui.path }));
  if (key === "Escape") return hit(() => { if (ui.chosen.size) choose([]); else if (ui.clip) { ui.clip = null; draw({ keep: true }); } });
  if (e.target !== $("list") && e.target !== document.body && e.target !== $("main")) return undefined; // a button has its own keys
  if (key === "Enter" && one) return hit(() => (e.altKey ? details([one.path]) : openEntry(one)));
  if (key === " " && ctrl && ui.shown[ui.at]) return hit(() => toggle(ui.shown[ui.at].path));
  if (key === " " && one) return hit(() => (canLook(one) && ui.view === "folder" ? look(one) : ui.view === "folder" && details([one.path])));
  const across = $("list").classList.contains("grid") ? getComputedStyle($("list").querySelector(".items")).gridTemplateColumns.split(" ").length : 1;
  const by = { ArrowDown: across, ArrowUp: -across, ...(across > 1 ? { ArrowRight: 1, ArrowLeft: -1 } : {}), PageDown: across * 10, PageUp: -across * 10 }[key];
  if (by) return hit(() => moveTo(ui.at < 0 ? 0 : ui.at + by, { extend: e.shiftKey, keep: ctrl }));
  if (key === "Home" || key === "End") return hit(() => moveTo(key === "Home" ? 0 : ui.shown.length - 1, { extend: e.shiftKey }));
  if (key.length === 1 && !ctrl && !e.altKey) return hit(() => { // type a name to jump to it
    clearTimeout(ui.typeTimer);
    ui.typed = (ui.typed || "") + key;
    ui.typeTimer = setTimeout(() => { ui.typed = ""; }, 900);
    const i = ui.shown.findIndex((x) => x.name.toLowerCase().startsWith(ui.typed));
    if (i >= 0) moveTo(i);
  });
  return undefined;
});
addEventListener("mouseup", (e) => { if (e.button === 3) goBack(); if (e.button === 4) step(ui.ahead, ui.back); });

/** Android's back button: close what is open, then go up, then leave. */
function phoneBack() {
  if ($("menu").matches(":popover-open")) $("menu").hidePopover();
  else if ($("sheet").open) closeSheet(null);
  else if (ui.chosen.size) choose([]);
  else if (ui.hits) { $("words").value = ""; find(); }
  else if (ui.back.length) goBack();
  else if (ui.view !== "places" && narrow()) go("places", "", { remember: false });
  else call("exit");
}
shell.on(async (m) => {
  if (m.kind === "progress") ui.progress?.(m);
  if (!ui.info) return;
  if (m.kind === "back") phoneBack();
  if (m.kind === "go") { closeSheet(null); go("folder", m.path); }
  if (m.kind === "changed" && m.path === ui.path && ui.view === "folder" && !ui.hits && !working) refresh();
  if (m.kind === "resume" && !working) { const had = ui.info.access; ui.info = await call("info"); if (!ui.info.access) askAccess(); else if (!had) start(); else { ui.places = await call("places"); if (!$("sheet").open) refresh(); } }
});
addEventListener("focus", async () => { if (ui.info?.access && !ui.info.phone) { ui.places = await call("places"); drawPlaces(); } });
matchMedia("(max-width:760px)").addEventListener("change", (e) => { if (!ui.state) return; if (!e.matches && ui.view === "places") go("folder", ui.places.folders[0].path, { remember: false }); else draw({ keep: true }); });

function askAccess() {
  document.body.classList.remove("at-places");
  $("find").hidden = true;
  $("tools").replaceChildren();
  $("list").replaceChildren(empty("Let Symbiote Files see your files", "Android asks for this once. Turn on “All files access” on the next screen, then come back. The app has no internet permission, so files cannot leave the phone through it.", button("Open the setting", () => attempt(() => call("askAccess")), "main")));
}
async function start() {
  ui.info = await call("info");
  if (!ui.info.access) { askAccess(); return; }
  [ui.state, ui.places] = await Promise.all([call("state"), call("places")]);
  $("menuPlaces").replaceChildren(icon("menu"));
  $("menuPlaces").onclick = () => go("places");
  if (narrow() && !ui.info.start) await go("places", "", { remember: false });
  else if (!(await go("folder", ui.info.start || ui.places.folders[0].path, { remember: false }))) await go("folder", ui.places.folders[0].path, { remember: false });
  $("list").focus();
}
start().catch((e) => toast(e.message));
