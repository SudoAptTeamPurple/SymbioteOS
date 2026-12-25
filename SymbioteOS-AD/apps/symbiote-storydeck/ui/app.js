// StoryDeck: the window. Draw a spread, look through the deck, and keep readings as notes in one folder.
// Copyright (C) 2026 the SymbioteOS authors. SPDX-License-Identifier: GPL-3.0-or-later
import { face, sides } from "./card.js";
import { deal, FAMILIES, family, meaning, names, perCharacter, positions, search, under } from "./deck.js";
import { note, page, parts, plain, read, table } from "./reading.js";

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
let claude, side = "notes", waiting = null; // waiting: the message Claude is answering, and the answer so far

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
  $("keep").hidden = !up.length || side !== "notes";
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
    el("p", {}, "New readings are kept there in a folder called StoryDeck, as plain notes. StoryDeck never deletes a note or writes over one that was changed somewhere else. It only goes online when you send Claude a message, and never sends your notes by itself.")],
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
/** The parts of a text, under each other. */
function lay(l, body) {
  let list = null;
  for (const [k, t] of l) {
    if (k === "item") { if (!list) body.append(list = el("ul")); list.append(el("li", {}, ...bold(t))); continue; }
    list = null;
    body.append(k === "dim" ? el("p", { class: "dim" }, t) : el(k === "quote" ? "blockquote" : k === "text" ? "p" : k, {}, ...bold(t)));
  }
  return body;
}
function bold(s) { return s.split(/\*\*(.+?)\*\*/).map((x, i) => (i % 2 ? el("strong", {}, x) : x)); }
function drawReading(r) {
  if (!r) return $("reading").replaceChildren();
  const body = el("div", { class: "paper" }, el("p", { class: "path" }, r.path.replaceAll("/", " / ")));
  lay(page(r), body);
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

// ---- Claude

const IDEAS = ["What story do these cards tell together?", "Give me three ways this scene could open.", "Ask me questions about my characters."];
const answer = (t) => lay(parts(t.split("\n")), el("div", { class: "paper" }));
const bubble = (who, text, more) => el("article", { class: `msg ${who}` }, el("span", { class: "dim" }, who === "you" ? "You" : "Claude"), who === "you" ? el("p", { class: "mine" }, text) : answer(text), more);
const roll = () => (innerWidth <= 900 ? $("draw") : $("log")); // what scrolls: in a small window the whole page does
const atEnd = () => roll().scrollHeight - roll().scrollTop - roll().clientHeight < 60;
const toEnd = () => { if (side === "claude") roll().scrollTop = roll().scrollHeight; };

function drawClaude(note) {
  const has = claude.chat.length > 0;
  $("ask").hidden = !claude.key;
  $("fresh").hidden = $("keepchat").hidden = !has;
  $("send").textContent = waiting ? "Stop" : "Send";
  for (const id of ["fresh", "keepchat", "key"]) $(id).disabled = !!waiting;
  if (!claude.key) return $("log").replaceChildren(keyForm(has));
  const out = claude.chat.map((m) => bubble(m.who, m.text, m.who === "claude" ? el("button", { class: "small", onclick: () => call("copy", m.text).then(() => toast("Copied."), tell) }, "Copy") : null));
  if (note) out.push(el("p", { class: "dim" }, note));
  if (waiting) { waiting.at = answer(waiting.got); out.push(bubble("you", waiting.text), el("article", { class: "msg claude" }, el("span", { class: "dim" }, "Claude"), waiting.at, waiting.dots = el("p", { class: "dim", role: "status", hidden: !!waiting.got }, "Thinking..."))); }
  if (!out.length) out.push(el("p", { class: "empty" }, "Talk the cards over with Claude."), ...IDEAS.map((t) => el("button", { class: "idea", onclick: () => say(t) }, t)));
  $("log").replaceChildren(...out);
  toEnd();
  return undefined;
}
function keyForm(has) {
  const box = el("input", { type: "password", autocomplete: "off", spellcheck: "false", placeholder: "sk-ant-...", "aria-label": "Your Claude API key" });
  const go = el("button", { class: "main" }, "Use this key");
  return el("form", { id: "keyform", onsubmit: async (e) => {
    e.preventDefault();
    if (go.disabled) return;
    go.disabled = true; go.textContent = "Checking...";
    try { claude = await call("claudeKey", box.value); box.value = ""; drawClaude(); $("words").focus(); toast(claude.key === "kept" ? "The key works. It's locked in your account's keyring." : "The key works. StoryDeck forgets it when you close the app."); }
    catch (error) { tell(error); go.disabled = false; go.textContent = "Use this key"; box.focus(); }
  } }, el("h3", {}, has ? "Your chat is still here" : "Talk the cards over with Claude"),
  el("p", {}, "Claude needs a key of your own from the Claude Console. What you use is billed there, apart from any Claude plan."),
  el("p", {}, claude.keyring ? "StoryDeck keeps the key locked in this account's keyring, and only sends it to Claude." : "This account has no keyring that StoryDeck can use, so it forgets the key when you close the app."),
  box, el("div", { class: "row" }, go, el("button", { type: "button", onclick: () => call("claudeKeys").catch(tell) }, "Get a key")));
}
async function say(t) {
  if (waiting || !t.trim()) return;
  waiting = { text: t.trim(), got: "" };
  const mine = waiting;
  $("words").value = "";
  drawClaude();
  let note = "", back = false;
  try { const r = await call("claudeSay", mine.text, drawn.some((d) => d.up) ? table(spread, project, drawn) : ""); claude = r; note = r.note; back = r.lost && r.stopped; }
  catch (error) { note = error.message; back = true; }
  waiting = null;
  if (back && !$("words").value) $("words").value = mine.text; // nothing typed is lost
  drawClaude(note);
}
/** A piece of the answer. The text is laid out again at most once a frame. */
let laying = 0;
function piece(t) {
  if (!waiting) return;
  waiting.got += t; waiting.dots.hidden = true;
  laying ||= requestAnimationFrame(() => { laying = 0; if (!waiting) return; const end = atEnd(), a = answer(waiting.got); waiting.at.replaceWith(a); waiting.at = a; if (end) toEnd(); });
}
function beside(name) {
  side = name;
  for (const b of $("sides").children) b.setAttribute("aria-pressed", String(b.dataset.side === name));
  $("notes").hidden = name !== "notes"; $("claude").hidden = name !== "claude";
  drawNotes();
  if (name === "claude") { toEnd(); (claude.key ? $("words") : $("log").querySelector("input"))?.focus(); }
}
async function keepChat() {
  try {
    if (folder.state === "none" && !(await choose())) return;
    const { path, again: same } = await call("claudeSave", projectName(), today());
    ask(same ? "Chat updated" : "Chat saved as a note", [el("p", { class: "path" }, `${folder.name} / ${path.replace(/\.md$/, "").replaceAll("/", " / ")}`)],
      [["Show in Files", () => call("showNote", path).catch(tell)], ["Open the note", () => call("openNote", path).catch(tell)], ["Done", null, true]]);
  } catch (error) { await look(); tell(error); }
}
$("sides").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) beside(b.dataset.side); });
$("ask").addEventListener("submit", (e) => { e.preventDefault(); if (waiting) call("claudeStop").catch(tell); else say($("words").value); });
$("words").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); say(e.target.value); } });
$("keepchat").addEventListener("click", keepChat);
$("fresh").addEventListener("click", () => ask("Start a new chat?", [el("p", {}, "This chat goes away, unless you saved it as a note.")],
  [["Keep this chat"], ["New chat", async () => { try { claude = await call("claudeNew"); drawClaude(); $("words").focus(); } catch (error) { tell(error); } }, true]]));
$("key").addEventListener("click", () => ask("Your Claude key", [el("p", {}, claude.key === "kept" ? "The key is locked in this account's keyring. Taking it out here doesn't switch it off in the Claude Console." : "StoryDeck forgets this key when you close the app.")],
  [["Open the Claude Console", () => call("claudeKeys").catch(tell)], ["Take the key out", async () => { try { claude = await call("claudeForget"); drawClaude(); } catch (error) { tell(error); } }], ["Done", null, true]]));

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
document.addEventListener("keydown", (e) => { if (e.ctrlKey && e.key.toLowerCase() === "s") { e.preventDefault(); if ($("dialog").open || tab !== "draw") return; if (side === "claude") { if (claude.chat.length && !waiting) keepChat(); } else if (drawn.some((d) => d.up)) save(); } });
let ready, begun = false; // what happens to the window before the first card is dealt has to wait
const start = new Promise((go) => { ready = go; });
window.storydeck.on(async (m) => {
  if (!begun) { if (m.kind === "closing") { await call("saved"); return; } await start; }
  if (m.kind === "closing") { clearTimeout(remembering); await call("remember", state()).catch(() => {}); await call("saved"); }
  else if (m.kind === "claude") piece(m.text);
  else if (m.kind === "resume") { await look(); if (tab === "readings" && !$("dialog").open) load(); }
  else if (m.kind === "folder") { took(await call("look")); if (m.say) toast(m.say); }
});

const [info, chat] = await Promise.all([call("info"), call("claude")]);
({ deck, folder } = info); mycelium = info.mycelium; claude = chat;
recall(info.table);
if (!drawn.length) drawn = deal(deck.cards, spread, characters, turns);
showFolder(); drawPick(); drawTable(); drawNotes(); drawClaude(); library(); load();
if (info.say) toast(info.say);
begun = true; ready();
document.body.dataset.ready = "true";
