// Opens and saves .xlsx workbooks. What this app does not show (charts, pictures, conditional
// colors, checks on input, macros) stays in the file: saving changes only the cells and their layout.
//
// A workbook's state is never changed in place. Every edit makes a new state that shares the
// untouched rows with the old one, so undo only has to keep the old state.
import { Package, escapeXml, kid, kids, order, xmlText } from "./package.js";
import { BLANK_STYLES, Styles } from "./styles.js";
import { Book, Err, MAX_COLS, MAX_ROWS, areaName, cellName, dropSheet, err, fromFile, parseArea, parseCell, quoteSheet, renameSheet, shift, shiftSpan, toFile, translate } from "./calc.js";

const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const RELS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const SHEET_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml";
const ORDER = "sheetPr dimension sheetViews sheetFormatPr cols sheetData sheetCalcPr sheetProtection protectedRanges scenarios autoFilter sortState dataConsolidate customSheetViews mergeCells phoneticPr conditionalFormatting dataValidations hyperlinks printOptions pageMargins pageSetup headerFooter rowBreaks colBreaks customProperties cellWatches ignoredErrors smartTags drawing legacyDrawing legacyDrawingHF drawingHF picture oleObjects controls webPublishItems tableParts extLst".split(" ");
const BOOK_ORDER = "fileVersion fileSharing workbookPr workbookProtection bookViews sheets functionGroups externalReferences definedNames calcPr oleSize customWorkbookViews pivotCaches smartTagPr smartTagTypes webPublishing fileRecoveryPr webPublishObjects extLst".split(" ");
const yes = (v) => v === "1" || v === "true";
const attributes = (el, skip = []) => Object.fromEntries([...el.attributes].filter((a) => !a.name.includes(":") && a.name !== "xmlns" && !skip.includes(a.name)).map((a) => [a.name, a.value]));
const attrText = (o) => Object.entries(o).map(([k, v]) => ` ${k}="${escapeXml(v)}"`).join("");
const plainText = (el) => [...el.getElementsByTagNameNS("*", "t")].filter((t) => t.parentNode.localName !== "rPh").map((t) => t.textContent).join("").replace(/_x([0-9A-F]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

export const emptySheet = (name, id) => ({ id, name, kind: "cells", part: null, rows: [], cols: [], lines: {}, merges: [], freeze: { r: 0, c: 0 }, filter: null, hidden: false, grid: true, width: 12.5, height: 15, blocks: "", locked: false });

function readSheet(pkg, part, shared, sheet) {
  const doc = pkg.peek(part), root = doc.documentElement;
  const rows = [], lines = {}, masters = new Map();
  let r = -1;
  for (let row = kid(root, "sheetData")?.firstElementChild; row; row = row.nextElementSibling) {
    r = row.hasAttribute("r") ? row.getAttribute("r") - 1 : r + 1;
    if (!(r >= 0 && r < MAX_ROWS)) continue;
    const extra = attributes(row, ["r", "spans"]);
    if (Object.keys(extra).length) lines[r] = extra;
    let c = -1, out = null;
    for (let el = row.firstElementChild; el; el = el.nextElementSibling) {
      if (el.localName !== "c") continue;
      const at = parseCell(el.getAttribute("r") || "");
      c = at ? at.c : c + 1;
      const type = el.getAttribute("t"), raw = kid(el, "v")?.textContent ?? null, fx = kid(el, "f");
      const cell = {};
      if (type === "s") { if (raw !== null) { cell.v = shared[+raw] ?? ""; cell.ss = +raw; } }
      else if (type === "inlineStr") cell.v = plainText(kid(el, "is") ?? el);
      else if (raw !== null) cell.v = type === "str" ? raw : type === "b" ? yes(raw) : type === "e" ? err(raw) : type === "d" ? raw : Number(raw);
      if (cell.v === undefined) cell.v = null;
      const s = +(el.getAttribute("s") || 0);
      if (s) cell.s = s;
      for (const k of ["cm", "vm"]) if (el.hasAttribute(k)) (cell.meta ??= {})[k] = el.getAttribute(k);
      if (fx) {
        const t = fx.getAttribute("t");
        let text = fx.textContent;
        if (t === "shared") {
          const si = fx.getAttribute("si");
          if (text) masters.set(si, { text, r, c }); else { const m = masters.get(si); if (m) text = translate(m.text, r - m.r, c - m.c); }
        }
        if (text || t === "dataTable") {
          cell.f = fromFile(text);
          cell.was = cell.v ?? (type === "str" ? "" : undefined);
          delete cell.v;
          if (t === "array" || t === "dataTable") { cell.arr = attributes(fx); const a = parseArea(cell.arr.ref || ""); cell.kept = t === "dataTable" || !a || a.r0 !== a.r1 || a.c0 !== a.c1; }
        }
      }
      if (cell.v === null && !cell.s) continue;
      (out ??= [])[c] = cell;
    }
    if (out) rows[r] = out;
  }
  const view = kid(kid(root, "sheetViews"), "sheetView"), pane = kid(view, "pane"), base = kid(root, "sheetFormatPr");
  const frozen = /frozen/i.test(pane?.getAttribute("state") ?? "");
  const rels = new Set(pkg.rels(part).map((x) => x.type));
  const filter = kid(root, "autoFilter"), area = filter && parseArea(filter.getAttribute("ref") || "");
  const cols = kids(kid(root, "cols")).map((c) => ({ min: c.getAttribute("min") - 1, max: Math.min(c.getAttribute("max") - 1, MAX_COLS - 1), ...{ more: attributes(c, ["min", "max"]) } }));
  return {
    ...sheet, part, rows, lines, cols, width: Number(base?.getAttribute("defaultColWidth") || 9.14), height: Number(base?.getAttribute("defaultRowHeight") || 15),
    merges: kids(kid(root, "mergeCells")).map((m) => parseArea(m.getAttribute("ref"))).filter(Boolean),
    freeze: frozen ? { r: +(pane.getAttribute("ySplit") || 0), c: +(pane.getAttribute("xSplit") || 0) } : { r: 0, c: 0 },
    filter: area ? { area, cols: Object.fromEntries(kids(filter, "filterColumn").map((f) => [area.c0 + +f.getAttribute("colId"), kid(f, "filters") ? [...kids(kid(f, "filters"), "filter").map((x) => x.getAttribute("val")), ...(yes(kid(f, "filters").getAttribute("blank")) ? [""] : [])] : null])) } : null,
    grid: view?.getAttribute("showGridLines") !== "0", locked: yes(kid(root, "sheetProtection")?.getAttribute("sheet")),
    blocks: rels.has("table") ? "a table" : rels.has("pivotTable") ? "a pivot table" : rels.has("comments") || rels.has("threadedComment") ? "comments" : "",
    extras: ["drawing", "conditionalFormatting", "dataValidations"].filter((n) => kid(root, n)),
  };
}

export class Workbook {
  static async open(bytes) {
    const pkg = await Package.open(bytes);
    const main = pkg.rels("").find((r) => r.type === "officeDocument")?.target;
    if (!main || !pkg.has(main) || pkg.peek(main).documentElement.localName !== "workbook") throw new Error("This file is not a spreadsheet.");
    if (pkg.peek(main).documentElement.namespaceURI !== MAIN) throw new Error("This workbook uses the “Strict” file type. Save it as a normal .xlsx first.");
    return new Workbook(pkg, main);
  }
  static blank() {
    const parts = new Map([
      ["[Content_Types].xml", `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
      ["_rels/.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${RELS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ["xl/workbook.xml", `<workbook xmlns="${MAIN}" xmlns:r="${RELS}"><bookViews><workbookView/></bookViews><sheets/></workbook>`],
      ["xl/_rels/workbook.xml.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${RELS}/styles" Target="styles.xml"/></Relationships>`],
      ["xl/styles.xml", BLANK_STYLES],
    ].map(([k, v]) => [k, new TextEncoder().encode(v)]));
    const book = new Workbook(new Package(parts), "xl/workbook.xml");
    book.state = { ...book.state, sheets: [emptySheet("Sheet1", 1)] };
    return book;
  }
  constructor(pkg, main) {
    this.pkg = pkg;
    this.main = main;
    const rels = pkg.rels(main);
    const part = (type) => rels.find((r) => r.type === type)?.target;
    let styles = part("styles");
    if (!styles || !pkg.has(styles)) { styles = "xl/styles.xml"; pkg.add(styles, new TextEncoder().encode(BLANK_STYLES), "application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"); pkg.relate(main, "styles", styles); }
    this.styles = new Styles(pkg, styles);
    const strings = part("sharedStrings");
    const shared = strings && pkg.has(strings) ? kids(pkg.peek(strings).documentElement, "si").map(plainText) : [];
    const root = pkg.peek(main).documentElement;
    const sheets = kids(kid(root, "sheets")).map((el) => {
      const rid = el.getAttributeNS(RELS, "id"), rel = rels.find((r) => r.id === rid);
      const base = { ...emptySheet(el.getAttribute("name") || "Sheet", +el.getAttribute("sheetId")), rid, hidden: /hidden/i.test(el.getAttribute("state") ?? "") };
      return rel?.type === "worksheet" && pkg.has(rel.target) ? readSheet(pkg, rel.target, shared, base) : { ...base, kind: "other", hidden: true };
    });
    const names = kids(kid(root, "definedNames")).map((n) => ({ text: fromFile(n.textContent), more: attributes(n, ["localSheetId"]), local: n.hasAttribute("localSheetId") ? sheets[+n.getAttribute("localSheetId")]?.id : undefined }));
    this.state = { sheets, names, ops: [] };
    this.first = this.state;
    this.active = Math.max(0, +(kid(kid(root, "bookViews"), "workbookView")?.getAttribute("activeTab") || 0));
    this.notices = [];
    if (yes(kid(root, "workbookPr")?.getAttribute("date1904"))) this.notices.push("Its dates count from 1904, so they show four years too early here.");
    if ([...pkg.parts.keys()].some((k) => /vbaProject/i.test(k))) this.notices.push("Its macros are kept but don’t run here.");
    const seen = new Set(sheets.flatMap((s) => s.extras ?? []));
    if (seen.has("drawing")) this.notices.push("Charts and pictures are kept but not shown.");
    if (seen.has("conditionalFormatting")) this.notices.push("Conditional colors are kept but not shown.");
    if (sheets.some((s) => s.kind === "other")) this.notices.push("Chart sheets are kept but not shown.");
  }
  calc(state = this.state) {
    if (this.calculated !== state) {
      this.calculated = state;
      this.book = new Book(state.sheets, new Map(state.names.filter((n) => n.local === undefined).map((n) => [n.more.name.toLowerCase(), n.text])));
    }
    return this.book;
  }

  async save(state = this.state, active = this.active) {
    const pkg = this.pkg.copy(), calc = this.calc(state);
    const book = pkg.xml(this.main), root = book.documentElement;
    const make = (doc, name, attrs = {}) => { const el = doc.createElementNS(MAIN, name); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); return el; };
    // Sheets that were taken out leave the package.
    for (const old of this.first.sheets) if (!state.sheets.some((s) => s.id === old.id) && old.part) { pkg.unrelate(this.main, old.rid); pkg.remove(old.part); }
    const list = kid(root, "sheets");
    const before = new Map(kids(list).map((el) => [+el.getAttribute("sheetId"), el]));
    list.textContent = "";
    state.sheets.forEach((sheet, i) => {
      const old = this.first.sheets.find((s) => s.id === sheet.id);
      let part = sheet.part, el = before.get(sheet.id);
      if (!el) {
        part = pkg.free("xl/worksheets/sheet", ".xml");
        pkg.add(part, new TextEncoder().encode(`<worksheet xmlns="${MAIN}" xmlns:r="${RELS}"><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultColWidth="12.5" defaultRowHeight="15"/><sheetData/></worksheet>`), SHEET_TYPE);
        el = make(book, "sheet", { name: sheet.name, sheetId: sheet.id });
        el.setAttributeNS(RELS, "r:id", pkg.relate(this.main, "worksheet", part));
      }
      el.setAttribute("name", sheet.name);
      if (sheet.kind === "cells" && !sheet.hidden) el.removeAttribute("state"); else if (sheet.hidden && !/hidden/i.test(el.getAttribute("state") ?? "") && sheet.kind === "cells") el.setAttribute("state", "hidden");
      list.append(el);
      if (sheet.kind === "cells") this.writeSheet(pkg, part, sheet, i, calc, state, i === active, old);
    });
    // Named cells
    kid(root, "definedNames")?.remove();
    const names = state.names.filter((n) => n.local === undefined || state.sheets.some((s) => s.id === n.local));
    if (names.length) {
      const el = make(book, "definedNames");
      for (const n of names) { const d = make(book, "definedName", n.more); if (n.local !== undefined) d.setAttribute("localSheetId", state.sheets.findIndex((s) => s.id === n.local)); d.textContent = toFile(n.text); el.append(d); }
      root.append(el);
    }
    // Other apps work everything out again when they open the file.
    let pr = kid(root, "calcPr");
    if (!pr) root.append(pr = make(book, "calcPr"));
    pr.setAttribute("fullCalcOnLoad", 1);
    const view = kid(kid(root, "bookViews"), "workbookView");
    if (view) { view.setAttribute("activeTab", active); view.removeAttribute("firstSheet"); }
    order(root, BOOK_ORDER);
    const chain = pkg.rels(this.main).find((r) => r.type === "calcChain");
    if (chain) { pkg.unrelate(this.main, chain.id); pkg.remove(chain.target); }
    if (state.ops.length) this.moveCharts(pkg, state);
    return pkg.save();
  }

  writeSheet(pkg, part, sheet, index, calc, state, active, old) {
    const doc = pkg.xml(part), root = doc.documentElement;
    const make = (name, attrs = {}) => { const el = doc.createElementNS(root.namespaceURI, name); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); return el; };
    if (state.ops.length && old) this.moveExtras(root, sheet, state.ops, old.name);
    let views = kid(root, "sheetViews");
    if (!views) root.append(views = make("sheetViews"));
    let view = kid(views, "sheetView");
    if (!view) views.append(view = make("sheetView", { workbookViewId: 0 }));
    if (active) view.setAttribute("tabSelected", 1); else view.removeAttribute("tabSelected");
    if (!old || old.freeze.r !== sheet.freeze.r || old.freeze.c !== sheet.freeze.c || state.ops.length) {
      kids(view).filter((e) => e.localName === "pane" || e.localName === "selection").forEach((e) => e.remove());
      view.removeAttribute("topLeftCell");
      const { r, c } = sheet.freeze;
      if (r || c) { const spot = r && c ? "bottomRight" : r ? "bottomLeft" : "topRight"; view.prepend(make("pane", { ...(c && { xSplit: c }), ...(r && { ySplit: r }), topLeftCell: cellName(r, c), activePane: spot, state: "frozen" }), make("selection", { pane: spot })); }
    }
    kid(root, "cols")?.remove();
    if (sheet.cols.length) { const el = make("cols"); for (const c of sheet.cols) el.append(make("col", { min: c.min + 1, max: c.max + 1, ...(c.more.width ? {} : { width: sheet.width }), ...c.more })); root.append(el); }
    kid(root, "mergeCells")?.remove();
    if (sheet.merges.length) { const el = make("mergeCells", { count: sheet.merges.length }); for (const m of sheet.merges) el.append(make("mergeCell", { ref: areaName(m) })); root.append(el); }
    if (!old || old.filter !== sheet.filter) {
      kid(root, "autoFilter")?.remove();
      if (sheet.filter) {
        const el = make("autoFilter", { ref: areaName(sheet.filter.area) });
        for (const [c, values] of Object.entries(sheet.filter.cols)) if (values) { const f = make("filterColumn", { colId: c - sheet.filter.area.c0 }), g = make("filters", values.includes("") ? { blank: 1 } : {}); for (const v of values) if (v !== "") g.append(make("filter", { val: v })); f.append(g); el.append(f); }
        root.append(el);
      }
    }
    const heads = this.nameTables(pkg, part, index, calc);
    // The cells
    let data = kid(root, "sheetData");
    if (!data) root.append(data = make("sheetData"));
    data.textContent = "";
    let r0 = Infinity, r1 = -1, c0 = Infinity, c1 = -1;
    const out = [];
    const numbers = new Set([...Object.keys(sheet.lines).map(Number), ...sheet.rows.keys()].filter((r) => sheet.rows[r] || sheet.lines[r]).concat([...heads.keys()].map((k) => +k.split(",")[0])));
    for (const r of [...numbers].sort((a, b) => a - b)) {
      let line = "";
      const row = heads.size ? (sheet.rows[r] ?? []).slice() : sheet.rows[r] ?? [];
      for (const at of heads.keys()) if (+at.split(",")[0] === r && !row[+at.split(",")[1]]) row[+at.split(",")[1]] = {};
      row.forEach((cell, c) => {
        if (!cell) return;
        const text = this.writeCell(heads.has(`${r},${c}`) ? { s: cell.s, v: heads.get(`${r},${c}`) } : cell, r, c, index, calc);
        if (!text) return;
        line += text;
        r0 = Math.min(r0, r); r1 = Math.max(r1, r); c0 = Math.min(c0, c); c1 = Math.max(c1, c);
      });
      if (line || sheet.lines[r]) out.push(`<row r="${r + 1}"${attrText(sheet.lines[r] ?? {})}>${line}</row>`);
    }
    let size = kid(root, "dimension");
    if (!size) root.append(size = make("dimension"));
    size.setAttribute("ref", r1 < 0 ? "A1" : areaName({ r0, c0, r1, c1 }));
    order(root, ORDER);
    pkg.set(part, xmlText(doc).replace(/<((?:\w+:)?)sheetData(?:\s[^>]*)?(?:\/>|><\/\1sheetData>)/, () => `<sheetData xmlns="${MAIN}">${out.join("")}</sheetData>`));
  }
  writeCell(cell, r, c, index, calc) {
    let head = `<c r="${cellName(r, c)}"${cell.s ? ` s="${cell.s}"` : ""}${attrText(cell.meta ?? {})}`;
    const text = (v) => `<t xml:space="preserve">${escapeXml(v)}</t>`;
    if (cell.f !== undefined) {
      const f = `<f${attrText(cell.arr ?? {})}>${escapeXml(toFile(cell.f))}</f>`;
      const v = calc.value(index, r, c);
      if (typeof v === "number") return `${head}>${f}<v>${v}</v></c>`;
      if (typeof v === "boolean") return `${head} t="b">${f}<v>${+v}</v></c>`;
      if (v instanceof Err) return v.code === "#CIRC!" || v.code === "#ERROR!" ? `${head}>${f}</c>` : `${head} t="e">${f}<v>${escapeXml(v.code)}</v></c>`;
      return `${head} t="str">${f}<v>${escapeXml(v ?? "")}</v></c>`;
    }
    const v = cell.v;
    if (v === null || v === undefined) return cell.s ? `${head}/>` : "";
    if (typeof v === "number") return `${head}><v>${v}</v></c>`;
    if (typeof v === "boolean") return `${head} t="b"><v>${+v}</v></c>`;
    if (v instanceof Err) return `${head} t="e"><v>${escapeXml(v.code)}</v></c>`;
    return cell.ss !== undefined ? `${head} t="s"><v>${cell.ss}</v></c>` : `${head} t="inlineStr"><is>${text(v)}</is></c>`;
  }
  /** A table's column names must match its first row, or other apps call the file damaged. */
  nameTables(pkg, part, index, calc) {
    const heads = new Map();
    for (const rel of pkg.rels(part).filter((x) => x.type === "table")) {
      const root = pkg.peek(rel.target)?.documentElement, area = root && parseArea(root.getAttribute("ref") || "");
      if (!area || root.getAttribute("headerRowCount") === "0") continue;
      const names = kids(kid(root, "tableColumns")).map((el, i) => [el.getAttribute("name"), calc.value(index, area.r0, area.c0 + i)]);
      if (names.every(([a, b]) => a === String(b ?? "") || a.replace(/_x000a_/gi, "\n") === b)) continue;
      const used = new Set();
      kids(kid(pkg.xml(rel.target).documentElement, "tableColumns")).forEach((el, i) => {
        const base = String(names[i][1] ?? "") || `Column${i + 1}`;
        let name = base, n = 2;
        while (used.has(name.toLowerCase())) name = `${base}${n++}`;
        used.add(name.toLowerCase());
        el.setAttribute("name", name);
        if (name !== names[i][1]) heads.set(`${area.r0},${area.c0 + i}`, name);
      });
    }
    return heads;
  }
  /** Conditional colors, input checks and links follow their cells when rows or columns were added or removed. */
  moveExtras(root, sheet, ops, name) {
    for (const op of ops) {
      if (op.kind === "rename") { if (op.from === name) name = op.to; }
      const own = name;
      const text = (s) => applyOp(s, op, own);
      for (const el of root.getElementsByTagName("*")) {
        if (el.closest?.("sheetData")) continue;
        if (["formula", "formula1", "formula2", "f"].includes(el.localName) && !el.firstElementChild) el.textContent = text(el.textContent);
        if (op.kind !== "shift" || op.sheet !== own) continue;
        const area = (s) => s.split(/\s+/).map((x) => shiftArea(parseArea(x), op)).filter(Boolean).map(areaName).join(" ");
        if (el.localName === "sqref") el.textContent = area(el.textContent);
        for (const a of ["sqref", "ref"]) if (el.hasAttribute(a) && !["autoFilter", "dimension", "mergeCell"].includes(el.localName)) { const next = area(el.getAttribute(a)); if (next) el.setAttribute(a, next); else el.setAttribute("gone", 1); }
      }
      for (const n of ["rowBreaks", "colBreaks"]) if (op.kind === "shift" && op.sheet === own) kid(root, n)?.remove();
      for (const el of [...root.querySelectorAll("[gone]")]) { const up = el.parentElement; el.remove(); if (up !== root && !up.childElementCount) up.remove(); }
    }
    const checks = kid(root, "dataValidations");
    if (checks) checks.setAttribute("count", kids(checks).length);
  }
  moveCharts(pkg, state) {
    for (const part of pkg.parts.keys()) if (/^xl\/charts\/chart[^/]*\.xml$/.test(part)) for (const f of pkg.xml(part).getElementsByTagNameNS("*", "f")) f.textContent = state.ops.reduce((s, op) => applyOp(s, op, ""), f.textContent);
    for (const old of this.first.sheets) {
      if (!old.part || !state.sheets.some((s) => s.id === old.id)) continue;
      let name = old.name;
      const steps = [];
      for (const op of state.ops) { if (op.kind === "rename" && op.from === name) name = op.to; if (op.kind === "shift" && op.sheet === name) steps.push(op); }
      if (!steps.length) continue;
      for (const rel of pkg.rels(old.part).filter((r) => r.type === "drawing")) for (const op of steps) for (const el of pkg.xml(rel.target).getElementsByTagNameNS("*", op.axis === "r" ? "row" : "col")) {
        const n = +el.textContent;
        el.textContent = n < op.at ? n : Math.max(op.at, n + op.n);
      }
    }
  }
}
export const applyOp = (text, op, own) => (op.kind === "shift" ? shift(text, own, op.sheet, op.axis, op.at, op.n) : op.kind === "rename" ? renameSheet(text, op.from, op.to) : dropSheet(text, op.name));
export function shiftArea(a, { axis, at, n }) {
  if (!a) return null;
  const span = shiftSpan(a[`${axis}0`], a[`${axis}1`], at, n, axis === "r" ? MAX_ROWS : MAX_COLS);
  return span && { ...a, [`${axis}0`]: span[0], [`${axis}1`]: span[1] };
}

// ---------- edits: each takes a state and returns a new one ----------
const withSheet = (state, i, patch) => ({ ...state, sheets: state.sheets.map((s, k) => (k === i ? { ...s, ...patch } : s)) });
/** changes: iterable of [r, c, cell|null] */
export function setCells(state, i, changes) {
  const rows = state.sheets[i].rows.slice(), fresh = new Set();
  for (const [r, c, cell] of changes) {
    if (r < 0 || c < 0 || r >= MAX_ROWS || c >= MAX_COLS) continue;
    if (!fresh.has(r)) { fresh.add(r); rows[r] = rows[r] ? rows[r].slice() : []; }
    if (cell && (cell.f !== undefined || (cell.v !== null && cell.v !== undefined) || cell.s)) rows[r][c] = cell; else delete rows[r][c];
  }
  return withSheet(state, i, { rows });
}
const allFormulas = (state, change) => ({
  ...state, names: state.names.map((n) => { const text = change(n.text, ""); return text === n.text ? n : { ...n, text }; }),
  sheets: state.sheets.map((s) => {
    let rows = s.rows, copied = false;
    s.rows.forEach((row, r) => { let line = null; row?.forEach((cell, c) => { if (cell?.f === undefined) return; const f = change(cell.f, s.name); if (f !== cell.f) (line ??= row.slice())[c] = { ...cell, f }; }); if (line) { if (!copied) { rows = rows.slice(); copied = true; } rows[r] = line; } });
    return copied ? { ...s, rows } : s;
  }),
});
/** Insert (n > 0) or delete (n < 0) rows ("r") or columns ("c"). */
export function shiftLines(state, i, axis, at, n) {
  const op = { kind: "shift", sheet: state.sheets[i].name, axis, at, n };
  state = allFormulas(state, (f, own) => applyOp(f, op, own));
  const s = state.sheets[i];
  const splice = (list) => { // keeps the gaps of a sparse list
    const out = [];
    list.forEach((x, k) => { if (n < 0 && k >= at && k < at - n) return; out[k >= at ? k + n : k] = x; });
    if (n > 0 && at > 0 && list[at - 1] && axis === "c") for (let k = 0; k < n; k++) if (list[at - 1].s) out[at + k] = { v: null, s: list[at - 1].s };
    return out;
  };
  const patch = { merges: s.merges.map((m) => shiftArea(m, op)).filter((m) => m && (m.r0 !== m.r1 || m.c0 !== m.c1)), filter: s.filter && (() => { const area = shiftArea(s.filter.area, op); return area && { area, cols: axis === "r" ? s.filter.cols : Object.fromEntries(Object.entries(s.filter.cols).map(([c, v]) => [shiftSpan(+c, +c, at, n, MAX_COLS)?.[0], v]).filter(([c]) => c !== "undefined")) }; })() };
  if (axis === "r") {
    patch.rows = splice(s.rows);
    if (n > 0 && at > 0 && s.rows[at - 1]) for (let k = 0; k < n; k++) { const like = []; s.rows[at - 1].forEach((c, x) => { if (c?.s) like[x] = { v: null, s: c.s }; }); if (like.length) patch.rows[at + k] = like; }
    patch.lines = Object.fromEntries(Object.entries(s.lines).flatMap(([r, v]) => (n < 0 && r >= at && r < at - n ? [] : [[r >= at ? +r + n : r, v]])));
    patch.freeze = { ...s.freeze, r: at < s.freeze.r ? Math.max(0, n > 0 ? s.freeze.r + n : s.freeze.r - Math.min(-n, s.freeze.r - at)) : s.freeze.r };
  } else {
    patch.rows = s.rows.map((row) => row && splice(row));
    patch.cols = s.cols.map((c) => { const span = shiftSpan(c.min, c.max, at, n, MAX_COLS); return span && { ...c, min: span[0], max: span[1] }; }).filter(Boolean);
    patch.freeze = { ...s.freeze, c: at < s.freeze.c ? Math.max(0, n > 0 ? s.freeze.c + n : s.freeze.c - Math.min(-n, s.freeze.c - at)) : s.freeze.c };
  }
  return { ...withSheet(state, i, patch), ops: [...state.ops, op] };
}
export const changeSheet = withSheet;
export function setColumns(state, i, from, to, more) {
  const out = [];
  for (const c of state.sheets[i].cols) {
    if (c.max < from || c.min > to) { out.push(c); continue; }
    if (c.min < from) out.push({ ...c, max: from - 1 });
    out.push({ min: Math.max(c.min, from), max: Math.min(c.max, to), more: { ...c.more, ...more } });
    if (c.max > to) out.push({ ...c, min: to + 1 });
  }
  out.sort((a, b) => a.min - b.min);
  let at = from;
  for (const c of out.filter((x) => x.min >= from && x.max <= to)) { if (c.min > at) out.push({ min: at, max: c.min - 1, more: { ...more } }); at = c.max + 1; }
  if (at <= to) out.push({ min: at, max: to, more: { ...more } });
  return withSheet(state, i, { cols: out.sort((a, b) => a.min - b.min) });
}
export function setLines(state, i, rows, more) {
  const lines = { ...state.sheets[i].lines };
  for (const r of rows) { const next = { ...lines[r], ...more }; for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k]; if (Object.keys(next).length) lines[r] = next; else delete lines[r]; }
  return withSheet(state, i, { lines });
}
export function sheetNameProblem(state, name, i) {
  if (!name.trim()) return "Type a name.";
  if (name.length > 31) return "Use at most 31 characters.";
  if (/[\\/?*[\]:]/.test(name) || /^'|'$/.test(name)) return "Leave out \\ / ? * [ ] : and a ' at either end.";
  return state.sheets.some((s, k) => k !== i && s.name.toLowerCase() === name.toLowerCase()) ? "Another sheet has that name." : "";
}
export function addSheet(state) {
  let n = state.sheets.length + 1;
  while (state.sheets.some((s) => s.name.toLowerCase() === `sheet${n}`)) n++;
  const id = Math.max(0, ...state.sheets.map((s) => s.id), state.top ?? 0) + 1; // never reuse a number, also not after deleting
  return { ...state, top: id, sheets: [...state.sheets, emptySheet(`Sheet${n}`, id)] };
}
export function nameSheet(state, i, to) {
  const op = { kind: "rename", from: state.sheets[i].name, to };
  return { ...withSheet(allFormulas(state, (f) => applyOp(f, op)), i, { name: to }), ops: [...state.ops, op] };
}
export function removeSheet(state, i) {
  const op = { kind: "drop", name: state.sheets[i].name };
  const next = allFormulas(state, (f) => applyOp(f, op));
  return { ...next, top: Math.max(state.top ?? 0, ...state.sheets.map((s) => s.id)), sheets: next.sheets.filter((_, k) => k !== i), ops: [...state.ops, op] };
}
export { quoteSheet };
