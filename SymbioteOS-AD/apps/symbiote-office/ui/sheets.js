// Spreadsheets: .xlsx and .csv in one grid. The grid only draws the cells in view.
import { Err, FUNCTIONS, MAX_COLS, MAX_ROWS, areaName, cellName, colName, compareValues, editable, parseArea, parseCell, problem, quoteSheet, refsIn, translate, typed } from "../core/calc.js";
import { Workbook, addSheet, changeSheet, nameSheet, removeSheet, setCells, setColumns, setLines, sheetNameProblem, shiftLines } from "../core/xlsx.js";
import { openCsv, parseCsv, saveCsv } from "../core/csv.js";
import { decimals, format, isDate } from "../core/numfmt.js";
import { ask, askText, h, icon, menu, palette, phone, toast, tool } from "./dom.js";
import { call, store } from "./common.js";

let ui, wb = null, state = null, si = 0, csv = null, past = [], next = [];
let sel = null; // {r, c} is the active cell; area holds everything selected
let spots = new Map(); // where each sheet was left
let el = {}, bar = {}, Z = 1, cols = null, rows = null, edit = null, clip = null, findBar = null, drag = null, merged = new Map();
const HW = 48, HH = 24;
const sheet = () => state.sheets[si];
const cellAt = (r, c) => sheet().rows[r]?.[c];
const lookAt = (r, c) => wb.styles.look(cellAt(r, c)?.s);
const value = (r, c, s = si) => wb.calc(state).value(s, r, c);
const shown = (r, c) => { const v = value(r, c); return v instanceof Err ? v.code : format(v, lookAt(r, c).code).text; };
const filled = (cell) => cell && (cell.f !== undefined || (cell.v !== null && cell.v !== undefined));
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

// ---------- sizes ----------
class Axis {
  constructor(size, special, max) { // special: Map of line -> size
    this.size = size; this.max = max; this.special = special;
    this.keys = [...special.keys()].sort((a, b) => a - b);
    let extra = 0; this.sums = this.keys.map((k) => (extra += special.get(k) - size));
  }
  before(i) { let lo = 0, hi = this.keys.length; while (lo < hi) { const m = (lo + hi) >> 1; if (this.keys[m] < i) lo = m + 1; else hi = m; } return lo; }
  at(i) { const n = this.before(i); return i * this.size + (n ? this.sums[n - 1] : 0); }
  of(i) { return this.special.get(i) ?? this.size; }
  find(px) { let lo = 0, hi = this.max - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.at(m) <= px) lo = m; else hi = m - 1; } while (lo < this.max - 1 && !this.of(lo)) lo++; return lo; }
}
function measure() {
  const s = sheet(), wide = new Map(), high = new Map();
  let base = Math.round(s.width * 7 * Z);
  for (const c of s.cols) { const w = c.more.hidden === "1" ? 0 : Math.round((c.more.width ?? s.width) * 7 * Z); if (c.max - c.min > 2000) { base = w; continue; } for (let k = c.min; k <= c.max; k++) wide.set(k, w); }
  for (const [r, l] of Object.entries(s.lines)) if (l.hidden === "1") high.set(+r, 0); else if (l.ht) high.set(+r, Math.round((l.ht * 4 * Z) / 3));
  cols = new Axis(base, wide, MAX_COLS); rows = new Axis(Math.round((s.height * 4 * Z) / 3), high, MAX_ROWS);
  merged = new Map();
  for (const m of s.merges) if ((m.r1 - m.r0 + 1) * (m.c1 - m.c0 + 1) < 20000) for (let r = m.r0; r <= m.r1; r++) for (let c = m.c0; c <= m.c1; c++) merged.set(r * MAX_COLS + c, m);
}
const mergeAt = (r, c) => merged.get(r * MAX_COLS + c);
let used = { r: 0, c: 0 };
function extent() {
  const s = sheet();
  let c = 0;
  s.rows.forEach((row) => { if (row && row.length > c) c = row.length; });
  used = { r: s.rows.length, c };
  const R = Math.min(MAX_ROWS, Math.max(used.r + 40, 100, sel.area.r1 + 20 < MAX_ROWS ? sel.r + 20 : 0, el.more?.r ?? 0)), C = Math.min(MAX_COLS, Math.max(used.c + 6, 26, sel.c + 4, el.more?.c ?? 0));
  el.size = { r: R, c: C };
  el.inner.style.width = `${HW + cols.at(C)}px`; el.inner.style.height = `${HH + rows.at(R)}px`;
}

// ---------- drawing ----------
const pen = document.createElement("canvas").getContext("2d");
const fontOf = (l) => `${l.italic ? "italic " : ""}${l.bold ? "bold " : ""}${(l.size * 4 * Z) / 3}px ${l.font ? `"${l.font.replace(/"/g, "")}", ` : ""}Arial, "Liberation Sans", Inter, sans-serif`;
const widths = new Map();
function textWidth(text, font) { const k = `${font}|${text}`; let w = widths.get(k); if (w === undefined) { pen.font = font; w = pen.measureText(text).width; if (widths.size > 20000) widths.clear(); widths.set(k, w); } return w; }
const dark = () => store.get("dark", true);
const light = (hex) => { const [r, g, b] = hex.match(/\w\w/g).map((x) => parseInt(x, 16)); return r * 0.299 + g * 0.587 + b * 0.114 > 140; };
/** Ink that can be read on the cell's own color, or on the dark sheet. */
function inkFor(l, color) {
  const want = color ?? l.color;
  if (l.fill) return want && light(want) !== light(l.fill) ? want : want && Math.abs(lum(want) - lum(l.fill)) > 70 ? want : light(l.fill) ? "#111111" : "#F7F4FB";
  if (!want || lum(want) < 24) return ""; // black means the usual ink
  return dark() && !light(want) ? `oklch(from ${want} max(l, .74) c h)` : want;
}
const lum = (hex) => { const [r, g, b] = hex.match(/\w\w/g).map((x) => parseInt(x, 16)); return r * 0.299 + g * 0.587 + b * 0.114; };
const EDGE = { thin: 1, hair: 1, dotted: 1, dashed: 1, dashDot: 1, dashDotDot: 1, medium: 2, mediumDashed: 2, mediumDashDot: 2, slantDashDot: 2, thick: 3, double: 3 };

function drawCell(r, c, limit) {
  const m = mergeAt(r, c);
  if (m && (m.r0 !== r || m.c0 !== c)) return null;
  const cell = cellAt(r, c);
  if (!cell && !m) return null;
  const l = wb.styles.look(cell?.s), v = value(r, c), x = HW + cols.at(c), y = HH + rows.at(r);
  let w = m ? cols.at(m.c1 + 1) - cols.at(m.c0) : cols.of(c);
  const hgt = m ? rows.at(m.r1 + 1) - rows.at(m.r0) : rows.of(r);
  if (!w || !hgt) return null;
  const f = v instanceof Err ? { text: v.code } : format(v, l.code), font = fontOf(l);
  let text = f.text, over = 0;
  const side = l.h === "center" || l.h === "centerContinuous" ? "center" : l.h === "right" ? "flex-end" : l.h === "left" || l.h === "fill" || l.h === "justify" ? "flex-start" : typeof v === "number" ? "flex-end" : typeof v === "boolean" || v instanceof Err ? "center" : "flex-start";
  if (text && !l.wrap) {
    const need = textWidth(text, font) + 7;
    if (need > w && typeof v === "number") {
      if (l.code === "General") { for (let d = 10; d > 0 && textWidth(text, font) + 7 > w; d--) text = format(+v.toPrecision(d)).text; }
      if (textWidth(text, font) + 6 > w) text = "#".repeat(Math.max(1, Math.floor((w - 6) / textWidth("#", font))));
    } else if (need > w && typeof v === "string" && !m && side === "flex-start") { for (let k = c + 1; w + over < need && k < limit && !filled(cellAt(r, k)) && !mergeAt(r, k); k++) over += cols.of(k); }
  }
  const css = [`left:${x}px;top:${y}px;width:${w}px;height:${hgt}px`];
  const e = l.edges;
  if (l.fill) css.push(`background:${l.fill}`);
  for (const k of ["left", "right", "top", "bottom"]) if (e[k]) css.push(`border-${k}:${EDGE[e[k].style] ?? 1}px ${/dash/i.test(e[k].style) ? "dashed" : /dot|hair/i.test(e[k].style) ? "dotted" : e[k].style === "double" ? "double" : "solid"} ${e[k].color && (!dark() || l.fill || light(e[k].color)) ? e[k].color : "currentColor"}`);
  const out = [];
  if (l.fill || Object.keys(e).length || m) out.push(h("div", { cls: "cell", css: css.join(";") + (m && !l.fill ? ";background:var(--sheet)" : "") }));
  if (text !== "") {
    const ink = inkFor(l, f.color), pad = l.indent ? l.indent * 9 * Z + 3 : 3;
    const box = h("div", { cls: `cell${l.wrap ? " wrap" : ""}`, css: `left:${x}px;top:${y}px;width:${w + over}px;height:${hgt}px;font:${font};justify-content:${side};align-items:${l.v === "top" ? "flex-start" : l.v === "center" ? "center" : "flex-end"};${ink ? `color:${ink};` : ""}${l.underline || l.strike ? `text-decoration:${l.underline ? "underline " : ""}${l.strike ? "line-through" : ""};` : ""}${side === "flex-end" ? `padding-right:${pad}px` : `padding-left:${pad}px`};text-align:${side === "center" ? "center" : side === "flex-end" ? "right" : "left"}` }, h("span", {}, text));
    out.push(box);
  }
  const fl = sheet().filter;
  if (fl && r === fl.area.r0 && c >= fl.area.c0 && c <= fl.area.c1) out.push(h("button", { cls: `funnel${fl.cols[c] ? " on" : ""}`, "data-filter": c, "aria-label": `Filter ${colName(c)}`, css: `left:${x + w - 20}px;top:${y + hgt - 20}px;right:auto;bottom:auto` }, icon("down", 14)));
  return out;
}
function region(R0, R1, C0, C1) { // the lines and cells of one part of the grid
  const out = [], s = sheet();
  const top = HH + rows.at(R0), left = HW + cols.at(C0), bottom = HH + rows.at(R1 + 1), right = HW + cols.at(C1 + 1);
  if (s.grid) {
    for (let r = R0; r <= R1; r++) if (rows.of(r)) out.push(h("div", { cls: "rule", css: `left:${left}px;top:${HH + rows.at(r + 1) - 1}px;width:${right - left}px;height:1px` }));
    for (let c = C0; c <= C1; c++) if (cols.of(c)) out.push(h("div", { cls: "rule", css: `top:${top}px;left:${HW + cols.at(c + 1) - 1}px;height:${bottom - top}px;width:1px` }));
  }
  const limit = C1 + 12, seen = new Set();
  for (let r = R0; r <= R1; r++) {
    if (!rows.of(r)) continue;
    const row = s.rows[r];
    for (let c = Math.max(0, C0 - (C0 > s.freeze.c ? 6 : 0)); c <= C1; c++) {
      const m = mergeAt(r, c);
      if (m) { const k = m.r0 * MAX_COLS + m.c0; if (seen.has(k)) continue; seen.add(k); out.push(...(drawCell(m.r0, m.c0, limit) ?? [])); continue; }
      if (row?.[c] || (s.filter && r === s.filter.area.r0)) out.push(...(drawCell(r, c, limit) ?? []));
    }
  }
  if (s.filter && s.filter.area.r0 >= R0 && s.filter.area.r0 <= R1) for (let c = Math.max(C0, s.filter.area.c0); c <= Math.min(C1, s.filter.area.c1); c++) if (!cellAt(s.filter.area.r0, c)) out.push(h("button", { cls: `funnel${s.filter.cols[c] ? " on" : ""}`, "data-filter": c, "aria-label": `Filter ${colName(c)}`, css: `left:${HW + cols.at(c + 1) - 20}px;top:${HH + rows.at(s.filter.area.r0 + 1) - 20}px;right:auto;bottom:auto` }, icon("down", 14)));
  return out;
}
const heads = (axis, from, to) => { const out = [], a = sel.area; for (let i = from; i <= to; i++) { const size = axis === "c" ? cols.of(i) : rows.of(i); if (!size) continue; const on = i >= a[`${axis}0`] && i <= a[`${axis}1`]; out.push(h("div", { cls: `head${on ? " on" : ""}`, css: axis === "c" ? `left:${HW + cols.at(i)}px;top:0;width:${size}px;height:${HH}px` : `top:${HH + rows.at(i)}px;left:0;height:${size}px;width:${HW}px` }, axis === "c" ? colName(i) : String(i + 1))); } return out; };
let drawn = null;
function windowOf() {
  const g = el.grid, f = sheet().freeze, fw = cols.at(f.c), fh = rows.at(f.r);
  return { r0: Math.max(f.r, rows.find(g.scrollTop + fh)), r1: Math.min(el.size.r - 1, rows.find(g.scrollTop + g.clientHeight - HH)), c0: Math.max(f.c, cols.find(g.scrollLeft + fw)), c1: Math.min(el.size.c - 1, cols.find(g.scrollLeft + g.clientWidth - HW)) };
}
function draw(force = true) {
  if (!state || !el.grid) return;
  const w = windowOf();
  if (!force && drawn && w.r0 >= drawn.r0 && w.r1 <= drawn.r1 && w.c0 >= drawn.c0 && w.c1 <= drawn.c1) return;
  const f = sheet().freeze, R0 = Math.max(f.r, w.r0 - 12), R1 = Math.min(el.size.r - 1, w.r1 + 12), C0 = Math.max(f.c, w.c0 - 3), C1 = Math.min(el.size.c - 1, w.c1 + 3);
  drawn = { r0: w.r0 === f.r ? 0 : R0, r1: R1, c0: w.c0 === f.c ? 0 : C0, c1: C1 };
  const W = HW + cols.at(el.size.c), H = HH + rows.at(el.size.r), fw = HW + cols.at(f.c), fh = HH + rows.at(f.r);
  el.grid.classList.toggle("ice-r", f.r > 0); el.grid.classList.toggle("ice-c", f.c > 0);
  el.body.replaceChildren(...region(R0, R1, C0, C1));
  el.top.style.cssText = `width:${W}px;height:${fh}px`; el.left.style.cssText = `width:${fw}px;height:${H}px`; el.corner.style.cssText = `width:${fw}px;height:${fh}px`;
  el.top.replaceChildren(...(f.r ? region(0, f.r - 1, C0, C1) : []), ...heads("c", C0, C1), h("div", { cls: "over" }));
  el.left.replaceChildren(...(f.c ? region(R0, R1, 0, f.c - 1) : []), ...heads("r", R0, R1), h("div", { cls: "over" }));
  el.corner.replaceChildren(...(f.r && f.c ? region(0, f.r - 1, 0, f.c - 1) : []), ...(f.c ? heads("c", 0, f.c - 1) : []), ...(f.r ? heads("r", 0, f.r - 1) : []), h("div", { cls: "head", "data-all": "", css: `left:0;top:0;width:${HW}px;height:${HH}px` }), h("div", { cls: "over" }));
  overlay();
}
const boxOf = (a) => `left:${HW + cols.at(a.c0) - 1}px;top:${HH + rows.at(a.r0) - 1}px;width:${Math.max(3, cols.at(Math.min(a.c1 + 1, el.size.c)) - cols.at(a.c0) + 1)}px;height:${Math.max(3, rows.at(Math.min(a.r1 + 1, el.size.r)) - rows.at(a.r0) + 1)}px`;
const TINTS = ["#3D7BE0", "#E24A4A", "#1F9E5A", "#F08A24", "#B04AC0", "#0F9AA6"];
function overlay() { // selection, copied area and the references of the formula being typed
  const touch = matchMedia("(pointer: coarse)").matches, a = sel.area, one = mergeAt(sel.r, sel.c) ?? { r0: sel.r, r1: sel.r, c0: sel.c, c1: sel.c };
  const single = a.r0 >= one.r0 && a.r1 <= one.r1 && a.c0 >= one.c0 && a.c1 <= one.c1;
  const boxes = () => [
    ...(clip && clip.si === sheet().id && clip.state === state ? [h("div", { cls: "sel marching", css: boxOf(clip.area) })] : []),
    ...(single ? [] : [h("div", { cls: "sel", css: `${boxOf(a)};border-width:1px` }, h("div", { cls: "shade" }))]),
    h("div", { cls: "sel active", css: boxOf(one) }),
    ...(edit ? [] : [h("div", { cls: "sel", css: `${boxOf(a)};border-color:transparent` }, touch ? [h("div", { cls: "grip a", "data-grip": "a" }), h("div", { cls: "grip b", "data-grip": "b" })] : h("div", { cls: "knob", "data-knob": "" }))]),
    ...(drag?.fill ? [h("div", { cls: "sel marching", css: boxOf(drag.fill) })] : []),
    ...(edit ? refsIn(edit.text.replace(/^=/, " ")).filter(() => edit.text.startsWith("=")).slice(0, 30).map((q, i) => ((q.sheet ?? state.sheets[edit.si].name).toLowerCase() === sheet().name.toLowerCase() && q.kind === "cells" ? h("div", { cls: "refbox", css: `${boxOf({ r0: Math.min(q.a.r, (q.b ?? q.a).r), r1: Math.max(q.a.r, (q.b ?? q.a).r), c0: Math.min(q.a.c, (q.b ?? q.a).c), c1: Math.max(q.a.c, (q.b ?? q.a).c) })};border-color:${TINTS[i % TINTS.length]}` }) : "")) : []),
  ];
  el.over.replaceChildren(...boxes().filter(Boolean));
  for (const p of [el.top, el.left, el.corner]) { p.querySelector(".over").replaceChildren(...boxes().filter(Boolean)); }
  for (const [p, axis] of [[el.top, "c"], [el.left, "r"], [el.corner, "c"], [el.corner, "r"]]) for (const n of p.querySelectorAll(".head:not([data-all])")) { const isCol = /^[A-Z]+$/.test(n.textContent); if (isCol !== (axis === "c")) continue; const i = isCol ? parseCell(`${n.textContent}1`).c : n.textContent - 1; n.classList.toggle("on", i >= a[`${axis}0`] && i <= a[`${axis}1`]); }
}
function relayout() { measure(); extent(); draw(); status(); if (edit) placeEditor(); }

// ---------- changing things ----------
function commit(to, { keep = false } = {}) {
  if (to === state) return;
  past.push({ state, si, sel }); if (past.length > 300) past.shift();
  next = []; state = to; if (!keep) clip = clip?.cut ? null : clip && { ...clip, state };
  relayout(); tabs(); ui.changed();
}
function travel(from, to) { const last = from.pop(); if (!last) return; cancelEdit(); to.push({ state, si, sel }); state = last.state; si = Math.min(last.si, state.sheets.length - 1); sel = last.sel; clip = null; relayout(); tabs(); reveal(); ui.changed(); el.grid.focus(); }
function locked() { if (sheet().locked) { toast("This sheet is protected by the person who made it."); return true; } return false; }
const cut = (a) => ({ r0: a.r0, c0: a.c0, r1: Math.min(a.r1, Math.max(used.r - 1, a.r0)), c1: Math.min(a.c1, Math.max(used.c - 1, a.c0)) }); // whole rows and columns end where the data ends
function* each(a) { for (let r = a.r0; r <= a.r1; r++) for (let c = a.c0; c <= a.c1; c++) yield [r, c]; }
function setStyle(patch) {
  if (locked()) return;
  let to = state;
  const a = sel.area, full = a.r0 === 0 && a.r1 === MAX_ROWS - 1, line = a.c0 === 0 && a.c1 === MAX_COLS - 1, area = full || line ? cut(a) : a;
  if ((area.r1 - area.r0 + 1) * (area.c1 - area.c0 + 1) > 200000) return toast("That is too many cells at once.");
  const out = [];
  for (const [r, c] of each(area)) { const old = cellAt(r, c); const s = wb.styles.change(old?.s, typeof patch === "function" ? patch(wb.styles.look(old?.s), r, c, area) : patch); out.push([r, c, { ...(old ?? { v: null }), s }]); }
  to = setCells(to, si, out);
  if ("wrap" in patch || "size" in patch) to = tall(to, area.r0, area.r1);
  commit(to, { keep: true });
}
/** Row heights that fit wrapped text and large letters. Heights someone set by hand stay. */
function tall(to, r0, r1) {
  const s = to.sheets[si], base = s.height, set = new Map();
  for (let r = r0; r <= Math.min(r1, s.rows.length - 1); r++) {
    if (s.lines[r]?.customHeight === "1" || s.lines[r]?.hidden === "1") continue;
    let need = 0;
    s.rows[r]?.forEach((cell, c) => {
      if (!filled(cell) || mergeAt(r, c)) return;
      const l = wb.styles.look(cell.s), one = l.size * 1.25 + 1;
      let n = 1;
      if (l.wrap) { const font = fontOf(l), room = cols.of(c) - 7; n = 0; for (const part of format(cell.f === undefined ? cell.v : value(r, c), l.code).text.split("\n")) { let w = 0; n++; for (const word of part.split(/(?<= )/)) { const x = textWidth(word, font); if (w && w + x > room) { n++; w = 0; } w += x; while (w > room && room > 20) { n++; w -= room; } } } }
      need = Math.max(need, n * one);
    });
    set.set(r, need > base ? String(Math.round(need * 4) / 4) : undefined);
  }
  for (const [r, ht] of set) if (s.lines[r]?.ht !== ht) to = setLines(to, si, [r], { ht });
  return to;
}
function put(entries) { // [r, c, text]
  const out = [];
  for (const [r, c, text] of entries) {
    const old = cellAt(r, c), l = wb.styles.look(old?.s), t = typed(text, l.code), cell = t && { ...(t.f !== undefined ? { f: t.f } : { v: t.v }) };
    let s = old?.s;
    if (t?.fmt && l.code === "General") s = wb.styles.change(s, { code: t.fmt });
    else if (t?.f && l.code === "General" && /^(TODAY|DATE|EDATE|EOMONTH|WORKDAY)\s*\(/i.test(t.f)) s = wb.styles.change(s, { code: "yyyy-mm-dd" });
    else if (t?.f && l.code === "General" && /^NOW\s*\(/i.test(t.f)) s = wb.styles.change(s, { code: "yyyy-mm-dd h:mm" });
    else if (t?.f && l.code === "General") { const one = refsIn(t.f).filter((q) => q.kind === "cells" && q.sheet === undefined).map((q) => { let k = "General"; for (let r = q.a.r; r <= Math.min((q.b ?? q.a).r, q.a.r + 200) && k === "General"; r++) k = wb.styles.look(cellAt(r, q.a.c)?.s).code; return k; }); if (one.length && /^[-+*\s\w$:.(),]*$/.test(t.f) && !/^(COUNT|MATCH|YEAR|MONTH|DAY|LEN|ROW|WEEK|NETWORK|IS)/i.test(t.f) && one[0] !== "General" && one.every((x) => x === one[0]) && (!isDate(one[0]) || /^(MIN|MAX)\(/i.test(t.f) || /^\$?[A-Z]+\$?\d+([+-]\d+)?$/i.test(t.f)) && !(one[0].includes("%") && t.f.includes("*"))) s = wb.styles.change(s, { code: one[0] }); }
    out.push([r, c, cell ? { ...cell, ...(s ? { s } : {}) } : s ? { v: null, s } : null]);
  }
  return tall(setCells(state, si, out), Math.min(...entries.map((e) => e[0])), Math.max(...entries.map((e) => e[0])));
}
function clearCells() { if (locked()) return; const out = []; for (const [r, c] of each(cut(sel.area))) if (cellAt(r, c)) { const s = cellAt(r, c).s; out.push([r, c, s ? { v: null, s } : null]); } if (out.length) commit(setCells(state, si, out)); }
function lines(axis, n, at) {
  if (locked()) return;
  const s = sheet();
  if (s.blocks) return toast(`This sheet has ${s.blocks}. Rows and columns can’t be added or removed around that here.`);
  const a = sel.area, count = a[`${axis}1`] - a[`${axis}0`] + 1, max = axis === "r" ? MAX_ROWS : MAX_COLS;
  if (count >= max) return;
  if (n > 0 && (axis === "r" ? used.r : used.c) + count > max) return toast("The sheet is full.");
  commit(shiftLines(state, si, axis, at, n * count));
  if (n > 0 && at > a[`${axis}0`]) select({ r: axis === "r" ? at : sel.r, c: axis === "c" ? at : sel.c });
}
function merge() {
  if (locked()) return;
  const a = cut(sel.area), s = sheet(), inside = s.merges.filter((m) => m.r0 <= a.r1 && m.r1 >= a.r0 && m.c0 <= a.c1 && m.c1 >= a.c0);
  if (inside.length) return commit(changeSheet(state, si, { merges: s.merges.filter((m) => !inside.includes(m)) }));
  if (a.r0 === a.r1 && a.c0 === a.c1) return toast("Select more than one cell to merge.");
  const full = [...each(a)].filter(([r, c]) => filled(cellAt(r, c)));
  const go = () => { const [r, c] = full[0] ?? [a.r0, a.c0], out = full.map(([x, y]) => [x, y, cellAt(x, y).s ? { v: null, s: cellAt(x, y).s } : null]); if (full.length) out.push([a.r0, a.c0, { ...cellAt(r, c), s: cellAt(a.r0, a.c0)?.s ?? cellAt(r, c).s }]); commit(changeSheet(setCells(state, si, out), si, { merges: [...s.merges, a] })); };
  if (full.length > 1) ask({ title: "Merge and keep only the first value?", body: ["The other values in these cells are removed."], buttons: [{ label: "Cancel", value: false }, { label: "Merge", value: true, main: true }] }).then((ok) => ok && go()); else go();
}
/** The block of filled cells around the active one. */
function block() {
  const a = { r0: sel.r, r1: sel.r, c0: sel.c, c1: sel.c }, any = (r0, r1, c0, c1) => { for (let r = Math.max(0, r0); r <= Math.min(r1, used.r); r++) for (let c = Math.max(0, c0); c <= Math.min(c1, used.c); c++) if (filled(cellAt(r, c))) return true; return false; };
  for (let grew = true; grew;) { grew = false; if (a.r0 && any(a.r0 - 1, a.r0 - 1, a.c0 - 1, a.c1 + 1)) { a.r0--; grew = true; } if (any(a.r1 + 1, a.r1 + 1, a.c0 - 1, a.c1 + 1)) { a.r1++; grew = true; } if (a.c0 && any(a.r0 - 1, a.r1 + 1, a.c0 - 1, a.c0 - 1)) { a.c0--; grew = true; } if (any(a.r0 - 1, a.r1 + 1, a.c1 + 1, a.c1 + 1)) { a.c1++; grew = true; } }
  return a;
}
const alone = () => sel.area.r0 === sel.area.r1 && sel.area.c0 === sel.area.c1;
const headed = (a) => { if (a.r1 === a.r0) return false; let texts = 0, diff = 0; for (let c = a.c0; c <= a.c1; c++) { const t = value(a.r0, c), b = value(a.r0 + 1, c); if (t !== null && typeof t !== "string") return false; if (t !== null) texts++; if (typeof t === "string" && typeof b !== "string" && b !== null) diff++; if (lookAt(a.r0, c).bold && !lookAt(a.r0 + 1, c).bold) diff++; } return texts > 0 && diff > 0; };
async function sort(quick) {
  if (locked()) return;
  const a = alone() ? block() : cut(sel.area);
  if (sheet().merges.some((m) => m.r0 <= a.r1 && m.r1 >= a.r0 && m.c0 <= a.c1 && m.c1 >= a.c0)) return toast("Split the merged cells in this area before sorting.");
  let by = clamp(sel.c, a.c0, a.c1), down = quick === "down", top = headed(a);
  if (!quick) {
    const pick = h("select", {}, Array.from({ length: a.c1 - a.c0 + 1 }, (_, i) => h("option", { value: String(a.c0 + i) }, `${colName(a.c0 + i)}${top && shown(a.r0, a.c0 + i) ? ` – ${shown(a.r0, a.c0 + i).slice(0, 30)}` : ""}`))), way = h("select", {}, h("option", { value: "up" }, "A to Z, small to large"), h("option", { value: "down" }, "Z to A, large to small")), first = h("input", { type: "checkbox" });
    pick.value = String(by); first.checked = top;
    if (!(await ask({ title: `Sort ${areaName(a)}`, body: [h("label", {}, "By column", pick), h("label", {}, "Order", way), h("label", { cls: "check" }, first, "The first row is a heading")], buttons: [{ label: "Cancel", value: false }, { label: "Sort", value: true, main: true }] }))) return;
    by = +pick.value; down = way.value === "down"; top = first.checked;
  }
  const from = a.r0 + (top ? 1 : 0), list = [];
  for (let r = from; r <= a.r1; r++) list.push({ r, v: value(r, by) });
  const rank = (v) => (v === null || v === "" ? 2 : v instanceof Err ? 1 : 0);
  list.sort((x, y) => rank(x.v) - rank(y.v) || (rank(x.v) ? 0 : (down ? -1 : 1) * compareValues(x.v, y.v)) || x.r - y.r);
  const out = [];
  list.forEach(({ r }, i) => { const to = from + i; if (to !== r) for (let c = a.c0; c <= a.c1; c++) { const cell = cellAt(r, c); out.push([to, c, cell?.f !== undefined ? { ...cell, f: translate(cell.f, to - r, 0), was: undefined } : cell ?? null]); } });
  if (out.length) commit(setCells(state, si, out)); else toast("It is already in that order.");
}
function toggleFilter() {
  const s = sheet();
  if (locked()) return;
  if (s.filter) { const hidden = []; for (let r = s.filter.area.r0 + 1; r <= s.filter.area.r1; r++) if (s.lines[r]?.hidden) hidden.push(r); return commit(setLines(changeSheet(state, si, { filter: null }), si, hidden, { hidden: undefined })); }
  const a = alone() ? block() : cut(sel.area);
  if (a.r0 === a.r1) return toast("Select a list with a heading row first.");
  commit(changeSheet(state, si, { filter: { area: a, cols: {} } }));
}
async function filterColumn(c) {
  const f = sheet().filter, { area } = f, bottom = Math.max(area.r1, Math.min(used.r - 1, area.r1)), all = new Map();
  for (let r = area.r0 + 1; r <= bottom; r++) { const t = shown(r, c); all.set(t, (all.get(t) ?? 0) + 1); }
  const keys = [...all.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), now = f.cols[c], boxes = keys.map((k) => h("input", { type: "checkbox" }));
  keys.forEach((k, i) => { boxes[i].checked = !now || now.includes(k); });
  const list = h("div", { cls: "choices" }, keys.map((k, i) => h("label", { cls: "check" }, boxes[i], h("span", { cls: "grow" }, k || "(empty)"), h("small", {}, all.get(k))))), every = h("input", { type: "checkbox", onchange: () => boxes.forEach((b) => { if (!b.closest("label").hidden) b.checked = every.checked; }) }), find = h("input", { type: "search", placeholder: "Search", "aria-label": "Search values", oninput: () => boxes.forEach((b, i) => { b.closest("label").hidden = !keys[i].toLowerCase().includes(find.value.toLowerCase()); }) });
  every.checked = !now;
  const got = await ask({ title: `Show rows where ${shown(area.r0, c) || colName(c)} is`, body: [find, h("label", { cls: "check" }, every, "All"), list], buttons: [{ label: "Cancel", value: null }, now && { label: "Show all", value: "all" }, { label: "Apply", value: () => (boxes.some((b) => b.checked) ? "go" : (toast("Choose at least one."), undefined)), main: true }].filter(Boolean) });
  if (!got) return;
  const picked = keys.filter((_, i) => boxes[i].checked), next = { ...f.cols };
  if (got === "all" || picked.length === keys.length) delete next[c]; else next[c] = picked;
  let to = changeSheet(state, si, { filter: { area, cols: next } });
  const hide = [], see = [], sets = Object.entries(next).filter(([, v]) => v).map(([k, v]) => [+k, new Set(v)]);
  for (let r = area.r0 + 1; r <= bottom; r++) (sets.every(([k, v]) => v.has(shown(r, k))) ? see : hide).push(r);
  to = setLines(setLines(to, si, hide, { hidden: "1" }), si, see.filter((r) => sheet().lines[r]?.hidden), { hidden: undefined });
  commit(to);
}
function hideLines(axis, on) {
  const a = sel.area;
  if (axis === "r") commit(setLines(state, si, Array.from({ length: Math.min(a.r1, el.size.r) - a.r0 + 1 }, (_, i) => a.r0 + i), { hidden: on ? "1" : undefined }));
  else commit(setColumns(state, si, a.c0, Math.min(a.c1, el.size.c), { hidden: on ? "1" : "0" }));
}
function autoWidth(c0, c1) {
  let to = state;
  for (let c = c0; c <= Math.min(c1, used.c); c++) { let w = 0; sheet().rows.forEach((row, r) => { if (filled(row?.[c]) && !mergeAt(r, c)) w = Math.max(w, textWidth(shown(r, c), fontOf(wb.styles.look(row[c].s)))); }); if (w) to = setColumns(to, si, c, c, { width: String(clamp((w / Z + 10) / 7, 3, 80).toFixed(2)), customWidth: "1" }); }
  commit(to);
}
function sumHere() {
  if (locked()) return;
  const a = sel.area;
  if (!alone()) { const area = cut(a), out = []; for (let c = area.c0; c <= area.c1; c++) out.push([area.r1 + 1, c, `=SUM(${areaName({ ...area, c0: c, c1: c })})`]); return commit(put(out)); }
  const isNum = (r, c) => typeof value(r, c) === "number";
  let r = sel.r - 1, c = sel.c - 1, ref = "";
  if (r >= 0 && isNum(r, sel.c)) { while (r > 0 && isNum(r - 1, sel.c)) r--; ref = areaName({ r0: r, r1: sel.r - 1, c0: sel.c, c1: sel.c }); } else if (c >= 0 && isNum(sel.r, c)) { while (c > 0 && isNum(sel.r, c - 1)) c--; ref = areaName({ r0: sel.r, r1: sel.r, c0: c, c1: sel.c - 1 }); }
  if (ref) commit(put([[sel.r, sel.c, `=SUM(${ref})`]])); else begin("=SUM(");
}

// ---------- copy, paste, fill ----------
const areaText = (a) => { const out = []; for (let r = a.r0; r <= a.r1; r++) { if (!rows.of(r)) continue; const line = []; for (let c = a.c0; c <= a.c1; c++) { const t = shown(r, c); line.push(/[\t\n"]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t); } out.push(line.join("\t")); } return out.join("\n"); };
function copy(cutting) {
  const area = cut(sel.area), text = areaText(area);
  clip = { area, si: sheet().id, name: sheet().name, state, cut: cutting && !locked(), text, rows: Array.from({ length: area.r1 - area.r0 + 1 }, (_, i) => area.r0 + i).filter((r) => cutting || rows.of(r)) };
  overlay();
  return text;
}
const areaHtml = (a) => { const t = h("table"); for (let r = a.r0; r <= a.r1; r++) if (rows.of(r)) t.append(h("tr", {}, Array.from({ length: a.c1 - a.c0 + 1 }, (_, i) => h("td", {}, lookAt(r, a.c0 + i).bold ? h("b", {}, shown(r, a.c0 + i)) : shown(r, a.c0 + i))))); return t.outerHTML; };
function paste(text, what = "all") {
  if (locked()) return;
  text = text?.replace(/\r\n?/g, "\n");
  const a = sel.area;
  if (clip && (text === undefined || text === null || text.replace(/\n$/, "") === clip.text.replace(/\n$/, ""))) {
    const from = clip.state.sheets.find((s) => s.id === clip.si), src = clip.area, H = clip.rows.length, W = src.c1 - src.c0 + 1, out = [];
    const calc = what === "values" ? wb.calc(clip.state) : null, fi = clip.state.sheets.indexOf(from);
    const vals = calc && clip.rows.map((r) => Array.from({ length: W }, (_, k) => calc.value(fi, r, src.c0 + k)));
    const times = (n, size) => (clip.cut || n % size || n > 5000 ? 1 : n / size);
    const down = times(a.r1 - a.r0 + 1, H), over = times(a.c1 - a.c0 + 1, W);
    let to = state;
    if (clip.cut) { const same = state.sheets.findIndex((s) => s.id === clip.si); if (same >= 0) to = setCells(to, same, [...each(src)].map(([r, c]) => [r, c, null])); }
    for (let i = 0; i < down * H; i++) for (let k = 0; k < over * W; k++) {
      const r = clip.rows[i % H], c = src.c0 + (k % W), cell = from.rows[r]?.[c], R = a.r0 + i, C = a.c0 + k, old = cellAt(R, C);
      if (what === "values") { const v = vals[i % H][k % W]; out.push([R, C, v === null ? (old?.s ? { v: null, s: old.s } : null) : { v, ...(old?.s ? { s: old.s } : {}) }]); }
      else if (what === "look") out.push([R, C, { ...(old ?? { v: null }), s: cell?.s ?? 0 }]);
      else out.push([R, C, !cell ? null : cell.f !== undefined ? { ...(cell.s ? { s: cell.s } : {}), f: clip.cut ? cell.f : translate(cell.f, R - r, C - c) } : { ...cell, arr: undefined }]);
    }
    to = setCells(to, si, out);
    const wasCut = clip.cut;
    const moved = src.r1 - src.r0 + 1;
    if (what === "all" && down === 1 && over === 1 && H === moved) { const ms = from.merges.filter((m) => m.r0 >= src.r0 && m.r1 <= src.r1 && m.c0 >= src.c0 && m.c1 <= src.c1).map((m) => ({ r0: m.r0 + a.r0 - src.r0, r1: m.r1 + a.r0 - src.r0, c0: m.c0 + a.c0 - src.c0, c1: m.c1 + a.c0 - src.c0 })); if (ms.length) { const s = to.sheets[si]; to = changeSheet(to, si, { merges: [...s.merges.filter((m) => !(wasCut && from.id === s.id && m.r0 >= src.r0 && m.r1 <= src.r1 && m.c0 >= src.c0 && m.c1 <= src.c1) && !ms.some((n) => n.r0 <= m.r1 && n.r1 >= m.r0 && n.c0 <= m.c1 && n.c1 >= m.c0)), ...ms] }); } }
    commit(to);
    select({ r: a.r0, c: a.c0 }, { r0: a.r0, c0: a.c0, r1: a.r0 + down * H - 1, c1: a.c0 + over * W - 1 });
    return;
  }
  if (!text) return toast("There is nothing to paste.");
  const lines = parseCsv(text.replace(/\n$/, ""), "\t").map((r) => r.map(([t]) => t));
  if (lines.length === 1 && lines[0].length === 1 && !alone()) commit(put([...each(cut(a))].map(([r, c]) => [r, c, lines[0][0]])));
  else { commit(put(lines.flatMap((line, i) => line.map((t, k) => [a.r0 + i, a.c0 + k, t])).filter(([r, c]) => r < MAX_ROWS && c < MAX_COLS))); select({ r: a.r0, c: a.c0 }, { r0: a.r0, c0: a.c0, r1: Math.min(MAX_ROWS - 1, a.r0 + lines.length - 1), c1: Math.min(MAX_COLS - 1, a.c0 + Math.max(...lines.map((l) => l.length)) - 1) }); }
}
function fill(from, to) {
  if (locked()) return;
  const down = to.r1 !== from.r1 || to.r0 !== from.r0, out = [], n = down ? from.r1 - from.r0 + 1 : from.c1 - from.c0 + 1;
  for (let k = down ? from.c0 : from.r0; k <= (down ? from.c1 : from.r1); k++) {
    const src = Array.from({ length: n }, (_, i) => (down ? cellAt(from.r0 + i, k) : cellAt(k, from.c0 + i)));
    const nums = src.map((c) => (c && c.f === undefined && typeof c.v === "number" ? c.v : null)), all = nums.every((x) => x !== null), day = all && isDate(wb.styles.look(src[0].s).code);
    const step = all && n > 1 ? (nums[n - 1] - nums[0]) / (n - 1) : day ? 1 : null, even = step !== null && nums.every((x, i) => Math.abs(x - (nums[0] + step * i)) < 1e-9);
    const go = (i) => { // i: distance from the first source cell, may be negative
      const j = ((i % n) + n) % n, cell = src[j];
      if (!cell) return null;
      const at = i - j;
      if (cell.f !== undefined) return { ...(cell.s ? { s: cell.s } : {}), f: translate(cell.f, down ? at : 0, down ? 0 : at) };
      if (even) return { ...(src[j].s ? { s: src[j].s } : {}), v: +(nums[0] + step * i).toPrecision(14) };
      const m = typeof cell.v === "string" && /^(.*?)(\d+)$/.exec(cell.v);
      if (m && m[2].length < 10) return { ...(cell.s ? { s: cell.s } : {}), v: m[1] + String(Math.max(0, +m[2] + (n === 1 ? i : at))).padStart(m[2].length, "0") };
      return { ...cell, arr: undefined };
    };
    const lo = down ? to.r0 : to.c0, hi = down ? to.r1 : to.c1, first = down ? from.r0 : from.c0;
    for (let p = lo; p <= hi; p++) if (p < first || p >= first + n) out.push(down ? [p, k, go(p - first)] : [k, p, go(p - first)]);
  }
  commit(setCells(state, si, out));
  select({ r: sel.r, c: sel.c }, to);
}
function fillOver(dr, dc) { const a = cut(sel.area); if (dr ? a.r0 === a.r1 : a.c0 === a.c1) return; const src = dr ? { ...a, r1: a.r0 } : { ...a, c1: a.c0 }, out = []; for (const [r, c] of each(a)) { if (dr ? r === a.r0 : c === a.c0) continue; const s = cellAt(dr ? src.r0 : r, dr ? c : src.c0); out.push([r, c, !s ? null : s.f !== undefined ? { ...(s.s ? { s: s.s } : {}), f: translate(s.f, dr ? r - a.r0 : 0, dr ? 0 : c - a.c0) } : { ...s, arr: undefined }]); } if (!locked()) commit(setCells(state, si, out)); }

// ---------- selecting ----------
function select(at, area) {
  const m = mergeAt(at.r, at.c);
  if (m) at = { r: m.r0, c: m.c0 };
  let a = area ?? { r0: at.r, r1: m ? m.r1 : at.r, c0: at.c, c1: m ? m.c1 : at.c };
  if (sheet().merges.length < 500) for (let again = true; again;) { again = false; for (const x of sheet().merges) if (x.r0 <= a.r1 && x.r1 >= a.r0 && x.c0 <= a.c1 && x.c1 >= a.c0 && (x.r0 < a.r0 || x.r1 > a.r1 || x.c0 < a.c0 || x.c1 > a.c1)) { a = { r0: Math.min(a.r0, x.r0), r1: Math.max(a.r1, x.r1), c0: Math.min(a.c0, x.c0), c1: Math.max(a.c1, x.c1) }; again = true; } }
  sel = { r: at.r, c: at.c, area: a, end: sel?.end };
  if (at.r >= el.size.r - 2 || at.c >= el.size.c - 1) { extent(); draw(); } else overlay();
  status();
}
function reveal(at = sel) {
  const g = el.grid, f = sheet().freeze, x = cols.at(at.c), y = rows.at(at.r), fw = cols.at(f.c), fh = rows.at(f.r);
  if (at.c >= f.c) { if (x - fw < g.scrollLeft) g.scrollLeft = x - fw; else if (x + cols.of(at.c) + HW > g.scrollLeft + g.clientWidth) g.scrollLeft = x + cols.of(at.c) + HW - g.clientWidth + 2; }
  if (at.r >= f.r) { if (y - fh < g.scrollTop) g.scrollTop = y - fh; else if (y + rows.of(at.r) + HH > g.scrollTop + g.clientHeight) g.scrollTop = y + rows.of(at.r) + HH - g.clientHeight + 2; }
}
const step = (at, dr, dc) => { let { r, c } = at; const m = mergeAt(r, c); if (m) { if (dr > 0) r = m.r1; if (dc > 0) c = m.c1; } do r += dr; while (dr && r > 0 && r < MAX_ROWS - 1 && !rows.of(r)); do c += dc; while (dc && c > 0 && c < MAX_COLS - 1 && !cols.of(c)); return { r: clamp(r, 0, MAX_ROWS - 1), c: clamp(c, 0, MAX_COLS - 1) }; };
function jump(at, dr, dc) { // to the edge of the data, as Ctrl+arrow does
  let { r, c } = at;
  const inside = (x, y) => x >= 0 && y >= 0 && x < used.r && y < used.c;
  const on = filled(cellAt(r, c)) && inside(r + dr, c + dc) && filled(cellAt(r + dr, c + dc));
  for (;;) { const R = r + dr, C = c + dc; if (!inside(R, C)) { if (!on && !filled(cellAt(r, c))) return { r: dr < 0 ? 0 : dr ? Math.max(0, used.r - 1, at.r) : r, c: dc < 0 ? 0 : dc ? Math.max(0, used.c - 1, at.c) : c }; return { r, c }; } if (on && !filled(cellAt(R, C))) return { r, c }; r = R; c = C; if (!on && filled(cellAt(r, c))) return { r, c }; }
}
function move(dr, dc, { extend = false, far = false } = {}) {
  if (extend) {
    const a = sel.area, end = sel.end ?? { r: a.r0 === sel.r ? a.r1 : a.r0, c: a.c0 === sel.c ? a.c1 : a.c0 }, to = far ? jump(end, dr, dc) : step(end, dr, dc);
    select(sel, { r0: Math.min(sel.r, to.r), r1: Math.max(sel.r, to.r), c0: Math.min(sel.c, to.c), c1: Math.max(sel.c, to.c) }); sel.end = to; reveal(to);
  } else { sel.end = null; select(far ? jump(sel, dr, dc) : step(sel, dr, dc)); sel.end = null; reveal(); }
}
/** Enter and Tab walk through a selection; without one they move on. */
function walk(dr, dc) {
  if (alone() || mergeAt(sel.r, sel.c)) return move(dr, dc);
  const a = sel.area; let { r, c } = sel; r += dr; c += dc;
  if (r > a.r1) { r = a.r0; c++; } if (r < a.r0) { r = a.r1; c--; } if (c > a.c1) { c = a.c0; if (dc) r++; } if (c < a.c0) { c = a.c1; if (dc) r--; } if (r > a.r1) r = a.r0; if (r < a.r0) r = a.r1;
  select({ r, c }, a); reveal();
}

// ---------- typing ----------
function begin(text, { caret = false } = {}) { // text: what replaces the cell, or undefined to edit it
  if (edit || locked()) return;
  const cell = cellAt(sel.r, sel.c);
  if (cell?.kept) return toast("This cell belongs to a block of cells made in another app. It is kept as it is.");
  const start = text ?? editable(cell, wb.styles.look(cell?.s).code);
  edit = { r: sel.r, c: sel.c, si, text: start, arrows: text !== undefined && !caret, ref: null };
  const box = phone() ? el.fx : (el.cell = h("textarea", { id: "cell", spellcheck: "false", autocapitalize: "off", "aria-label": `Cell ${cellName(sel.r, sel.c)}` }));
  if (!phone()) { el.inner.append(box); const l = lookAt(sel.r, sel.c); box.style.font = fontOf(l); wire(box); }
  edit.box = box; box.value = start; el.fx.value = start;
  placeEditor(); box.focus(); box.setSelectionRange(start.length, start.length);
  overlay(); hint();
}
function placeEditor() {
  const b = el.cell;
  if (!b || !edit || edit.si !== si) { if (b) b.hidden = true; return; }
  b.hidden = false;
  const m = mergeAt(edit.r, edit.c), x = HW + cols.at(edit.c), y = HH + rows.at(edit.r), w = m ? cols.at(m.c1 + 1) - cols.at(m.c0) : cols.of(edit.c), l = lookAt(edit.r, edit.c), lines = edit.text.split("\n");
  b.style.zIndex = edit.r < sheet().freeze.r || edit.c < sheet().freeze.c ? 6 : 2;
  const f = sheet().freeze; // over frozen cells the box has to follow the scrolling
  b.style.left = `${x - 1 + (edit.c < f.c ? el.grid.scrollLeft : 0)}px`; b.style.top = `${y - 1 + (edit.r < f.r ? el.grid.scrollTop : 0)}px`;
  b.style.width = `${Math.max(w + 1, Math.min(600, Math.max(...lines.map((t) => textWidth(t, fontOf(l)))) + 22))}px`; b.style.height = `${Math.max((m ? rows.at(m.r1 + 1) - rows.at(m.r0) : rows.of(edit.r)) + 1, lines.length * ((l.size * 4 * Z) / 3) * 1.25 + 6)}px`;
}
function typing(box) {
  if (!edit) { const t = box.value, at = box.selectionStart; begin(undefined, { caret: true }); if (!edit) { box.value = editable(cellAt(sel.r, sel.c), lookAt(sel.r, sel.c).code); return; } edit.text = t; if (edit.box !== box) { edit.box.value = t; } edit.box = box; box.value = t; box.focus(); box.setSelectionRange(at, at); }
  edit.text = box.value; edit.ref = null;
  if (box === el.cell) el.fx.value = box.value; else if (el.cell) el.cell.value = box.value;
  el.fx.style.height = "36px"; el.fx.style.height = `${Math.min(120, Math.max(36, el.fx.scrollHeight + 2))}px`;
  placeEditor(); overlay(); hint();
}
const endEdit = () => { el.cell?.remove(); el.cell = null; edit = null; el.hints.hidden = true; el.fx.style.height = "36px"; };
function cancelEdit() { if (!edit) return; if (edit.si !== si) goSheet(edit.si, true); endEdit(); el.grid.focus({ preventScroll: true }); overlay(); status(); }
function accept(all = false) {
  if (!edit) return true;
  let { text } = edit;
  const { r, c } = edit, cell = state.sheets[edit.si].rows[r]?.[c], was = editable(cell, wb.styles.look(cell?.s).code);
  if (text.startsWith("=") && text.length > 1) {
    const open = (text.replace(/"[^"]*"/g, "").match(/\(/g) ?? []).length - (text.replace(/"[^"]*"/g, "").match(/\)/g) ?? []).length;
    if (open > 0 && open < 10) text += ")".repeat(open);
    const p = problem(text.slice(1));
    if (p) { toast(p); edit.box.focus(); return false; }
  }
  if (edit.si !== si) goSheet(edit.si, true);
  endEdit();
  if (all) { const a = cut(sel.area); commit(put([...each(a)].map(([x, y]) => [x, y, text.startsWith("=") ? `=${translate(text.slice(1), x - r, y - c)}` : text]))); }
  else if (text !== was) commit(put([[r, c, text]])); else { overlay(); status(); }
  el.grid.focus({ preventScroll: true });
  return true;
}
/** While a formula is typed, a click or arrow puts a reference in it. */
function picking() { if (!edit?.text.startsWith("=")) return false; const at = edit.box.selectionStart, before = edit.text.slice(0, at); return !!edit.ref || /[=(,;+\-*/^&<>:]\s*$/.test(before); }
function pickRef(a, extend) {
  const b = edit.box, from = edit.ref ? edit.ref.at : b.selectionStart, end = edit.ref ? edit.ref.at + edit.ref.length : b.selectionEnd;
  if (extend && edit.ref) a = { r0: Math.min(edit.ref.r, a.r1), r1: Math.max(edit.ref.r, a.r1), c0: Math.min(edit.ref.c, a.c1), c1: Math.max(edit.ref.c, a.c1) };
  const name = (edit.si !== si ? `${quoteSheet(sheet().name)}!` : "") + areaName(a), ref = { at: from, length: name.length, r: extend && edit.ref ? edit.ref.r : a.r0, c: extend && edit.ref ? edit.ref.c : a.c0, a };
  b.value = edit.text.slice(0, from) + name + edit.text.slice(end);
  typing(b); edit.ref = ref; b.focus(); b.setSelectionRange(from + name.length, from + name.length);
}
const HELP = { IF: "IF(test, then, else)", SUM: "SUM(numbers)", AVERAGE: "AVERAGE(numbers)", VLOOKUP: "VLOOKUP(what, table, column, FALSE)", XLOOKUP: "XLOOKUP(what, look in, give back)", SUMIF: "SUMIF(range, rule, sum range)", SUMIFS: "SUMIFS(sum range, range, rule, …)", COUNTIF: "COUNTIF(range, rule)", COUNTIFS: "COUNTIFS(range, rule, …)", ROUND: "ROUND(number, digits)", INDEX: "INDEX(range, row, column)", MATCH: "MATCH(what, range, 0)", TEXT: "TEXT(value, format)", DATE: "DATE(year, month, day)", PMT: "PMT(rate, payments, loan)", IFERROR: "IFERROR(value, if error)", TEXTJOIN: "TEXTJOIN(between, skip empty, texts)", EDATE: "EDATE(date, months)", DATEDIF: 'DATEDIF(start, end, "D")' };
function hint() {
  const box = edit?.box, m = edit?.text.startsWith("=") && !edit.ref && /(?:^=|[(,;+\-*/^&<>=\s])([A-Za-z][A-Za-z.0-9]*)$/.exec(edit.text.slice(0, box.selectionStart));
  const list = m ? FUNCTIONS.filter((n) => n.startsWith(m[1].toUpperCase())).sort((a, b) => !!HELP[b] - !!HELP[a] || a.length - b.length).slice(0, 8) : [];
  el.hints.hidden = !list.length;
  if (!list.length) return;
  const use = (n) => { const at = box.selectionStart, start = at - m[1].length; box.value = `${edit.text.slice(0, start)}${n}(${edit.text.slice(at)}`; box.focus(); box.setSelectionRange(start + n.length + 1, start + n.length + 1); typing(box); };
  el.hints.pick = 0; el.hints.use = use; el.hints.list = list;
  el.hints.replaceChildren(...list.map((n, i) => h("button", { type: "button", cls: i ? "" : "on", onpointerdown: (e) => { e.preventDefault(); }, onclick: () => use(n) }, HELP[n] ?? n)));
  const r = box.getBoundingClientRect();
  el.hints.style.left = `${clamp(r.left, 8, innerWidth - 220)}px`;
  if (r.bottom + 230 < innerHeight || r.top < 230) { el.hints.style.top = `${r.bottom + 2}px`; el.hints.style.bottom = "auto"; } else { el.hints.style.top = "auto"; el.hints.style.bottom = `${innerHeight - r.top + 2}px`; }
}
function wire(box) {
  box.addEventListener("input", () => typing(box));
  box.addEventListener("focus", () => { if (box === el.fx && edit && edit.box !== box) edit.box = box; });
  box.addEventListener("click", () => { if (edit) { edit.ref = null; edit.arrows = false; hint(); } });
  box.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    const arrows = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (!el.hints.hidden && edit) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { const n = el.hints.list.length; el.hints.pick = (el.hints.pick + (e.key === "ArrowDown" ? 1 : n - 1)) % n; [...el.hints.children].forEach((b, i) => b.classList.toggle("on", i === el.hints.pick)); e.preventDefault(); return; }
      if (e.key === "Tab") { e.preventDefault(); el.hints.use(el.hints.list[el.hints.pick]); return; }
      if (e.key === "Escape") { el.hints.hidden = true; e.preventDefault(); return; }
    }
    if (e.key === "Enter" && !e.altKey) { e.preventDefault(); if (edit) { const all = e.ctrlKey || e.metaKey; if (accept(all) && !all) walk(e.shiftKey ? -1 : 1, 0); } else el.grid.focus(); }
    else if (e.key === "Enter") { e.preventDefault(); const at = box.selectionStart; box.setRangeText("\n", at, box.selectionEnd, "end"); typing(box); }
    else if (e.key === "Tab") { e.preventDefault(); if (accept()) walk(0, e.shiftKey ? -1 : 1); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (edit) cancelEdit(); else { status(); el.grid.focus(); } }
    else if (e.key === "F2" && edit) { e.preventDefault(); edit.arrows = !edit.arrows; }
    else if (e.key === "F4" && edit) { e.preventDefault(); fixRef(box); }
    else if (arrows && edit && edit.arrows && !e.altKey) {
      if (picking()) { e.preventDefault(); const base = edit.ref ? (e.shiftKey ? { r: edit.ref.a.r1 === edit.ref.r ? edit.ref.a.r0 : edit.ref.a.r1, c: edit.ref.a.c1 === edit.ref.c ? edit.ref.a.c0 : edit.ref.a.c1 } : { r: edit.ref.a.r0, c: edit.ref.a.c0 }) : { r: edit.r, c: edit.c }, to = step(base, ...arrows); pickRef({ r0: to.r, r1: to.r, c0: to.c, c1: to.c }, e.shiftKey); reveal(to); }
      else if (box === el.cell) { e.preventDefault(); if (accept()) move(...arrows); }
    }
    e.stopPropagation();
  });
}
function fixRef(box) { // A1 → $A$1 → A$1 → $A1
  if (!edit.text.startsWith("=")) return;
  const at = box.selectionStart - 1, hit = refsIn(edit.text.slice(1)).find((q) => q.at <= at && at <= q.at + q.length);
  if (!hit) return;
  const from = hit.at + 1, old = edit.text.slice(from, from + hit.length), next = old.replace(/(\$?)([A-Za-z]{1,3})(\$?)(\d+)/g, (_, a, c, b, r) => (a && b ? `${c}$${r}` : b ? `$${c}${r}` : a ? c + r : `$${c}$${r}`));
  box.setRangeText(next, from, from + hit.length, "end"); typing(box);
}

// ---------- mouse and touch ----------
function where(e) {
  const b = el.grid.getBoundingClientRect(), g = el.grid, f = sheet().freeze, px = e.clientX - b.left, py = e.clientY - b.top;
  const x = px - HW < cols.at(f.c) ? px - HW : px - HW + g.scrollLeft, y = py - HH < rows.at(f.r) ? py - HH : py - HH + g.scrollTop;
  return { r: clamp(rows.find(Math.max(0, y)), 0, el.size.r - 1), c: clamp(cols.find(Math.max(0, x)), 0, el.size.c - 1), x, y, col: py < HH && px >= HW, row: px < HW && py >= HH, all: px < HW && py < HH };
}
const between = (a, b, axis) => ({ r0: axis === "c" ? 0 : Math.min(a.r, b.r), r1: axis === "c" ? MAX_ROWS - 1 : Math.max(a.r, b.r), c0: axis === "r" ? 0 : Math.min(a.c, b.c), c1: axis === "r" ? MAX_COLS - 1 : Math.max(a.c, b.c) });
function edgeAt(p) { if (p.col) { for (const c of [p.c, p.c - 1]) if (c >= 0 && Math.abs(cols.at(c + 1) - p.x) < 5) return { axis: "c", i: c }; } else if (p.row) for (const r of [p.r, p.r - 1]) if (r >= 0 && Math.abs(rows.at(r + 1) - p.y) < 4) return { axis: "r", i: r }; return null; }
function down(e) {
  if (e.button > 0 && !(e.button === 2 && !edit)) return;
  const touch = e.pointerType === "touch", grip = e.target.dataset?.grip, p = where(e);
  if (e.target.closest?.("#cell") || e.target.closest?.("[data-filter]")) return;
  if (e.target === el.grid && (e.offsetX > el.grid.clientWidth || e.offsetY > el.grid.clientHeight)) return; // the scroll bars
  if (touch && !grip) return; // a tap arrives as a click; a drag scrolls
  e.preventDefault();
  if (edit && picking() && !p.all) { const axis = p.col ? "c" : p.row ? "r" : ""; if (axis) return; pickRef({ r0: p.r, r1: p.r, c0: p.c, c1: p.c }, e.shiftKey); drag = { kind: "ref" }; }
  else {
    if (edit && !accept()) return;
    el.grid.focus({ preventScroll: true });
    const edge = !touch && edgeAt(p), a = sel.area;
    if (edge) drag = { kind: "size", ...edge, from: edge.axis === "c" ? e.clientX : e.clientY, was: edge.axis === "c" ? cols.of(edge.i) : rows.of(edge.i) };
    else if (grip) drag = { kind: "area", from: grip === "a" ? { r: a.r1, c: a.c1 } : { r: a.r0, c: a.c0 } };
    else if ("knob" in (e.target.dataset ?? {})) drag = { kind: "fill", from: cut(a) };
    else {
      const inside = p.r >= a.r0 && p.r <= a.r1 && p.c >= a.c0 && p.c <= a.c1;
      if (e.button === 2) { if (!inside || p.col || p.row) tap(p, false); return; }
      const axis = p.col ? "c" : p.row ? "r" : "";
      if (p.all) { select({ r: 0, c: 0 }, { r0: 0, c0: 0, r1: MAX_ROWS - 1, c1: MAX_COLS - 1 }); return; }
      const from = e.shiftKey ? { r: sel.r, c: sel.c } : { r: axis === "c" ? 0 : p.r, c: axis === "r" ? 0 : p.c };
      if (axis || e.shiftKey) select(from, between(e.shiftKey ? sel : p, p, axis)); else select(p);
      sel.end = e.shiftKey ? { r: p.r, c: p.c } : null;
      drag = { kind: "area", from: axis ? { r: p.r, c: p.c } : from, axis };
    }
  }
  el.grid.setPointerCapture(e.pointerId);
}
function dragging(e) {
  if (!drag) { if (e.pointerType === "mouse") { const p = where(e), x = edgeAt(p); el.grid.style.cursor = x ? (x.axis === "c" ? "col-resize" : "row-resize") : p.col ? "default" : p.row ? "default" : "cell"; } return; }
  if (drag.kind === "size") { const now = Math.max(8, drag.was + (drag.axis === "c" ? e.clientX : e.clientY) - drag.from); drag.now = now; (drag.axis === "c" ? cols : rows).special.set(drag.i, now); const ax = drag.axis === "c" ? cols : rows, fresh = new Axis(ax.size, ax.special, ax.max); if (drag.axis === "c") cols = fresh; else rows = fresh; draw(); return; }
  const p = where(e), b = el.grid.getBoundingClientRect(), g = el.grid;
  if (e.clientY > b.bottom - 24) g.scrollTop += 24; else if (e.clientY < b.top + HH && drag.axis !== "c") g.scrollTop -= 24;
  if (e.clientX > b.right - 24) g.scrollLeft += 32; else if (e.clientX < b.left + HW && drag.axis !== "r") g.scrollLeft -= 32;
  if (drag.kind === "ref") pickRef({ r0: p.r, r1: p.r, c0: p.c, c1: p.c }, true);
  else if (drag.kind === "area") { select(drag.axis ? { r: drag.axis === "c" ? 0 : drag.from.r, c: drag.axis === "r" ? 0 : drag.from.c } : drag.from, between(drag.from, p, drag.axis)); sel.end = p; }
  else if (drag.kind === "fill") { const f = drag.from, dr = p.r > f.r1 ? p.r - f.r1 : p.r < f.r0 ? p.r - f.r0 : 0, dc = p.c > f.c1 ? p.c - f.c1 : p.c < f.c0 ? p.c - f.c0 : 0; drag.fill = !dr && !dc ? null : Math.abs(dr) >= Math.abs(dc) ? { ...f, r0: Math.min(f.r0, p.r), r1: Math.max(f.r1, p.r) } : { ...f, c0: Math.min(f.c0, p.c), c1: Math.max(f.c1, p.c) }; overlay(); }
}
function up() {
  const d = drag; drag = null;
  if (d?.kind === "size" && d.now) {
    const a = sel.area, many = d.axis === "c" ? a.r1 === MAX_ROWS - 1 && d.i >= a.c0 && d.i <= a.c1 && a.c1 < 500 : a.c1 === MAX_COLS - 1 && d.i >= a.r0 && d.i <= a.r1 && a.r1 - a.r0 < 5000, lo = many ? a[`${d.axis}0`] : d.i, hi = many ? a[`${d.axis}1`] : d.i;
    commit(d.axis === "c" ? setColumns(state, si, lo, hi, { width: (d.now / 7 / Z).toFixed(2), customWidth: "1", hidden: "0" }) : setLines(state, si, Array.from({ length: hi - lo + 1 }, (_, i) => lo + i), { ht: ((d.now * 3) / 4 / Z).toFixed(2), customHeight: "1", hidden: undefined }));
  }
  if (d?.kind === "fill" && d.fill) fill(d.from, d.fill); else if (d?.fill) overlay();
}
let lastTap = { t: 0 };
function tap(p, again) {
  if (p.all) return select({ r: 0, c: 0 }, { r0: 0, c0: 0, r1: MAX_ROWS - 1, c1: MAX_COLS - 1 });
  if (p.col || p.row) return select({ r: p.col ? 0 : p.r, c: p.row ? 0 : p.c }, between(p, p, p.col ? "c" : "r"));
  if (again) return begin();
  select(p); sel.end = null;
}
function clicked(e) {
  const f = e.target.closest?.("[data-filter]");
  if (f) { if (!edit || accept()) filterColumn(+f.dataset.filter); return; }
  if (e.pointerType !== "touch" || e.target.dataset?.grip) return;
  const p = where(e);
  if (edit && picking() && !p.col && !p.row && !p.all) return pickRef({ r0: p.r, r1: p.r, c0: p.c, c1: p.c }, false);
  if (edit && !accept()) return;
  const again = !p.col && !p.row && p.r === lastTap.r && p.c === lastTap.c && Date.now() - lastTap.t < 450;
  tap(p, again); lastTap = { ...p, t: Date.now() };
}
function rightMenu(e) {
  e.preventDefault();
  if (edit) return;
  const p = where(e), a = sel.area;
  if (!(p.r >= a.r0 && p.r <= a.r1 && p.c >= a.c0 && p.c <= a.c1)) tap(p, false);
  cellMenu({ x: e.clientX, y: e.clientY });
}
const toClip = (cutting) => call("clip", copy(cutting)).catch(ui.say);
const fromClip = async (what) => { try { paste(await call("paste"), what); } catch (e) { ui.say(e); } };
function cellMenu(at) {
  const a = sel.area, whole = { c: a.r0 === 0 && a.r1 === MAX_ROWS - 1, r: a.c0 === 0 && a.c1 === MAX_COLS - 1 }, nr = a.r1 - a.r0 + 1, nc = a.c1 - a.c0 + 1, s = sheet();
  const R = nr > 1 ? `${nr} rows` : "row", C = nc > 1 ? `${nc} columns` : "column";
  menu(at, [
    ["Cut", () => toClip(true), { key: "Ctrl+X" }], ["Copy", () => toClip(false), { key: "Ctrl+C" }], ["Paste", () => fromClip(), { key: "Ctrl+V" }], clip && ["Paste values only", () => fromClip("values")], clip && ["Paste look only", () => fromClip("look")], "-",
    !whole.c && [`Insert ${R} above`, () => lines("r", 1, a.r0)], !whole.c && [`Insert ${R} below`, () => lines("r", 1, a.r1 + 1)], !whole.r && [`Insert ${C} left`, () => lines("c", 1, a.c0)], !whole.r && [`Insert ${C} right`, () => lines("c", 1, a.c1 + 1)],
    !whole.c && [`Delete ${R}`, () => lines("r", -1, a.r0)], !whole.r && [`Delete ${C}`, () => lines("c", -1, a.c0)], "-",
    whole.c && [`Hide ${C}`, () => hideLines("c", true)], whole.c && [`Show hidden columns here`, () => hideLines("c", false)], whole.c && ["Fit width to text", () => autoWidth(a.c0, a.c1)], whole.r && [`Hide ${R}`, () => hideLines("r", true)], whole.r && ["Show hidden rows here", () => hideLines("r", false)],
    ["Empty the cells", clearCells, { key: "Del" }], ["Clear the look", () => { if (!locked()) commit(setCells(state, si, [...each(cut(a))].filter(([r, c]) => cellAt(r, c)).map(([r, c]) => [r, c, { ...cellAt(r, c), s: undefined }]))); }], "-",
    ["Sort…", () => sort()], [s.filter ? "Remove filter" : "Filter", toggleFilter], [s.freeze.r || s.freeze.c ? "Unfreeze" : "Freeze above and left of this cell", freeze],
  ].filter(Boolean), "Cells");
}
function freeze() { const f = sheet().freeze; if (!f.r && !f.c && !sel.r && !sel.c) return toast("Select the first cell that should scroll, such as B2."); if (sel.r > 50 || sel.c > 20) if (!f.r && !f.c) return toast("Choose a cell nearer to the top left."); commit(changeSheet(state, si, { freeze: f.r || f.c ? { r: 0, c: 0 } : { r: sel.r, c: sel.c } })); }

// ---------- keys ----------
function keys(e) {
  if (edit || e.isComposing || e.target !== el.grid) return;
  const mod = e.ctrlKey || e.metaKey, k = e.key, page = Math.max(1, Math.floor((el.grid.clientHeight - HH) / rows.size) - 1);
  const arrow = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[k];
  const done = () => e.preventDefault();
  if (arrow) { done(); return move(...arrow, { extend: e.shiftKey, far: mod }); }
  if (k === "Enter") { done(); return walk(e.shiftKey ? -1 : 1, 0); }
  if (k === "Tab") { done(); return walk(0, e.shiftKey ? -1 : 1); }
  if (k === "F2") { done(); return begin(undefined, { caret: true }); }
  if (k === "Delete" || k === "Backspace") { done(); return clearCells(); }
  if (k === "Escape") { if (clip) { clip = null; overlay(); } return; }
  if (k === "Home") { done(); select({ r: mod ? 0 : sel.r, c: 0 }); return reveal(); }
  if (k === "End") { done(); select({ r: mod ? Math.max(0, used.r - 1) : sel.r, c: Math.max(0, used.c - 1) }); return reveal(); }
  if (k === "PageDown" || k === "PageUp") { done(); const by = k === "PageDown" ? 1 : -1; if (mod) return cycle(by); select({ r: clamp(sel.r + by * page, 0, Math.max(used.r + 40, sel.r)), c: sel.c }); return reveal(); }
  if (mod && !e.altKey) {
    const run = { a: () => { const b = block(); const small = alone() && (b.r0 !== b.r1 || b.c0 !== b.c1); select(sel, small ? b : { r0: 0, c0: 0, r1: MAX_ROWS - 1, c1: MAX_COLS - 1 }); }, b: () => toggle("bold"), i: () => toggle("italic"), u: () => toggle("underline"), z: () => (e.shiftKey ? travel(next, past) : travel(past, next)), y: () => travel(next, past), f: openFind, d: () => fillOver(1, 0), r: () => fillOver(0, 1), " ": () => select(sel, between(sel, sel, "c")), ";": () => begin(format(Date.now() / 864e5 + 25569, "yyyy-mm-dd").text) }[k.toLowerCase()];
    if (run) { done(); run(); }
    return;
  }
  if (e.shiftKey && k === " ") { done(); return select(sel, between(sel, sel, "r")); }
  if (e.altKey && k === "=") { done(); return sumHere(); }
  if (k.length === 1 && !e.altKey) begin("", {}); // the letter itself lands in the box that just got the focus
}
function toggle(name) { const on = lookAt(sel.r, sel.c)[name]; setStyle({ [name]: !on }); }
const FORMATS = [["General", "Automatic"], ["#,##0.00", "Number"], ["0%", "Percent"], ['"$"#,##0.00', "Dollar"], ['"€"#,##0.00', "Euro"], ['"£"#,##0.00', "Pound"], ["yyyy-mm-dd", "Date"], ["d mmmm yyyy", "Long date"], ["h:mm", "Time"], ["[h]:mm:ss", "Duration"], ["0.00E+00", "Scientific"], ["@", "Text"]];
function borders(kind) {
  const line = { style: "thin" };
  setStyle((l, r, c, a) => ({ edges: kind === "none" ? {} : kind === "all" ? { left: line, right: line, top: line, bottom: line } : { ...l.edges, ...(kind === "outer" || kind === "top" ? (r === a.r0 ? { top: line } : {}) : {}), ...(kind === "outer" || kind === "bottom" ? (r === a.r1 ? { bottom: line } : {}) : {}), ...(kind === "outer" ? { ...(c === a.c0 ? { left: line } : {}), ...(c === a.c1 ? { right: line } : {}) } : {}) } }));
}

// ---------- the window around the grid ----------
function toolbar() {
  const sizes = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36];
  bar = {
    code: h("select", { "aria-label": "Number format", title: "Number format", css: "width:112px", onchange: (e) => { setStyle({ code: e.target.value }); el.grid.focus(); } }, FORMATS.map(([v, t]) => h("option", { value: v }, t))),
    size: h("select", { "aria-label": "Text size", title: "Text size", css: "width:68px", onchange: (e) => { setStyle({ size: +e.target.value }); el.grid.focus(); } }, sizes.map((s) => h("option", { value: String(s) }, String(s)))),
    bold: tool(h("b", {}, "B"), "Bold (Ctrl+B)", () => toggle("bold")), italic: tool(h("i", {}, "I"), "Italic (Ctrl+I)", () => toggle("italic")), underline: tool(h("u", {}, "U"), "Underline (Ctrl+U)", () => toggle("underline")), strike: tool(h("s", {}, "S"), "Strikethrough", () => toggle("strike")),
    ink: tool(h("span", { cls: "ink" }, "A", h("i")), "Text color", (_, b) => palette(b, "ink", "Automatic", (c) => setStyle({ color: c ?? undefined }))), fill: tool(h("span", { cls: "ink" }, "▦", h("i")), "Cell color", (_, b) => palette(b, "paper", "No color", (c) => setStyle({ fill: c ?? undefined }))),
    align: tool("left", "Alignment", (_, b) => menu(b, [["Automatic", () => setStyle({ h: "" })], ["Left", () => setStyle({ h: "left" })], ["Center", () => setStyle({ h: "center" })], ["Right", () => setStyle({ h: "right" })], "-", ["Top", () => setStyle({ v: "top" })], ["Middle", () => setStyle({ v: "center" })], ["Bottom", () => setStyle({ v: "" })]], "Alignment")), wrap: tool("wrap", "Wrap text", () => setStyle({ wrap: !lookAt(sel.r, sel.c).wrap })),
    less: tool(".0", "Fewer decimals", () => setStyle((l, r, c) => ({ code: decimals(l.code, -1, value(r, c)) }))), more: tool(".00", "More decimals", () => setStyle((l, r, c) => ({ code: decimals(l.code, 1, value(r, c)) }))),
    borders: tool("borders", "Borders", (_, b) => menu(b, [["All lines", () => borders("all")], ["Outside", () => borders("outer")], ["Top", () => borders("top")], ["Bottom", () => borders("bottom")], ["None", () => borders("none")]], "Borders")), merge: tool("merge", "Merge or split cells", merge), sum: tool("sum", "Sum (Alt+=)", sumHere), sort: tool("A↓", "Sort", () => sort()), filter: tool("filter", "Filter", toggleFilter), find: tool("search", "Find and replace (Ctrl+F)", openFind), copy: tool("copy", "Copy", () => toClip(false)), paste: tool("paste", "Paste", () => fromClip()), cells: tool("more", "Rows, columns and cells", (_, b) => cellMenu(b)),
  };
  const b = bar, gap = () => h("hr");
  return h("div", { cls: "tools", role: "toolbar", "aria-label": "Formatting" }, phone() ? [b.cells, b.copy, b.paste, b.sum, gap(), b.bold, b.italic, b.ink, b.fill, b.align, b.wrap, gap(), b.code, b.less, b.more, b.size, gap(), b.borders, b.merge, b.sort, b.filter, b.find, b.underline, b.strike] : [b.code, b.less, b.more, gap(), b.size, b.bold, b.italic, b.underline, b.strike, b.ink, b.fill, gap(), b.align, b.wrap, b.merge, b.borders, gap(), b.sum, b.sort, b.filter, b.find, gap(), b.cells]);
}
let sumTimer;
function status() {
  if (!sel) return;
  const l = lookAt(sel.r, sel.c), a = sel.area;
  if (document.activeElement !== el.name) el.name.value = alone() ? cellName(sel.r, sel.c) : a.r1 === MAX_ROWS - 1 ? `${colName(a.c0)}:${colName(a.c1)}` : a.c1 === MAX_COLS - 1 ? `${a.r0 + 1}:${a.r1 + 1}` : areaName(a);
  if (!edit) el.fx.value = editable(cellAt(sel.r, sel.c), l.code);
  for (const k of ["bold", "italic", "underline", "strike", "wrap"]) bar[k].setAttribute("aria-pressed", String(!!l[k]));
  bar.filter.setAttribute("aria-pressed", String(!!sheet().filter));
  if (![...bar.code.options].some((o) => o.value === l.code)) { bar.code.querySelector("[data-extra]")?.remove(); bar.code.append(h("option", { value: l.code, "data-extra": "" }, "As in the file")); }
  bar.code.value = l.code;
  if (![...bar.size.options].some((o) => +o.value === l.size)) bar.size.append(h("option", { value: String(l.size) }, String(l.size)));
  bar.size.value = String(l.size);
  bar.ink.querySelector("i").style.setProperty("--now", l.color ?? "currentColor"); bar.fill.querySelector("i").style.setProperty("--now", l.fill ?? "transparent");
  clearTimeout(sumTimer);
  sumTimer = setTimeout(() => {
    if (!sel || !el.sums) return;
    let n = 0, total = 0, count = 0;
    if (!alone()) { const area = cut(sel.area); if ((area.r1 - area.r0 + 1) * (area.c1 - area.c0 + 1) < 1e6) for (const [r, c] of each(area)) { if (!cellAt(r, c) || !rows.of(r)) continue; const v = value(r, c); if (v !== null) count++; if (typeof v === "number") { n++; total += v; } } }
    const code = lookAt(a.r0, a.c0).code, show = (x) => format(+x.toPrecision(12), code !== "General" && !isDate(code) && code !== "@" ? code : "#,##0.##").text.replace(/\.$/, "");
    el.sums.textContent = count > 1 ? (n > 1 ? `Sum ${show(total)}  Average ${show(total / n)}  Count ${count}` : `Count ${count}`) : wb.calc(state).unsure.has(wb.calc(state).key(si, sel.r, sel.c)) ? "Value saved by another app" : "";
  }, 60);
}
function tabs() {
  const hidden = state.sheets.filter((s) => s.hidden && s.kind === "cells");
  el.tabs.replaceChildren(...state.sheets.map((s, i) => (s.hidden ? "" : h("button", { role: "tab", "aria-selected": String(i === si), onmousedown: (e) => { if (edit) e.preventDefault(); }, onclick: (e) => { if (i !== si) { if (edit && !picking()) { if (!accept()) return; } goSheet(i); } else if (!edit) sheetMenu(e.currentTarget, i); }, ondblclick: () => rename(i), oncontextmenu: (e) => { e.preventDefault(); if (i !== si) goSheet(i); sheetMenu(e.currentTarget, i); } }, s.name))).filter(Boolean), tool("plus", "Add sheet", () => { if (csv) return toast("A CSV file holds one sheet. Save a copy as .xlsx to add more."); if (edit && !accept()) return; const to = addSheet(state); spotSave(); commit(to); goSheet(to.sheets.length - 1); }), ...(hidden.length ? [h("button", { onclick: (e) => menu(e.currentTarget, hidden.map((s) => [`Show ${s.name}`, () => { const i = state.sheets.indexOf(s); commit(changeSheet(state, i, { hidden: false })); goSheet(i); }]), "Hidden sheets") }, `${hidden.length} hidden`)] : []), el.sums);
}
function spotSave() { if (sel) spots.set(sheet().id, { sel, x: el.grid.scrollLeft, y: el.grid.scrollTop }); }
function goSheet(i, quiet) {
  if (state.sheets[i]) { spotSave(); si = i; }
  wb.active = si;
  const spot = spots.get(sheet().id);
  sel = spot?.sel ?? { r: 0, c: 0, area: { r0: 0, c0: 0, r1: 0, c1: 0 } };
  el.more = null;
  relayout(); tabs();
  el.grid.scrollLeft = spot?.x ?? 0; el.grid.scrollTop = spot?.y ?? 0;
  draw();
  if (!quiet && !edit) el.grid.focus({ preventScroll: true }); else if (edit && !quiet) edit.box.focus();
}
function cycle(by) { let i = si; do i += by; while (state.sheets[i]?.hidden); if (state.sheets[i]) goSheet(i); }
async function rename(i) { if (csv) return; const name = await askText({ title: "Rename sheet", label: "Name", value: state.sheets[i].name, ok: "Rename", check: (v) => sheetNameProblem(state, v, i) }); if (name && name !== state.sheets[i].name) commit(nameSheet(state, i, name)); }
function sheetMenu(at, i) {
  const seen = state.sheets.filter((s) => !s.hidden).length;
  menu(at, [["Rename…", () => rename(i), { off: !!csv }], ["Hide", () => { let j = state.sheets.findIndex((s, k) => k !== i && !s.hidden); commit(changeSheet(state, i, { hidden: true })); goSheet(j); }, { off: seen < 2 }], ["Delete…", async () => { const s = state.sheets[i]; if (s.rows.length && !(await ask({ title: `Delete ${s.name}?`, body: ["Formulas that use it will show #REF!. You can undo this."], buttons: [{ label: "Cancel", value: false }, { label: "Delete", value: true, main: true }] }))) return; const to = removeSheet(state, i); let j = Math.max(0, i - 1); while (to.sheets[j]?.hidden) j = (j + 1) % to.sheets.length; past.push({ state, si, sel }); next = []; state = to; si = j; sel = null; goSheet(j); ui.changed(); }, { off: seen < 2 }], "-", ["Grid lines", () => commit(changeSheet(state, i, { grid: !sheet().grid })), { on: sheet().grid }]], "Sheet");
}
function goTo(text) {
  const t = text.trim();
  const m = /^(?:'((?:[^']|'')+)'|([^'!]+))!(.+)$/.exec(t), named = state.names.find((n) => n.local === undefined && n.more.name.toLowerCase() === t.toLowerCase());
  if (named) return named.text === t ? undefined : goTo(named.text.replace(/\$/g, ""));
  if (m) { const i = state.sheets.findIndex((s) => s.name.toLowerCase() === (m[1]?.replace(/''/g, "'") ?? m[2]).toLowerCase()); if (i < 0 || state.sheets[i].kind !== "cells") return toast("There is no sheet with that name."); goSheet(i); return goTo(m[3]); }
  const a = parseArea(t.replace(/\$/g, "")), col = /^([A-Za-z]{1,3}):([A-Za-z]{1,3})$/.exec(t);
  if (col) { const x = parseArea(`${col[1]}1:${col[2]}1`); if (x) { select({ r: 0, c: x.c0 }, { ...x, r1: MAX_ROWS - 1 }); reveal(); return el.grid.focus(); } }
  if (!a) { toast("Type a cell such as B12."); return status(); }
  select({ r: a.r0, c: a.c0 }, a); extent(); reveal(); draw(); el.grid.focus();
}

// ---------- find ----------
function openFind() {
  if (edit && !accept()) return;
  if (findBar) return findBar.querySelector("input").select();
  const want = h("input", { type: "text", placeholder: "Find", "aria-label": "Find" }), to = h("input", { type: "text", placeholder: "Replace with", "aria-label": "Replace with" }), n = h("span", { cls: "muted", role: "status" });
  const hits = () => { const q = want.value.toLowerCase(), out = []; if (q) sheet().rows.forEach((row, r) => row?.forEach((cell, c) => { if (filled(cell) && (shown(r, c).toLowerCase().includes(q) || editable(cell, lookAt(r, c).code).toLowerCase().includes(q))) out.push([r, c]); })); return out; };
  const go = (by, stay) => { const all = hits(); if (!all.length) { n.textContent = want.value ? "None" : ""; return; } const after = ([r, c]) => r > sel.r || (r === sel.r && (stay ? c >= sel.c : c > sel.c)); let i = by > 0 ? all.findIndex(after) : all.findLastIndex(([r, c]) => r < sel.r || (r === sel.r && c < sel.c)); if (i < 0) i = by > 0 ? 0 : all.length - 1; n.textContent = `${i + 1} of ${all.length}`; select({ r: all[i][0], c: all[i][1] }); reveal(); draw(); };
  const swap = (all) => { if (!want.value || locked()) return; const q = new RegExp(want.value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), list = (all ? hits() : hits().filter(([r, c]) => r === sel.r && c === sel.c)).map(([r, c]) => { const old = editable(cellAt(r, c), lookAt(r, c).code), now = old.replace(q, () => to.value); return old === now || cellAt(r, c).kept ? null : [r, c, now]; }).filter(Boolean); const bad = list.find(([, , t]) => t.startsWith("=") && problem(t.slice(1))); if (bad) return toast(`That would break the formula in ${cellName(bad[0], bad[1])}. Nothing was replaced.`); if (list.length) commit(put(list)); if (all) toast(list.length ? `${list.length} cell${list.length > 1 ? "s" : ""} changed.` : "Nothing to replace."); else go(1); };
  want.oninput = () => go(1, true);
  findBar = h("div", { cls: "findbar", role: "search", onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); if (e.target === to) swap(false); else go(e.shiftKey ? -1 : 1); } if (e.key === "Escape") closeFind(); } }, want, n, tool("redo", "Next", () => go(1)), to, h("button", { onclick: () => swap(false) }, "Replace"), h("button", { onclick: () => swap(true) }, "Replace all"), tool("close", "Close find", closeFind));
  el.grid.before(findBar); want.focus();
}
function closeFind() { if (!findBar) return false; findBar.remove(); findBar = null; el.grid.focus(); return true; }

function view() {
  Z = phone() ? 1.3 : 1.1;
  past = []; next = []; clip = null; spots = new Map(); edit = null; drawn = null; findBar = null;
  el = {
    name: h("input", { type: "text", "aria-label": "Go to cell", title: "Cell", spellcheck: "false", autocapitalize: "characters", onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); goTo(el.name.value); } if (e.key === "Escape") { el.grid.focus(); status(); } }, onfocus: () => el.name.select() }),
    fx: h("textarea", { rows: 1, spellcheck: "false", autocapitalize: "off", autocomplete: "off", "aria-label": "Cell content", enterkeyhint: "done" }),
    body: h("div"), over: h("div"), top: h("div", { cls: "pane" }), left: h("div", { cls: "pane" }), corner: h("div", { cls: "pane" }), hints: h("div", { cls: "hints", hidden: true }), sums: h("span", { cls: "sums", role: "status" }), tabs: h("div", { cls: "tabs", role: "tablist", "aria-label": "Sheets" }), cell: null, more: null,
  };
  el.inner = h("div", { cls: "inner" }, h("div", { cls: "pin tl" }, el.corner), h("div", { cls: "pin t" }, el.top), h("div", { cls: "pin l" }, el.left), el.body, el.over);
  el.grid = h("div", { cls: `grid${dark() ? " dark" : ""}`, tabindex: "0", role: "grid", "aria-label": "Cells" }, el.inner);
  wire(el.fx);
  const g = el.grid;
  g.addEventListener("pointerdown", down); g.addEventListener("pointermove", dragging); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up); g.addEventListener("click", clicked); g.addEventListener("contextmenu", rightMenu); g.addEventListener("keydown", keys);
  g.addEventListener("dblclick", (e) => { const p = where(e), x = edgeAt(p); if (x?.axis === "c") autoWidth(x.i, x.i); else if (!p.col && !p.row && !p.all && !edit) begin(undefined, { caret: true }); });
  let frame = 0;
  g.addEventListener("scroll", () => { frame ||= requestAnimationFrame(() => { frame = 0; if (!state) return; const s = el.size; let grow = false; if (g.scrollTop + g.clientHeight > rows.at(s.r) - 100 && s.r < MAX_ROWS) { el.more = { ...el.more, r: s.r + 100 }; grow = true; } if (g.scrollLeft + g.clientWidth > cols.at(s.c) - 60 && s.c < MAX_COLS) { el.more = { ...el.more, c: s.c + 10 }; grow = true; } if (grow) extent(); draw(false); if (edit) placeEditor(); }); });
  g.addEventListener("copy", (e) => { e.preventDefault(); e.clipboardData.setData("text/plain", copy(false)); e.clipboardData.setData("text/html", areaHtml(cut(sel.area))); });
  g.addEventListener("cut", (e) => { e.preventDefault(); e.clipboardData.setData("text/plain", copy(true)); });
  g.addEventListener("paste", (e) => { e.preventDefault(); paste(e.clipboardData.getData("text/plain")); });
  const watch = new ResizeObserver(() => { if (state && el.grid === g) draw(); });
  watch.observe(g);
  const out = document.createDocumentFragment();
  out.append(toolbar(), h("div", { cls: "fx" }, el.name, el.fx), g, el.tabs, el.hints);
  return out;
}
function load(book, sheetIndex, from) {
  drop(); wb = book; state = book.state; csv = from;
  si = clamp(sheetIndex, 0, state.sheets.length - 1);
  if (state.sheets[si].kind !== "cells" || state.sheets[si].hidden) si = Math.max(0, state.sheets.findIndex((s) => s.kind === "cells" && !s.hidden));
  if (state.sheets[si].kind !== "cells") throw new Error("This workbook has no cells to show.");
  return view();
}
/** Functions in the workbook that this app does not have. */
function strange(book) {
  const known = new Set(FUNCTIONS), odd = new Set();
  for (const s of book.sheets) s.rows.forEach((row) => row?.forEach((cell) => { if (cell?.f) for (const [, n] of cell.f.replace(/"[^"]*"|'[^']*'/g, "").matchAll(/([A-Za-z_][\w.]*)\(/g)) if (!known.has(n.toUpperCase())) odd.add(n.toUpperCase()); }));
  return [...odd];
}
const isCsv = (ext) => ext === ".csv" || ext === ".tsv";
export const sheets = {
  id: "sheets", label: "Spreadsheets", exts: [".xlsx", ".xlsm", ".csv", ".tsv"],
  attach(to) { ui = to; },
  create() { return { el: load(Workbook.blank(), 0, null), notices: [] }; },
  async open(bytes, name) {
    if (/\.[ct]sv$/i.test(name)) { const got = openCsv(bytes, name), book = Workbook.blank(); book.state = { ...book.state, sheets: [got.sheet] }; return { el: load(book, 0, got.format), notices: [] }; }
    const book = await Workbook.open(bytes);
    const odd = strange(book.state);
    return { el: load(book, book.active, null), notices: [...book.notices, ...(odd.length ? [`Formulas with ${odd.slice(0, 4).join(", ")} show the value saved in the file. This app can’t work them out again.`] : [])] };
  },
  shown() { sel = { r: 0, c: 0, area: { r0: 0, c0: 0, r1: 0, c1: 0 } }; relayout(); goSheet(si); },
  async bytes(ext) {
    if (isCsv(ext)) return saveCsv(sheet(), (r, c) => value(r, c), (cell) => wb.styles.look(cell?.s).code, csv ? { ...csv, ...(ext === ".tsv" ? { delimiter: "\t" } : csv.delimiter === "\t" ? { delimiter: "," } : {}) } : { delimiter: ext === ".tsv" ? "\t" : "," });
    return wb.save(state, si);
  },
  saveAs: () => [["Save a copy…", csv ? ".csv" : /\.xlsm$/i.test(ui.file().name) ? ".xlsm" : ".xlsx"], csv ? ["Save as a workbook (.xlsx)…", ".xlsx"] : ["Save this sheet as .csv…", ".csv"]],
  /** After saving a CSV as a workbook, go on in the workbook. */
  follow(ext) { if (csv && ext === ".xlsx") { csv = null; return true; } return false; },
  menu: () => [["Find and replace", openFind, { key: "Ctrl+F" }], ["Dark sheet", () => { store.set("dark", !dark()); el.grid.classList.toggle("dark", dark()); draw(); }, { on: dark() }]],
  print() {
    const s = sheet(), end = { r: used.r - 1, c: used.c - 1 };
    if (end.r < 0) throw new Error("This sheet is empty.");
    if ((end.r + 1) * (end.c + 1) > 100000) throw new Error("This sheet is too large to print from here.");
    const table = h("table"), wide = Array.from({ length: end.c + 1 }, (_, c) => cols.of(c) / Z);
    for (let r = 0; r <= end.r; r++) {
      if (!rows.of(r)) continue;
      const tr = h("tr", { css: `height:${rows.of(r) / Z}px` });
      for (let c = 0; c <= end.c; c++) {
        if (!wide[c]) continue;
        const m = mergeAt(r, c);
        if (m && (m.r0 !== r || m.c0 !== c)) continue;
        const l = lookAt(r, c), v = value(r, c), css = [`font-weight:${l.bold ? 700 : 400}`, `font-size:${l.size}pt`, `text-align:${{ center: "center", right: "right", left: "left" }[l.h] ?? (typeof v === "number" ? "right" : "left")}`, `width:${wide[c]}px`, `max-width:${wide[c]}px`];
        if (l.italic) css.push("font-style:italic"); if (l.underline || l.strike) css.push(`text-decoration:${l.underline ? "underline " : ""}${l.strike ? "line-through" : ""}`); if (l.color) css.push(`color:${l.color}`); if (l.fill) css.push(`background:${l.fill}`); if (l.wrap) css.push("white-space:pre-wrap");
        for (const k of ["left", "right", "top", "bottom"]) css.push(l.edges[k] ? `border-${k}:${EDGE[l.edges[k].style] ?? 1}px solid ${l.edges[k].color ?? "#111"}` : s.grid ? `border-${k}:1px solid #ddd` : "");
        tr.append(h("td", { css: css.filter(Boolean).join(";"), ...(m ? { colSpan: m.c1 - m.c0 + 1, rowSpan: m.r1 - m.r0 + 1 } : {}) }, shown(r, c)));
      }
      table.append(tr);
    }
    const width = wide.reduce((a, b) => a + b, 0), flat = width > 690;
    document.getElementById("print").replaceChildren(h("section", {}, table));
    const room = flat ? 1010 : 690;
    if (width > room) table.style.zoom = Math.max(0.3, room / width);
    return { w: 210, h: 297, landscape: flat, top: 12, right: 12, bottom: 12, left: 12 };
  },
  settle(quiet) { if (edit && !accept() && quiet !== true) throw new Error("Finish the formula first."); },
  undo: () => travel(past, next), redo: () => travel(next, past), can: () => ({ undo: past.length > 0, redo: next.length > 0 }),
  back() { if (edit) { cancelEdit(); return true; } return closeFind(); },
  find: openFind,
  leave: drop,
};
function drop() { clearTimeout(sumTimer); el = {}; wb = state = sel = edit = clip = csv = findBar = null; past = []; next = []; }
export const inside = { get wb() { return wb; }, get state() { return state; }, get sel() { return sel; }, value: (a) => { const p = parseCell(a); return value(p.r, p.c); }, shown: (a) => { const p = parseCell(a); return shown(p.r, p.c); }, goTo };
