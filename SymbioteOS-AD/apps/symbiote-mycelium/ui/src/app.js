// Symbiote Mycelium: the window of the desktop app and of the phone app. `notesShell` is the only way out of it
// (desktop/preload.cjs on the computer, android/shell.js on the phone).
import { $, ago, ask, cell, icon, menu, sheet, toast, when } from "./bits.js";
import { createEditor, find as findInNote, indent, insert, lineStart, redraw, wrap } from "./editor.js";
import { createGraph } from "./graph.js";
import { Vault } from "./model.js";
import { boardFile, yamlValue } from "./boards.js";
import { esc, facts, render } from "./read.js";
import { base as showBase, lazyPictures } from "./views.js";
import { baseOf, cleanName, coverOf, dayOf, dirOf, doneReminder, fillTemplate, frontMatter, getProp, headingsIn, iconOf, join, nameOf, parseRepeat, setProps, parseWhen, stampOf, tasksIn, toggleTask } from "./text.js";
import { addLine, agenda, alerts, briefOf, eventLine, isCalendar, planTask, shiftDay, swapLine } from "./plan.js";
import { askAI, github, programEvent } from "./tools.js";

const shell = window.notesShell, call = (name, ...args) => shell.call(name, ...args);
const keep = {
  get(key, or) { try { return JSON.parse(localStorage.getItem(`notes.${key}`)) ?? or; } catch { return or; } },
  set(key, value) { try { localStorage.setItem(`notes.${key}`, JSON.stringify(value)); } catch { /* full or off: only a convenience */ } },
};

let info, vaults = {}, v = "os";
let at = { view: "today" }, past = [], ahead = [];
let cur = null; // the open note: { v, path (null until it has a name), folder, conflict }
let dirty = false, saveTimer = 0, reading = false, query = "", side = "files", showDone = false, folderShown = "";
let source = false; // a .base file opens as its view; the pen shows its text
let forCover = false; // the next picture that is picked becomes the cover
let ed, graph, tabs = {}, shownDay = dayOf(new Date());
// The editor works with \n; a note that came with Windows line ends keeps them.
const typed = () => (cur?.crlf ? ed.text().replace(/\n/g, "\r\n") : ed.text());
const plainEnds = (text) => text.replace(/\r\n/g, "\n");
const vault = () => vaults[v], phone = () => document.body.dataset.form === "phone", mobile = () => info.platform === "phone";
const isBase = (p) => /\.base$/i.test(p || "");
/** Reading: the note as a page, or a .base file as its view. */
const reads = () => (isBase(cur?.path) ? !source : reading);
const vaultInfo = (id = v) => info.vaults.find((x) => x.id === id);
const short = (p) => (info.home && p.startsWith(info.home) ? `~${p.slice(info.home.length)}` || "~" : p);

// ---------- moving around ----------
const same = (a, b) => a.view === b.view && a.v === b.v && a.path === b.path;
async function go(to, { back = false } = {}) {
  const next = { v, ...to };
  await leave(next);
  if (!back && !same(at, next)) { past.push(at); ahead = []; if (past.length > 100) past.shift(); }
  at = next;
  if (next.v !== v) setVault(next.v);
  draw();
}
async function goBack() {
  while (past.length) {
    const p = past.pop();
    if (p.view === "note" && !vaults[p.v]?.get(p.path)) continue;
    if (same(p, at)) continue;
    ahead.push(at);
    return go(p, { back: true });
  }
  if (at.view !== "today") return go({ view: "today" }, { back: true });
  if (mobile()) call("exit");
}
async function goForward() { const p = ahead.pop(); if (p && (p.view !== "note" || vaults[p.v]?.get(p.path))) { past.push(at); return go(p, { back: true }); } }
function setVault(id) {
  v = id; keep.set("vault", id);
  document.body.dataset.vault = id;
  query = ""; folderShown = "";
}
async function openNote(path, { head, pos, tab = false, inVault = v } = {}) {
  const V = vaults[inVault];
  if (!V?.get(path)) return toast("That note is not here any more.");
  if (cur?.path !== path || cur.v !== inVault) {
    await leave({ view: "note", v: inVault, path });
    if (!V.get(path)) return;
    const list = (tabs[inVault] ||= []);
    if (!list.includes(path)) { const i = list.indexOf(cur?.v === inVault ? cur.path : null); if (tab || i < 0) list.push(path); else list[i] = path; }
    source = false;
    cur = { v: inVault, path, folder: dirOf(path), crlf: V.get(path).text.includes("\r\n") };
    ed.open(plainEnds(V.get(path).text));
    dirty = false;
    keep.set(`last.${inVault}`, path);
  }
  await go({ view: "note", v: inVault, path });
  if (head) { const h = headingsIn(ed.text()).find((x) => x.text.toLowerCase() === head.split("#").pop().toLowerCase()); if (h) pos = h.at; }
  if (pos !== undefined) reads() ? scrollRead(pos) : ed.goTo(pos);
  else $("#page").scrollTop = 0;
}
function scrollRead(pos) {
  const n = headingsIn(ed.text()).filter((h) => h.at <= pos).length;
  [...$("#read").querySelectorAll("h1,h2,h3,h4,h5,h6")].filter((h) => !h.closest(".embed"))[n - 1]?.scrollIntoView({ block: "start" });
}
/** A note that gets its file when it has something in it. */
async function newNote({ folder, text = "", title = "", focus = "text" } = {}) {
  if (!vault().ready) return;
  await leave({ view: "note" });
  cur = { v, path: null, folder: folder ?? (at.view === "notes" && folderShown ? folderShown : vault().inbox()) };
  ed.open(text, text.length);
  dirty = false; // or the change of screens below would save it and close it
  reading = false;
  await go({ view: "note", path: null });
  $("#title").value = title;
  if (/[^\s[\]-]/.test(text)) edited();
  if (focus === "title") $("#title").focus(); else ed.view.focus();
}
async function openLink(target, from = cur?.path || "", options = {}) {
  const [name, ...heads] = target.split("#"), head = heads.join("#"), V = vault();
  if (!name) return openNote(from, { head, pos: undefined });
  const path = V.resolve(name, from);
  if (path && V.get(path)) return openNote(path, { head, ...options });
  if (path) return showPicture(path);
  const parts = name.replace(/\.md$/i, "").split("/").map(cleanName).filter(Boolean);
  if (!parts.length) return;
  const title = parts.pop();
  if (!(await ask({ title: `Write “${title}”?`, text: "No note has this name yet.", yes: "Make the note" }))) return;
  const made = V.freePath(parts.length ? parts.join("/") : V.inbox(), title);
  await guard(async () => { await V.save(made, ""); await openNote(made); refreshSide(); });
}
function follow({ note, href, tag }, event) {
  if (tag) return searchFor(`#${tag}`);
  if (note !== undefined) return openLink(note, cur?.path || "", { tab: !!event && (event.ctrlKey || event.metaKey || event.button === 1) });
  if (/^(https?|mailto):/i.test(href)) return guard(() => call("web", href));
  if (/^www\./i.test(href)) return guard(() => call("web", `https://${href}`));
  let to = href; try { to = decodeURI(href); } catch { /* as written */ }
  return openLink(to);
}
function searchFor(text) { query = text; if (phone()) go({ view: "search" }); else { side = "search"; drawSide(); } }
async function showPicture(path) {
  const src = await call("picture", v, path).catch((e) => { toast(e.message); return ""; });
  if (src) sheet(`<img src="${src}" alt="${esc(path)}"><p class="mono">${esc(path)}</p>`, null, "wide");
}
async function guard(job) { try { return await job(); } catch (e) { toast(e.message); } }

// ---------- saving ----------
const state = (text) => { const s = $("#state"); if (s) s.textContent = text; };
function edited() {
  dirty = true;
  state("Editing");
  if (!cur.path) keep.set("draft", { v: cur.v, folder: cur.folder, title: $("#title").value, text: ed.text() });
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { if (cur?.path || $("#title").value.trim() || /\S.*\n/.test(ed.text())) save(); }, 700);
}
/** Write the open note. A new note gets its name from its title or its first line. */
async function save({ name = true } = {}) {
  clearTimeout(saveTimer);
  if (!dirty || !cur || cur.conflict) return !dirty;
  const note = cur, V = vaults[note.v], text = typed();
  if (!note.path) {
    const f = frontMatter(text), title = $("#title").value.trim() || (f ? text.slice(f.end) : text).split("\n").map((l) => l.replace(/^\s*(#{1,6}\s+|[-*+]\s+(\[.\]\s*)?|\d+[.)]\s+|>\s*)/, "").replace(/[*_`~]|==/g, "").trim()).find(Boolean);
    if (!title && !text.trim()) { dirty = false; keep.set("draft", null); return true; }
    if (!name) return false;
    note.path = V.freePath(note.folder, title?.slice(0, 60) || `Note ${stampOf(new Date()).replace("T", " ").replace(":", "")}`);
    (tabs[note.v] ||= []).push(note.path);
    if (at.view === "note" && !at.path) at.path = note.path;
    if (cur === note && document.activeElement !== $("#title")) $("#title").value = nameOf(note.path);
  }
  dirty = false;
  try {
    const r = await V.save(note.path, text);
    if (r.conflict !== undefined) { if (cur === note) { note.conflict = r.conflict; dirty = true; banner(); } else await keepBoth(note, text); return false; }
    keep.set("draft", null);
    if (cur === note && !dirty) state("Saved");
    sendReminders(); refreshSide(); drawMeta(); drawRight(); if (cur && at.view === "note") drawLook();
    return true;
  } catch (e) { if (cur === note) { dirty = true; state("Not saved"); } toast(`Not saved: ${e.message}`); return false; }
}
async function keepBoth(note, text) {
  const V = vaults[note.v], path = V.freePath(dirOf(note.path), `${nameOf(note.path)} (my changes ${stampOf(new Date()).replace("T", " ").replace(":", "")})`);
  await V.save(path, text);
  toast(`Your changes are in “${nameOf(path)}”.`, { label: "Open", run: () => openNote(path, { inVault: note.v }) });
}
/** Before another screen or note takes over: nothing typed may be lost. */
async function leave(next) {
  if (!cur || (next.view === "note" && next.path && next.path === cur.path && (next.v || v) === cur.v)) return;
  if (next.view === "note" && next.path === null && cur.path === null && !dirty) return;
  if (cur.conflict) { await guard(() => keepBoth(cur, typed())); dirty = false; }
  else if (dirty && !(await save())) throw new Error("The open note could not be saved, so it stays open.");
  await titleDone();
  if (next.view !== "note" || next.path !== cur.path) cur = null;
}
function banner() {
  const b = $("#banner");
  b.hidden = !cur?.conflict && cur?.conflict !== "";
  if (!b.hidden) b.innerHTML = `<span>This note also changed in another app.</span><button class="btn small" data-do="mine">Keep mine</button><button class="btn small" data-do="theirs">Use the other</button><button class="btn small" data-do="both">Keep both</button>`;
}
async function reload(id = v) {
  const V = vaults[id];
  if (!vaultInfo(id)?.path) return;
  try {
    const touched = await V.refresh();
    if (cur?.v === id && cur.path && touched.includes(cur.path)) {
      const now = V.get(cur.path);
      if (!now) { if (dirty) { cur.path = null; await save(); } else { tabs[id] = (tabs[id] || []).filter((p) => p !== cur.path); cur = null; at = { view: "notes", v: id }; draw(); } }
      else if (now.text !== typed()) { if (dirty) { cur.conflict = now.text; banner(); } else { ed.replace(plainEnds(now.text)); drawNote(); } }
    }
    if (touched.length) { sendReminders(); if (id === v) { refreshSide(); drawRight(); if (at.view === "note" && !$("dialog[open]")) redrawBases(); if (at.view !== "note" && !$("#screen input:focus") && !$("dialog[open]")) { const y = $("#screen").scrollTop; draw(); $("#screen").scrollTop = y; } } }
  } catch (e) { V.error = e.message; if (id === v && !V.ready) draw(); }
}
const reloadAll = () => Promise.all(Object.keys(vaults).map(reload));
let lastReminders = "";
function sendReminders() {
  const all = info.vaults.filter((x) => !x.away).map((x) => vaults[x.id]);
  const list = [...all.flatMap((V) => V.reminders()), ...alerts(all, { briefAt: info.briefAt || "" })], now = JSON.stringify(list);
  if (now !== lastReminders) { lastReminders = now; call("reminders", list).catch(() => {}); }
}

// ---------- the note screen ----------
function drawNote() {
  const V = vaults[cur.v], note = cur.path && V.get(cur.path), base = isBase(cur.path), read = reads();
  $("#title").value = cur.path ? nameOf(cur.path).replace(/\.base$/i, "") : $("#title").value;
  $("#notebar").innerHTML = `<button class="ib" data-do="back" title="Back (Alt+Left)" aria-label="Back">${icon("back")}</button><span class="crumb">${esc(cur.folder ? cur.folder.split("/").join(" / ") : vaultInfo(cur.v).name)}</span><span id="state" class="mono" role="status"></span>
    <button class="ib" data-do="remind" title="Reminder" aria-label="Reminder"${base ? " hidden" : ""}>${icon("bell")}</button>
    <button class="ib" data-do="reading" aria-pressed="${read}" title="${read ? "Write" : "Read"} (Ctrl+E)" aria-label="${read ? "Write" : "Read"}">${icon(read ? "pen" : "eye")}</button>
    <button class="ib" data-do="notemenu" title="More" aria-label="More">${icon("more")}</button>`;
  $("#edit").hidden = read; $("#read").hidden = !read; $("#note").classList.toggle("wide", base && read);
  $("#tools").hidden = !phone() || read || !ed.view.hasFocus;
  if (read) drawRead(note);
  drawLook(); banner(); drawMeta(); drawRight();
}
/** The page's icon and cover, from the text as it is now. */
let coverShown = "";
function drawLook() {
  const V = vaults[cur.v], text = ed.text(), i = iconOf(text), target = coverOf(text), path = (target && V.resolve(target, cur.path || "")) || "", key = path && `${cur.v}/${path}/${V.pictures.get(path)}`;
  $("#icon").textContent = i; $("#icon").hidden = !i;
  if (key === coverShown) return;
  coverShown = key;
  $("#cover").hidden = true;
  if (path) call("picture", V.id, path).then((src) => { if (coverShown === key) { $("#cover img").src = src; $("#cover").hidden = false; } }, () => {});
}
const redrawBases = () => document.querySelectorAll("#read .base").forEach((b) => b.redraw?.());
function drawRead(note) {
  const V = vaults[cur.v], text = ed.text(), path = cur.path || "", el = $("#read");
  const ctx = {
    path, text, find: (t, from = path) => V.resolve(t, from), exists: (t) => !t || !!V.resolve(t, path), note: (p) => V.get(p)?.text || "", files: () => V.list(),
    picture: (t, from = path) => { const p = V.resolve(t, from); return p ? call("picture", V.id, p) : Promise.resolve(""); },
    shown: (p) => keep.get(`view.${V.id}.${p}`, ""), show: (p, name) => keep.set(`view.${V.id}.${p}`, name), open: (p) => openNote(p),
    set: async (p, props) => { if (p === cur?.path) await change((t) => setProps(t, props)); else await guard(async () => { await V.edit(p, (t) => setProps(t, props)); sendReminders(); refreshSide(); }); redrawBases(); },
    create: newCard,
    tick: (i) => { const t = tasksIn(ed.text())[i]; const next = t && toggleTask(ed.text(), t.line, t.raw); if (next) { ed.replace(next); edited(); save().then(() => drawRead(V.get(cur.path))); } },
  };
  if (isBase(path)) { el.innerHTML = "<div></div>"; showBase(el.firstChild, path, "", ctx); } else { render(el, ctx); const h = $("h1", el); if (h && h === el.firstElementChild && h.textContent.trim() === $("#title").value) h.className = "same"; el.insertAdjacentHTML("afterbegin", facts(text)); }
}
/** A new note that fits the view it was made in. The board stays open. */
async function newCard({ folder, tags, props }) {
  const V = vault(), name = cleanName(await ask({ title: "New card", value: "", yes: "Add" }) || "");
  if (!name) return;
  await guard(async () => {
    const path = V.freePath(folder, name), values = Object.fromEntries(Object.entries(props).map(([k, x]) => [k, yamlValue(x)]).filter(([, x]) => x !== null));
    await V.save(path, setProps(`\n# ${name}\n`, { type: "note", created: dayOf(new Date()), ...(tags.length ? { tags: `[${tags.join(", ")}]` } : {}), ...values }));
    refreshSide(); redrawBases();
    toast(`“${nameOf(path)}” is added.`, { label: "Open", run: () => openNote(path) });
  });
}
/** A board is a .base file. A new one gets its own folder; `here` shows the notes of a folder that is there already. */
async function newBoard(here = "") {
  const V = vault();
  if (!V?.ready) return;
  const name = here ? baseOf(here) : cleanName(await ask({ title: "New board", text: "It gets its own folder. Every note in that folder is a card.", value: "", yes: "Make the board" }) || "");
  if (!name) return;
  const folder = here || join(at.view === "notes" ? folderShown : "", name), path = join(folder, `${name}.base`);
  await guard(async () => { if (!V.get(path)) { await V.save(path, boardFile(folder)); await V.refresh(); } await openNote(path); refreshSide(); });
}
async function pageIcon() {
  const now = getProp(ed.text(), "icon"), some = "📌 💡 📓 📖 🌿 🌹 🕯️ ☕ 🧪 📦 🛒 📷 🎨 🏠 ✅ ⭐ ◈ ✦ ❦ ⚱ ◉ ◐ ◇ ⟡".split(" ");
  const got = await sheet(`<form method="dialog"><h2>Page icon</h2><div class="icons">${some.map((i) => `<button type="button" data-pick="${i}" aria-label="${i}">${i}</button>`).join("")}</div><label>Or type an emoji or symbol<input name="v" value="${esc(iconOf(ed.text()))}" autocomplete="off" maxlength="12"></label>
    <div class="row end">${now ? '<button type="button" class="btn" data-off>Take off</button>' : ""}<button type="button" class="btn" data-no>Cancel</button><button class="btn main">Save</button></div></form>`, (d, done) => {
    $("[data-no]", d).onclick = () => done(null); if (now) $("[data-off]", d).onclick = () => done("");
    $("form", d).onsubmit = (e) => { e.preventDefault(); done($("input", d).value.trim()); };
  });
  if (got === null || (got && !iconOf(`---\nicon: ${got}\n---\n`))) return got && toast("Use an emoji or a symbol.");
  await change((t) => setProps(t, { icon: got || null }));
}
async function pageCover() {
  const V = vault(), all = [...V.pictures.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const got = await sheet(`<h2>Cover</h2>${all.length ? `<input type="search" placeholder="Find a picture" aria-label="Find a picture"><div class="picks">${all.map((p) => `<button data-pick="${esc(p)}"><span class="pic"><img hidden alt="" data-src="${esc(p)}"></span><small>${esc(baseOf(p))}</small></button>`).join("")}</div>` : "<p>This vault has no pictures yet.</p>"}
    <div class="row end">${coverOf(ed.text()) ? '<button class="btn" data-pick="">Take off</button>' : ""}<button class="btn" data-no>Cancel</button><button class="btn main" data-file>Add a picture</button></div>`, (d, done) => {
    $("[data-no]", d).onclick = () => done(null);
    $("[data-file]", d).onclick = () => { done(null); forCover = true; $("#pickpicture").click(); };
    if (all.length) $("input", d).oninput = (e) => { const q = e.target.value.trim().toLowerCase(); for (const b of d.querySelectorAll(".picks button")) b.hidden = !b.dataset.pick.toLowerCase().includes(q); };
    lazyPictures(d, (p) => call("picture", V.id, p));
  }, "wide");
  if (got !== null) await setCover(got);
}
async function setCover(path) {
  const short = path && (vault().resolve(baseOf(path), cur?.path || "") === path ? baseOf(path) : path);
  await change((t) => setProps(t, { cover: path ? `"[[${short}]]"` : null }));
}
function drawMeta() {
  if (!cur || at.view !== "note") return;
  const note = cur.path && vaults[cur.v].get(cur.path);
  $("#meta").innerHTML = note ? `${note.pinned ? "Pinned · " : ""}Edited ${ago(note.time)}${note.remind ? ` · <button data-do="remind">${icon("bell")}${esc(when(note.remind.at))}${note.remind.repeat ? `, ${esc(note.remind.repeat)}` : ""}</button>` : ""}` : "New note";
}
function drawRight() {
  const open = at.view === "note" && cur?.path && !/\.base$/i.test(cur.path), desk = !phone();
  $("#right").hidden = !open || !desk || keep.get("right", true) === false;
  $("#under").innerHTML = "";
  if (!open) return;
  const V = vaults[cur.v], back = V.backlinks(cur.path), says = V.mentions(cur.path, back), heads = desk ? V.headings(cur.path) : [];
  const links = `<h3>Linked here</h3>${back.map((l) => `<button class="ref" data-do="open" data-path="${esc(l.path)}" data-at="${l.at}"><b>${esc(l.name)}</b><small>${esc(bare(l.line))}</small></button>`).join("") || '<p class="dim">No notes link here yet.</p>'}
    ${says.length ? `<h3>Named, not linked</h3>${says.map((l) => `<div class="ref"><button data-do="open" data-path="${esc(l.path)}" data-at="${l.at}"><b>${esc(l.name)}</b><small>${esc(l.line)}</small></button><button class="btn small" data-do="linkup" data-path="${esc(l.path)}" data-at="${l.at}" data-words="${esc(l.words)}">Link</button></div>`).join("")}` : ""}`;
  if (desk) $("#right").innerHTML = `${heads.length ? `<h3>Outline</h3><div class="outline">${heads.map((h) => `<button data-do="heading" data-at="${h.at}" style="padding-left:${(h.level - 1) * 12}px">${esc(h.text.replace(/[*_`]|\[\[|\]\]/g, ""))}</button>`).join("")}</div>` : ""}${links}`;
  else $("#under").innerHTML = back.length || says.length ? links : "";
}
async function titleDone() {
  if (!cur) return;
  const wanted = cleanName($("#title").value);
  if (!cur.path) { if (wanted && dirty) await save(); return; }
  const isBase = /\.base$/i.test(cur.path), old = nameOf(cur.path).replace(/\.base$/i, "");
  if (!wanted || wanted === old) { $("#title").value = old; return; }
  await relocate(cur.path, join(dirOf(cur.path), wanted + (isBase ? ".base" : ".md")));
}
async function relocate(from, to) {
  const V = vault();
  await save();
  try {
    const r = await V.move(from, to), next = (p) => (p === from ? to : p.startsWith(`${from}/`) ? to + p.slice(from.length) : p);
    tabs[v] = (tabs[v] || []).map(next);
    for (const h of [at, ...past, ...ahead]) if (h.v === v && h.path) h.path = next(h.path);
    if (cur?.path) { cur.path = next(cur.path); cur.folder = dirOf(cur.path); ed.replace(plainEnds(V.get(cur.path).text)); keep.set(`last.${v}`, cur.path); }
    if (folderShown) folderShown = next(folderShown);
    toast(r.failed.length ? `Moved, but links in ${r.failed.map(nameOf).join(", ")} could not be updated.` : r.links ? `Links in ${r.links} ${r.links === 1 ? "note" : "notes"} updated.` : "Moved.");
    sendReminders();
  } catch (e) { toast(e.message); }
  if (cur?.path) $("#title").value = nameOf(cur.path).replace(/\.base$/i, "");
  draw();
}
/** Change the open note's properties; a new note gets its file first. */
async function change(fn, path = cur?.path) {
  if (cur && (!path || path === cur.path)) {
    if (!cur.path) { if (!ed.text().trim() && !$("#title").value.trim()) { toast("Write something first."); return false; } dirty = true; }
    ed.replace(fn(ed.text())); dirty = true;
    const ok = await save();
    if (at.view === "note") drawNote();
    return ok;
  }
  return guard(async () => { await vault().edit(path, fn); sendReminders(); draw(); return true; });
}

// ---------- reminders ----------
async function remind(path = cur?.path) {
  const note = path && vault().get(path), now = new Date(), day = (n, h) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, h);
  const soon = new Date(+now + 3 * 3600000); soon.setMinutes(0, 0, 0);
  const quick = [["Later today", soon], ["This evening", day(0, 18)], ["Tomorrow morning", day(1, 9)], ["Next Monday", day(((8 - now.getDay()) % 7) || 7, 9)]].filter(([l, d]) => d > now && (l !== "Later today" || d.getDate() === now.getDate()));
  const repeat = note?.remind?.repeat || "", start = note?.remind?.at > now ? note.remind.at : day(1, 9);
  const names = [["", "Does not repeat"], ["daily", "Every day"], ["weekdays", "Every weekday"], ["weekly", "Every week"], ["monthly", "Every month"], ["yearly", "Every year"]];
  const picked = await sheet(`<form method="dialog"><h2>Remind me</h2><div class="row">${quick.map(([l], i) => `<button type="button" class="btn small" data-quick="${i}">${l}</button>`).join("")}</div>
    <label>Day and time<input type="datetime-local" name="at" value="${stampOf(start)}" required></label>
    <label>Repeat<select name="repeat">${names.map(([k, l]) => `<option value="${k}"${k === repeat ? " selected" : ""}>${l}</option>`).join("")}${repeat && !names.some(([k]) => k === repeat) ? `<option selected>${esc(repeat)}</option>` : ""}</select></label>
    <p class="dim">${mobile() ? "Your phone reminds you at this time." : "This computer reminds you while Symbiote Mycelium is open. The phone app reminds you any time, once it has this note."}</p>
    <div class="row end">${note?.remind ? '<button type="button" class="btn" data-pick="off">Remove</button><button type="button" class="btn" data-pick="done">Done</button>' : '<button type="button" class="btn" data-no>Cancel</button>'}<button class="btn main">Set reminder</button></div></form>`, (d, done) => {
    const f = $("form", d);
    d.addEventListener("click", (e) => { const q = e.target.dataset.quick; if (q) f.at.value = stampOf(quick[q][1]); if ("no" in e.target.dataset) done(null); });
    f.onsubmit = (e) => { e.preventDefault(); if (f.at.value) done({ at: f.at.value.slice(0, 16), repeat: f.repeat.value }); };
  });
  if (!picked) return;
  if (picked === "done") return finish(path);
  const ok = await change((t) => setProps(t, picked === "off" ? { remind: null, repeat: null } : { remind: picked.at, repeat: parseRepeat(picked.repeat) ? picked.repeat : null }), path);
  if (ok && picked.at) { toast(`Reminder set for ${when(new Date(picked.at))}.`); if (mobile()) await call("askNotify").catch(() => {}); }
}
async function finish(path, inVault = v) {
  const V = vaults[inVault], before = V.get(path)?.text;
  if (before === undefined) return;
  if (cur?.path === path && cur.v === inVault) await change((t) => doneReminder(t)); else await guard(async () => { await V.edit(path, (t) => doneReminder(t)); sendReminders(); draw(); });
  const next = V.get(path)?.remind;
  toast(next ? `Done. Next: ${when(next.at)}.` : "Done.");
}

// ---------- screens ----------
function draw() {
  document.body.dataset.view = at.view;
  const isNote = at.view === "note" && cur;
  $("#note").hidden = !isNote; $("#screen").hidden = !!isNote;
  graph?.stop();
  drawSide(); drawTabs(); drawNav();
  if (isNote) { document.title = `${cur.path ? nameOf(cur.path) : "New note"} · Symbiote Mycelium`; return drawNote(); }
  document.title = "Symbiote Mycelium";
  drawRight();
  const el = $("#screen"), x = vaultInfo();
  el.scrollTop = 0;
  if (at.view === "settings") return settings(el);
  if (x.away) { el.innerHTML = head() + `<div class="col"><h1>Symbiote OS stays on the computer</h1><p>Remora carries Symbiote Colony and Work/Personal. Open Symbiote OS notes in Symbiote Mycelium on the computer.</p></div>`; return; }
  if (info.access) { el.innerHTML = head() + `<div class="col"><h1>Allow access to your notes</h1><p>Your notes are plain files in a folder on this phone, so other apps can sync or back them up. For that, Android asks you to turn on “All files access”.</p><p>This app has no internet permission, so your notes cannot leave the phone through it.</p><button class="btn main" data-do="access">Open the setting</button></div>`; return; }
  if (!x.path) return welcome(el, x);
  if (!vault().ready) { el.innerHTML = head() + `<div class="col"><p role="status">${esc(vault().error || "Reading your notes…")}</p>${vault().error ? '<button class="btn" data-do="again">Try again</button> <button class="btn" data-do="go" data-view="settings">Settings</button>' : ""}</div>`; return; }
  (({ today: todayScreen, calendar: calendarScreen, notes: notesScreen, search: searchScreen, tasks: tasksScreen, reminders: remindersScreen, graph: graphScreen, bin: binScreen, github: githubScreen })[at.view] || todayScreen)(el);
}
const lobes = () => info.vaults.map((x) => `<button data-do="vault" data-v="${x.id}" aria-pressed="${x.id === v}">${esc(x.name)}</button>`).join("");
const head = () => (phone() ? `<header class="top"><div class="brand">${cell(v)}<b>Symbiote Mycelium</b><button class="ib" data-do="go" data-view="search" aria-label="Search">${icon("search")}</button><button class="ib" data-do="go" data-view="graph" aria-label="Graph">${icon("graph")}</button><button class="ib" data-do="go" data-view="settings" aria-label="Settings">${icon("gear")}</button></div><div class="vaults" role="group" aria-label="Vaults">${lobes()}</div></header>` : "");

function welcome(el, x) {
  el.innerHTML = `${head()}<div class="col hello"><h1>${esc(x.name)} needs a folder</h1><p>Each vault is a folder of plain Markdown notes on ${mobile() ? "this phone" : "this computer"}. You can open the same folder in Obsidian or any editor.</p>
    ${x.guess ? `<button class="btn main" data-do="use" data-how="guess">Use ${esc(short(x.guess))}</button>` : `<button class="btn main" data-do="use" data-how="make">Make ${esc(short(x.suggested))}</button>`}
    <button class="btn" data-do="use" data-how="pick">Choose a folder</button></div>`;
}
const card = (n) => `<button class="card" data-do="open" data-path="${esc(n.path)}"><b>${n.pinned ? icon("pin") : ""}${n.icon ? `<span class="ico">${esc(n.icon)}</span>` : ""}${esc(n.name)}</b>${vault().preview(n) ? `<span>${esc(vault().preview(n))}</span>` : ""}<small>${n.remind ? `${icon("bell")}${esc(when(n.remind.at))} · ` : ""}${esc(n.folder ? `${baseOf(n.folder)} · ` : "")}${ago(n.time)}</small></button>`;
function notesScreen(el) {
  const V = vault();
  const kids = V.folders.filter((f) => dirOf(f) === folderShown), sort = keep.get("sort", "time");
  let list = V.list().filter((n) => (folderShown ? n.path.startsWith(`${folderShown}/`) : !V.isTemplate(n.path)));
  if (sort === "name") list = [...list].sort((a, b) => b.pinned - a.pinned || a.name.localeCompare(b.name, undefined, { numeric: true }));
  el.innerHTML = `${head()}<div class="col wide">
    <div class="row">${phone() ? "" : `<button class="btn main" data-do="new">${icon("plus")}New note</button>`}<button class="btn" data-do="daily">${icon("today")}Daily note</button><button class="btn" data-do="checklist">${icon("check")}Checklist</button><button class="btn" data-do="board">${icon("board")}Board</button>${V.templates().length ? `<button class="btn" data-do="template">${icon("notes")}Template</button>` : ""}</div>
    ${phone() ? `<div class="chips">${folderShown ? `<button data-do="folder" data-path="${esc(dirOf(folderShown))}">${icon("back")}${esc(baseOf(folderShown))}</button>` : ""}${kids.map((f) => `<button data-do="folder" data-path="${esc(f)}">${icon("folder")}${esc(baseOf(f))}</button>`).join("")}${[...V.bases.keys()].filter((p) => dirOf(p) === folderShown).map((p) => `<button data-do="open" data-path="${esc(p)}">${icon("board")}${esc(nameOf(p).replace(/\.base$/i, ""))}</button>`).join("")}</div>` : ""}
    <div class="between"><h2>${folderShown && phone() ? esc(baseOf(folderShown)) : "Notes"} <small>${list.length}</small></h2><button class="btn small" data-do="sort">${sort === "name" ? "By name" : "Newest first"}</button></div>
    <div class="cards">${list.slice(0, at.all ? undefined : 60).map(card).join("") || '<p class="dim">No notes here yet. Make the first one.</p>'}</div>
    ${list.length > 60 && !at.all ? `<button class="btn" data-do="all">Show all ${list.length}</button>` : ""}</div>${phone() ? `<button class="fab" data-do="new" aria-label="New note">${icon("plus")}</button>` : ""}`;
}
function hits() {
  const found = vault().search(query);
  if (!query.trim()) return `<div class="chips">${vault().tags().slice(0, 60).map(([t, n]) => `<button data-do="tag" data-tag="${esc(t)}">#${esc(t)} <small>${n}</small></button>`).join("") || '<p class="dim">Search names and text. Start with # for a tag.</p>'}</div>`;
  if (!found.length) return `<p class="dim">Nothing found.</p>`;
  return found.slice(0, 100).map(({ note, at: pos, words }) => {
    const from = Math.max(0, pos - 40), text = pos < 0 ? vault().preview(note).slice(0, 120) : note.text.slice(from, pos + 100);
    const re = words.length && new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "gi");
    let html = "", last = 0;
    if (re) for (const m of text.matchAll(re)) { html += `${esc(text.slice(last, m.index))}<mark>${esc(m[0])}</mark>`; last = m.index + m[0].length; }
    return `<button class="ref" data-do="open" data-path="${esc(note.path)}"${pos >= 0 ? ` data-at="${pos}"` : ""}><b>${esc(note.name)}</b><small>${from > 0 && pos >= 0 ? "…" : ""}${html}${esc(text.slice(last))}</small></button>`;
  }).join("") + (found.length > 100 ? `<p class="dim">${found.length - 100} more. Add a word to narrow it down.</p>` : "");
}
function searchScreen(el) {
  el.innerHTML = `${head()}<div class="col wide"><input type="search" id="q" placeholder="Search notes, or #tag" aria-label="Search notes" value="${esc(query)}" autocapitalize="off"><div id="hits">${hits()}</div></div>`;
  if (!query) $("#q").focus();
}
const dayWord = (day) => when(parseWhen(day)).split(",")[0];
const bare = (t) => t.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1").replace(/\*\*|`/g, "");
const place = (i) => ` data-path="${esc(i.path)}" data-line="${i.line}" data-raw="${esc(i.raw)}"`;
/** One to-do: tick it, open its note, or give it a time. */
const taskRow = (t) => `<div class="task${t.done ? " done" : ""}"><input type="checkbox" aria-label="${esc(bare(t.text))}" data-tick${place(t)}${t.done ? " checked" : ""}><button data-do="open" data-path="${esc(t.path)}" data-line="${t.line}"><span>${esc(bare(t.text))}</span><small>${t.due ? `<b class="${!t.done && t.due < dayOf(new Date()) ? "late" : ""}">${esc(dayWord(t.due))}${t.from ? ` ${t.from}` : ""}</b> · ` : ""}${esc(nameOf(t.path))}</small></button><button class="ib" data-do="plan"${place(t)} title="Schedule" aria-label="Schedule">${icon("calendar")}</button></div>`;
const quickAdd = (day = "") => `<form class="quick" data-add><input name="text" placeholder="Add a to-do" aria-label="Add a to-do" autocomplete="off"><input type="date" name="day" aria-label="Day" value="${day}"><button class="btn main" aria-label="Add">${icon("plus")}</button></form>`;
function tasksScreen(el) {
  const all = vault().tasks().filter((t) => !isCalendar(t.path)), now = dayOf(new Date()), open = all.filter((t) => !t.done && !t.later), byDay = (a, b) => a.due.localeCompare(b.due) || a.from.localeCompare(b.from);
  const groups = [["Late", open.filter((t) => t.due && t.due < now).sort(byDay)], ["Today", open.filter((t) => t.due === now).sort(byDay)], ["Coming up", open.filter((t) => t.due > now).sort(byDay)], ["No day yet", open.filter((t) => !t.due).sort((a, b) => b.time - a.time)], ["Someday", all.filter((t) => t.later)], ...(showDone ? [["Done", all.filter((t) => t.done).sort((a, b) => b.time - a.time).slice(0, 200)]] : [])];
  el.innerHTML = `${head()}<div class="col wide"><div class="between"><h1>To do</h1><button class="btn small" data-do="showdone">${showDone ? "Hide done" : "Show done"}</button></div>${quickAdd()}
    ${groups.filter(([, l]) => l.length).map(([name, l]) => `<h2>${name} <small>${l.length}</small></h2>${l.map(taskRow).join("")}`).join("") || '<p class="dim">Nothing to do. Every “- [ ] something” in your notes also shows here.</p>'}</div>`;
}

// ---------- the daily brief ----------
const itemRow = (i) => (i.kind === "task" ? taskRow(i) : i.kind === "remind" ? remindRow({ ...i, title: i.text, at: +parseWhen(`${i.day}T${i.from}`) })
  : `<div class="task event${i.done ? " done" : ""}"><time>${i.from || "All day"}${i.to ? `<br>${i.to}` : ""}</time><button data-do="plan" data-start="${i.start}"${place(i)}><span>${esc(bare(i.text))}</span><small>Event${i.repeat ? ` · ${esc(i.repeat)}` : ""}${i.bell !== null ? ` · alert ${i.bell ? `${i.bell} min before` : "at the start"}` : ""}</small></button></div>`);
function todayScreen(el) {
  const V = vault(), now = new Date(), day = dayOf(now), b = briefOf(V, day), clock = stampOf(now).slice(11), next = b.timed.find((i) => i.kind !== "remind" && i.from >= clock);
  const waiting = V.reminders().filter((r) => r.at <= +now), later = V.reminders().filter((r) => r.at > +now && dayOf(new Date(r.at)) === day), soon = agenda(V, shiftDay(day, 1), shiftDay(day, 3)).filter((i) => !i.done);
  const others = info.vaults.filter((x) => x.id !== v && !x.away && vaults[x.id].ready).map((x) => ({ x, b: briefOf(vaults[x.id], day) }));
  el.innerHTML = `${head()}<div class="col wide brief"><p class="mono">Daily brief</p><h1>${esc(now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }))}</h1><p class="sum">${b.line}${next ? `. Next: ${esc(bare(next.text))} at ${next.from}.` : ""}</p>
    <div class="row"><button class="btn main" data-do="daily">${icon("pen")}Daily note</button><button class="btn" data-do="addplan" data-day="${day}">${icon("plus")}Event</button>${phone() ? "" : `<button class="btn" data-do="new">${icon("notes")}New note</button>`}</div>
    <div class="two"><section>
    ${waiting.length ? `<h2>Waiting for you <small>${waiting.length}</small></h2>${waiting.map(remindRow).join("")}` : ""}
    <h2>Schedule</h2>${[...b.events, ...later.map((r) => ({ kind: "remind", path: r.path, text: r.title, day, from: stampOf(new Date(r.at)).slice(11), repeat: r.repeat }))].sort((a, c) => a.from.localeCompare(c.from)).map(itemRow).join("") || '<p class="dim">Nothing on the calendar today.</p>'}
    ${soon.length ? `<h2>Next days</h2>${soon.slice(0, 8).map((i) => `<button class="soon" data-do="day" data-day="${i.day}"><b>${esc(dayWord(i.day))}${i.from ? ` ${i.from}` : ""}</b><span>${esc(bare(i.text))}</span></button>`).join("")}` : ""}
    </section><section><h2>To do <small>${b.tasks.length || ""}</small></h2>${quickAdd(day)}${[...b.tasks].sort((a, c) => a.day.localeCompare(c.day) || (a.from || "99").localeCompare(c.from || "99")).map(taskRow).join("")}
    <h2>Keep writing</h2>${V.list().filter((n) => !V.isTemplate(n.path)).sort((a, c) => c.time - a.time).slice(0, 4).map((n) => `<button class="soon" data-do="open" data-path="${esc(n.path)}"><b>${esc(n.name)}</b><span>${ago(n.time)}</span></button>`).join("") || '<p class="dim">No notes yet.</p>'}
    ${others.length ? `<h2>Other vaults</h2>${others.map(({ x, b: o }) => `<button class="soon" data-do="vault" data-v="${x.id}" data-vault="${x.id}"><b class="name">${esc(x.name)}</b><span>${o.line}</span></button>`).join("")}` : ""}</section></div></div>${phone() ? `<button class="fab" data-do="new" aria-label="New note">${icon("plus")}</button>` : ""}`;
}

// ---------- the calendar and the scheduler ----------
const HOUR = 48; // pixels
const minutes = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5), clockOf = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
function calendarScreen(el) {
  const V = vault(), now = dayOf(new Date()), [y, m] = shownDay.split("-").map(Number), monday = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const first = shiftDay(`${shownDay.slice(0, 8)}01`, -monday), weeks = Math.ceil((monday + new Date(y, m, 0).getDate()) / 7), last = shiftDay(first, weeks * 7 - 1);
  const by = new Map(), items = agenda(V, first, last);
  for (const i of items) { if (!by.has(i.day)) by.set(i.day, []); by.get(i.day).push(i); }
  const cells = Array.from({ length: weeks * 7 }, (_, n) => shiftDay(first, n)), today0 = by.get(shownDay) || [], timed = today0.filter((i) => i.from), whole = today0.filter((i) => !i.from);
  const free = V.tasks().filter((t) => !t.done && !t.later && !isCalendar(t.path) && (!t.due || t.due < now || (t.due === shownDay && !t.from)));
  // Items that overlap share the width: each takes the first column that is free.
  const ends = [], spots = timed.map((i) => { const a = minutes(i.from), z = Math.max(a + 25, i.to ? minutes(i.to) : a + (i.kind === "remind" ? 25 : 45)); let c = ends.findIndex((e) => e <= a); if (c < 0) c = ends.length; ends[c] = z; return { i, a, z, c }; });
  const base = phone() ? Math.min(6, ...spots.map((s) => Math.floor(s.a / 60))) : 0; // the phone skips the empty night
  el.innerHTML = `${head()}<div class="cal"><section class="month"><div class="between"><h1>${esc(new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" }))}</h1><div class="row"><button class="ib" data-do="month" data-by="-1" aria-label="Month before">${icon("back")}</button><button class="btn small" data-do="day" data-day="${now}">Today</button><button class="ib" data-do="month" data-by="1" aria-label="Next month">${icon("next")}</button></div></div>
    <div class="grid">${[1, 2, 3, 4, 5, 6, 7].map((d) => `<span class="wd">${new Date(2024, 0, d).toLocaleDateString(undefined, { weekday: "short" })}</span>`).join("")}${cells.map((d) => { const l = by.get(d) || []; return `<button class="cell${d.slice(0, 7) === shownDay.slice(0, 7) ? "" : " far"}${d === now ? " now" : ""}" data-do="day" data-day="${d}" aria-pressed="${d === shownDay}" aria-label="${esc(parseWhen(d).toLocaleDateString(undefined, { day: "numeric", month: "long" }))}, ${l.length} planned"><b>${+d.slice(8)}</b>${l.slice(0, l.length > 3 ? 2 : 3).map((i) => `<i class="${i.kind}${i.done ? " done" : ""}">${i.from ? `${i.from} ` : ""}${esc(bare(i.text))}</i>`).join("")}${l.length > 3 ? `<small>${l.length - 2} more</small>` : ""}</button>`; }).join("")}</div>
    <div class="tosched"><h2>To schedule <small>${free.length || ""}</small></h2>${free.length ? `<p class="dim">${phone() ? "Press the calendar button to give one a time." : "Drag one to an hour, or press its calendar button."}</p>${free.slice(0, 40).map((t) => taskRow(t).replace('<div class="task', '<div draggable="true" class="task')).join("")}` : '<p class="dim">Every to-do has its place.</p>'}</div></section>
    <section class="dayplan"><div class="between"><h2>${esc(parseWhen(shownDay).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }))}</h2><button class="btn small main" data-do="addplan" data-day="${shownDay}">${icon("plus")}Add</button></div>
    ${whole.map(itemRow).join("")}
    <div class="hours" style="height:${(24 - base) * HOUR}px">${Array.from({ length: 24 - base }, (_, n) => n + base).map((h) => `<button class="hour" style="top:${(h - base) * HOUR}px" data-do="addplan" data-day="${shownDay}" data-from="${clockOf(h * 60)}" aria-label="Add at ${clockOf(h * 60)}"><span>${clockOf(h * 60)}</span></button>`).join("")}
    ${shownDay === now && new Date().getHours() >= base ? `<div class="nowline" style="top:${(minutes(stampOf(new Date()).slice(11)) / 60 - base) * HOUR}px"></div>` : ""}
    ${spots.map(({ i, a, z, c }) => { const n = Math.max(...spots.filter((s) => s.a < z && s.z > a).map((s) => s.c)) + 1; return `<button class="slot ${i.kind}${i.done ? " done" : ""}" style="top:${(a / 60 - base) * HOUR}px;height:${((z - a) / 60) * HOUR - 2}px;--c:${c};--n:${n}" ${i.kind === "remind" ? `data-do="open" data-path="${esc(i.path)}"` : `data-do="plan"${place(i)}${i.start ? ` data-start="${i.start}"` : ""}`}><b>${esc(bare(i.text))}</b><small>${i.from}${i.to ? `–${i.to}` : ""}${i.kind === "event" ? "" : i.kind === "task" ? " · To-do" : " · Reminder"}</small></button>`; }).join("")}</div></section></div>`;
  const start = timed[0] ? Math.min(minutes(timed[0].from), 9 * 60) : shownDay === now ? Math.min(minutes(stampOf(new Date()).slice(11)), 17 * 60) : 8 * 60;
  if (!phone()) $(".hours", el).parentElement.scrollTop = Math.max(0, (start / 60) * HOUR - HOUR);
}
/** Make or change an event, or give a to-do its time. `old` is the line it is now. */
async function planDialog({ day = dayOf(new Date()), from = "", old = null, path = "", occurrence = "" }) {
  const task = old && !("bell" in old), isNew = !old, V = vault();
  const o = old || { day, from, to: from ? clockOf(Math.min(minutes(from) + 60, 23 * 60 + 59)) : "", text: "", repeat: "", bell: 10 };
  const bells = [["", "No alert"], [0, "At the start"], [10, "10 minutes before"], [30, "30 minutes before"], [60, "1 hour before"], [1440, "1 day before"]], repeats = [["", "Does not repeat"], ["daily", "Every day"], ["weekdays", "Every weekday"], ["weekly", "Every week"], ["monthly", "Every month"], ["yearly", "Every year"]];
  const pickFrom = (list, now) => `${list.map(([k, l]) => `<option value="${k}"${String(k) === String(now ?? "") ? " selected" : ""}>${l}</option>`).join("")}${now !== "" && now != null && !list.some(([k]) => String(k) === String(now)) ? `<option value="${esc(now)}" selected>${typeof now === "number" ? `${now} minutes before` : esc(now)}</option>` : ""}`;
  const got = await sheet(`<form method="dialog"><h2>${isNew ? "Add to the calendar" : task ? "Schedule" : "Event"}</h2>${isNew ? '<div class="seg" role="group"><button type="button" data-kind="event" aria-pressed="true">Event</button><button type="button" data-kind="task" aria-pressed="false">To-do</button></div>' : ""}
    ${task ? `<p>${esc(bare(old.text))}</p>` : `<label>What<input name="text" value="${esc(o.text)}" autocomplete="off" required></label>`}
    <div class="three"><label>Day<input type="date" name="day" value="${task ? old.due || shownDay : o.day}" required></label><label>From<input type="time" name="from" value="${o.from}"></label><label>To<input type="time" name="to" value="${o.to}"></label></div>
    ${!task && occurrence && occurrence !== o.day ? `<p class="dim">This repeats from ${esc(dayWord(o.day))}. A change here changes every one.</p>` : ""}
    ${task ? "" : `<div class="three only-event"><label>Repeat<select name="repeat">${pickFrom(repeats, o.repeat)}</select></label><label>Alert<select name="bell">${pickFrom(bells, o.bell)}</select></label></div>`}
    <div class="row end">${isNew ? "" : `<button type="button" class="btn" data-pick="open">Open note</button>${task ? (old.due ? '<button type="button" class="btn" data-pick="off">Take off</button>' : "") : '<button type="button" class="btn badtext" data-pick="delete">Delete</button>'}`}<button type="button" class="btn" data-no>Cancel</button><button class="btn main">Save</button></div></form>`, (d, done) => {
    const f = $("form", d); let kind = "event";
    d.addEventListener("click", (e) => { const k = e.target.dataset.kind; if (k) { kind = k; d.querySelectorAll("[data-kind]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.kind === k)); $(".only-event", d).hidden = k === "task"; } if ("no" in e.target.dataset) done(null); });
    f.from.onchange = () => { if (f.from.value && (!f.to.value || f.to.value <= f.from.value)) f.to.value = task ? "" : clockOf(Math.min(minutes(f.from.value) + 60, 23 * 60 + 59)); };
    f.onsubmit = (e) => { e.preventDefault(); done({ kind, text: f.text?.value.trim(), day: f.day.value, from: f.from.value.slice(0, 5), to: f.to.value.slice(0, 5), repeat: f.repeat?.value || "", bell: f.bell?.value ? +f.bell.value : null }); };
    requestAnimationFrame(() => f.text?.focus());
  });
  if (!got) return;
  if (got === "open") return does.open({ dataset: { path, line: String(old.line) } }, {});
  if (old) return replaceLine(path, old, got === "delete" ? null : got === "off" ? planTask(old.raw, { day: "" }) : task ? planTask(old.raw, got) : eventLine(got));
  shownDay = got.day;
  if (got.kind === "task") return addTask(got.text, got);
  const cal = [...V.notes.keys()].filter(isCalendar).sort((a, b) => a.length - b.length)[0] || join(V.folders.find((f) => /^(\d+\.\s*)?(areas|home)$/i.test(f)) || "", "Calendar.md");
  return addTo(cal, eventLine(got), `---\ntype: tracker\ncreated: ${dayOf(new Date())}\ntags: [calendar]\n---\n\n# Calendar\n`);
}
async function addTo(path, line, fresh) {
  return guard(async () => {
    const V = vault();
    if (V.get(path)) await V.edit(path, (t) => addLine(t, line)); else { await V.save(path, addLine(fresh, line)); if (dirOf(path) && !V.folders.includes(dirOf(path))) await V.refresh(); }
    sendReminders(); draw();
  });
}
const addTask = (text, plan) => {
  const V = vault(), list = [...V.notes.keys()].filter((p) => /(^|\/)to[- ]?do( list)?\.md$/i.test(p) && !V.isTemplate(p)).sort((a, b) => a.length - b.length)[0] || join(V.inbox(), "To Do.md");
  return addTo(list, planTask(`- [ ] ${text}`, plan || { day: "" }), `---\ntype: tracker\ncreated: ${dayOf(new Date())}\ntags: [todo]\n---\n\n# To Do\n`);
};
async function replaceLine(path, old, next) {
  await guard(async () => { const ok = await vault().edit(path, (t) => swapLine(t, old.line, old.raw, next)); if (!ok) toast("That line changed. Look again."); sendReminders(); draw(); });
}
/** The line a button stands for, read again from the note. */
const lineOf = (b) => { const n = vault().get(b.dataset.path), at0 = (l) => l.raw === b.dataset.raw; return (isCalendar(b.dataset.path) && n?.events?.find((e) => at0(e) && e.line === +b.dataset.line)) || n?.tasks.find((t) => at0(t) && t.line === +b.dataset.line) || n?.tasks.find(at0); };
const remindRow = (r) => `<div class="task"><button data-do="open" data-path="${esc(r.path)}"><span>${esc(r.title)}</span><small>${esc(when(new Date(r.at)))}${r.repeat ? ` · ${esc(r.repeat)}` : ""}</small></button><button class="btn small" data-do="finish" data-path="${esc(r.path)}">Done</button><button class="ib" data-do="remind" data-path="${esc(r.path)}" aria-label="Change reminder">${icon("bell")}</button></div>`;
function remindersScreen(el) {
  const all = vault().reminders(), now = Date.now(), late = all.filter((r) => r.at <= now), next = all.filter((r) => r.at > now);
  el.innerHTML = `${head()}<div class="col wide"><h1>Reminders</h1>${late.length ? `<h2>Waiting <small>${late.length}</small></h2>${late.map(remindRow).join("")}` : ""}${next.length ? `<h2>Coming up <small>${next.length}</small></h2>${next.map(remindRow).join("")}` : ""}${all.length ? "" : '<p class="dim">No reminders. Open a note and press the bell.</p>'}</div>`;
}
function graphScreen(el) {
  el.innerHTML = `${head()}<div class="graph"><canvas aria-label="Graph of linked notes"></canvas><p class="mono"></p></div>`;
  graph = createGraph($("canvas", el), { open: (p) => openNote(p) });
  graph.load(vault(), keep.get(`last.${v}`, ""));
  const c = graph.count();
  $(".graph p", el).textContent = `${c.notes} notes, ${c.links} links`;
}
async function binScreen(el) {
  el.innerHTML = `${head()}<div class="col wide"><h1>Bin</h1><p>Reading…</p></div>`;
  const list = await guard(() => call("bin", v)) || [];
  if (at.view !== "bin") return;
  el.innerHTML = `${head()}<div class="col wide"><div class="between"><h1>Bin</h1>${list.length ? '<button class="btn small" data-do="emptybin">Empty the bin</button>' : ""}</div>${list.map((n) => `<div class="task"><button><span>${esc(n.name)}</span><small>${ago(n.time)}</small></button><button class="btn small" data-do="restore" data-name="${esc(n.id)}">Put back</button></div>`).join("") || '<p class="dim">The bin is empty.</p>'}</div>`;
}
function githubScreen(el) {
  el.innerHTML = '<div class="col"><h1>GitHub</h1><div id="git"></div></div>';
  github($("#git"), { call, vault: v, root: vaultInfo().path, save, reload });
}
function settings(el) {
  el.innerHTML = `${head()}<div class="col"><h1>Settings</h1><h2>Vault folders</h2>
    ${info.vaults.filter((x) => !x.away).map((x) => `<div class="task" data-vault="${x.id}"><button data-do="vault" data-v="${x.id}"><span class="name">${esc(x.name)}</span><small class="mono">${x.path ? esc(short(x.path)) : "No folder yet"}</small></button><button class="btn small" data-do="use" data-how="pick" data-v="${x.id}">${x.path ? "Change" : "Choose"}</button></div>`).join("")}
    <p class="dim">Changing a folder moves nothing. The old folder and its notes stay where they are.</p>
    ${mobile() ? `<h2>Reminders</h2>
      <label class="line"><input type="checkbox" id="keepon"${info.keep ? " checked" : ""}><span>Keep a reminder until it is done, even if I swipe it away</span></label>
      <label>Morning brief at<input type="time" id="briefat" value="${esc(info.briefAt)}"></label><p class="dim">It counts the day’s events, to-dos and reminders. Clear the time to turn it off.</p>
      <div class="task"><button><span>Notifications</span><small>${info.notify ? "On" : "Off. Reminders cannot show."}</small></button>${info.notify ? "" : '<button class="btn small" data-do="asknotify">Turn on</button>'}</div>
      <div class="task"><button><span>On-time alarms</span><small>${info.alarms ? "On" : "Off. Android may show reminders late."}</small></button>${info.alarms ? "" : '<button class="btn small" data-do="askalarms">Turn on</button>'}</div>
      <h2>Bin</h2><button class="btn" data-do="go" data-view="bin">Open the bin</button>` : `<h2>Keys</h2><dl class="keys">${[["Ctrl O", "Open or make a note"], ["Ctrl N", "New note"], ["Ctrl D", "Today’s daily note"], ["Ctrl E", "Read or write"], ["Ctrl F", "Find in this note"], ["Ctrl Shift F", "Search every note"], ["Ctrl G", "Graph"], ["Ctrl B, Ctrl I", "Bold, italic"], ["Ctrl L", "Task"], ["Alt Left, Alt Right", "Back, forward"], ["Ctrl W", "Close the tab"]].map(([k, t]) => `<dt><kbd>${k}</kbd></dt><dd>${t}</dd>`).join("")}</dl>`}
    <h2>About</h2><p>Symbiote Mycelium ${esc(info.version)}. Notes are Markdown files that also open in Obsidian. This app is not made by or connected to Obsidian.</p><p class="dim">Built with CodeMirror, Marked and DOMPurify, and the fonts Syne, Inter and JetBrains Mono. Their licenses are in the app’s “licenses” folder.</p></div>`;
}

// ---------- the frame around them ----------
function drawNav() {
  $("#nav").hidden = !phone() || at.view === "note";
  const waiting = vault()?.ready ? vault().reminders().filter((r) => r.at <= Date.now()).length : 0;
  $("#nav").innerHTML = [["today", "Today", "today"], ["notes", "Notes", "notes"], ["calendar", "Calendar", "calendar"], ["tasks", "To do", "check"], ["reminders", "Reminders", "bell"]].map(([view, label, i]) => `<button data-do="go" data-view="${view}"${at.view === view ? ' aria-current="page"' : ""}>${icon(i)}<span>${label}</span>${view === "reminders" && waiting ? `<i>${waiting}</i>` : ""}</button>`).join("");
}
function drawTabs() {
  const V = vault(), list = (tabs[v] || []).filter((p) => V.get(p));
  tabs[v] = list;
  $("#tabs").hidden = phone() || !list.length;
  $("#tabs").innerHTML = list.map((p) => `<span class="tab${at.view === "note" && cur?.path === p ? " on" : ""}"><button data-do="open" data-path="${esc(p)}" title="${esc(p)}">${V.get(p).icon ? `<i class="ico">${esc(V.get(p).icon)}</i> ` : ""}${esc(nameOf(p).replace(/\.base$/i, ""))}</button><button class="ib" data-do="closetab" data-path="${esc(p)}" aria-label="Close ${esc(nameOf(p))}">${icon("close")}</button></span>`).join("");
}
let sideTimer;
const refreshSide = () => { clearTimeout(sideTimer); sideTimer = setTimeout(() => { drawSide(); drawTabs(); }, 50); };
function drawSide() {
  const el = $("#side");
  if (phone()) { el.innerHTML = ""; return; }
  const V = vault(), old = $(".pane", el)?.scrollTop, ready = V?.ready, typing = document.activeElement?.id === "sq";
  const nav = [["today", "Today", "today"], ["notes", "Notes", "notes"], ["calendar", "Calendar", "calendar"], ["tasks", "To do", "check"], ["reminders", "Reminders", "bell"], ["graph", "Graph", "graph"], ...(v === "work" ? [] : [["github", "GitHub", "send"]])];
  if (!(typing && side === "search")) {
    el.innerHTML = `<div class="brand">${cell(v)}<b>Symbiote Mycelium</b></div><div class="vaults" role="group" aria-label="Vaults">${lobes()}</div>
      <nav>${nav.map(([view, label, i]) => `<button data-do="go" data-view="${view}"${at.view === view ? ' aria-current="page"' : ""}>${icon(i)}${label}</button>`).join("")}</nav>
      <div class="row tools"><button class="btn main" data-do="new" title="New note (Ctrl+N)">${icon("plus")}New note</button><button class="btn" data-do="daily" title="Today’s daily note (Ctrl+D)">Daily note</button></div>
      <div class="seg" role="group" aria-label="Side list"><button data-do="side" data-side="files" aria-pressed="${side === "files"}">Files</button><button data-do="side" data-side="search" aria-pressed="${side === "search"}">Search</button></div>
      ${side === "search" ? `<input type="search" id="sq" placeholder="Search notes, or #tag" aria-label="Search notes" value="${esc(query)}">` : ""}
      <div class="pane"></div><div class="foot"><button data-do="go" data-view="settings"${at.view === "settings" ? ' aria-current="page"' : ""}>${icon("gear")}Settings</button></div>`;
  }
  const pane = $(".pane", el);
  pane.innerHTML = !ready ? "" : side === "search" ? hits() : tree();
  if (old) pane.scrollTop = old;
}
function tree() {
  const V = vault(), open = new Set(keep.get(`open.${v}`, [])), kids = new Map();
  for (let d = cur?.path ? dirOf(cur.path) : ""; d; d = dirOf(d)) open.add(d);
  const put = (dir, item) => { if (!kids.has(dir)) kids.set(dir, []); kids.get(dir).push(item); };
  for (const f of V.folders) put(dirOf(f), { folder: true, path: f, name: baseOf(f) });
  for (const p of [...V.notes.keys(), ...V.bases.keys()]) put(dirOf(p), { path: p, name: nameOf(p), icon: V.get(p).icon });
  const level = (dir) => `<ul>${(kids.get(dir) || []).sort((a, b) => !!b.folder - !!a.folder || a.name.localeCompare(b.name, undefined, { numeric: true })).map((i) => (i.folder
    ? `<li><button class="row dir" data-do="fold" data-folder="${esc(i.path)}" aria-expanded="${open.has(i.path)}">${icon("down")}<span>${esc(i.name)}</span></button>${open.has(i.path) ? level(i.path) : ""}</li>`
    : `<li><button class="row${cur?.path === i.path ? " on" : ""}" draggable="true" data-do="open" data-path="${esc(i.path)}">${isBase(i.path) ? icon("board") : i.icon ? `<i class="ico">${esc(i.icon)}</i>` : ""}<span>${esc(i.name.replace(/\.base$/i, ""))}</span></button></li>`)).join("")}</ul>`;
  return `<div class="tree" data-folder="">${level("")}</div>`;
}

// ---------- menus ----------
function noteMenu(at0, path) {
  const V = vault(), n = path && V.get(path), here = cur?.path === path;
  return menu(at0, [
    ...(here && !reads() ? [{ label: "Find in this note", icon: "search", run: () => { ed.view.focus(); findInNote(ed.view); } }] : []),
    ...(n && /\.md$/i.test(path) ? [{ label: n.pinned ? "Unpin" : "Pin to the top", icon: "pin", run: () => change((t) => setProps(t, { pinned: n.pinned ? null : "true" }), path) }, { label: n.remind ? "Change reminder" : "Remind me", icon: "bell", run: () => remind(path) }] : []),
    ...(here && /\.md$/i.test(path || ".md") ? [{ label: iconOf(ed.text()) ? "Change the icon" : "Add an icon", icon: "today", run: pageIcon }, { label: coverOf(ed.text()) ? "Change the cover" : "Add a cover", icon: "picture", run: pageCover }] : []),
    ...(here && V.templates().length ? [{ label: "Insert a template", icon: "notes", run: () => pickTemplate((text) => insert(ed.view, text)) }] : []),
    null,
    ...(n ? [{ label: "Rename", icon: "pen", run: () => rename(path) }, { label: "Move", icon: "folder", run: () => moveTo(path) }, { label: "Copy link", icon: "link", run: async () => { await navigator.clipboard?.writeText(`[[${linkFor(path)}]]`).then(() => toast("Link copied."), () => toast("The link could not be copied.")); } }] : []),
    ...(n && !mobile() ? [{ label: "Show in Files", icon: "side", run: () => guard(() => call("show", v, path)) }] : []),
    ...(n && info.code && v !== "work" ? [{ label: "Open in Symbiote Genome", icon: "side", run: async () => { await save(); guard(() => call("openCode", v, path)); } }] : []),
    ...(n && here && !mobile() && v !== "work" ? [{ label: "Ask RHEL AI", icon: "send", run: ai }] : []),
    ...(here && !phone() ? [{ label: keep.get("right", true) ? "Hide the side panel" : "Show the side panel", icon: "side", run: () => { keep.set("right", !keep.get("right", true)); drawRight(); } }] : []),
    null,
    { label: n ? "Move to the bin" : "Throw away", icon: "trash", bad: true, run: () => trash(path) },
  ]);
}
const folderMenu = (at0, path) => menu(at0, [
  { label: "New note here", icon: "plus", run: () => newNote({ folder: path, focus: "title" }) },
  { label: "New folder", icon: "folder", run: () => newFolder(path) },
  path ? { label: "Show as a board", icon: "board", run: () => newBoard(path) } : { label: "New board", icon: "board", run: () => newBoard() },
  ...(path ? [{ label: "Rename folder", icon: "pen", run: async () => { const name = cleanName(await ask({ title: "Rename folder", value: baseOf(path), yes: "Rename" }) || ""); if (name && name !== baseOf(path)) relocate(path, join(dirOf(path), name)); } }, ...(mobile() ? [] : [{ label: "Show in Files", icon: "side", run: () => guard(() => call("show", v, path)) }]), null, { label: "Move folder to the bin", icon: "trash", bad: true, run: () => trash(path, true) }] : []),
]);
async function newFolder(parent) {
  const name = cleanName(await ask({ title: "New folder", value: "", yes: "Make folder" }) || "");
  if (name) await guard(async () => { await call("folder", v, join(parent, name)); await vault().refresh(); draw(); });
}
const linkFor = (path) => { const name = nameOf(path); return vault().resolve(name) === path ? name : path.replace(/\.md$/i, ""); };
async function rename(path) {
  const isBase = /\.base$/i.test(path), old = nameOf(path).replace(/\.base$/i, ""), name = cleanName(await ask({ title: "Rename", value: old, yes: "Rename" }) || "");
  if (name && name !== old) await relocate(path, join(dirOf(path), name + (isBase ? ".base" : ".md")));
}
async function moveTo(path) {
  const others = info.vaults.filter((x) => x.id !== v && x.path && !x.away);
  const picked = await sheet(`<h2>Move “${esc(nameOf(path))}”</h2><div class="menu scroll"><button data-pick="f:">${icon("folder")}<span>${esc(vaultInfo().name)}</span></button>${vault().folders.map((f) => `<button data-pick="f:${esc(f)}" style="padding-left:${16 + f.split("/").length * 14}px">${icon("folder")}<span>${esc(baseOf(f))}</span></button>`).join("")}</div>
    ${others.length && /\.md$/i.test(path) ? `<div class="membrane"><p class="mono gold">Membrane</p><p>Move it to another vault:</p><div class="row">${others.map((x) => `<button class="btn" data-pick="v:${x.id}">${esc(x.name)}</button>`).join("")}</div></div>` : ""}<div class="row end"><button class="btn" data-pick="">Cancel</button></div>`);
  if (!picked) return;
  if (picked.startsWith("f:")) { const to = join(picked.slice(2), baseOf(path)); return to === path ? undefined : relocate(path, to); }
  const to = picked.slice(2), from = v, name = nameOf(path);
  if (!(await ask({ title: `Move to ${vaultInfo(to).name}?`, text: `The note leaves ${vaultInfo().name}. Links between the two vaults stop working, and its pictures stay behind.${from === "work" ? "\nWork/Personal notes are private. The other vault can be sent to GitHub." : ""}`, yes: "Move the note", gold: true }))) return;
  await guard(async () => {
    await save();
    const there = vaults[to].freePath(vaults[to].inbox(), name), text = vault().get(path).text;
    await vaults[to].save(there, text);
    if (cur?.path === path) { cur = null; dirty = false; }
    await vault().trash(path);
    await openNote(there, { inVault: to });
  });
}
async function trash(path, folder = false) {
  if (!path) { dirty = false; cur = null; keep.set("draft", null); return go({ view: "notes" }, { back: true }); }
  const inside = folder ? [...vault().notes.keys()].filter((p) => p.startsWith(`${path}/`)).length : 0;
  if (folder && !(await ask({ title: `Move “${baseOf(path)}” to the bin?`, text: `${inside} ${inside === 1 ? "note goes" : "notes go"} with it.`, yes: "Move to the bin", bad: true }))) return;
  await guard(async () => {
    if (cur && (cur.path === path || cur.path?.startsWith(`${path}/`))) { if (!(await save())) return; cur = null; }
    await vault().trash(path);
    sendReminders();
    toast(`“${nameOf(path)}” is in the ${mobile() ? "bin" : "computer’s bin"}.`, mobile() ? { label: "Open the bin", run: () => go({ view: "bin" }) } : undefined);
    if (at.view === "note" && !cur) at = { view: "notes", v };
    draw();
  });
}
async function pickTemplate(use) {
  const list = vault().templates().sort((a, b) => a.name.localeCompare(b.name));
  const path = await sheet(`<h2>Template</h2><div class="menu scroll">${list.map((n) => `<button data-pick="${esc(n.path)}">${icon("notes")}<span>${esc(n.name)}</span></button>`).join("")}</div>`);
  if (path) use(fillTemplate(vault().get(path).text, { title: $("#title").value.trim() || nameOf(path) }), nameOf(path));
}
async function daily() {
  const V = vault();
  if (!V?.ready) return;
  const day = dayOf(new Date()), path = join(V.daily(), `${day}.md`);
  if (!V.get(path)) {
    const t = V.templates().find((n) => /^daily/i.test(n.name));
    if (await guard(async () => { await V.save(path, t ? fillTemplate(t.text, { title: day, day }) : `---\ntype: daily\ncreated: ${day}\n---\n\n`); if (V.daily() && !V.folders.includes(V.daily())) await V.refresh(); return true; }) !== true) return;
  }
  reading = false;
  await openNote(path);
}
async function ai() {
  await save();
  const n = vault().get(cur?.path);
  if (!n) return toast("Write something first.");
  const r = await askAI({ call, vault: v, note: n, names: vault().list().filter((o) => o !== n).map((o) => o.name) });
  if (r?.add) await change((t) => `${t.replace(/\s*$/, "")}\n\n${r.add}\n`);
  if (r?.create) await newNote({ text: `${r.create}\n\nFrom [[${linkFor(n.path)}]], written by RHEL AI.\n`, title: `${n.name} answer` });
}
/** Open a note by name, make one, or run a command. */
async function palette() {
  const V = vault();
  if (!V?.ready) return;
  const commands = [["New note", () => newNote()], ["Daily note", daily], ["Today", () => go({ view: "today" })], ["Calendar", () => go({ view: "calendar" })], ["New event", () => planDialog({ day: dayOf(new Date()) })], ["New checklist", () => newNote({ text: "- [ ] " })], ["New board", () => newBoard()], ["To do", () => go({ view: "tasks" })], ["Reminders", () => go({ view: "reminders" })], ["Graph", () => go({ view: "graph" })], ["Settings", () => go({ view: "settings" })], ...(cur ? [["Read or write", toggleReading], ["Remind me about this note", () => remind()], ["Move this note", () => cur?.path && moveTo(cur.path)]] : [])];
  let list = [], pick = 0;
  const run = await sheet('<input type="search" placeholder="Open a note, or type a new name" aria-label="Open a note" autocomplete="off"><div class="menu scroll" role="listbox"></div>', (d, done) => {
    const input = $("input", d), box = $(".menu", d);
    const show = () => {
      const q = input.value.trim().toLowerCase();
      const score = (n) => { const s = n.toLowerCase(); return s === q ? 0 : s.startsWith(q) ? 1 : s.includes(q) ? 2 : 9; };
      const notes = [...V.list(), ...V.bases.values()].map((n) => [n, Math.min(score(n.name), score(n.path) + 3)]).filter(([, s]) => s < 9).sort((a, b) => a[1] - b[1]).slice(0, 30).map(([n]) => ({ label: n.name, note: n.folder, run: () => openNote(n.path) }));
      list = [...notes, ...(q ? commands.filter(([l]) => l.toLowerCase().includes(q)) : []).map(([label, r]) => ({ label, note: "Command", run: r })), ...(q && !notes.some((n) => n.label.toLowerCase() === q) && cleanName(input.value) ? [{ label: `Make “${cleanName(input.value)}”`, note: "New note", run: () => newNote({ title: cleanName(input.value) }) }] : [])];
      pick = 0;
      box.innerHTML = list.map((i, n) => `<button role="option" aria-selected="${n === pick}" data-n="${n}"><span>${esc(i.label)}</span><small>${esc(i.note || "")}</small></button>`).join("");
    };
    input.oninput = show;
    input.onkeydown = (e) => {
      if (e.key === "Enter") { e.preventDefault(); if (list[pick]) done(list[pick].run); }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault(); pick = (pick + (e.key === "ArrowDown" ? 1 : list.length - 1)) % (list.length || 1);
      [...box.children].forEach((b, n) => { b.setAttribute("aria-selected", n === pick); if (n === pick) b.scrollIntoView({ block: "nearest" }); });
    };
    box.onclick = (e) => { const b = e.target.closest("[data-n]"); if (b) done(list[b.dataset.n].run); };
    show();
  }, "palette");
  if (run) await run();
}
async function toggleReading() { if (!cur) return; await save(); if (isBase(cur.path)) source = !source; else { reading = !reading; keep.set("reading", reading); } drawNote(); if (!reads()) ed.view.focus(); }
async function addPictures(files, cover = false) {
  await guard(async () => {
    if (!cur.path) { dirty = true; if (!(await save())) return; }
    const V = vaults[cur.v], folder = V.folders.find((f) => /(^|\/)(attachments|media|images)$/i.test(f)) || "Attachments";
    for (const f of files) {
      const ext = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp", "image/avif": "avif" }[f.type];
      if (!ext) { toast("Only JPEG, PNG, GIF, WebP and AVIF pictures can be added."); continue; }
      const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(",") + 1)); r.onerror = () => no(new Error("That picture could not be read.")); r.readAsDataURL(f); });
      const name = `${nameOf(cur.path)} ${stampOf(new Date()).replace("T", " ").replace(":", "")}`;
      let n = 1, path;
      do path = join(folder, `${name}${n > 1 ? ` ${n}` : ""}.${ext}`); while (V.pictures.has(path) && n++);
      await call("addPicture", cur.v, path, data);
      V.pictures.set(path, "new"); V.findPicture = null;
      if (cover) { await setCover(path); break; }
      insert(ed.view, `![[${baseOf(path)}]]\n`);
    }
    if (reads()) drawNote();
  });
}
/** The phone has no folder window of its own that gives a plain path, so the app shows the folders. */
function pickFolder(name) {
  return sheet(`<h2>Folder for ${esc(name)}</h2><p class="mono" data-here></p><div class="menu scroll" data-list></div><div class="row end"><button class="btn" data-pick="">Cancel</button><button class="btn" data-make>New folder</button><button class="btn main" data-use>Use this folder</button></div>`, (d, done) => {
    let here = "";
    const show = async (path) => {
      const r = await guard(() => call("folders", path));
      if (!r) return;
      here = r.path;
      $("[data-here]", d).textContent = here ? short(here) : "Storage";
      $("[data-use]", d).disabled = $("[data-make]", d).disabled = !here;
      $("[data-list]", d).innerHTML = `${r.up === null ? "" : `<button data-to="${esc(r.up)}">${icon("back")}<span>Up one folder</span></button>`}${r.folders.map((f) => `<button data-to="${esc(f.path)}">${icon("folder")}<span>${esc(f.name)}</span></button>`).join("") || '<p class="dim">No folders in here.</p>'}`;
    };
    d.addEventListener("click", async (e) => {
      const b = e.target.closest("button");
      if (b?.dataset.to !== undefined) show(b.dataset.to);
      if (b && "use" in b.dataset) done(here);
      if (b && "make" in b.dataset) { const n = cleanName(await ask({ title: "New folder", value: "", yes: "Make folder" }) || ""); if (n) { const p = await guard(() => call("makeFolder", here, n)); if (p) show(p); } }
    });
    show(info.home);
  });
}
async function useFolder(how, id) {
  const x = vaultInfo(id);
  let path;
  if (mobile()) { path = how === "pick" ? await pickFolder(x.name) : x.suggested; if (path) path = await guard(() => call("use", id, path)); } else path = await guard(() => call("choose", id, how));
  if (!path) return;
  if (cur?.v === id) { await save(); cur = null; }
  x.path = path; x.guess = "";
  vaults[id] = new Vault(id, call);
  tabs[id] = [];
  past = past.filter((p) => p.v !== id);
  setVault(id); at = { view: "today", v: id }; draw();
  await reload(id); draw();
  // A folder change can change what counts as another vault's folder.
  await reloadAll();
}

// ---------- what buttons do ----------
const does = {
  back: goBack, new: () => newNote(), daily, checklist: () => newNote({ text: "- [ ] " }), template: () => pickTemplate((text, name) => newNote({ text, title: "", focus: "title", name })),
  go: (b) => go({ view: b.dataset.view }),
  async vault(b) {
    if (b.dataset.v === v && at.view !== "settings") return;
    await go({ view: ["note", "settings", "github", "bin"].includes(at.view) ? "today" : at.view, v: b.dataset.v });
  },
  open: (b, e) => { const line = b.dataset.line; let pos = b.dataset.at === undefined ? undefined : +b.dataset.at; if (line) pos = vault().get(b.dataset.path).text.split("\n").slice(0, +line).join("\n").length + 1; return openNote(b.dataset.path, { pos, tab: e.ctrlKey || e.metaKey }); },
  fold: (b) => { const key = `open.${v}`, open = new Set(keep.get(key, [])), p = b.dataset.folder; if (b.getAttribute("aria-expanded") === "true") open.delete(p); else open.add(p); keep.set(key, [...open]); drawSide(); },
  side: (b) => { side = b.dataset.side; drawSide(); $("#sq")?.focus(); },
  folder: (b) => { folderShown = b.dataset.path; draw(); },
  tag: (b) => { query = `#${b.dataset.tag}`; const q = $(phone() ? "#q" : "#sq"); if (q) { q.value = query; $(phone() ? "#hits" : "#side .pane").innerHTML = hits(); } },
  sort: () => { keep.set("sort", keep.get("sort", "time") === "time" ? "name" : "time"); draw(); }, all: () => { at.all = true; draw(); }, showdone: () => { showDone = !showDone; draw(); },
  heading: (b) => (reads() ? scrollRead(+b.dataset.at) : ed.goTo(+b.dataset.at)),
  linkup: async (b) => {
    const name = linkFor(cur.path), words = b.dataset.words, from = +b.dataset.at;
    await guard(async () => { const ok = await vault().edit(b.dataset.path, (t) => (t.slice(from, from + words.length) === words ? `${t.slice(0, from)}[[${name === words ? name : `${name}|${words}`}]]${t.slice(from + words.length)}` : null)); toast(ok ? "Linked." : "That note changed. Try again."); drawRight(); });
  },
  remind: (b) => remind(b.dataset.path || cur?.path), finish: (b) => finish(b.dataset.path), reading: toggleReading, icon: pageIcon, cover: () => showPicture(vault().resolve(coverOf(ed.text()), cur?.path || "")), board: () => newBoard(), notemenu: (b) => noteMenu(b, cur?.path),
  closetab: async (b) => { const p = b.dataset.path, list = tabs[v], i = list.indexOf(p), here = at.view === "note" && cur?.path === p; if (here) await leave({ view: "notes" }); tabs[v] = list.filter((x) => x !== p); if (!here) return drawTabs(); const next = tabs[v][Math.min(i, tabs[v].length - 1)]; if (next) await openNote(next); else await go({ view: "notes" }); },
  day: (b) => { shownDay = b.dataset.day; return at.view === "calendar" ? draw() : go({ view: "calendar" }); },
  month: (b) => { const d = parseWhen(shownDay), n = +b.dataset.by; shownDay = dayOf(new Date(d.getFullYear(), d.getMonth() + n, 1)); draw(); },
  addplan: (b) => planDialog({ day: b.dataset.day, from: b.dataset.from || "" }),
  plan: (b) => { const old = lineOf(b); return old ? planDialog({ old, path: b.dataset.path, occurrence: at.view === "calendar" ? shownDay : "" }) : toast("That line changed. Look again."); },
  use: (b) => useFolder(b.dataset.how, b.dataset.v || v),
  again: async () => { vault().error = ""; draw(); await reload(); draw(); },
  mine: async () => { cur.conflict = undefined; dirty = true; await save(); banner(); }, theirs: () => { ed.replace(plainEnds(cur.conflict)); cur.conflict = undefined; dirty = false; drawNote(); },
  both: async () => { const theirs = plainEnds(cur.conflict); await guard(() => keepBoth(cur, typed())); ed.replace(theirs); cur.conflict = undefined; dirty = false; drawNote(); },
  access: () => call("askAccess"), asknotify: () => call("askNotify"), askalarms: () => call("askAlarms"),
  restore: async (b) => { await guard(async () => { toast(`“${nameOf(await call("restore", v, b.dataset.name))}” is back.`); await reload(); }); draw(); },
  emptybin: async () => { if (await ask({ title: "Empty the bin?", text: "These notes are deleted for good.", yes: "Delete them", bad: true })) { await guard(() => call("emptyBin", v)); draw(); } },
};
const TOOLS = [["check", "Task", () => lineStart(ed.view, "- [ ] ")], ["list", "List", () => lineStart(ed.view, "- ")], ["head", "Heading", () => lineStart(ed.view, "## ")], ["bold", "Bold", () => wrap(ed.view, "**")], ["italic", "Italic", () => wrap(ed.view, "*")], ["link", "Link a note", () => wrap(ed.view, "[[", "]]")], ["picture", "Picture", () => { forCover = false; $("#pickpicture").click(); }], ["in", "Indent", () => indent(ed.view)], ["out", "Outdent", () => indent(ed.view, true)]];

function listen() {
  document.addEventListener("click", (e) => {
    const link = e.target.closest(".md a, .md [data-note]");
    if (link) { e.preventDefault(); return follow({ note: link.dataset.note, tag: link.dataset.tag, href: link.getAttribute("href") || "" }, e); }
    const b = e.target.closest("[data-do]");
    if (b && !b.disabled) Promise.resolve(does[b.dataset.do](b, e)).catch((error) => toast(error.message));
  });
  document.addEventListener("auxclick", (e) => { const b = e.target.closest('[data-do="open"]'); if (b && e.button === 1) { e.preventDefault(); openNote(b.dataset.path, { tab: true }); } });
  document.addEventListener("contextmenu", (e) => {
    const b = e.target.closest("#side [data-path], #tabs [data-path], .card, #side [data-folder]");
    if (!b) return;
    e.preventDefault();
    const spot = { left: e.clientX, top: e.clientY };
    if (b.dataset.path !== undefined) noteMenu(spot, b.dataset.path); else folderMenu(spot, b.dataset.folder);
  });
  document.addEventListener("input", (e) => {
    if (e.target.id === "q" || e.target.id === "sq") { query = e.target.value; $(e.target.id === "q" ? "#hits" : "#side .pane").innerHTML = hits(); }
    if (e.target.id === "title" && cur && !cur.path) { dirty = true; keep.set("draft", { v: cur.v, folder: cur.folder, title: e.target.value, text: ed.text() }); }
  });
  document.addEventListener("submit", (e) => {
    if (!("add" in e.target.dataset)) return;
    e.preventDefault();
    const text = e.target.text.value.trim(), day = e.target.day.value;
    if (text) addTask(text, { day }).then(() => $("[data-add] input")?.focus());
  });
  // drag a to-do onto an hour, or onto a day of the month
  let planned = null;
  const spot0 = (e) => e.target.closest?.(".hour, .cell");
  $("#screen").addEventListener("dragstart", (e) => { const b = e.target.closest?.(".task")?.querySelector("[data-raw]"); planned = b ? { b, old: lineOf(b) } : null; if (planned) e.dataTransfer.setData("text/plain", planned.old?.text || ""); });
  $("#screen").addEventListener("dragover", (e) => { const s = spot0(e); if (planned?.old && s) { e.preventDefault(); $(".drop", $("#screen"))?.classList.remove("drop"); s.classList.add("drop"); } });
  $("#screen").addEventListener("dragend", () => { planned = null; $(".drop", $("#screen"))?.classList.remove("drop"); });
  $("#screen").addEventListener("drop", (e) => { const s = spot0(e), p = planned; planned = null; if (!s || !p?.old) return; e.preventDefault(); replaceLine(p.b.dataset.path, p.old, planTask(p.old.raw, { day: s.dataset.day, from: s.dataset.from || "" })); });
  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t.id === "keepon") call("keep", t.checked).then(() => { info.keep = t.checked; });
    if (t.id === "briefat") call("briefAt", t.value).then(() => { info.briefAt = t.value; sendReminders(); });
    if (t.id === "pickpicture") { addPictures([...t.files], forCover); forCover = false; t.value = ""; }
    if ("tick" in t.dataset) guard(async () => { const ok = await vault().edit(t.dataset.path, (text) => toggleTask(text, +t.dataset.line, t.dataset.raw)); if (!ok) toast("That task changed. Look again."); draw(); });
  });
  $("#title").addEventListener("blur", () => titleDone());
  $("#title").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); ed.view.focus(); } });
  $("#tools").innerHTML = TOOLS.map(([i, label], n) => `<button data-tool="${n}" aria-label="${label}">${icon(i)}</button>`).join("");
  $("#tools").addEventListener("pointerdown", (e) => e.preventDefault()); // the keyboard stays open
  $("#tools").addEventListener("click", (e) => { const b = e.target.closest("[data-tool]"); if (b) TOOLS[b.dataset.tool][2](); });
  ed.view.contentDOM.addEventListener("focus", () => { $("#tools").hidden = !phone() || reads(); });
  ed.view.contentDOM.addEventListener("blur", () => setTimeout(() => { if (!ed.view.hasFocus) $("#tools").hidden = true; }, 150));
  $("#page").addEventListener("click", (e) => { if (!reads() && (e.target.id === "page" || e.target.id === "edit" || e.target.className === "col")) ed.view.focus(); });
  // drag a note onto a folder
  const side0 = $("#side");
  let dragged = "";
  side0.addEventListener("dragstart", (e) => { dragged = e.target.closest?.("[data-path]")?.dataset.path || ""; e.dataTransfer.setData("text/plain", dragged && `[[${linkFor(dragged)}]]`); });
  const over = (e) => e.target.closest?.("[data-folder]");
  side0.addEventListener("dragover", (e) => { const f = over(e); if (f && dragged) { e.preventDefault(); $(".drop", side0)?.classList.remove("drop"); f.classList.add("drop"); } });
  side0.addEventListener("dragend", () => { dragged = ""; $(".drop", side0)?.classList.remove("drop"); });
  side0.addEventListener("drop", (e) => { const f = over(e), from = dragged; dragged = ""; if (!f || !from) return; e.preventDefault(); const to = join(f.dataset.folder, baseOf(from)); if (to !== from) relocate(from, to); else drawSide(); });

  document.addEventListener("keydown", (e) => {
    if ($("dialog[open]")) return;
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey, run = (f) => { e.preventDefault(); Promise.resolve(f()).catch((error) => toast(error.message)); };
    if (e.altKey && k === "arrowleft") return run(goBack);
    if (e.altKey && k === "arrowright") return run(goForward);
    if (!mod || e.altKey) return;
    if (k === "o" || k === "p") return run(palette);
    if (k === "n") return run(() => newNote());
    if (k === "d") return run(daily);
    if (k === "e") return run(toggleReading);
    if (k === "g" && !e.shiftKey) return run(() => go({ view: "graph" }));
    if (k === "s") return run(save);
    if (k === "f" && e.shiftKey) return run(() => searchFor(query));
    if (k === "w" && at.view === "note" && cur) return run(() => (cur.path ? does.closetab({ dataset: { path: cur.path } }) : go({ view: "notes" })));
  }, true);
  const form = () => { const next = mobile() || innerWidth < 760 ? "phone" : "desk"; if (document.body.dataset.form !== next) { document.body.dataset.form = next; if (info) draw(); } };
  addEventListener("resize", form);
  form();
  shell.on(async (m) => {
    if (m.kind === "program") return programEvent(m);
    if (m.kind === "back") { const d = [...document.querySelectorAll("dialog[open]")].pop(); return d ? d.close() : goBack().catch((e) => toast(e.message)); }
    if (m.kind === "closing") { try { if (cur?.conflict) await keepBoth(cur, typed()); else if (!(await save())) return; await call("saved"); } catch (e) { toast(e.message); } return; }
    if (m.kind === "pause") return save();
    if (m.kind === "resume") { if (mobile()) { const now = await call("info"); const changed = JSON.stringify([now.access, now.notify, now.alarms]) !== JSON.stringify([info.access, info.notify, info.alarms]); info = now; if (changed) draw(); } return reloadAll(); }
    if (m.kind === "open") return incoming(m);
  });
}
/** Something from outside: a reminder, a widget button, a shortcut or text shared from another app. */
async function incoming(m) {
  await ready;
  const to = m.v && vaultInfo(m.v)?.path ? m.v : v;
  if (m.path) { await reload(to); return openNote(m.path, { inVault: to }); }
  if (m.view) { shownDay = dayOf(new Date()); return go({ view: m.view, v: to }); }
  if (vaultInfo().away || !vault().ready) { const x = info.vaults.find((y) => !y.away && vaults[y.id].ready); if (!x) return toast("Choose a folder for your notes first."); await go({ view: "notes", v: x.id }); }
  if (m.make === "daily") return daily();
  if (m.make === "checklist") return newNote({ text: "- [ ] " });
  if (m.make === "note") return newNote();
  if (typeof m.text === "string") {
    const open = info.vaults.filter((x) => !x.away && vaults[x.id].ready);
    const id = open.length > 1 ? await sheet(`<h2>Save to</h2><p>${esc((m.title || m.text).slice(0, 120))}</p><div class="menu">${open.map((x) => `<button data-pick="${x.id}" data-vault="${x.id}"><span class="name">${esc(x.name)}</span></button>`).join("")}</div>`) : open[0]?.id;
    if (!id) return;
    if (id !== v) await go({ view: "notes", v: id });
    return newNote({ text: m.text, title: cleanName(m.title || "") });
  }
}

// ---------- start ----------
let started;
const ready = new Promise((ok) => { started = ok; });
async function start() {
  info = await call("info");
  for (const x of info.vaults) vaults[x.id] = new Vault(x.id, call);
  const last = keep.get("vault", ""), first = info.vaults.find((x) => x.id === last && !x.away) || info.vaults.find((x) => x.path && !x.away) || info.vaults.find((x) => !x.away);
  reading = !mobile() && keep.get("reading", false);
  setVault(first.id);
  at = { view: "today", v };
  const here = () => vaults[cur?.v || v];
  ed = createEditor($("#edit"), {
    exists: (t) => !t || !!here().resolve(t, cur?.path || ""),
    picture: (t) => { const p = here().resolve(t, cur?.path || ""); return p ? call("picture", here().id, p) : Promise.resolve(""); },
    notes: () => here().list().filter((n) => n.path !== cur?.path).map((n) => ({ name: n.name, folder: n.folder, link: linkFor(n.path) })),
    tags: () => here().tags().map(([t]) => t), follow, changed: edited, paste: addPictures,
  });
  listen();
  draw();
  if (!info.access) { await reload(v); draw(); }
  const draft = keep.get("draft", null);
  if (draft?.text?.trim() && vaults[draft.v]?.ready && draft.v === v) { await newNote({ folder: draft.folder, text: draft.text, title: draft.title }); toast("This new note was not saved last time, so here it is again."); }
  started();
  call("ready").catch(() => {});
  if (!info.access) await reloadAll();
  redraw(ed.view);
  sendReminders();
  setInterval(() => { if (!document.hidden && info && !info.access) reloadAll(); }, 10000);
  setInterval(sendReminders, 10 * 60000); // the alerts reach two weeks ahead and move along
}
start().catch((e) => { $("#screen").innerHTML = `<div class="col"><h1>Symbiote Mycelium could not start</h1><p>${esc(e.message)}</p></div>`; });
