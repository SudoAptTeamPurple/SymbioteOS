// PDF files: reading, searching, filling in forms, and marking up with highlights, text and ink.
// Mozilla's PDF.js draws the pages and writes the changes.
import * as lib from "pdfjs-dist/legacy/build/pdf.mjs";
import { ask, h, phone, toast, tool } from "./dom.js";
import { call } from "./common.js";

globalThis.pdfjsLib = lib;
lib.GlobalWorkerOptions.workerSrc = "pdf/pdf.worker.mjs";
let kit = null; // the page viewer is loaded with the first PDF
let ui, task = null, doc = null, viewer = null, bus = null, box = null, bar = {}, findBar = null, zoomText, links = null, gone = null, look0 = () => {};
const { AnnotationEditorType: EDIT, AnnotationEditorParamsType: PARAM, PasswordResponses } = lib;

async function open(bytes) {
  kit ??= await import("pdfjs-dist/legacy/web/pdf_viewer.mjs");
  const next = lib.getDocument({ data: bytes.slice(), cMapUrl: "pdf/cmaps/", cMapPacked: true, standardFontDataUrl: "pdf/standard_fonts/", wasmUrl: "pdf/wasm/", iccUrl: "pdf/iccs/", isEvalSupported: false, useWorkerFetch: false, enableXfa: false, stopAtErrors: false });
  let stopped = false;
  next.onPassword = async (answer, why) => {
    const input = h("input", { type: "password", autocomplete: "off" });
    const word = await ask({ title: "This PDF has a password", body: [why === PasswordResponses.INCORRECT_PASSWORD ? h("p", { cls: "bad" }, "That password did not work.") : "", h("label", {}, "Password", input)], buttons: [{ label: "Cancel", value: null }, { label: "Open", main: true, value: () => input.value }] });
    if (word === null) { stopped = true; next.destroy(); } else answer(word);
  };
  let got;
  try { got = await next.promise; } catch (e) { throw new Error(stopped ? "It needs its password." : /password/i.test(e.name) ? "It needs its password." : "This PDF is damaged or is not a PDF."); }
  drop();
  task = next; doc = got;
  return { el: view(), notices: [] };
}
function view() {
  const pages = h("div", { cls: "pdfViewer" });
  box = h("div", { cls: "pdf-box", tabindex: "0", "aria-label": "Pages" }, pages);
  bus = new kit.EventBus();
  links = new kit.PDFLinkService({ eventBus: bus });
  const find = new kit.PDFFindController({ eventBus: bus, linkService: links });
  viewer = new kit.PDFViewer({ container: box, viewer: pages, eventBus: bus, linkService: links, findController: find, annotationEditorMode: EDIT.NONE, annotationEditorHighlightColors: "yellow=#FFE08A,purple=#CDAEFF,red=#F2A6A6,orange=#F7C98A", enableHighlightFloatingButton: false, maxCanvasPixels: phone() ? 5e6 : 2 ** 25, imageResourcesPath: "pdf/images/", l10n: new kit.GenericL10n("en-US"), supportsPinchToZoom: false });
  links.setViewer(viewer);
  gone = new AbortController();
  const page = h("input", { type: "number", min: 1, max: doc.numPages, "aria-label": "Page", css: "width:68px", value: "1", onchange: () => { viewer.currentPageNumber = Math.max(1, Math.min(doc.numPages, Math.round(+page.value) || 1)); } });
  zoomText = h("button", { cls: "tool", title: "Fit to width", onclick: () => { viewer.currentScaleValue = "page-width"; } }, "100%");
  const mode = (m, label, look) => tool(look, label, () => setMode(viewer.annotationEditorMode === m ? EDIT.NONE : m), { "aria-pressed": "false" });
  bar = { [EDIT.HIGHLIGHT]: mode(EDIT.HIGHLIGHT, "Highlight: select text, or draw over it", "Highlight"), [EDIT.FREETEXT]: mode(EDIT.FREETEXT, "Add text: click where it goes", "Text"), [EDIT.INK]: mode(EDIT.INK, "Draw by hand", "Draw") };
  bus.on("pagesinit", () => { viewer.currentScaleValue = "page-width"; });
  bus.on("pagechanging", (e) => { page.value = e.pageNumber; });
  bus.on("scalechanging", (e) => { zoomText.textContent = `${Math.round(e.scale * 100)}%`; });
  bus.on("annotationeditormodechanged", (e) => { for (const [k, b] of Object.entries(bar)) b.setAttribute("aria-pressed", String(+k === e.mode)); });
  bus.on("updatefindmatchescount", (e) => count(e.matchesCount));
  bus.on("updatefindcontrolstate", (e) => { if (e.state === kit.FindState.NOT_FOUND) count({ total: 0 }); else count(e.matchesCount); });
  // PDF.js notes every form entry and mark in the document's storage. Drawing a page can note things too,
  // so what is there before the person touches anything counts as unchanged.
  let was = "", touched = false;
  const look = () => { if (!doc) return; const now = doc.annotationStorage.serializable.hash ?? ""; if (now !== was) { was = now; if (touched) ui.changed(); } };
  for (const kind of ["pointerdown", "keydown", "input"]) box.addEventListener(kind, () => { if (!touched) { look(); touched = true; } }, { capture: true });
  look0 = look;
  const timer = setInterval(look, 700);
  gone.signal.addEventListener("abort", () => clearInterval(timer));
  box.addEventListener("click", (e) => { const a = e.target.closest("a"); if (a && /^(https?|mailto):/i.test(a.href) && !a.href.startsWith(location.origin)) { e.preventDefault(); e.stopPropagation(); call("link", a.href).catch(ui.say); } }, { capture: true });
  box.addEventListener("wheel", (e) => { if (!e.ctrlKey) return; e.preventDefault(); zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1); }, { passive: false });
  let pinch = null;
  const spread = (e) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
  box.addEventListener("touchstart", (e) => { if (e.touches.length === 2) pinch = { d: spread(e), scale: viewer.currentScale }; }, { passive: true });
  box.addEventListener("touchmove", (e) => { if (!pinch || e.touches.length !== 2) return; e.preventDefault(); const k = spread(e) / pinch.d; if (Math.abs(Math.log((pinch.scale * k) / viewer.currentScale)) > 0.06) viewer.currentScale = Math.max(0.25, Math.min(6, pinch.scale * k)); }, { passive: false });
  box.addEventListener("touchend", () => { pinch = null; }, { passive: true });
  addEventListener("resize", () => { if (viewer?.currentScaleValue === "page-width") viewer.currentScaleValue = "page-width"; }, { signal: gone.signal });
  const el = document.createDocumentFragment();
  el.append(h("div", { cls: "tools", role: "toolbar", "aria-label": "PDF" }, page, h("span", { cls: "muted of" }, `of ${doc.numPages}`), h("hr"), tool("−", "Smaller", () => zoom(1 / 1.2)), zoomText, tool("+", "Larger", () => zoom(1.2)), h("hr"), tool("search", "Find (Ctrl+F)", openFind), h("hr"), Object.values(bar)), h("div", { cls: "pdf-frame" }, box));
  return el;
}
function setMode(mode) {
  try { viewer.annotationEditorMode = { mode }; if (mode === EDIT.HIGHLIGHT) bus.dispatch("switchannotationeditorparams", { type: PARAM.HIGHLIGHT_COLOR, value: "#FFE08A" }); if (mode === EDIT.INK) bus.dispatch("switchannotationeditorparams", { type: PARAM.INK_COLOR, value: "#7A3EDB" }); } catch (e) { ui.say(e); }
}
const zoom = (k) => { viewer.currentScale = Math.max(0.25, Math.min(6, viewer.currentScale * k)); };
let count = () => {};
function openFind() {
  if (findBar) { findBar.querySelector("input").select(); return; }
  const input = h("input", { type: "text", placeholder: "Find", "aria-label": "Find" }), n = h("span", { cls: "muted", role: "status" });
  const go = (type, back = false) => bus.dispatch("find", { type, query: input.value, caseSensitive: false, entireWord: false, highlightAll: true, findPrevious: back, matchDiacritics: false });
  count = ({ current = 0, total = 0 }) => { n.textContent = input.value ? (total ? `${current} of ${total}` : "None") : ""; };
  input.oninput = () => go("");
  findBar = h("div", { cls: "findbar", role: "search", onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); go("again", e.shiftKey); } if (e.key === "Escape") closeFind(); } }, input, n, tool("undo", "Previous", () => go("again", true)), tool("redo", "Next", () => go("again")), tool("close", "Close find", closeFind));
  box.parentElement.before(findBar);
  input.focus();
}
function closeFind() { if (!findBar) return false; findBar.remove(); findBar = null; bus.dispatch("findbarclose", {}); box.focus(); return true; }
function drop() {
  gone?.abort(); findBar = null;
  if (viewer) { try { viewer.annotationEditorMode = { mode: EDIT.NONE }; } catch { /* nothing was being edited */ } viewer.setDocument(null); links.setDocument(null); }
  task?.destroy(); task = doc = viewer = bus = null;
}
export const pdf = {
  id: "pdf", label: "PDF", exts: [".pdf"],
  attach(to) { ui = to; },
  create() { throw new Error("Make a document and save it as PDF."); },
  open,
  shown() { viewer.setDocument(doc); links.setDocument(doc, null); box.focus(); },
  settle() { if (viewer && viewer.annotationEditorMode !== EDIT.NONE && viewer.annotationEditorMode !== EDIT.DISABLE) setMode(EDIT.NONE); look0(); },
  async bytes() { return doc.annotationStorage.size ? doc.saveDocument() : doc.getData(); },
  saveAs: () => [["Save a copy…", ".pdf"]],
  menu: () => [["Find", openFind, { key: "Ctrl+F" }]],
  /** Pages are drawn as pictures for paper, with forms and marks on them. */
  async print() {
    if (doc.numPages > 300) throw new Error("This PDF is too long to print from here. Print a shorter one.");
    const holder = document.getElementById("print");
    holder.replaceChildren();
    const store = doc.annotationStorage.print;
    let size = null;
    for (let i = 1; i <= doc.numPages; i++) {
      if (i === 5) toast("Preparing the pages…");
      const p = await doc.getPage(i), v = p.getViewport({ scale: 1 });
      size ??= { w: (v.width / 72) * 25.4, h: (v.height / 72) * 25.4, top: 0, right: 0, bottom: 0, left: 0 };
      const big = p.getViewport({ scale: 2 }), c = document.createElement("canvas");
      c.width = big.width; c.height = big.height;
      await p.render({ canvas: c, viewport: big, intent: "print", annotationMode: lib.AnnotationMode.ENABLE_STORAGE, printAnnotationStorage: store }).promise;
      const blob = await new Promise((ok) => c.toBlob(ok, "image/png")), img = h("img", { cls: "sheet-of-paper", alt: `Page ${i}`, src: URL.createObjectURL(blob) });
      await img.decode();
      holder.append(img);
      c.width = 0;
    }
    return size;
  },
  printed() { if (!phone()) { for (const i of document.querySelectorAll("#print img")) URL.revokeObjectURL(i.src); document.getElementById("print").replaceChildren(); } },
  find: openFind,
  back: () => closeFind(),
  leave: drop,
};
export const inside = { get doc() { return doc; }, get viewer() { return viewer; } };
