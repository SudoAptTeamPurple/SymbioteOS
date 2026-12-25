// StoryDeck: the window. Draw a spread, look through the deck, and keep readings as notes in one folder.
// Copyright (C) 2026 the SymbioteOS authors. SPDX-License-Identifier: GPL-3.0-or-later
import { face, sides } from "./card.js";
import { deal, FAMILIES, family, meaning, names, perCharacter, positions, search, under } from "./deck.js";
import { note, page, plain, read } from "./reading.js";

const $ = (id) => document.getElementById(id), call = window.storydeck.call;
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (k === "class") e.className = v; else if (k in e && typeof v !== "string") e[k] = v; else e.setAttribute(k, v);
  e.append(...kids.filter((k) => k !== null && k !== undefined && k !== false));
  return e;
}
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const pad = (n) => String(n).padStart(2, "0");
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

let deck, folder, mycelium = false, tab = "draw";
let spread, drawn = [], characters = "", project = "", turns = true;
let saved = { path: "", text: "", date: "" }; // the note this reading was last kept in, and what was written
let kind = "", readings = [], openPath = "";

// ---- Small things

let toasting;
function toast(text) { clearTimeout(toasting); $("toast").textContent = text; $("toast").hidden = false; toasting = setTimeout(() => { $("toast").hidden = true; }, 5000); }
const tell = (error) => toast(error.message);

/** A question or a card over the window. Each choice is [label, what to do, main]. */
function ask(title, parts, choices) {
  const d = $("dialog"), row = el("div", { class: "row end" });
  for (const [label, go, main] of choices) row.append(el("button", { class: main ? "main" : "", onclick: () => { d.close(); go?.(); } }, label));
  d.replaceChildren(el("h2", { id: "dtitle" }, title), ...parts, row);
  if (d.open) d.close();
  d.showModal();
}
$("dialog").addEventListener("click", (e) => { if (e.target === $("dialog")) $("dialog").close(); });

// ---- The table, kept over restarts

let remembering;
const state = () => ({ spread: spread.id, characters, project, turns, saved, cards: drawn.map((d) => ({ label: d.label, id: d.card.id, reversed: d.reversed, up: d.up, note: d.note })) });
function remember() { clearTimeout(remembering); remembering = setTimeout(() => call("remember", state()).catch(tell), 300); }
function recall(t) {
  spread = deck.spreads.find((s) => s.id === t?.spread) || deck.spreads.find((s) => s.id === "seed");
  characters = typeof t?.characters === "string" ? t.characters : "The host, The widow, The detective, The heir";
  project = typeof t?.project === "string" ? t.project : "";
  turns = t?.turns !== false;
  const l = (Array.isArray(t?.cards) ? t.cards : []).map((c) => ({ label: String(c.label), card: deck.cards.find((x) => x.id === c.id), reversed: !!c.reversed, up: !!c.up, note: String(c.note || "") }));
  if (l.length && l.every((d) => d.card)) { drawn = l; if (typeof t.saved?.path === "string") saved = { path: t.saved.path, text: String(t.saved.text), date: String(t.saved.date) }; }
}
const projectName = () => project.trim() || folder.name || "Untitled";
const date = () => (saved.path && saved.date) || today();
const text = () => note(spread, projectName(), date(), drawn);
const unsaved = () => drawn.some((d) => d.note.trim()) && text() !== saved.text;

// ---- Draw

function dealNow() {
  drawn = deal(deck.cards, spread, characters, turns);
  saved = { path: "", text: "", date: "" };
  remember(); drawTable(); drawNotes();
  $("left").scrollTo({ top: 0 }); $("notes").scrollTo({ top: 0 });
}
/** Deals again, but asks first when there are notes that aren't kept anywhere. */
function again(before) {
  const go = () => { before?.(); drawPick(); dealNow(); };
  if (!unsaved()) return go();
  return ask("Clear the table?", [el("p", {}, "You wrote notes on this reading that aren't saved yet. Drawing again takes them away.")],
    [["Clear and draw", go], ["Save it first", () => save(), true]]);
}

function drawPick() {
  $("spreads").replaceChildren(...deck.spreads.map((s) => el("button", {
    class: "chip", "aria-pressed": String(s === spread), title: perCharacter(s) ? "A card for each character, and a place" : s.positions.length === 1 ? "1 card" : `${s.positions.length} cards`,
    onclick: () => { if (s !== spread) again(() => { spread = s; }); },
  }, s.name)));
  $("use").textContent = `Use it when: ${lower(spread.use)}`;
  $("who").hidden = !perCharacter(spread);
  $("characters").value = characters;
  $("turns").checked = turns;
}
const says = (d, i) => `Card ${i + 1}, ${d.label}: ${d.up ? d.card.name + (d.reversed ? ", reversed" : "") : "face down, press to turn it over"}`;
function drawTable() {
  const n = drawn.length;
  $("table").style.setProperty("--cols", n === 1 ? 1 : n <= 3 ? n : n === 4 ? 4 : 5);
  $("table").replaceChildren(...drawn.map((d, i) => {
    const b = el("button", { class: "card", "aria-label": says(d, i), "data-up": String(d.up) }, sides(d.card, d.reversed));
    b.addEventListener("click", () => {
      if (d.up) return about(d.card, d.reversed);
      d.up = true; b.dataset.up = "true"; b.setAttribute("aria-label", says(d, i));
      remember(); drawNotes(d);
      return undefined;
    });
    return el("div", { class: "slot" }, el("span", { class: "pos" }, `${i + 1}  ${d.label}`), b);
  }));
}
/** What the turned cards say, with room to write. */
function drawNotes(fresh) {
  const up = drawn.filter((d) => d.up);
  $("all").hidden = up.length === drawn.length;
  $("keep").hidden = !up.length;
  $("project").value = project;
  $("project").placeholder = folder.name || "A story, a book, a character";
  $("save").textContent = folder.state === "none" ? "Pick a folder and save" : `Save to ${folder.name}`;
  if (!up.length) return $("notes").replaceChildren(el("p", { class: "empty" }, "Press a card to turn it over. Its meaning and a writing prompt show here, with room for your notes."));
  let to;
  $("notes").replaceChildren(...up.map((d) => {
    const area = el("textarea", { rows: 3, "aria-label": `Notes on ${d.card.name}`, placeholder: "What does this card give your story?", oninput: () => { d.note = area.value; remember(); } });
    area.value = d.note;
    const k = el("article", { class: "say" }, el("span", { class: "dim" }, d.label), el("h3", {}, d.card.name + (d.reversed ? ", reversed" : "")),
      d.card.emotion ? el("span", { class: "dim" }, `${d.card.suit}: ${lower(d.card.emotion)}`) : null,
      el("p", {}, meaning(d.card, d.reversed)), d.card.hides ? el("p", {}, `Hides: ${lower(d.card.hides)}`) : null, el("p", { class: "prompt" }, d.card.prompt), area);
    if (d === fresh) to = k;
    return k;
  }));
  to?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  return undefined;
}

// ---- Keeping a reading

let saving = false;
async function save() {
  if (saving) return;
  saving = true;
  try {
    if (folder.state === "none" && !(await choose())) return;
    const mine = drawn, r = { text: text(), project: projectName(), date: date(), spread: spread.name, path: saved.path, was: saved.text };
    const { path, again: same } = await call("save", r);
    if (mine === drawn) { saved = { path, text: r.text, date: r.date }; remember(); }
    ask(same ? "Note updated" : "Saved as a note", [el("p", { class: "path" }, `${folder.name} / ${path.replace(/\.md$/, "").replaceAll("/", " / ")}`)],
      [["Show in Files", () => call("showNote", path).catch(tell)], ["Open the note", () => call("openNote", path).catch(tell)], ["Done", null, true]]);
    load();
  } catch (error) { await look(); tell(error); } finally { saving = false; }
}

// ---- The folder

function showFolder() {
  const f = folder, name = f.name || "folder";
  $("folder").replaceChildren(el("i", { class: f.state === "ok" ? "dot on" : "dot" }), f.state === "none" ? "Pick a folder" : name);
  $("folder").title = f.path;
  const say = {
    missing: `${name} isn't there right now. StoryDeck looked for ${f.path}. If it was moved, or has another name, pick it again. Nothing is saved until then.`,
    closed: `This account may not open ${f.path}. Sign in to the account it belongs to, or pick another folder.`,
    locked: `${name} can be read but not changed by this account, so readings can't be saved there.`,
    file: `${f.path} is a file, not a folder.`,
  }[f.state];
  $("notice").hidden = !say;
  if (say) $("notice").replaceChildren(el("p", {}, say), el("button", { onclick: () => look(true) }, "Look again"), el("button", { class: "main", onclick: () => choose().catch(tell) }, "Pick the folder"));
}
async function look(say) {
  const was = folder.state;
  folder = await call("look");
  showFolder();
  if (was !== folder.state) { $("save").textContent = `Save to ${folder.name}`; load(); }
  if (say && folder.state === was) toast(folder.state === "ok" ? `${folder.name} is there.` : "Still the same.");
}
async function choose() {
  let f;
  try { f = await call("choose"); } catch (error) { tell(error); return false; }
  if (!f) return false;
  took(f);
  toast(`Readings go to ${f.name} now.`);
  return f.state === "ok";
}
function took(f) { if (f.path !== folder.path) openPath = ""; folder = f; showFolder(); drawNotes(); load(); }
function settings() {
  if (folder.state === "none") { choose(); return; }
  ask("Your folder", [el("p", { class: "path" }, folder.path),
    el("p", {}, "New readings are kept there in a folder called StoryDeck, as plain notes. StoryDeck never deletes a note or writes over one that was changed somewhere else, and it doesn't use the internet.")],
    [["Pick another folder", () => choose()], ["Done", null, true]]);
}

// ---- Cards

function library() {
  const l = search(deck.cards, kind, $("q").value);
  $("count").textContent = l.length === 1 ? "1 card" : `${l.length} cards`;
  $("families").replaceChildren(...["", ...FAMILIES].map((f) => el("button", { class: "chip", "aria-pressed": String(f === kind), onclick: () => { kind = f; library(); } }, f || "All")));
  $("library").replaceChildren(...(l.length ? l.map((c) => el("button", { class: "card", "data-up": "true", "aria-label": c.name, onclick: () => about(c, false) }, face(c, false))) : [el("p", { class: "empty" }, "No card has those words.")]));
}
function about(c, reversed) {
  const line = (k, v) => el("p", {}, el("strong", {}, `${k}: `), v);
  ask(c.name, [el("div", { class: "about" }, el("span", { class: "card" }, face(c, reversed)), el("div", {},
    el("p", { class: "dim" }, [under(c), family(c), c.character_type, c.emotion].filter(Boolean).join(" \u00b7 ")),
    line("Upright", c.upright), line("Reversed", c.reversed), c.hides ? line("Hides", c.hides) : null, el("p", { class: "prompt" }, c.prompt)))], [["Close", null, true]]);
}

// ---- Readings

const plainPath = (r) => r.path.replace(/\.md$/i, ""); // so "Seed 2" comes after "Seed"
let asked = 0;
async function load() {
  const mine = ++asked;
  let why = "", skipped = 0;
  if (folder.state === "ok" || folder.state === "locked") {
    try {
      const r = await call("list");
      if (mine !== asked) return;
      skipped = r.skipped;
      readings = r.readings.map((x) => read(x.path, x.text)).filter(Boolean)
        .sort((a, b) => a.project.localeCompare(b.project, undefined, { sensitivity: "base" }) || b.date.localeCompare(a.date) || plainPath(b).localeCompare(plainPath(a), undefined, { numeric: true }));
    } catch (error) { if (mine !== asked) return; readings = []; why = error.message; }
  } else { readings = []; why = folder.state === "none" ? "Saved readings show here once you pick a folder." : "Your readings show here when the folder is back."; }
  $("projects").replaceChildren(...[...new Set(readings.map((r) => r.project))].map((p) => el("option", { value: p })));
  drawList(why || (readings.length ? "" : "No readings yet. Draw a spread, turn the cards and save."), skipped);
}
function drawList(why, skipped) {
  const out = [];
  let group = null;
  if (!readings.some((r) => r.path === openPath)) openPath = readings[0]?.path || "";
  for (const r of readings) {
    if (r.project !== group) { group = r.project; out.push(el("h2", {}, group)); }
    out.push(el("button", { class: "item", "aria-current": String(r.path === openPath), onclick: () => { openPath = r.path; drawList("", skipped); } }, el("b", {}, r.spread || "Reading"), el("span", { class: "dim" }, r.date), el("span", { class: "names" }, r.cards.join(", "))));
  }
  if (why) out.push(el("p", { class: "empty" }, why));
  if (skipped) out.push(el("p", { class: "dim" }, skipped === 1 ? "One place in the folder couldn't be read." : `${skipped} places in the folder couldn't be read.`));
  const at = $("list").scrollTop;
  $("list").replaceChildren(...out);
  $("list").scrollTop = at;
  drawReading(readings.find((r) => r.path === openPath));
}
function bold(s) { return s.split(/\*\*(.+?)\*\*/).map((x, i) => (i % 2 ? el("strong", {}, x) : x)); }
function drawReading(r) {
  if (!r) return $("reading").replaceChildren();
  const body = el("div", { class: "paper" }, el("p", { class: "path" }, r.path.replaceAll("/", " / ")));
  let list = null;
  for (const [k, t] of page(r)) {
    if (k === "item") { if (!list) body.append(list = el("ul")); list.append(el("li", {}, ...bold(t))); continue; }
    list = null;
    body.append(k === "dim" ? el("p", { class: "dim" }, t) : el(k === "quote" ? "blockquote" : k === "text" ? "p" : k, {}, ...bold(t)));
  }
  return $("reading").replaceChildren(el("div", { class: "row acts" },
    el("button", { class: "main", onclick: () => call("openNote", r.path).catch(tell) }, "Open the note"), el("button", { onclick: () => add(r) }, "Add a line"),
    el("button", { onclick: () => call("showNote", r.path).catch(tell) }, "Show in Files"), el("button", { onclick: () => call("copy", r.text).then(() => toast("Copied."), tell) }, "Copy"),
    mycelium ? el("button", { onclick: () => call("mycelium").then(() => toast("Mycelium opens at its own front page. Look for the reading in its folder list."), tell) }, "Open Mycelium") : null), body);
}
function add(r) {
  const area = el("textarea", { rows: 4, placeholder: "What came of it?", "aria-label": "Your line" });
  ask("Add to this reading", [el("p", { class: "dim" }, "It goes at the end of the note."), area], [["Cancel"], ["Add it", async () => {
    if (!area.value.trim()) return;
    try {
      const t = await call("add", r.path, today(), area.value);
      readings = readings.map((x) => (x.path === r.path ? read(r.path, t) : x)); drawList("", 0); toast("Added.");
    } catch (error) { tell(error); add(r); $("dialog").querySelector("textarea").value = area.value; }
  }, true]]);
  area.focus();
}

// ---- Start

function show(name) {
  tab = name; $("toast").hidden = true;
  for (const b of $("tabs").children) if (b.dataset.tab === name) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  for (const t of ["draw", "cards", "readings"]) $(t).hidden = t !== name;
  if (name === "readings") load();
}
$("tabs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) show(b.dataset.tab); });
$("folder").addEventListener("click", settings);
$("shuffle").addEventListener("click", () => { if (!positions(spread, characters).length) { toast("Type at least one character's name first."); $("characters").focus(); return; } again(); });
$("characters").addEventListener("input", (e) => { characters = e.target.value; remember(); if (names(characters).length === 12) $("use").textContent = "Twelve characters is the most that fits."; });
$("turns").addEventListener("change", (e) => { turns = e.target.checked; remember(); toast(turns ? "From the next draw, some cards come upside down." : "From the next draw, every card is upright."); });
$("all").addEventListener("click", () => { for (const d of drawn) d.up = true; remember(); document.querySelectorAll("#table .card").forEach((b, i) => { b.dataset.up = "true"; b.setAttribute("aria-label", says(drawn[i], i)); }); drawNotes(); });
$("project").addEventListener("input", (e) => { project = e.target.value; remember(); });
$("keep").addEventListener("submit", (e) => { e.preventDefault(); save(); });
$("copy").addEventListener("click", () => call("copy", plain(spread, drawn)).then(() => toast("Copied."), tell));
$("q").addEventListener("input", library);
document.addEventListener("keydown", (e) => { if (e.ctrlKey && e.key.toLowerCase() === "s") { e.preventDefault(); if (!$("dialog").open && drawn.some((d) => d.up)) save(); } });
window.storydeck.on(async (m) => {
  if (m.kind === "closing") { clearTimeout(remembering); await call("remember", state()).catch(() => {}); await call("saved"); }
  else if (m.kind === "resume") { await look(); if (tab === "readings" && !$("dialog").open) load(); }
  else if (m.kind === "folder") { took(await call("look")); if (m.say) toast(m.say); }
});

const info = await call("info");
({ deck, folder } = info); mycelium = info.mycelium;
recall(info.table);
if (!drawn.length) drawn = deal(deck.cards, spread, characters, turns);
showFolder(); drawPick(); drawTable(); drawNotes(); library(); load();
if (info.say) toast(info.say);
document.body.dataset.ready = "true";
