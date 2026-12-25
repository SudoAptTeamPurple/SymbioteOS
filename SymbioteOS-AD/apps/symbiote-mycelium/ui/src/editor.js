// The writing surface: Markdown that shows its result as you type. Marks such as ** and [[ appear
// again on the line (or word) the cursor is in, so what is saved is always the plain text.
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentLess, indentMore } from "@codemirror/commands";
import { markdown, markdownKeymap, markdownLanguage } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting, syntaxTree } from "@codemirror/language";
import { highlightSelectionMatches, openSearchPanel, search, searchKeymap } from "@codemirror/search";
import { EditorSelection, EditorState, StateField } from "@codemirror/state";
import { Decoration, drawSelection, EditorView, keymap, placeholder, ViewPlugin, WidgetType } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { frontMatter, linksIn, listProp } from "./text.js";

const PICTURE = /\.(png|jpe?g|gif|webp|svg|avif)$/i;

class Box extends WidgetType {
  constructor(done, label) { super(); this.done = done; this.label = label; }
  eq(o) { return o.done === this.done && o.label === this.label; }
  toDOM() {
    const box = document.createElement("input");
    box.type = "checkbox"; box.checked = this.done; box.className = "cm-box"; box.setAttribute("aria-label", this.label || "Task");
    return box;
  }
  ignoreEvent() { return false; }
}
class Bullet extends WidgetType {
  eq() { return true; }
  toDOM() { const s = document.createElement("span"); s.className = "cm-bullet"; s.textContent = "•"; return s; }
}
class Rule extends WidgetType {
  eq() { return true; }
  toDOM() { const s = document.createElement("span"); s.className = "cm-rule"; return s; }
}
class Picture extends WidgetType {
  constructor(target, load) { super(); this.target = target; this.load = load; }
  eq(o) { return o.target === this.target; }
  toDOM(view) {
    const wrap = document.createElement("span"); wrap.className = "cm-picture"; wrap.textContent = this.target;
    this.load(this.target).then((src) => {
      if (!src) return;
      const img = new Image(); img.alt = this.target; img.src = src; img.onload = () => view.requestMeasure();
      wrap.replaceChildren(img);
    }, () => {});
    return wrap;
  }
}
/** The properties, shown as a small table until the cursor goes in. */
class Properties extends WidgetType {
  constructor(text) { super(); this.text = text; }
  eq(o) { return o.text === this.text; }
  toDOM(view) {
    const box = document.createElement("button"); box.type = "button"; box.className = "cm-props"; box.title = "Edit properties";
    const lines = this.text.split("\n").filter((l) => /^[^\s:#-][^:]*:/.test(l));
    for (const l of lines) {
      const key = l.slice(0, l.indexOf(":")), value = l.slice(key.length + 1).trim();
      const k = document.createElement("span"), v = document.createElement("span");
      k.textContent = key; v.textContent = value.replace(/^\[|\]$|^["']|["']$/g, "") || listProp(`---\n${this.text}\n---\n`, key).join(", ") || "empty";
      box.append(k, v);
    }
    if (!lines.length) box.textContent = "Properties";
    box.onclick = () => { view.dispatch({ selection: { anchor: 4 } }); view.focus(); };
    return box;
  }
  ignoreEvent() { return true; }
}

const touches = (state, from, to) => state.selection.ranges.some((r) => r.from <= to && r.to >= from);
const propertiesField = StateField.define({
  create: (state) => propertiesOf(state),
  update: (value, tr) => (tr.docChanged || tr.selection ? propertiesOf(tr.state) : value),
  provide: (f) => EditorView.decorations.from(f, (v) => v.deco),
});
function propertiesOf(state) {
  const head = state.doc.sliceString(0, Math.min(state.doc.length, 20000)), f = frontMatter(head);
  if (!f) return { end: 0, deco: Decoration.none };
  const close = f.end - (/\n$/.test(head.slice(0, f.end)) ? 1 : 0);
  if (state.facet(EditorView.editable) && state.selection.ranges.some((r) => r.from < close && !(r.empty && r.from === 0))) {
    const lines = [];
    for (let p = 0; p < close;) { const l = state.doc.lineAt(p); lines.push(Decoration.line({ class: "cm-propline" }).range(l.from)); p = l.to + 1; }
    return { end: f.end, deco: Decoration.set(lines) };
  }
  return { end: f.end, deco: Decoration.set(Decoration.replace({ widget: new Properties(f.body), block: true }).range(0, close)) };
}

const hide = Decoration.replace({});
const mark = (cls, attributes) => Decoration.mark({ class: cls, attributes });
const TAG = /(^|[\s(>,;])(#[\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*)/gu;

function livePreview(host) {
  function build(view) {
    const { state } = view, out = [], skip = state.field(propertiesField).end, tree = syntaxTree(state);
    const add = (from, to, deco) => { if (from >= skip && to <= state.doc.length && from <= to) out.push(deco.range(from, to)); };
    const codes = [];
    for (const { from, to } of view.visibleRanges) {
      tree.iterate({ from, to, enter: (n) => {
        if (n.from < skip) return n.to > skip ? undefined : false;
        const name = n.name, line = () => state.doc.lineAt(n.from);
        const h = /^(?:ATX|Setext)Heading(\d)$/.exec(name);
        if (h) { add(line().from, line().from, Decoration.line({ class: `cm-h cm-h${h[1]}` })); return; }
        if (name === "HeaderMark") {
          const l = line();
          if (!touches(state, l.from, l.to) && l.text.startsWith("#")) add(n.from, n.from === l.from ? Math.min(n.to + 1, l.to) : n.to, hide);
          return;
        }
        if (name === "EmphasisMark" || name === "StrikethroughMark" || (name === "CodeMark" && n.node.parent.name === "InlineCode")) {
          const p = n.node.parent;
          if (!touches(state, p.from, p.to)) add(n.from, n.to, hide);
          return;
        }
        if (name === "InlineCode") { codes.push([n.from, n.to]); add(n.from, n.to, mark("cm-code")); return; }
        if (name === "FencedCode" || name === "CodeBlock") {
          codes.push([n.from, n.to]);
          for (let p = Math.max(n.from, from); p <= Math.min(n.to, to);) { const l = state.doc.lineAt(p); add(l.from, l.from, Decoration.line({ class: "cm-block" })); p = l.to + 1; }
          return;
        }
        if (name === "Blockquote") {
          for (let p = Math.max(n.from, from); p <= Math.min(n.to, to);) { const l = state.doc.lineAt(p); add(l.from, l.from, Decoration.line({ class: "cm-quote" })); p = l.to + 1; }
          return;
        }
        if (name === "QuoteMark") { const l = line(); if (!touches(state, l.from, l.to)) add(n.from, n.to, hide); return; }
        if (name === "HorizontalRule") { if (!touches(state, n.from, n.to)) add(n.from, n.to, Decoration.replace({ widget: new Rule() })); return; }
        if (name === "ListMark") {
          const l = line(), task = /^\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[[^\]]\]\s/.test(l.text);
          if (task) { if (!touches(state, n.from, n.to + 1)) add(n.from, n.to + 1, hide); }
          else if (/[-*+]/.test(state.sliceDoc(n.from, n.to)) && !touches(state, n.from, n.to)) add(n.from, n.to, Decoration.replace({ widget: new Bullet() }));
          return;
        }
        if (name === "TaskMarker") {
          const l = line(), done = /[xX]/.test(state.sliceDoc(n.from, n.to));
          add(n.from, n.to, Decoration.replace({ widget: new Box(done, l.text.slice(n.to - l.from).trim()) }));
          if (done) add(Math.min(n.to + 1, l.to), l.to, mark("cm-done"));
          return;
        }
        if (name === "Link" || name === "Image") {
          const text = state.sliceDoc(n.from, n.to), m = /^!?\[([^\]]*)\]\(<?([^)>\s]+)>?[^)]*\)$/.exec(text);
          if (!m) return;
          const open = touches(state, n.from, n.to), start = n.from + (name === "Image" ? 2 : 1), end = start + m[1].length;
          if (name === "Image" && !open && PICTURE.test(m[2]) && !/^[a-z]+:/i.test(m[2])) { add(n.from, n.to, Decoration.replace({ widget: new Picture(decodeURI(m[2]), host.picture) })); return false; }
          add(start, end, mark("cm-link", { "data-href": m[2] }));
          if (!open && m[1]) { add(n.from, start, hide); add(end, n.to, hide); }
          return false;
        }
        if (name === "URL" && n.node.parent.name !== "Link") add(n.from, n.to, mark("cm-link", { "data-href": state.sliceDoc(n.from, n.to) }));
        return;
      } });
      const text = state.sliceDoc(from, to), free = (a, b) => !codes.some(([x, y]) => a < y && b > x);
      for (const l of linksIn(text)) {
        const a = from + l.at, b = from + l.end;
        if (!l.wiki || a < skip || !free(a, b)) continue;
        const open = touches(state, a, b), pic = l.embed && PICTURE.test(l.target);
        if (pic && !open) { add(a, b, Decoration.replace({ widget: new Picture(l.target, host.picture) })); continue; }
        const start = a + (l.embed ? 3 : 2), bar = l.alias === null ? start : b - 2 - l.alias.length;
        add(open ? start : bar, b - 2, mark(`cm-wiki${host.exists(l.target) ? "" : " cm-missing"}`, { "data-note": l.target + l.head }));
        if (!open) { add(a, bar, hide); add(b - 2, b, hide); }
      }
      for (const m of text.matchAll(TAG)) { const a = from + m.index + m[1].length; if (a >= skip && free(a, a + m[2].length)) add(a, a + m[2].length, mark("cm-tag", { "data-tag": m[2].slice(1) })); }
      for (const m of text.matchAll(/==(?=\S)([^=\n]+?)==/g)) {
        const a = from + m.index, b = a + m[0].length;
        if (a < skip || !free(a, b)) continue;
        add(a, b, mark("cm-marked"));
        if (!touches(state, a, b)) { add(a, a + 2, hide); add(b - 2, b, hide); }
      }
    }
    return Decoration.set(out, true);
  }
  return ViewPlugin.fromClass(class {
    constructor(view) { this.decorations = build(view); this.tree = syntaxTree(view.state); }
    update(u) {
      const tree = syntaxTree(u.state);
      if (u.docChanged || u.selectionSet || u.viewportChanged || tree !== this.tree || u.transactions.some((t) => t.isUserEvent("refresh"))) { this.tree = tree; this.decorations = build(u.view); }
    }
  }, { decorations: (p) => p.decorations });
}

const colors = syntaxHighlighting(HighlightStyle.define([
  { tag: tags.strong, fontWeight: "700" }, { tag: tags.emphasis, fontStyle: "italic" }, { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: [tags.processingInstruction, tags.meta, tags.contentSeparator], class: "cm-dim" },
]));

// ---------- the toolbar's edits ----------
/** Put marks around the selection, or take them off. */
export function wrap(view, before, after = before) {
  view.dispatch(view.state.changeByRange((r) => {
    const { doc } = view.state, a = before.length, b = after.length;
    if (doc.sliceString(r.from - a, r.from) === before && doc.sliceString(r.to, r.to + b) === after) {
      return { changes: [{ from: r.from - a, to: r.from }, { from: r.to, to: r.to + b }], range: EditorSelection.range(r.from - a, r.to - a) };
    }
    return { changes: [{ from: r.from, insert: before }, { from: r.to, insert: after }], range: EditorSelection.range(r.from + a, r.to + a) };
  }), { userEvent: "input" });
  view.focus();
}
/** Start the chosen lines with `prefix`, or take it off when all have it. */
export function lineStart(view, prefix) {
  const { state } = view, lines = new Set();
  for (const r of state.selection.ranges) for (let p = r.from; p <= r.to;) { const l = state.doc.lineAt(p); lines.add(l.number); p = l.to + 1; }
  const all = [...lines].map((n) => state.doc.line(n));
  const old = /^(\s*)(#{1,6}\s+|[-*+]\s+\[[^\]]\]\s+|[-*+]\s+|\d+[.)]\s+|>\s+)?/;
  const off = all.every((l) => (old.exec(l.text)[2] || "") === prefix);
  const changes = state.changes(all.map((l) => { const m = old.exec(l.text), at = l.from + m[1].length; return { from: at, to: at + (m[2] || "").length, insert: off ? "" : prefix }; }));
  view.dispatch({ changes, selection: state.selection.map(changes, 1), userEvent: "input" });
  view.focus();
}
export function insert(view, text) {
  view.dispatch(view.state.replaceSelection(text), { userEvent: "input", scrollIntoView: true });
  view.focus();
}
export const indent = (view, less) => { (less ? indentLess : indentMore)(view); view.focus(); };
export const find = (view) => openSearchPanel(view);
export const redraw = (view) => view.dispatch({ userEvent: "refresh" });

/**
 * host: { exists(target), picture(target), notes(), tags(), follow({note|href|tag}, event), changed(text), paste(files) }
 */
// On Android, CodeMirror 6.44 keeps the old note's text in its EditContext when another note opens (setState),
// and what is typed next is lost. test/phone.test.js types into a second note to watch for this.
EditorView.EDIT_CONTEXT = false;

export function createEditor(parent, host) {
  const suggest = (context) => {
    const link = context.matchBefore(/\[\[[^\]\n|#]*$/);
    if (link) {
      const after = context.state.sliceDoc(context.pos, context.pos + 2) === "]]" ? 2 : 0;
      return { from: link.from + 2, options: host.notes().map((n) => ({ label: n.name, detail: n.folder, apply: (view, _c, from, to) => {
        const end = to + after; view.dispatch({ changes: { from, to: end, insert: `${n.link}]]` }, selection: { anchor: from + n.link.length + 2 }, userEvent: "input.complete" });
      } })), validFor: /^[^\]\n|#]*$/ };
    }
    const tag = context.matchBefore(/(?:^|[\s(])#[\p{L}\p{N}_/-]+$/u);
    if (!tag) return null;
    const from = tag.from + tag.text.indexOf("#");
    return { from, options: host.tags().map((t) => ({ label: `#${t}` })), validFor: /^#[\p{L}\p{N}_/-]*$/u };
  };
  const click = (event, view) => {
    const el = event.target instanceof Element ? event.target : null;
    if (el?.classList.contains("cm-box")) {
      const at = view.posAtDOM(el);
      const text = view.state.sliceDoc(at, at + 3);
      if (/^\[[^\]]\]$/.test(text)) view.dispatch({ changes: { from: at + 1, to: at + 2, insert: /[xX]/.test(text) ? " " : "x" }, userEvent: "input" });
      event.preventDefault();
      return true;
    }
    const link = el?.closest("[data-note],[data-href],[data-tag]");
    if (!link || event.button > 1) return false;
    // A first click on a link opens it. To change its words, click beside it or move there with the arrow keys.
    if (link.closest(".cm-line") && view.hasFocus && touches(view.state, view.posAtDOM(link), view.posAtDOM(link, link.childNodes.length)) && !(event.ctrlKey || event.metaKey)) return false;
    event.preventDefault();
    host.follow({ note: link.dataset.note, href: link.dataset.href, tag: link.dataset.tag }, event);
    return true;
  };
  const files = (list) => { const pictures = [...(list || [])].filter((f) => f.type.startsWith("image/")); if (pictures.length) host.paste(pictures); return pictures.length > 0; };
  const extensions = [
    history(), drawSelection(), EditorView.lineWrapping, search({ top: true }), highlightSelectionMatches(), closeBrackets(),
    markdown({ base: markdownLanguage, addKeymap: false }), colors, propertiesField, livePreview(host),
    autocompletion({ override: [suggest], icons: false }), placeholder("Start writing"),
    EditorState.languageData.of(() => [{ closeBrackets: { brackets: ["(", "[", "{", '"', "`"] } }]),
    keymap.of([...closeBracketsKeymap, ...completionKeymap, ...markdownKeymap,
      { key: "Mod-b", run: (v) => (wrap(v, "**"), true) }, { key: "Mod-i", run: (v) => (wrap(v, "*"), true) }, { key: "Mod-l", run: (v) => (lineStart(v, "- [ ] "), true) },
      { key: "Tab", run: indentMore, shift: indentLess }, ...searchKeymap, ...historyKeymap, ...defaultKeymap]),
    EditorView.domEventHandlers({ mousedown: click, paste: (e) => files(e.clipboardData?.files), drop: (e) => files(e.dataTransfer?.files) && (e.preventDefault(), true) }),
    EditorView.contentAttributes.of({ "aria-label": "Note text", autocapitalize: "sentences", autocorrect: "on", spellcheck: "true" }),
    EditorView.updateListener.of((u) => { if (u.docChanged && !u.transactions.some((t) => t.isUserEvent("load"))) host.changed(); }),
  ];
  const view = new EditorView({ parent, state: EditorState.create({ extensions }) });
  return {
    view,
    text: () => view.state.doc.toString(),
    /** Show another note: undo history starts fresh. */
    open(text, at = 0) { view.setState(EditorState.create({ doc: text, extensions, selection: { anchor: Math.min(at, text.length) } })); view.scrollDOM.scrollTop = 0; },
    /** The same note changed on disk or by a button: keep the cursor and undo. */
    replace(text) {
      const now = view.state.doc.toString();
      if (now === text) return;
      let a = 0, z = 0;
      while (a < now.length && a < text.length && now[a] === text[a]) a++;
      while (z < now.length - a && z < text.length - a && now[now.length - 1 - z] === text[text.length - 1 - z]) z++;
      view.dispatch({ changes: { from: a, to: now.length - z, insert: text.slice(a, text.length - z) }, userEvent: "load" });
    },
    goTo(at) { const p = Math.min(at, view.state.doc.length); view.dispatch({ selection: { anchor: p }, effects: EditorView.scrollIntoView(p, { y: "start", yMargin: 24 }) }); view.focus(); },
  };
}
