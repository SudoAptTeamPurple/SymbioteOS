// Documents: .docx in the page editor, Markdown, text and web pages as text with a reading view.
import { EditorState, NodeSelection, Plugin, PluginKey, TextSelection } from "prosemirror-state";
import { Decoration, DecorationSet, EditorView } from "prosemirror-view";
import { baseKeymap, chainCommands, createParagraphNear, deleteSelection, exitCode, joinBackward, liftEmptyBlock, newlineInCode, selectAll, selectNodeBackward, splitBlockAs, toggleMark } from "prosemirror-commands";
import { closeHistory, history, redo, redoDepth, undo, undoDepth } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import { InputRule, inputRules, undoInputRule } from "prosemirror-inputrules";
import { gapCursor } from "prosemirror-gapcursor";
import { dropCursor } from "prosemirror-dropcursor";
import { TableView, addColumnAfter, addColumnBefore, addRowAfter, addRowBefore, columnResizing, deleteColumn, deleteRow, deleteTable, goToNextCell, isInTable, mergeCells, splitCell, tableEditing } from "prosemirror-tables";
import DOMPurify from "dompurify";
import { marked } from "marked";
import { Docx, STYLE_NAMES, highlights, safeLink } from "../core/docx.js";
import { decodeText } from "../core/csv.js";
import { ask, askText, h, icon, menu, palette, phone, toast, tool } from "./dom.js";
import { call, store } from "./common.js";
import { draw, makeSchema, pastedHtml, styleSheet } from "./schema.js";
marked.use({ renderer: { checkbox: ({ checked }) => (checked ? "☑ " : "☐ ") } });

let file = null, schema = null, view = null, originals = [], plain = null; // plain: {area, kind, eol} for .txt and .md
let page = null, bar = {}, count = null, findBar = null;
const sheet = new CSSStyleSheet();
document.adoptedStyleSheets = [sheet];
const run = (command) => { const ok = command(view.state, view.dispatch, view); view.focus(); return ok; };
const paragraphs = (state) => { const out = [], seen = new Set(); for (const r of state.selection.ranges) state.doc.nodesBetween(r.$from.pos, r.$to.pos, (node, pos) => { if (node.type.name === "paragraph" && !seen.has(pos)) { seen.add(pos); out.push({ node, pos }); } }); return out; };
const setParagraphs = (change) => (state, dispatch) => { const list = paragraphs(state); if (!list.length) return false; if (dispatch) { const tr = state.tr; for (const { node, pos } of list) tr.setNodeMarkup(pos, null, { ...node.attrs, ...change(node) }, node.marks); dispatch(tr.scrollIntoView()); } return true; };
const listOf = (node) => (node.attrs.list !== null ? (file.level(node.attrs.list, node.attrs.lvl) ? { num: node.attrs.list, lvl: node.attrs.lvl } : null) : file.styleList(node.attrs.style));

// ---------- lists ----------
const labels = new Plugin({
  state: {
    init: (_, state) => mark(state.doc),
    apply: (tr, old) => (tr.docChanged ? mark(tr.doc) : old),
  },
  props: { decorations(state) { return this.getState(state); } },
});
function mark(doc) {
  const next = file.counter(), out = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== "paragraph") return node.type.name !== "kept_block";
    const list = listOf(node), hit = list && next(list.num, list.lvl);
    if (hit) { const hang = /^-([\d.]+)pt$/.exec(file.css("p", node.attrs.raw)["text-indent"] ?? hit.level.look["text-indent"] ?? ""); out.push(Decoration.node(pos, pos + node.nodeSize, { "data-label": hit.text, style: `--hang:${hang?.[1] ?? 0}pt` })); }
    return false;
  });
  return DecorationSet.create(doc, out);
}
const toggleList = (bullet) => (state, dispatch) => {
  const list = paragraphs(state);
  if (!list.length) return false;
  const same = (node) => { const l = listOf(node); return l && file.isBullet(l.num) === bullet; };
  if (list.every(({ node }) => same(node))) return setParagraphs((node) => ({ list: file.styleList(node.attrs.style) ? "0" : null, lvl: 0 }))(state, dispatch);
  const $pos = state.doc.resolve(list[0].pos), before = $pos.nodeBefore; // carry on with the list right above
  const num = before?.type.name === "paragraph" && same(before) ? listOf(before).num : file.newList(bullet);
  return setParagraphs((node) => ({ list: num, lvl: listOf(node)?.lvl ?? 0 }))(state, dispatch);
};
const level = (by) => (state, dispatch) => { const list = paragraphs(state).filter(({ node }) => listOf(node)); return list.length ? setParagraphs((node) => { const l = listOf(node); return l ? { list: l.num, lvl: Math.max(0, Math.min(8, l.lvl + by)) } : {}; })(state, dispatch) : false; };
const leaveList = (state, dispatch) => { const { $from, empty } = state.selection, node = $from.parent; if (!empty || $from.parentOffset || node.type.name !== "paragraph" || !listOf(node)) return false; return setParagraphs(() => ({ list: file.styleList(node.attrs.style) ? "0" : null, lvl: 0 }))(state, dispatch); };
const enterInList = (state, dispatch) => (state.selection.$from.parent.content.size ? false : (listOf(state.selection.$from.parent)?.lvl ? level(-1) : leaveList)(state, dispatch));
const enter = splitBlockAs((node, atEnd) => {
  if (node.type.name !== "paragraph") return null;
  const next = atEnd ? file.styles.get(node.attrs.style)?.next ?? node.attrs.style : node.attrs.style;
  const moved = next !== node.attrs.style;
  return { type: node.type, attrs: { ...node.attrs, style: next === file.normal ? null : next, raw: moved ? 0 : node.attrs.raw, align: moved ? null : node.attrs.align, anchors: 0 } };
});

// ---------- looks ----------
const setStyle = (name) => setParagraphs(() => ({ style: file.styleFor(name) }));
function applyStyle(name) { run((s, d) => { const id = file.styleFor(name); sheet.replaceSync(styleSheet(file)); return setParagraphs(() => ({ style: id }))(s, d); }); }
/** Give the selection a mark with a value, or take it away with null. */
const setMark = (type, attrs) => (state, dispatch) => {
  const t = schema.marks[type], { empty, ranges } = state.selection;
  if (dispatch) { const tr = state.tr; if (empty) { tr.removeStoredMark(t); if (attrs) tr.addStoredMark(t.create(attrs)); } else for (const { $from, $to } of ranges) { tr.removeMark($from.pos, $to.pos, t); if (attrs) tr.addMark($from.pos, $to.pos, t.create(attrs)); } dispatch(tr); }
  return true;
};
const markNow = (type) => { const { selection: s, storedMarks, doc } = view.state, t = schema.marks[type]; if (s.empty) return t.isInSet(storedMarks ?? s.$from.marks()) ?? null; let hit = null; doc.nodesBetween(s.from, s.to, (n) => { if (n.isText && !hit) hit = t.isInSet(n.marks) ?? hit; return !hit; }); return hit; };
const clearMarks = (state, dispatch) => { if (state.selection.empty) return false; if (dispatch) { const tr = state.tr; for (const { $from, $to } of state.selection.ranges) for (const t of Object.values(schema.marks)) if (t.name !== "link") tr.removeMark($from.pos, $to.pos, t); dispatch(tr); } return true; };
function textLook() { const { $from } = view.state.selection, p = $from.parent; return { ...file.styleLook(p.attrs?.style), ...(markNow("other") ? file.css("r", markNow("other").attrs.raw) : {}) }; }

async function editLink() {
  const { selection: s } = view.state, old = markNow("link");
  let { from, to } = s;
  if (old) { const parent = s.$from.parent, at = s.$from.start(); parent.forEach((n, o) => { if (old.isInSet(n.marks) && at + o <= s.from && at + o + n.nodeSize >= s.from) { from = Math.min(from, at + o); to = Math.max(to, at + o + n.nodeSize); } }); }
  const input = h("input", { type: "url", inputmode: "url", placeholder: "https://", autocomplete: "off" }), bad = h("p", { cls: "bad", role: "alert" });
  input.value = old?.attrs.href ?? "";
  const fix = (v) => (/^[a-z][a-z0-9+.-]*:|^#/i.test(v) ? v : /^[^\s@/]+@[^\s@/]+$/.test(v) ? `mailto:${v}` : `https://${v}`);
  const got = await ask({ title: old ? "Change link" : "Add link", body: [h("label", {}, "Address", input), bad], buttons: [{ label: "Cancel", value: null }, old && { label: "Remove", value: "-" }, { label: "Save", main: true, value: () => { const v = input.value.trim() && fix(input.value.trim()); if (!v || !(safeLink(v) || (old && v === old.attrs.href))) { bad.textContent = "Type a web address or an email address."; return undefined; } return v; } }].filter(Boolean) });
  if (!got) return;
  const tr = view.state.tr, t = schema.marks.link;
  if (got === "-") tr.removeMark(from, to, t);
  else if (from === to) tr.insert(from, schema.text(got.replace(/^mailto:/, ""), [t.create({ href: got })]));
  else tr.removeMark(from, to, t).addMark(from, to, t.create({ href: got }));
  view.dispatch(tr); view.focus();
}

// ---------- pictures, tables ----------
async function addPicture(blob, name = "Picture") {
  if (!/^image\//.test(blob.type)) return toast("That is not a picture this app can add.");
  try {
    let bytes = new Uint8Array(await blob.arrayBuffer()), ext = blob.type.slice(6);
    const url = URL.createObjectURL(blob), img = new Image();
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error("That picture can’t be read.")); img.src = url; });
    if (!/^(png|jpeg|gif)$/.test(ext) || bytes.length > 4e6) { // other apps know png, jpeg and gif; large photos are made smaller
      const k = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      const small = await new Promise((ok) => c.toBlob(ok, bytes.length > 4e6 && ext === "jpeg" ? "image/jpeg" : "image/png", 0.88));
      bytes = new Uint8Array(await small.arrayBuffer()); ext = small.type.slice(6);
    }
    URL.revokeObjectURL(url);
    const room = ((file.page.w - file.page.left - file.page.right) / 25.4) * 96, w = Math.min(room, img.naturalWidth), hgt = (w * img.naturalHeight) / img.naturalWidth;
    const k = file.addPicture(bytes, ext, w, hgt, name.replace(/\.\w+$/, ""));
    view.dispatch(view.state.tr.replaceSelectionWith(schema.nodes.kept.create({ k })).scrollIntoView());
    view.focus();
  } catch (e) { toast(e.message); }
}
function pickPicture() { const i = h("input", { type: "file", accept: "image/*" }); i.onchange = () => i.files[0] && addPicture(i.files[0], i.files[0].name); i.click(); }
function pictureWidth(part) { const { selection: s } = view.state; const room = ((file.page.w - file.page.left - file.page.right) / 25.4) * 96; view.dispatch(view.state.tr.setNodeMarkup(s.from, null, { ...s.node.attrs, w: part ? Math.round(room * part) : null })); view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, s.from))); }
async function addTable() {
  const rows = h("input", { type: "number", min: 1, max: 200, value: "3" }), cols = h("input", { type: "number", min: 1, max: 20, value: "3" });
  const ok = await ask({ title: "Add table", body: [h("label", {}, "Rows", rows), h("label", {}, "Columns", cols)], buttons: [{ label: "Cancel", value: false }, { label: "Add", value: true, main: true }] });
  if (!ok) return;
  const n = (i, max) => Math.max(1, Math.min(max, Math.round(+i.value) || 1)), C = n(cols, 20), width = Math.floor((((file.page.w - file.page.left - file.page.right) / 25.4) * 96) / C);
  const { table, table_row: row, table_cell: cell, paragraph } = schema.nodes;
  const node = table.create(null, Array.from({ length: n(rows, 200) }, () => row.create(null, Array.from({ length: C }, () => cell.create({ colwidth: [width] }, paragraph.create())))));
  const tr = view.state.tr.replaceSelectionWith(node), at = tr.mapping.map(view.state.selection.from, -1);
  let first = null;
  tr.doc.nodesBetween(Math.max(0, at - 1), Math.min(tr.doc.content.size, at + node.nodeSize), (x, p) => { if (first === null && x.type.name === "table_cell") first = p; });
  if (first !== null) tr.setSelection(TextSelection.near(tr.doc.resolve(first + 1)));
  view.dispatch(closeHistory(tr.scrollIntoView())); view.focus();
}
const addPageBreak = () => run((s, d) => { d(s.tr.replaceSelectionWith(schema.nodes.kept.create({ k: file.addPageBreak() })).scrollIntoView()); return true; });
class Table extends TableView { constructor(node, min) { super(node, min); this.dress(node); } dress(node) { const { css } = draw(file.boxLook(node.attrs.raw, false)); this.table.style.cssText += `;${css}`; } update(node) { const ok = super.update(node); if (ok) this.dress(node); return ok; } }

// ---------- find ----------
const findKey = new PluginKey("find");
const finder = new Plugin({
  key: findKey,
  state: {
    init: () => ({ want: "", hits: [], now: -1 }),
    apply(tr, old) {
      const ask = tr.getMeta(findKey), want = ask?.want ?? old.want;
      if (!ask && (!tr.docChanged || !want)) return old;
      const hits = want ? search(tr.doc, want) : [];
      let now = ask?.now ?? old.now;
      if (ask?.from !== undefined) now = Math.max(0, hits.findIndex((x) => x.from >= ask.from));
      return { want, hits, now: hits.length ? ((now % hits.length) + hits.length) % hits.length : -1 };
    },
  },
  props: { decorations(state) { const { hits, now } = findKey.getState(state); return hits.length ? DecorationSet.create(state.doc, hits.slice(0, 2000).map((x, i) => Decoration.inline(x.from, x.to, { class: i === now ? "hit now" : "hit" }))) : null; } },
});
function search(doc, want) {
  const out = [], key = want.toLowerCase();
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const text = node.textBetween(0, node.content.size, null, "\ufffc").toLowerCase();
    for (let i = text.indexOf(key); i >= 0; i = text.indexOf(key, i + key.length)) out.push({ from: pos + 1 + i, to: pos + 1 + i + key.length });
    return false;
  });
  return out;
}
function openFind() {
  if (plain) return findText();
  if (findBar) { findBar.querySelector("input").select(); return; }
  const want = h("input", { type: "text", placeholder: "Find", "aria-label": "Find" }), put = h("input", { type: "text", placeholder: "Replace with", "aria-label": "Replace with" }), n = h("span", { cls: "muted", role: "status" });
  const show = () => { const s = findKey.getState(view.state), hit = s.hits[s.now]; n.textContent = s.want ? (s.hits.length ? `${s.now + 1} of ${s.hits.length}` : "None") : ""; if (hit) view.domAtPos(hit.from).node.parentElement?.closest("p,h1,h2,h3,h4,h5,h6")?.scrollIntoView({ block: "center" }); };
  const go = (by) => { view.dispatch(view.state.tr.setMeta(findKey, { now: findKey.getState(view.state).now + by })); show(); };
  const swap = (all) => { const s = findKey.getState(view.state), tr = view.state.tr; const list = all ? s.hits : s.hits.slice(s.now, s.now + 1); if (!list.length) return; for (const x of [...list].reverse()) { const marks = view.state.doc.resolve(x.from + 1).marks(); if (put.value) tr.replaceWith(x.from, x.to, schema.text(put.value, marks)); else tr.delete(x.from, x.to); } tr.setMeta(findKey, all ? { now: 0 } : { from: list[0].from + put.value.length }); view.dispatch(tr); show(); if (all) toast(`${list.length} replaced.`); };
  want.oninput = () => { view.dispatch(view.state.tr.setMeta(findKey, { want: want.value, from: view.state.selection.from })); show(); };
  const keys = (e) => { if (e.key === "Enter") { e.preventDefault(); if (e.target === put) swap(false); else go(e.shiftKey ? -1 : 1); } if (e.key === "Escape") { e.stopPropagation(); closeFind(); } };
  findBar = h("div", { cls: "findbar", role: "search", onkeydown: keys }, want, n, tool("redo", "Next", () => go(1)), put, h("button", { onclick: () => swap(false) }, "Replace"), h("button", { onclick: () => swap(true) }, "Replace all"), tool("close", "Close find", closeFind));
  page.parentElement.before(findBar);
  want.value = view.state.selection.empty ? "" : view.state.doc.textBetween(view.state.selection.from, view.state.selection.to, " ").slice(0, 100);
  want.focus(); want.oninput();
}
/** Finding in a plain text file: the hit is selected in the box. */
function findText() {
  if (findBar) { findBar.querySelector("input").select(); return; }
  if (plain.show) plain.show(false);
  const { area } = plain, want = h("input", { type: "text", placeholder: "Find", "aria-label": "Find" }), n = h("span", { cls: "muted", role: "status" });
  const go = (by, stay) => {
    const text = area.value.toLowerCase(), q = want.value.toLowerCase(), at = by > 0 ? (stay ? area.selectionStart : area.selectionEnd) : area.selectionStart - 1;
    if (!q) { n.textContent = ""; return; }
    let i = by > 0 ? text.indexOf(q, at) : at < 0 ? -1 : text.lastIndexOf(q, at);
    if (i < 0) i = by > 0 ? text.indexOf(q) : text.lastIndexOf(q);
    n.textContent = i < 0 ? "None" : `Line ${text.slice(0, i).split("\n").length}`;
    if (i >= 0) { area.setSelectionRange(i, i + q.length); area.focus(); want.focus(); }
  };
  want.oninput = () => go(1, true);
  findBar = h("div", { cls: "findbar", role: "search", onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); go(e.shiftKey ? -1 : 1); } if (e.key === "Escape") closeFind(); } }, want, n, tool("redo", "Next", () => go(1)), tool("close", "Close find", closeFind));
  area.before(findBar); want.focus();
}
function closeFind() { if (!findBar) return false; findBar.remove(); findBar = null; if (plain) { plain.area.focus(); return true; } view.dispatch(view.state.tr.setMeta(findKey, { want: "", now: -1 })); view.focus(); return true; }

// ---------- the editor ----------
const rule = (re, act) => new InputRule(re, (state, m, from, to) => { const p = state.selection.$from.parent; if (p.type.name !== "paragraph" || listOf(p)) return null; const tr = state.tr.delete(from, to); return act(tr, tr.mapping.map(from), p, m); });
const atStart = (change) => (tr, pos, p) => tr.setNodeMarkup(tr.doc.resolve(pos).before(), null, { ...p.attrs, ...change(p) });
function makeState() {
  const doc = schema.nodeFromJSON(file.json);
  originals = file.sources.map((s) => schema.nodeFromJSON(s.node));
  const m = schema.marks, bold = toggleMark(m.strong), italic = toggleMark(m.em), under = toggleMark(m.underline);
  return EditorState.create({ doc, plugins: [
    inputRules({ rules: [
      rule(/^[-*]\s$/, atStart(() => ({ list: file.newList(true), lvl: 0 }))), rule(/^1[.)]\s$/, atStart(() => ({ list: file.newList(false), lvl: 0 }))),
      rule(/^(#{1,3})\s$/, (tr, pos, p, hit) => { const id = file.styleFor(`heading ${hit[1].length}`); sheet.replaceSync(styleSheet(file)); return tr.setNodeMarkup(tr.doc.resolve(pos).before(), null, { ...p.attrs, style: id }); }),
    ] }),
    keymap({
      "Mod-z": undo, "Mod-y": redo, "Shift-Mod-z": redo, "Mod-b": bold, "Mod-i": italic, "Mod-u": under, "Mod-k": () => { editLink(); return true; }, "Mod-f": () => { openFind(); return true; }, "Mod-\\": clearMarks,
      "Mod-Alt-0": setStyle("normal"), "Mod-Alt-1": () => { applyStyle("heading 1"); return true; }, "Mod-Alt-2": () => { applyStyle("heading 2"); return true; }, "Mod-Alt-3": () => { applyStyle("heading 3"); return true; },
      "Shift-Mod-8": toggleList(true), "Shift-Mod-7": toggleList(false), "Mod-Enter": () => { addPageBreak(); return true; },
      "Shift-Enter": chainCommands(exitCode, (s, d) => { d?.(s.tr.replaceSelectionWith(schema.nodes.line_break.create()).scrollIntoView()); return true; }),
      Enter: chainCommands(newlineInCode, enterInList, createParagraphNear, liftEmptyBlock, enter),
      Backspace: chainCommands(undoInputRule, leaveList, deleteSelection, joinBackward, selectNodeBackward),
      Tab: chainCommands(goToNextCell(1), level(1), (s, d) => { d?.(s.tr.insertText("\t").scrollIntoView()); return true; }), "Shift-Tab": chainCommands(goToNextCell(-1), level(-1), () => true), "Mod-a": selectAll,
    }),
    keymap(baseKeymap), history({ newGroupDelay: 700 }), labels, finder, columnResizing({ View: Table, cellMinWidth: 24, lastColumnResizable: true }), tableEditing(), gapCursor(), dropCursor({ color: "var(--bright)", width: 2 }),
  ] });
}
function editor() {
  schema = makeSchema(file);
  sheet.replaceSync(styleSheet(file));
  const p = file.page;
  page = h("div", { cls: `paper${dark() ? " dark" : ""}`, css: `width:${p.w}mm;padding:${p.top}mm ${p.right}mm ${p.bottom}mm ${p.left}mm` });
  view = new EditorView(page, {
    state: makeState(), attributes: { "aria-label": "Document", role: "textbox", "aria-multiline": "true", spellcheck: "false" },
    editable: () => true,
    transformPastedHTML: (html) => { file.pasted = {}; return pastedHtml(html); },
    handlePaste(_, e) { const pic = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/")); if (!pic || e.clipboardData.types.includes("text/html")) return false; addPicture(pic, pic.name); return true; },
    handleDrop(v, e) { const pic = [...(e.dataTransfer?.files ?? [])].find((f) => f.type.startsWith("image/")); if (!pic) return false; const at = v.posAtCoords({ left: e.clientX, top: e.clientY }); if (at) v.dispatch(v.state.tr.setSelection(TextSelection.near(v.state.doc.resolve(at.pos)))); addPicture(pic, pic.name); return true; },
    handleClick(_, __, e) { const a = e.target.closest?.("a"); if (a && (e.ctrlKey || e.metaKey) && safeLink(a.getAttribute("href"))) { call("link", a.getAttribute("href")).catch(ui.say); return true; } return false; },
    dispatchTransaction(tr) { view.updateState(view.state.apply(tr)); if (tr.docChanged) { ui.changed(); counted(); } refresh(); },
  });
  page.addEventListener("click", (e) => { if (e.target.closest("a")) e.preventDefault(); if (e.target === page) view.focus(); });
  const desk = h("div", { cls: "desk", onclick: (e) => { if (e.target === desk) view.focus(); } }, page);
  count = h("span", {});
  const el = document.createDocumentFragment();
  el.append(toolbar(), desk, h("div", { cls: "status" }, count, h("span", {}, "Ctrl+click opens a link")));
  counted(); refresh();
  return el;
}
let countTimer;
function counted() { clearTimeout(countTimer); countTimer = setTimeout(() => { if (!view) return; const t = view.state.doc.textBetween(0, view.state.doc.content.size, "\n", " "); const n = (t.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? []).length; count.textContent = `${n.toLocaleString()} word${n === 1 ? "" : "s"}`; }, 250); }
const dark = () => store.get("dark", true);
function setDark(on) { store.set("dark", on); page?.classList.toggle("dark", on); }

const FONTS = ["Arial", "Calibri", "Cambria", "Courier New", "Georgia", "Inter", "Times New Roman", "Verdana"];
const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72];
function toolbar() {
  const m = (type) => () => run(toggleMark(schema.marks[type]));
  const option = (v, t = v) => h("option", { value: String(v) }, String(t));
  const select = (label, items, act, width) => h("select", { "aria-label": label, title: label, css: `width:${width}px`, onchange: (e) => act(e.target.value) }, items);
  bar = {
    style: select("Paragraph style", Object.entries(STYLE_NAMES).map(([k, v]) => option(k, v)), applyStyle, 116),
    font: select("Font", FONTS.map((f) => option(f)), (f) => run(setMark("font", { name: f })), 124), size: select("Text size", SIZES.map((s) => option(s)), (s) => run(setMark("size", { pt: +s })), 68),
    strong: tool(h("b", {}, "B"), "Bold (Ctrl+B)", m("strong")), em: tool(h("i", {}, "I"), "Italic (Ctrl+I)", m("em")), underline: tool(h("u", {}, "U"), "Underline (Ctrl+U)", m("underline")), strike: tool(h("s", {}, "S"), "Strikethrough", m("strike")),
    ink: tool(h("span", { cls: "ink" }, "A", h("i")), "Text color", (_, b) => palette(b, "ink", "Automatic", (c) => run(setMark("color", c && { color: c })))),
    mark: tool(h("span", { cls: "ink" }, "ab", h("i", { css: "background:#FFFF00" })), "Highlight", (_, b) => { const box = menu(b, [["No highlight", () => run(setMark("highlight", null))], h("div", { cls: "swatches" }, ["yellow", "green", "cyan", "magenta", "red", "lightGray", "darkYellow", "darkCyan"].map((c) => h("button", { type: "button", role: "menuitem", title: c, "aria-label": c, css: `background:${highlights[c]}`, onclick: () => { box.close(); run(setMark("highlight", { name: c })); } })))], "Highlight"); }),
    bullets: tool("bullets", "Bullets", () => run(toggleList(true))), numbers: tool("numbers", "Numbers", () => run(toggleList(false))), outdent: tool("outdent", "Less indent", () => run(level(-1))), indent: tool("indent", "More indent", () => run(level(1))),
    align: tool("left", "Alignment", (_, b) => menu(b, [["left", "Left"], ["center", "Center"], ["right", "Right"], ["justify", "Justify"]].map(([k, t]) => [t, () => run(setParagraphs(() => ({ align: k }))), { on: alignNow() === k }]), "Alignment")),
    link: tool("link", "Link (Ctrl+K)", editLink), image: tool("image", "Picture", (_, b) => { const s = view.state.selection; if (s instanceof NodeSelection && file.kept[s.node.attrs.k]?.image) menu(b, [["Full width", () => pictureWidth(1)], ["Half width", () => pictureWidth(0.5)], ["Quarter width", () => pictureWidth(0.25)], ["Own size", () => pictureWidth(0)], "-", ["Remove picture", () => run(deleteSelection)]], "Picture"); else pickPicture(); }),
    table: tool("table", "Table", (_, b) => (isInTable(view.state) ? menu(b, [["Row above", () => run(addRowBefore)], ["Row below", () => run(addRowAfter)], ["Column left", () => run(addColumnBefore)], ["Column right", () => run(addColumnAfter)], "-", ["Merge cells", () => run(mergeCells), { off: !mergeCells(view.state) }], ["Split cell", () => run(splitCell), { off: !splitCell(view.state) }], "-", ["Delete row", () => run(deleteRow)], ["Delete column", () => run(deleteColumn)], ["Delete table", () => run(deleteTable)]], "Table") : addTable())),
    clear: tool("clear", "Clear formatting", () => run(clearMarks)), find: tool("search", "Find and replace (Ctrl+F)", openFind),
  };
  const { style, font, size, strong, em, underline, strike, ink, mark: hl, bullets, numbers, outdent, indent, align, link, image, table, clear, find } = bar, gap = () => h("hr");
  return h("div", { cls: "tools", role: "toolbar", "aria-label": "Formatting" }, phone() ? [strong, em, underline, bullets, numbers, style, gap(), size, font, ink, hl, strike, gap(), align, outdent, indent, gap(), link, image, table, clear, find] : [style, font, size, gap(), strong, em, underline, strike, ink, hl, clear, gap(), bullets, numbers, outdent, indent, align, gap(), link, image, table, find]);
}
const alignNow = () => { const p = view.state.selection.$from.parent; return p.attrs.align ?? { center: "center", right: "right", justify: "justify" }[{ ...file.styleLook(p.attrs.style), ...file.css("p", p.attrs.raw ?? 0) }["text-align"]] ?? "left"; };
function choose(select, value, label = value) { if (![...select.options].some((o) => o.value === String(value))) { select.querySelector("[data-extra]")?.remove(); select.append(h("option", { value: String(value), "data-extra": "" }, String(label))); } select.value = String(value); }
function refresh() {
  if (!view || plain) return;
  ui.status();
  const { $from } = view.state.selection, p = $from.parent;
  for (const k of ["strong", "em", "underline", "strike"]) bar[k].setAttribute("aria-pressed", String(!!markNow(k)));
  if (p.type.name === "paragraph") {
    const s = file.styles.get(p.attrs.style), name = s && s.id !== file.normal ? s.name.toLowerCase() : "normal", look = textLook();
    choose(bar.style, name, s?.name ?? name);
    choose(bar.font, markNow("font")?.attrs.name ?? /^"([^"]+)"/.exec(look["font-family"] ?? "")?.[1] ?? "Default");
    choose(bar.size, markNow("size")?.attrs.pt ?? (parseFloat(look["font-size"]) || 10));
    const l = listOf(p);
    bar.bullets.setAttribute("aria-pressed", String(!!l && file.isBullet(l.num))); bar.numbers.setAttribute("aria-pressed", String(!!l && !file.isBullet(l.num)));
    bar.indent.disabled = !l; bar.outdent.disabled = !l?.lvl;
    const a = alignNow(); if (bar.align.now !== a) { bar.align.now = a; bar.align.replaceChildren(icon(a)); }
  }
  bar.ink.querySelector("i").style.setProperty("--now", markNow("color")?.attrs.color ?? "currentColor");
}

// ---------- plain text ----------
function textView(text, kind, eol, markdown, reading) {
  const area = h("textarea", { cls: "plain-text", "aria-label": "Text", spellcheck: "false" });
  area.value = text.replace(/\r\n?/g, "\n");
  plain = { area, kind, eol, markdown, bom: kind === "utf-8-bom" };
  area.oninput = () => ui.changed();
  if (!markdown) return area;
  const holder = h("div", { css: "display:contents" });
  const show = (read) => { if (area.value) store.set("read", read); edit.setAttribute("aria-pressed", String(!read)); see.setAttribute("aria-pressed", String(read)); area.hidden = read; pane.hidden = !read; if (read) { preview(pane); } else area.focus(); };
  const pane = h("div", { cls: "preview", onclick: (e) => { const a = e.target.closest("a"); if (!a) return; e.preventDefault(); if (safeLink(a.getAttribute("href"))) call("link", a.getAttribute("href")).catch(ui.say); } });
  const edit = h("button", { cls: "tool", onclick: () => show(false) }, "Write"), see = h("button", { cls: "tool", onclick: () => show(true) }, "Read");
  holder.append(h("div", { cls: "tools" }, edit, see), area, pane);
  plain.show = show;
  show(reading);
  return holder;
}
function preview(pane) {
  const text = plain.area.value;
  pane.replaceChildren(DOMPurify.sanitize(plain.markdown === "html" ? text : marked.parse(text.replace(/^---\n[^]*?\n---\n/, ""), { gfm: true }), { RETURN_DOM_FRAGMENT: true, FORBID_TAGS: ["style", "img", "form", "input", "iframe", "video", "audio", "svg"], FORBID_ATTR: ["style", "srcset"] }));
}

const isText = (name) => !/\.docx$/i.test(name);
let ui = null;
export const docs = {
  id: "docs", label: "Documents", exts: [".docx", ".md", ".markdown", ".txt", ".html", ".htm"],
  attach(to) { ui = to; },
  create(ext) { drop(); if (ext !== ".docx") return { el: textView("", "utf-8", "\n", "md", false), notices: [] }; file = Docx.blank(); return { el: editor(), notices: [] }; },
  async open(bytes, name) {
    if (isText(name)) { const { text, kind } = decodeText(bytes); if (text.includes("\0")) throw new Error("This is not a text file."); drop(); return { el: textView(text, kind, /\r\n/.test(text) ? "\r\n" : "\n", /\.txt$/i.test(name) ? "" : /\.html?$/i.test(name) ? "html" : "md", store.get("read", true)), notices: [] }; }
    const next = await Docx.open(bytes);
    drop(); plain = null; file = next;
    return { el: editor(), notices: next.notices };
  },
  shown() { if (!phone()) (plain ? plain.area : view).focus(); },
  async bytes(ext) {
    if (plain) return new TextEncoder().encode((plain.bom ? "\ufeff" : "") + plain.area.value.replace(/\n/g, plain.eol));
    if (ext === ".txt") return new TextEncoder().encode(plainText());
    return file.save(view.state.doc, (node, i) => originals[i] && node.eq(same(originals[i], i)));
  },
  suggest() { if (plain) return ""; const t = (view.state.doc.firstChild?.textContent ?? "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60).replace(/^\.+/, ""); return t; },
  saveAs: () => (plain ? [["Save a copy…", /\.\w+$/.exec(ui.file().name)[0].toLowerCase()]] : [["Save a copy…", ".docx"], ["Save as plain text…", ".txt"]]),
  menu: () => (plain ? [["Find", openFind, { key: "Ctrl+F" }]] : [["Find and replace", openFind, { key: "Ctrl+F" }], ["Add page break", addPageBreak, { key: "Ctrl+Enter" }], ["Dark page", () => setDark(!dark()), { on: dark() }]]),
  print() {
    const box = document.getElementById("print");
    box.replaceChildren();
    document.body.classList.toggle("print-text", !!plain);
    if (plain) { if (plain.markdown) { const p = h("div", { cls: "preview" }); preview(p); box.append(p); } else box.append(h("pre", {}, plain.area.value)); return { w: 210, h: 297, top: 20, right: 20, bottom: 20, left: 20 }; }
    return file.page;
  },
  undo() { if (plain) { plain.area.focus(); document.execCommand("undo"); } else run(undo); }, redo() { if (plain) { plain.area.focus(); document.execCommand("redo"); } else run(redo); },
  can: () => (plain ? { undo: true, redo: true } : view ? { undo: undoDepth(view.state) > 0, redo: redoDepth(view.state) > 0 } : {}),
  saved() { if (view) view.dispatch(closeHistory(view.state.tr)); },
  find: openFind,
  back: () => closeFind(),
  leave: () => drop(),
};
const known = new Map();
function same(node, i) { if (known.get(i)?.from !== node) known.set(i, { from: node, node: node.type.create({ ...node.attrs, src: i }, node.content, node.marks) }); return known.get(i).node; }
function plainText() { const lines = [], marks = labels.getState(view.state); view.state.doc.descendants((node, pos) => { if (node.type.name === "kept_block") { const e = file.kept[node.attrs.k]; if (!e.hidden) lines.push(e.text); return false; } if (node.type.name !== "paragraph") return true; const label = marks.find(pos, pos + node.nodeSize)[0]?.type.attrs["data-label"]; lines.push((label ? `${"  ".repeat(listOf(node)?.lvl ?? 0)}${label} ` : "") + node.textBetween(0, node.content.size, null, (n) => (n.type.name === "line_break" ? "\n" : file.kept[n.attrs.k]?.hidden ? "" : file.kept[n.attrs.k]?.text ?? ""))); return false; }); return `${lines.join("\n")}\n`; }
function drop() { findBar = null; view?.destroy(); view = null; if (file) for (const u of file.urls.values()) if (u) URL.revokeObjectURL(u); file = null; plain = null; known.clear(); }
export const inside = { get view() { return view; }, get file() { return file; } };
