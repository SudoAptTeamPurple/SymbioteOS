// The formula engine. It reads formulas, works them out for a workbook and rewrites the
// references inside them when cells move.
import { format, general, isDate, toDate, toSerial } from "./numfmt.js";

export const MAX_ROWS = 1048576;
export const MAX_COLS = 16384;

export class Err { constructor(code) { this.code = code; } toString() { return this.code; } }
const errors = Object.fromEntries(["#DIV/0!", "#N/A", "#NAME?", "#NULL!", "#NUM!", "#REF!", "#VALUE!", "#CIRC!", "#ERROR!", "#SPILL!", "#CALC!", "#GETTING_DATA"].map((c) => [c, new Err(c)]));
export const err = (code) => errors[code] ?? new Err(code);
const fail = (code) => { throw err(code); };
/** The formula uses something this engine does not know. The caller then shows the value saved in the file. */
export class Unknown extends Error {}

export const colName = (i) => { let s = ""; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
export const colIndex = (s) => { let n = 0; for (const c of s.toUpperCase()) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };
export const cellName = (r, c) => colName(c) + (r + 1);
export function parseCell(text) { const m = /^\$?([A-Za-z]{1,3})\$?(\d{1,7})$/.exec(text); if (!m) return null; const c = colIndex(m[1]), r = m[2] - 1; return c < MAX_COLS && r >= 0 && r < MAX_ROWS ? { r, c } : null; }
export function parseArea(text) { const [a, b = a] = text.split(":").map(parseCell); return a && b ? { r0: Math.min(a.r, b.r), c0: Math.min(a.c, b.c), r1: Math.max(a.r, b.r), c1: Math.max(a.c, b.c) } : null; }
export const areaName = (a) => (a.r0 === a.r1 && a.c0 === a.c1 ? cellName(a.r0, a.c0) : `${cellName(a.r0, a.c0)}:${cellName(a.r1, a.c1)}`);

// ---------- reading a formula ----------
const SHEET = String.raw`(?:'((?:[^']|'')+)'|([\p{L}_][\p{L}\p{N}_.]*))!`;
const CELL = String.raw`\$?[A-Za-z]{1,3}\$?\d{1,7}`;
const REF = new RegExp(`(?:${SHEET})?(?:(${CELL}(?::${CELL})?)|(\\$?[A-Za-z]{1,3}:\\$?[A-Za-z]{1,3})|(\\$?\\d{1,7}:\\$?\\d{1,7}))(?![\\p{L}\\p{N}_(.!])`, "uy");
const PIECES = [
  ["space", /\s+/y], ["text", /"(?:[^"]|"")*"/y], ["error", /#(?:DIV\/0!|N\/A|NAME\?|NULL!|NUM!|REF!|VALUE!|SPILL!|CALC!)/iy],
  ["lost", new RegExp(`${SHEET}#REF!(?::${CELL})?`, "uy")], ["ref", REF],
  ["number", /(?:\d+\.?\d*|\.\d+)(?:E[+-]?\d+)?/iy], ["fn", /[\p{L}_][\p{L}\p{N}_.]*\s*\(/uy], ["name", /[\p{L}_\\][\p{L}\p{N}_.\\?]*/uy],
  ["op", /<=|>=|<>|[-+*/^&=<>(),;%{}]/y],
];
export function tokenize(src) {
  const out = [];
  for (let i = 0; i < src.length;) {
    let hit;
    for (const [kind, re] of PIECES) { re.lastIndex = i; const m = re.exec(src); if (m) { hit = { kind, text: m[0], m, at: i }; break; } }
    if (!hit) throw new Unknown(src[i]);
    if (hit.kind !== "space") out.push(hit);
    i += hit.text.length;
  }
  return out;
}
const bound = (text) => ({ fixed: text.startsWith("$"), text: text.replace(/^\$/, "") });
/** @returns the corners of a reference; whole columns and rows get kind "cols" and "rows" */
function corners(m) {
  const sheet = m[1] !== undefined ? m[1].replace(/''/g, "'") : m[2];
  const part = (text) => { const p = /^(\$?)([A-Za-z]{1,3})(\$?)(\d+)$/.exec(text); return { c: colIndex(p[2]), cf: !!p[1], r: p[4] - 1, rf: !!p[3] }; };
  if (m[3]) { const [a, b] = m[3].split(":").map(part); return { sheet, kind: "cells", a, b }; }
  if (m[4]) { const [a, b] = m[4].split(":").map((t) => { const p = bound(t); return { c: colIndex(p.text), cf: p.fixed, r: 0 }; }); return { sheet, kind: "cols", a, b }; }
  const [a, b] = m[5].split(":").map((t) => { const p = bound(t); return { r: p.text - 1, rf: p.fixed, c: 0 }; });
  return { sheet, kind: "rows", a, b };
}
export const quoteSheet = (name) => (/^[\p{L}_][\p{L}\p{N}_.]*$/u.test(name) && !parseCell(name) && !/^(R\d*C?\d*|C\d*|TRUE|FALSE)$/i.test(name) ? name : `'${name.replace(/'/g, "''")}'`);
function writeRef({ sheet, kind, a, b }) {
  const c = (p) => (p.cf ? "$" : "") + colName(p.c);
  const r = (p) => (p.rf ? "$" : "") + (p.r + 1);
  const body = kind === "cols" ? `${c(a)}:${c(b)}` : kind === "rows" ? `${r(a)}:${r(b)}` : c(a) + r(a) + (b ? `:${c(b)}${r(b)}` : "");
  return (sheet === undefined ? "" : `${quoteSheet(sheet)}!`) + body;
}
/** Rewrite every reference. `change` gets the corners and returns new ones, null for "gone", or the same object. */
export function mapRefs(src, change) {
  let tokens;
  try { tokens = tokenize(src); } catch { return src; } // not understood: leave it alone
  let out = "", at = 0;
  for (const t of tokens) {
    if (t.kind !== "ref") continue;
    const ref = corners(t.m);
    const next = change(ref);
    if (next === ref) continue;
    out += src.slice(at, t.at) + (next ? writeRef(next) : "#REF!");
    at = t.at + t.text.length;
  }
  return out + src.slice(at);
}
/** The formula as it reads after copying it `dr` rows down and `dc` columns right. */
export const translate = (src, dr, dc) => !dr && !dc ? src : mapRefs(src, (ref) => {
  const move = (p) => p && { ...p, r: ref.kind === "cols" || p.rf ? p.r : p.r + dr, c: ref.kind === "rows" || p.cf ? p.c : p.c + dc };
  const a = move(ref.a), b = move(ref.b);
  const ok = (p) => !p || (p.r >= 0 && p.c >= 0 && p.r < MAX_ROWS && p.c < MAX_COLS);
  return ok(a) && ok(b) ? { ...ref, a, b } : null;
});
/** Where a span ends up after inserting (n > 0) or deleting (n < 0) lines at `at`. */
export function shiftSpan(lo, hi, at, n, max) {
  if (n > 0) return [lo >= at ? lo + n : lo, hi >= at ? hi + n : hi].map((x) => Math.min(x, max - 1));
  const end = at - n; // first line that stays
  if (lo >= at && hi < end) return null;
  return [lo < at ? lo : lo < end ? at : lo + n, hi < at ? hi : hi < end ? at - 1 : hi + n];
}
export const shift = (src, own, sheet, axis, at, n) => mapRefs(src, (ref) => {
  if ((ref.sheet ?? own).toLowerCase() !== sheet.toLowerCase() || ref.kind === (axis === "r" ? "cols" : "rows")) return ref;
  const b = ref.b ?? ref.a;
  const flip = ref.a[axis] > b[axis];
  const span = shiftSpan(Math.min(ref.a[axis], b[axis]), Math.max(ref.a[axis], b[axis]), at, n, axis === "r" ? MAX_ROWS : MAX_COLS);
  if (!span) return null;
  if (flip) span.reverse();
  if (span[0] === ref.a[axis] && span[1] === b[axis]) return ref;
  return { ...ref, a: { ...ref.a, [axis]: span[0] }, b: ref.b && { ...ref.b, [axis]: span[1] } };
});
export const renameSheet = (src, from, to) => mapRefs(src, (ref) => (ref.sheet?.toLowerCase() === from.toLowerCase() ? { ...ref, sheet: to } : ref));
export const dropSheet = (src, name) => mapRefs(src, (ref) => (ref.sheet?.toLowerCase() === name.toLowerCase() ? null : ref));
/** The references in a formula being typed, with their place in the text, to color them and to swap them. */
export function refsIn(src) { try { return tokenize(src).filter((t) => t.kind === "ref").map((t) => ({ at: t.at, length: t.text.length, ...corners(t.m) })); } catch { return []; } }

function parse(src) {
  const t = tokenize(src);
  let p = 0;
  const is = (v) => t[p]?.kind === "op" && t[p].text === v;
  const eat = (v) => is(v) && ++p;
  const need = (v) => { if (!eat(v)) fail("#ERROR!"); };
  const left = (ops, next) => () => { let l = next(); while (t[p]?.kind === "op" && ops.includes(t[p].text)) { const op = t[p++].text; l = { k: "bin", op, l, r: next() }; } return l; };
  const comma = () => eat(",") || eat(";");
  function atom() {
    const x = t[p++];
    if (!x) fail("#ERROR!");
    switch (x.kind) {
      case "number": return { k: "lit", v: Number(x.text) };
      case "text": return { k: "lit", v: x.text.slice(1, -1).replace(/""/g, '"') };
      case "error": return { k: "lit", v: err(x.text.toUpperCase()) };
      case "lost": return { k: "lit", v: err("#REF!") };
      case "ref": return { k: "ref", ...corners(x.m) };
      case "name": return /^(true|false)$/i.test(x.text) ? { k: "lit", v: /^t/i.test(x.text) } : { k: "name", name: x.text };
      case "fn": {
        const name = x.text.replace(/\s*\($/, "").toUpperCase().replace(/^(_XLFN\.|_XLWS\.)+/, "");
        const args = [];
        if (!eat(")")) {
          do args.push(is(",") || is(";") || is(")") ? { k: "lit", v: null } : compare()); while (comma());
          need(")");
        }
        return { k: "fn", name, args };
      }
    }
    if (x.text === "(") { const e = compare(); need(")"); return e; }
    if (x.text === "{") {
      const rows = [[]];
      for (;;) {
        const sign = eat("-") ? -1 : 1;
        const v = atom();
        if (v.k !== "lit") fail("#ERROR!");
        rows.at(-1).push(sign < 0 ? -v.v : v.v);
        if (eat("}")) return { k: "arr", rows };
        if (eat(";")) rows.push([]); else need(",");
      }
    }
    return fail("#ERROR!");
  }
  const percent = () => { let e = atom(); while (eat("%")) e = { k: "pct", e }; return e; };
  const unary = () => (eat("-") ? { k: "neg", e: unary() } : eat("+") ? unary() : percent());
  const compare = left(["=", "<>", "<", ">", "<=", ">="], left(["&"], left(["+", "-"], left(["*", "/"], left(["^"], unary)))));
  const e = compare();
  if (p < t.length) fail("#ERROR!");
  return e;
}

// ---------- values ----------
class Range { constructor(book, s, r0, c0, r1, c1) { Object.assign(this, { book, s, r0, c0, r1, c1 }); } get rows() { return this.r1 - this.r0 + 1; } get cols() { return this.c1 - this.c0 + 1; } at(r, c) { return this.book.value(this.s, this.r0 + r, this.c0 + c); } get used() { return Math.min(this.r1, this.book.sheets[this.s].rows.length - 1) - this.r0 + 1; } }
class Arr { constructor(data) { this.data = data; } get rows() { return this.data.length; } get cols() { return this.data[0]?.length ?? 0; } at(r, c) { return this.data[r]?.[c] ?? null; } get used() { return this.rows; } }
const many = (v) => v instanceof Range || v instanceof Arr;
const list = (v) => (many(v) ? v : new Arr([[v]]));
const check = (v) => { if (v instanceof Err) throw v; return v; };

export function num(v) {
  check(v);
  if (typeof v === "number") return v;
  if (v === null) return 0;
  if (typeof v === "boolean") return +v;
  const n = readNumber(v);
  return n ? n.v : fail("#VALUE!");
}
export function str(v) { check(v); return v === null ? "" : typeof v === "boolean" ? (v ? "TRUE" : "FALSE") : typeof v === "number" ? general(v) : v; }
function bool(v) { check(v); if (typeof v === "string") return /^true$/i.test(v) ? true : /^false$/i.test(v) ? false : fail("#VALUE!"); return !!v; }

const dayFirst = (() => { try { const p = new Intl.DateTimeFormat().formatToParts(new Date(Date.UTC(2020, 4, 20))).map((x) => x.type); return p.indexOf("day") < p.indexOf("month"); } catch { return false; } })();
/** Reads what people type: 1,234.50, -5%, $20, (30), 2026-12-24, 14:30. @returns {{v: number, fmt?: string}|null} */
export function readNumber(text) {
  let s = text.trim();
  if (!s || s.length > 40) return null;
  if (/^[+-]?(\d+\.?\d*|\.\d+)(E[+-]?\d+)?$/i.test(s)) { const v = Number(s); return Number.isFinite(v) ? { v, fmt: /E/i.test(s) ? "0.00E+00" : undefined } : null; }
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if (!m && (m = /^(\d{1,2})([/.])(\d{1,2})\2(\d{4})$/.exec(s))) { const first = dayFirst || m[2] === "."; m = [0, m[4], first ? m[3] : m[1], first ? m[1] : m[3]]; }
  if (m) {
    const [, y, mo, d, h, mi, sec] = m.map(Number);
    const real = new Date(Date.UTC(y, mo - 1, d));
    if (y < 1900 || real.getUTCMonth() !== mo - 1 || real.getUTCDate() !== d || h > 23 || mi > 59) return null;
    const clock = m[4] === undefined ? 0 : (h * 3600 + mi * 60 + (sec || 0)) / 86400;
    return { v: toSerial(y, mo, d) + clock, fmt: m[4] === undefined ? "yyyy-mm-dd" : "yyyy-mm-dd h:mm" };
  }
  if ((m = /^(\d{1,3}):([0-5]\d)(?::([0-5]\d))?\s*(am|pm)?$/i.exec(s))) {
    let h = +m[1];
    if (m[4]) { if (h < 1 || h > 12) return null; h = (h % 12) + (/p/i.test(m[4]) ? 12 : 0); }
    return { v: (h * 3600 + m[2] * 60 + (+m[3] || 0)) / 86400, fmt: m[4] ? "h:mm AM/PM" : h > 23 ? "[h]:mm:ss" : m[3] ? "h:mm:ss" : "h:mm" };
  }
  let sign = 1;
  if ((m = /^\((.+)\)$/.exec(s))) { sign = -1; s = m[1]; }
  if ((m = /^([+-])?\s*(.*)$/.exec(s))) { if (m[1] === "-") sign = -sign; s = m[2]; }
  let money = "";
  if ((m = /^([$€£¥₹])\s*(.*)$/.exec(s))) { money = m[1]; s = m[2]; if (s.startsWith("-")) { sign = -sign; s = s.slice(1); } } else if ((m = /^(.*?)\s*([€£¥₹])$/.exec(s))) { money = m[2]; s = m[1]; }
  const pct = s.endsWith("%");
  if (pct) s = s.slice(0, -1).trim();
  if (!/^(\d{1,3}(,\d{3})+|\d+)?(\.\d*)?$/.test(s) || !/\d/.test(s) || (money && pct)) return null;
  const grouped = s.includes(",");
  const part = s.split(".")[1]?.length ?? 0;
  const v = sign * Number(s.replace(/,/g, ""));
  if (pct) return { v: Number(`${v}e-2`), fmt: part ? `0.${"0".repeat(part)}%` : "0%" };
  return { v, fmt: money ? `"${money}"#,##0${part ? ".00" : ""}` : grouped ? `#,##0${part ? ".00" : ""}` : undefined };
}

const rank = (v) => (v === null ? 0 : typeof v === "number" ? 1 : typeof v === "string" ? 2 : 3);
/** The order used by comparing, sorting and looking up: numbers, text, then TRUE and FALSE. */
export function compareValues(a, b) {
  if (a === null && b !== null) a = typeof b === "string" ? "" : typeof b === "boolean" ? false : 0;
  if (b === null && a !== null) b = typeof a === "string" ? "" : typeof a === "boolean" ? false : 0;
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (typeof a === "string") { const x = a.toLowerCase(), y = b.toLowerCase(); return x === y ? 0 : x.localeCompare(y) || (x < y ? -1 : 1); }
  if (a === b || (typeof a === "number" && a !== 0 && b !== 0 && Math.abs(a - b) < 4e-15 * Math.abs(a))) return 0; // spreadsheets compare 15 digits
  return a < b ? -1 : 1;
}
const tidy = (n) => (Number.isFinite(n) ? n : fail("#NUM!"));
/** Sums such as 0.1+0.2-0.3 leave a tiny rest; spreadsheets show 0. */
const near = (n, a, b) => (n !== 0 && Math.abs(n) < 1e-15 * Math.max(Math.abs(a), Math.abs(b)) ? 0 : n);
function binary(op, a, b) {
  check(a); check(b);
  switch (op) {
    case "+": { const x = num(a), y = num(b); return near(x + y, x, y); }
    case "-": { const x = num(a), y = num(b); return near(x - y, x, y); }
    case "*": return tidy(num(a) * num(b));
    case "/": { const x = num(a), y = num(b); return y ? tidy(x / y) : fail("#DIV/0!"); }
    case "^": { const x = num(a), y = num(b); return !x && !y ? fail("#NUM!") : !x && y < 0 ? fail("#DIV/0!") : tidy(x ** y); }
    case "&": return str(a) + str(b);
  }
  const c = compareValues(a, b);
  return op === "=" ? c === 0 : op === "<>" ? c !== 0 : op === "<" ? c < 0 : op === ">" ? c > 0 : op === "<=" ? c <= 0 : c >= 0;
}
const safely = (f) => { try { return f(); } catch (e) { if (e instanceof Err) return e; throw e; } };
function spread(a, b, f) { // work through two blocks cell by cell
  const A = list(a), B = list(b);
  const size = (x, y) => (x === 1 ? y : y === 1 ? x : Math.max(x, y));
  const rows = size(A.rows === 1 ? 1 : A.used, B.rows === 1 ? 1 : B.used), cols = size(A.cols, B.cols);
  if (rows * cols > 3e6) fail("#NUM!");
  const pick = (X, r, c) => ((X.rows > 1 && r >= X.rows) || (X.cols > 1 && c >= X.cols) ? err("#N/A") : X.at(X.rows === 1 ? 0 : r, X.cols === 1 ? 0 : c));
  return new Arr(Array.from({ length: Math.max(rows, 0) }, (_, r) => Array.from({ length: cols }, (_, c) => safely(() => f(pick(A, r, c), pick(B, r, c))))));
}

// ---------- functions ----------
function* cells(args) { for (const a of args) if (many(a)) { const rows = a.used, cols = a.cols; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) yield a.at(r, c); } else yield a; }
/** The numbers in the arguments. Text and TRUE/FALSE count only when typed straight into the formula. */
function nums(args) {
  const out = [];
  for (const a of args) if (many(a)) { for (const v of cells([a])) { check(v); if (typeof v === "number") out.push(v); } } else if (a !== null) out.push(num(a));
  return out;
}
const total = (list) => { let s = 0, rest = 0; for (const x of list) { const t = s + x; rest += Math.abs(s) >= Math.abs(x) ? s - t + x : x - t + s; s = t; } return tidy(s + rest); };
const mean = (n) => (n.length ? total(n) / n.length : fail("#DIV/0!"));
const variance = (n, whole) => { if (n.length < (whole ? 1 : 2)) fail("#DIV/0!"); const m = mean(n); return total(n.map((x) => (x - m) ** 2)) / (n.length - (whole ? 0 : 1)); };
function wild(text) { return new RegExp(`^${text.replace(/~([*?~])|([*?])|([.+^${}()|[\]\\])/g, (_, lit, w, sp) => (lit ? `\\${lit}` : w ? (w === "*" ? "[^]*" : "[^]") : `\\${sp}`))}$`, "i"); }
function criterion(want) {
  if (typeof want !== "string") return (v) => (want === null ? v === 0 : v !== null && rank(v) === rank(want) && compareValues(v, want) === 0);
  const [, op = "=", rest] = /^(<=|>=|<>|<|>|=)?([^]*)$/.exec(want);
  const n = readNumber(rest)?.v ?? (/^(true|false)$/i.test(rest) ? /^t/i.test(rest) : undefined);
  if (op === "=" || op === "<>") {
    const re = n === undefined && wild(rest);
    const same = (v) => (rest === "" ? v === null || (v === "" && !/^=/.test(want)) : v instanceof Err ? v.code === rest.toUpperCase() : n !== undefined ? v === n || (typeof v === "string" && readNumber(v)?.v === n) : typeof v === "string" && re.test(v));
    return op === "=" ? same : (v) => !same(v);
  }
  const key = n ?? rest;
  return (v) => { if (v === null || v instanceof Err || rank(v) !== rank(key)) return false; const c = compareValues(v, key); return op === "<" ? c < 0 : op === ">" ? c > 0 : op === "<=" ? c <= 0 : c >= 0; };
}
/** Values of `take` where every range/criterion pair holds. */
function matching(take, pairs) {
  const tests = [];
  for (let i = 0; i < pairs.length; i += 2) { const r = list(pairs[i]); if (r.rows !== list(pairs[0]).rows || r.cols !== list(pairs[0]).cols) fail("#VALUE!"); tests.push([r, criterion(check(first(pairs[i + 1])))]); }
  const lead = tests[0][0], from = take ? list(take) : lead, out = [];
  const rows = Math.max(...tests.map(([r]) => r.used), 0);
  for (let r = 0; r < rows; r++) for (let c = 0; c < lead.cols; c++) if (tests.every(([x, ok]) => ok(x.at(r, c)))) out.push(from instanceof Range ? from.book.value(from.s, from.r0 + r, from.c0 + c) : from.at(r, c));
  return out;
}
const numbersOnly = (l) => l.filter((v) => typeof check(v) === "number");
const first = (v) => (many(v) ? v.at(0, 0) : v);
const line = (v) => { const a = list(v); return a.rows === 1 ? { n: a.cols, at: (i) => a.at(0, i) } : a.cols === 1 ? { n: Math.max(a.used, 0), at: (i) => a.at(i, 0) } : fail("#N/A"); };
/** Position in a line. mode 0 exact, 1 last that is not larger, -1 last that is not smaller. */
function find(key, where, mode, wildcards = true) {
  check(key);
  const { n, at } = line(where);
  if (mode === 0) {
    const re = wildcards && typeof key === "string" && /[*?~]/.test(key) ? wild(key) : null;
    for (let i = 0; i < n; i++) { const v = at(i); if (v !== null && !(v instanceof Err) && (re ? typeof v === "string" && re.test(v) : rank(v) === rank(key) && compareValues(v, key) === 0)) return i; }
    return fail("#N/A");
  }
  let best = -1;
  for (let i = 0; i < n; i++) { const v = at(i); if (v === null || v instanceof Err || rank(v) !== rank(key)) continue; if (mode * compareValues(v, key) <= 0) best = i; else break; }
  return best < 0 ? fail("#N/A") : best;
}
const day = (v) => { const n = Math.floor(num(v)); return n < 0 ? fail("#NUM!") : n; };
const parts = (v) => { const d = toDate(day(v)); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; };
const clock = (v) => { const n = num(v); return Math.round((n - Math.floor(n)) * 86400) % 86400; };
const monthEnd = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const addMonths = (v, by, end) => { const { y, m, d } = parts(v); const t = new Date(Date.UTC(y, m - 1 + Math.trunc(num(by)), 1)); const Y = t.getUTCFullYear(), M = t.getUTCMonth() + 1, last = monthEnd(Y, M); return Y < 1900 ? fail("#NUM!") : toSerial(Y, M, end ? last : Math.min(d, last)); };
const now = () => { const d = new Date(); return toSerial(d.getFullYear(), d.getMonth() + 1, d.getDate()) + (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86400; };
function round(x, d, how) {
  const n = num(x), k = Math.trunc(num(d ?? 0));
  if (k > 14 || !n) return n;
  const up = Number(`${Number(Math.abs(n).toPrecision(15))}e${k}`.replace(/e(.*)e(.*)/, (_, a, b) => `e${+a + +b}`));
  return Math.sign(n) * Number(`${how(up)}e${-k}`.replace(/e(.*)e(.*)/, (_, a, b) => `e${+a + +b}`));
}
const workday = (n, off) => { const w = (n - 1) % 7; return w !== 0 && w !== 6 && !off.has(n); };
const holidays = (v) => new Set(v === undefined ? [] : nums([v]).map(Math.floor));
function rate(n, pmt, pv, fv = 0, due = 0, guess = 0.1) {
  const f = (r) => (Math.abs(r) < 1e-10 ? pv + pmt * n + fv : pv * (1 + r) ** n + pmt * (1 + r * due) * (((1 + r) ** n - 1) / r) + fv);
  let a = guess, b = guess * 1.1 + 0.001;
  for (let i = 0; i < 100; i++) { const fa = f(a), fb = f(b); if (Math.abs(fb) < 1e-9) return b; const c = b - (fb * (b - a)) / (fb - fa); if (!Number.isFinite(c)) break; if (Math.abs(c - b) < 1e-12) return c; a = b; b = Math.max(c, -0.999999); }
  return fail("#NUM!");
}
const grow = (r, n) => (1 + r) ** n;
const payment = (r, n, pv, fv = 0, due = 0) => (r ? (-r * (pv * grow(r, n) + fv)) / ((1 + r * due) * (grow(r, n) - 1)) : -(pv + fv) / n);
const future = (r, n, pmt, pv = 0, due = 0) => (r ? -(pv * grow(r, n) + (pmt * (1 + r * due) * (grow(r, n) - 1)) / r) : -(pv + pmt * n));
const npv = (r, flows) => total(flows.map((v, i) => v / (1 + r) ** (i + 1)));
const each = (f) => (...args) => (args.some(many) ? args.length === 1 ? spread(args[0], null, (a) => f(a)) : spread(args[0], args[1] ?? null, (a, b) => f(a, args[1] === undefined ? undefined : b, ...args.slice(2).map(first))) : f(...args));
const math = (f) => each((x) => tidy(f(num(x))));
const pos = (v, d) => { const n = v === undefined ? d : Math.trunc(num(v)); return n < 0 ? fail("#VALUE!") : n; };
const pickBy = (f) => (...a) => f(nums(a));

const F = {
  SUM: (...a) => total(nums(a)), AVERAGE: (...a) => mean(nums(a)), PRODUCT: (...a) => nums(a).reduce((x, y) => x * y, 1),
  MIN: pickBy((n) => n.reduce((a, b) => Math.min(a, b), n[0] ?? 0)), MAX: pickBy((n) => n.reduce((a, b) => Math.max(a, b), n[0] ?? 0)),
  COUNT: (...a) => { let n = 0; for (const x of a) if (many(x)) { for (const v of cells([x])) if (typeof v === "number") n++; } else if (typeof x === "number" || typeof x === "boolean" || (typeof x === "string" && readNumber(x))) n++; return n; },
  COUNTA: (...a) => { let n = 0; for (const v of cells(a)) if (v !== null) n++; return n; },
  COUNTBLANK: (a) => { const l = list(a); let n = Math.max(0, l.rows - Math.max(l.used, 0)) * l.cols; for (const v of cells([l])) if (v === null || v === "") n++; return n; },
  MEDIAN: pickBy((n) => { if (!n.length) fail("#NUM!"); n.sort((a, b) => a - b); const h = n.length >> 1; return n.length % 2 ? n[h] : (n[h - 1] + n[h]) / 2; }),
  MODE: pickBy((n) => { const c = new Map(); let best, top = 1; for (const x of n) c.set(x, (c.get(x) ?? 0) + 1); for (const [x, k] of c) if (k > top) { best = x; top = k; } return best ?? fail("#N/A"); }),
  STDEV: pickBy((n) => Math.sqrt(variance(n))), STDEVP: pickBy((n) => Math.sqrt(variance(n, true))), VAR: pickBy((n) => variance(n)), VARP: pickBy((n) => variance(n, true)),
  LARGE: (a, k) => nums([a]).sort((x, y) => y - x)[Math.ceil(num(k)) - 1] ?? fail("#NUM!"), SMALL: (a, k) => nums([a]).sort((x, y) => x - y)[Math.ceil(num(k)) - 1] ?? fail("#NUM!"),
  PERCENTILE: (a, k) => { const n = nums([a]).sort((x, y) => x - y), p = num(k) * (n.length - 1); if (!(p >= 0 && p <= n.length - 1)) fail("#NUM!"); const i = Math.floor(p); return n[i] + (p - i) * ((n[i + 1] ?? n[i]) - n[i]); },
  QUARTILE: (a, q) => F.PERCENTILE(a, Math.trunc(num(q)) / 4),
  RANK: (x, a, up) => { const n = nums([a]), v = num(x); if (!n.includes(v)) fail("#N/A"); return 1 + n.filter((y) => (up !== undefined && num(up) ? y < v : y > v)).length; },
  SUMSQ: (...a) => total(nums(a).map((x) => x * x)),
  SUMPRODUCT: (...a) => { const l = a.map(list), [h] = l; if (l.some((x) => x.rows !== h.rows || x.cols !== h.cols)) { if (!l.every((x) => x instanceof Arr || x.rows === h.rows)) fail("#VALUE!"); if (l.some((x) => x.cols !== h.cols)) fail("#VALUE!"); } const rows = Math.min(...l.map((x) => x.used)), out = []; for (let r = 0; r < rows; r++) for (let c = 0; c < h.cols; c++) { let p = 1; for (const x of l) { const v = check(x.at(r, c)); p *= typeof v === "number" ? v : 0; } out.push(p); } return total(out); },
  SUMIF: (r, c, s) => total(numbersOnly(matching(s ?? r, [r, c]))), COUNTIF: (r, c) => { const n = matching(null, [r, c]).length, l = list(r); const beyond = Math.max(0, l.rows - Math.max(l.used, 0)) * l.cols; return beyond && criterion(check(first(c)))(null) ? n + beyond : n; },
  AVERAGEIF: (r, c, s) => mean(numbersOnly(matching(s ?? r, [r, c]))),
  SUMIFS: (s, ...p) => total(numbersOnly(matching(s, p))), COUNTIFS: (...p) => matching(null, p).length, AVERAGEIFS: (s, ...p) => mean(numbersOnly(matching(s, p))),
  MINIFS: (s, ...p) => F.MIN(...numbersOnly(matching(s, p))), MAXIFS: (s, ...p) => F.MAX(...numbersOnly(matching(s, p))),
  SUBTOTAL: (k, ...a) => (({ 1: F.AVERAGE, 2: F.COUNT, 3: F.COUNTA, 4: F.MAX, 5: F.MIN, 6: F.PRODUCT, 7: F.STDEV, 8: F.STDEVP, 9: F.SUM, 10: F.VAR, 11: F.VARP })[num(k) % 100] ?? (() => fail("#VALUE!")))(...a),
  ROUND: each((x, d) => round(x, d, Math.round)), ROUNDUP: each((x, d) => round(x, d, Math.ceil)), ROUNDDOWN: each((x, d) => round(x, d, Math.floor)), TRUNC: each((x, d) => round(x, d, Math.floor)),
  INT: math(Math.floor), ABS: math(Math.abs), SIGN: math(Math.sign), SQRT: math((x) => (x < 0 ? fail("#NUM!") : Math.sqrt(x))), EXP: math(Math.exp), LN: math((x) => (x > 0 ? Math.log(x) : fail("#NUM!"))), LOG10: math((x) => (x > 0 ? Math.log10(x) : fail("#NUM!"))),
  LOG: each((x, b) => { const n = num(x), k = b === undefined ? 10 : num(b); return n > 0 && k > 0 ? (k === 10 ? Math.log10(n) : k === 2 ? Math.log2(n) : tidy(Math.log(n) / Math.log(k))) : fail("#NUM!"); }),
  POWER: each((a, b) => binary("^", a, b)), MOD: each((a, b) => { const x = num(a), y = num(b); return y ? near(x - y * Math.floor(x / y), x, y) : fail("#DIV/0!"); }), QUOTIENT: each((a, b) => (num(b) ? Math.trunc(num(a) / num(b)) : fail("#DIV/0!"))),
  CEILING: each((x, s) => { const k = s === undefined ? 1 : num(s); return k ? round(Math.ceil(+(num(x) / k).toPrecision(14)) * k, 12, Math.round) : 0; }), FLOOR: each((x, s) => { const k = s === undefined ? 1 : num(s); return k ? round(Math.floor(+(num(x) / k).toPrecision(14)) * k, 12, Math.round) : fail("#DIV/0!"); }),
  MROUND: each((x, s) => { const k = num(s); return k ? round(Math.round(num(x) / k) * k, 12, Math.round) : 0; }), EVEN: math((x) => Math.sign(x) * Math.ceil(Math.abs(x) / 2) * 2), ODD: math((x) => (x ? Math.sign(x) * (Math.ceil((Math.abs(x) + 1) / 2) * 2 - 1) : 1)),
  FACT: math((x) => { let f = 1; for (let i = 2; i <= Math.trunc(x); i++) f *= i; return x < 0 ? NaN : f; }), GCD: pickBy((n) => n.reduce((a, b) => { while (b) [a, b] = [b, a % b]; return a; })), LCM: pickBy((n) => n.reduce((a, b) => (a * b) / F.GCD(a, b))),
  PI: () => Math.PI, SIN: math(Math.sin), COS: math(Math.cos), TAN: math(Math.tan), ASIN: math(Math.asin), ACOS: math(Math.acos), ATAN: math(Math.atan), ATAN2: (x, y) => Math.atan2(num(y), num(x)), RADIANS: math((x) => (x * Math.PI) / 180), DEGREES: math((x) => (x * 180) / Math.PI),
  RAND: () => Math.random(), RANDBETWEEN: (a, b) => { const lo = Math.ceil(num(a)), hi = Math.floor(num(b)); return hi < lo ? fail("#NUM!") : lo + Math.floor(Math.random() * (hi - lo + 1)); },
  AND: (...a) => { let all = true; for (const v of cells(a)) if (v !== null && (typeof v !== "string" || !a.some(many))) all = bool(v) && all; return all; }, OR: (...a) => { let any = false; for (const v of cells(a)) if (v !== null && (typeof v !== "string" || !a.some(many))) any = bool(v) || any; return any; }, XOR: (...a) => { let n = 0; for (const v of cells(a)) if (v !== null && bool(v)) n++; return n % 2 === 1; },
  NOT: each((x) => !bool(x)), TRUE: () => true, FALSE: () => false, NA: () => fail("#N/A"),
  LEN: each((x) => str(x).length), UPPER: each((x) => str(x).toUpperCase()), LOWER: each((x) => str(x).toLowerCase()), PROPER: each((x) => str(x).toLowerCase().replace(/(^|[^\p{L}])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())), TRIM: each((x) => str(x).replace(/ +/g, " ").replace(/^ | $/g, "")), CLEAN: each((x) => str(x).replace(/[\u0000-\u001f]/g, "")),
  LEFT: each((x, n) => str(x).slice(0, pos(n, 1))), RIGHT: each((x, n) => { const s = str(x); return s.slice(Math.max(0, s.length - pos(n, 1))); }), MID: (x, s, n) => { const from = pos(s); return from < 1 ? fail("#VALUE!") : str(x).slice(from - 1, from - 1 + pos(n)); },
  CONCAT: (...a) => { let s = ""; for (const v of cells(a)) s += str(v); return s; }, CONCATENATE: (...a) => a.map((v) => str(first(v))).join(""), TEXTJOIN: (d, skip, ...a) => { const out = []; for (const v of cells(a)) { const s = str(v); if (s !== "" || !bool(skip)) out.push(s); } return out.join(str(d)); },
  FIND: (f, t, s) => { const i = str(t).indexOf(str(f), pos(s, 1) - 1); return i < 0 ? fail("#VALUE!") : i + 1; }, SEARCH: (f, t, s) => { const from = pos(s, 1) - 1, m = new RegExp(wild(str(f)).source.slice(1, -1), "i").exec(str(t).slice(from)); return m ? m.index + from + 1 : fail("#VALUE!"); },
  SUBSTITUTE: (t, a, b, n) => { const s = str(t), from = str(a), to = str(b); if (!from) return s; if (n === undefined) return s.split(from).join(to); let i = -1; for (let k = 0; k < num(n); k++) { i = s.indexOf(from, i + 1); if (i < 0) return s; } return s.slice(0, i) + to + s.slice(i + from.length); },
  REPLACE: (t, s, n, w) => { const x = str(t), at = pos(s) - 1; return x.slice(0, at) + str(w) + x.slice(at + pos(n)); }, REPT: (t, n) => { const k = pos(n), s = str(t); return k * s.length > 32767 ? fail("#VALUE!") : s.repeat(k); }, EXACT: (a, b) => str(a) === str(b), CHAR: (n) => String.fromCharCode(num(n)), CODE: (t) => str(t).charCodeAt(0) || fail("#VALUE!"), UNICHAR: (n) => String.fromCodePoint(num(n)), UNICODE: (t) => str(t).codePointAt(0) ?? fail("#VALUE!"),
  VALUE: (x) => num(x), TEXT: (v, f) => format(check(v) === null ? 0 : typeof v === "string" ? readNumber(v)?.v ?? v : v, str(f)).text, T: (v) => (typeof check(v) === "string" ? v : ""), N: (v) => (typeof check(v) === "number" ? v : v === true ? 1 : 0),
  TODAY: () => Math.floor(now()), NOW: now, DATE: (y, m, d) => { let Y = Math.trunc(num(y)); if (Y < 1900) Y += 1900; const t = new Date(Date.UTC(Y, Math.trunc(num(m)) - 1, Math.trunc(num(d)))); return t.getUTCFullYear() < 1900 || t.getUTCFullYear() > 9999 ? fail("#NUM!") : toSerial(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); },
  TIME: (h, m, s) => ((num(h) * 3600 + num(m) * 60 + num(s)) / 86400) % 1, DATEVALUE: (t) => Math.floor(readNumber(str(t))?.v ?? fail("#VALUE!")), TIMEVALUE: (t) => (readNumber(str(t))?.v ?? fail("#VALUE!")) % 1,
  YEAR: each((v) => parts(v).y), MONTH: each((v) => parts(v).m), DAY: each((v) => parts(v).d), HOUR: each((v) => Math.floor(clock(v) / 3600)), MINUTE: each((v) => Math.floor(clock(v) / 60) % 60), SECOND: each((v) => clock(v) % 60),
  WEEKDAY: each((v, k) => { const w = (day(v) + 6) % 7, t = k === undefined ? 1 : num(k); return t === 1 ? w + 1 : t === 2 ? ((w + 6) % 7) + 1 : t === 3 ? (w + 6) % 7 : t > 10 && t < 18 ? ((w - (t - 10) + 7) % 7) + 1 : fail("#NUM!"); }),
  ISOWEEKNUM: (v) => { const n = day(v), th = n - ((n + 5) % 7) + 3; return 1 + Math.floor((th - toSerial(toDate(th).getUTCFullYear(), 1, 1)) / 7); }, WEEKNUM: (v, k) => { const n = day(v), t = k === undefined ? 1 : num(k); if (t === 21) return F.ISOWEEKNUM(v); const jan = toSerial(parts(n).y, 1, 1), lead = t === 2 ? (jan + 5) % 7 : (jan + 6) % 7; return Math.floor((n - jan + lead) / 7) + 1; },
  EDATE: (v, m) => addMonths(v, m), EOMONTH: (v, m) => addMonths(v, m, true), DAYS: (a, b) => day(a) - day(b),
  DATEDIF: (a, b, u) => { const x = parts(a), y = parts(b), from = day(a), to = day(b); if (from > to) fail("#NUM!"); const months = (y.y - x.y) * 12 + y.m - x.m - (y.d < x.d ? 1 : 0); switch (str(u).toUpperCase()) { case "D": return to - from; case "M": return months; case "Y": return Math.floor(months / 12); case "YM": return months % 12; case "MD": return y.d >= x.d ? y.d - x.d : y.d + monthEnd(y.y, y.m - 1) - x.d; case "YD": return to - addMonths(a, Math.floor(months / 12) * 12); default: return fail("#NUM!"); } },
  NETWORKDAYS: (a, b, h) => { let x = day(a), y = day(b), n = 0; const off = holidays(h), sign = x > y ? -1 : 1; if (sign < 0) [x, y] = [y, x]; if (y - x > 1e6) fail("#NUM!"); for (let d = x; d <= y; d++) if (workday(d, off)) n++; return n * sign; }, WORKDAY: (a, n, h) => { let d = day(a), left = Math.trunc(num(n)); const off = holidays(h), step = Math.sign(left); if (Math.abs(left) > 1e6) fail("#NUM!"); while (left) { d += step; if (d < 1) fail("#NUM!"); if (workday(d, off)) left -= step; } return d; },
  PMT: (r, n, pv, fv, t) => tidy(payment(num(r), num(n), num(pv), num(fv ?? 0), num(t ?? 0))), FV: (r, n, p, pv, t) => tidy(future(num(r), num(n), num(p), num(pv ?? 0), num(t ?? 0))),
  PV: (r, n, p, fv, t) => { const R = num(r), N = num(n), P = num(p), V = num(fv ?? 0); return tidy(R ? -(P * (1 + R * num(t ?? 0)) * ((grow(R, N) - 1) / R) + V) / grow(R, N) : -(V + P * N)); }, NPER: (r, p, pv, fv, t) => { const R = num(r), P = num(p), V = num(pv), W = num(fv ?? 0); if (!R) return tidy(-(V + W) / P); const a = P * (1 + R * num(t ?? 0)); return tidy(Math.log((a - W * R) / (a + V * R)) / Math.log(1 + R)); },
  RATE: (n, p, pv, fv, t, g) => rate(num(n), num(p), num(pv), num(fv ?? 0), num(t ?? 0), g === undefined ? 0.1 : num(g)), IPMT: (r, k, n, pv, fv, t) => { const R = num(r), K = num(k), T = num(t ?? 0), P = payment(R, num(n), num(pv), num(fv ?? 0), T); if (K < 1 || K > num(n)) fail("#NUM!"); const i = K === 1 && T ? 0 : future(R, K - 1, P, num(pv), T) * R; return T && K > 1 ? i / (1 + R) : i; }, PPMT: (r, k, n, pv, fv, t) => F.PMT(r, n, pv, fv, t) - F.IPMT(r, k, n, pv, fv, t),
  NPV: (r, ...f) => npv(num(r), nums(f)), IRR: (f, g) => { const v = nums([f]); if (!v.some((x) => x > 0) || !v.some((x) => x < 0)) fail("#NUM!"); let a = g === undefined ? 0.1 : num(g), b = a + 0.01; for (let i = 0; i < 200; i++) { const fa = npv(a, v), fb = npv(b, v), c = b - (fb * (b - a)) / (fb - fa); if (!Number.isFinite(c)) break; if (Math.abs(c - b) < 1e-12) return c; a = b; b = Math.max(c, -0.9999); } return fail("#NUM!"); }, SLN: (c, s, l) => tidy((num(c) - num(s)) / num(l)),
  VLOOKUP: (k, t, c, near) => { const T = list(t), i = Math.trunc(num(c)) - 1; if (i < 0) fail("#VALUE!"); if (i >= T.cols) fail("#REF!"); return T.at(find(k, slice(T, 0, 0, T.rows, 1), near === undefined || bool(near) ? 1 : 0), i); }, HLOOKUP: (k, t, c, near) => { const T = list(t), i = Math.trunc(num(c)) - 1; if (i < 0) fail("#VALUE!"); if (i >= T.rows) fail("#REF!"); return T.at(i, find(k, slice(T, 0, 0, 1, T.cols), near === undefined || bool(near) ? 1 : 0)); },
  MATCH: (k, a, m) => find(k, a, m === undefined ? 1 : Math.sign(num(m))) + 1, LOOKUP: (k, a, b) => { const i = find(k, a, 1); return line(b ?? a).at(i); },
  INDEX: (a, r, c) => { const A = list(a); let i = pos(r, 0), j = c === undefined ? undefined : pos(c); if (j === undefined) { if (A.rows === 1 && A.cols > 1) { j = i; i = 1; } else j = A.cols === 1 ? 1 : 0; } if (i > A.rows || j > A.cols) fail("#REF!"); return i && j ? slice(A, i - 1, j - 1, 1, 1, true) : slice(A, i ? i - 1 : 0, j ? j - 1 : 0, i ? 1 : A.rows, j ? 1 : A.cols); },
  XLOOKUP: (k, a, b, none, mode, dir) => { const m = num(mode ?? 0); if (m && m !== 2) throw new Unknown("XLOOKUP"); if (dir !== undefined && num(dir) !== 1) throw new Unknown("XLOOKUP"); let i; try { i = find(k, a, 0, m === 2); } catch (e) { if (e instanceof Err && e.code === "#N/A" && none !== undefined) return none; throw e; } const B = list(b); return list(a).rows === 1 && list(a).cols > 1 ? slice(B, 0, i, B.rows, 1, B.rows === 1) : slice(B, i, 0, 1, B.cols, B.cols === 1); }, XMATCH: (k, a, m) => { if (m !== undefined && num(m)) throw new Unknown("XMATCH"); return find(k, a, 0, false) + 1; },
  ROWS: (a) => list(a).rows, COLUMNS: (a) => list(a).cols, TRANSPOSE: (a) => { const A = list(a); return new Arr(Array.from({ length: A.cols }, (_, c) => Array.from({ length: A.used }, (_, r) => A.at(r, c)))); },
  ADDRESS: (r, c, k) => { const t = k === undefined ? 1 : num(k); return `${t === 1 || t === 3 ? "$" : ""}${colName(num(c) - 1)}${t < 3 ? "$" : ""}${num(r)}`; },
  ISEVEN: (x) => Math.trunc(num(x)) % 2 === 0, ISODD: (x) => Math.trunc(num(x)) % 2 !== 0,
};
Object.assign(F, { "STDEV.S": F.STDEV, "STDEV.P": F.STDEVP, "VAR.S": F.VAR, "VAR.P": F.VARP, "MODE.SNGL": F.MODE, "PERCENTILE.INC": F.PERCENTILE, "QUARTILE.INC": F.QUARTILE, "RANK.EQ": F.RANK, "CEILING.MATH": F.CEILING, "FLOOR.MATH": F.FLOOR });
function slice(a, r, c, rows, cols, single) { if (single) return a.at(r, c); return a instanceof Range ? new Range(a.book, a.s, a.r0 + r, a.c0 + c, a.r0 + r + rows - 1, a.c0 + c + cols - 1) : new Arr(a.data.slice(r, r + rows).map((x) => x.slice(c, c + cols))); }

/** These decide by themselves which arguments to work out. */
const LAZY = {
  IF: (g, n) => (bool(first(g(0))) ? (n > 1 ? g(1) ?? 0 : true) : n > 2 ? g(2) ?? 0 : false),
  IFERROR: (g) => { const v = safely(() => first(g(0))); return v instanceof Err ? g(1) : v; }, IFNA: (g) => { const v = safely(() => first(g(0))); return v instanceof Err && v.code === "#N/A" ? g(1) : v; },
  IFS: (g, n) => { for (let i = 0; i + 1 < n; i += 2) if (bool(first(g(i)))) return g(i + 1); return fail("#N/A"); },
  SWITCH: (g, n) => { const v = check(first(g(0))); let i = 1; for (; i + 1 < n; i += 2) { const w = check(first(g(i))); if (rank(v) === rank(w) && compareValues(v, w) === 0) return g(i + 1); } return i < n ? g(i) : fail("#N/A"); },
  CHOOSE: (g, n) => { const i = Math.trunc(num(first(g(0)))); return i > 0 && i < n ? g(i) : fail("#VALUE!"); },
  ISERROR: (g) => safely(() => first(g(0))) instanceof Err, ISERR: (g) => { const v = safely(() => first(g(0))); return v instanceof Err && v.code !== "#N/A"; }, ISNA: (g) => safely(() => first(g(0)))?.code === "#N/A",
  ISBLANK: (g) => safely(() => first(g(0))) === null, ISNUMBER: (g) => typeof safely(() => first(g(0))) === "number", ISTEXT: (g) => typeof safely(() => first(g(0))) === "string", ISNONTEXT: (g) => typeof safely(() => first(g(0))) !== "string", ISLOGICAL: (g) => typeof safely(() => first(g(0))) === "boolean",
};
/** Functions that take one plain value where a block of cells is given: use the first or the one beside the formula. */
const BLOCKS = new Set("SUM AVERAGE PRODUCT MIN MAX COUNT COUNTA COUNTBLANK MEDIAN MODE STDEV STDEVP VAR VARP LARGE SMALL PERCENTILE QUARTILE RANK SUMSQ SUMPRODUCT SUMIF COUNTIF AVERAGEIF SUMIFS COUNTIFS AVERAGEIFS MINIFS MAXIFS SUBTOTAL AND OR XOR CONCAT TEXTJOIN NETWORKDAYS WORKDAY NPV IRR VLOOKUP HLOOKUP MATCH LOOKUP INDEX XLOOKUP XMATCH ROWS COLUMNS TRANSPOSE GCD LCM STDEV.S STDEV.P VAR.S VAR.P MODE.SNGL PERCENTILE.INC QUARTILE.INC RANK.EQ".split(" "));
export const FUNCTIONS = [...Object.keys(F), ...Object.keys(LAZY), "ROW", "COLUMN"].filter((n) => !n.includes("0") || n === "LOG10").sort();
/** Newer functions carry a prefix inside .xlsx files. */
const NEWER = "CONCAT TEXTJOIN IFS SWITCH MAXIFS MINIFS IFNA XLOOKUP XMATCH DAYS ISOWEEKNUM XOR UNICHAR UNICODE STDEV.S STDEV.P VAR.S VAR.P MODE.SNGL PERCENTILE.INC QUARTILE.INC RANK.EQ CEILING.MATH FLOOR.MATH NETWORKDAYS.INTL FILTER SORT UNIQUE SEQUENCE LET LAMBDA".split(" ");
const PREFIX = new RegExp(String.raw`("(?:[^"]|"")*"|'(?:[^']|'')*'!)|(?<![\p{L}\p{N}_.])(${NEWER.map((n) => n.replace(".", "\\.")).join("|")})(?=\s*\()`, "giu");
export const toFile = (f) => f.replace(PREFIX, (all, quoted, name) => quoted ?? `_xlfn.${/^(FILTER|SORT)$/i.test(name) ? "_xlws." : ""}${name.toUpperCase()}`);
export const fromFile = (f) => f.replace(/("(?:[^"]|"")*")|_xlfn\.(?:_xlws\.)?/g, (_, quoted) => quoted ?? "");

const known = new Map();
function read(src) {
  let e = known.get(src);
  if (!e) {
    try { const tree = parse(src); const refs = []; (function walk(n) { if (n.k === "ref" || n.k === "name") refs.push(n); n.args?.forEach(walk); for (const x of [n.l, n.r, n.e]) if (x) walk(x); })(tree); e = { tree, refs }; } catch (error) { if (!(error instanceof Err || error instanceof Unknown)) throw error; e = { error }; }
    if (known.size > 50000) known.clear();
    known.set(src, e);
  }
  return e;
}
/** Whether a formula can be read at all. @returns {string} what is wrong, or "" */
export function problem(src) { const { error } = read(src); return !error ? "" : "This formula can't be read. Check the brackets, quotes and commas."; }

// ---------- working out a workbook ----------
/** sheets: [{name, rows: sparse rows of sparse cells {v, f, was}}]; names: Map of lower-case name -> formula text */
export class Book {
  constructor(sheets, names = new Map()) { this.sheets = sheets; this.names = names; this.done = new Map(); this.open = new Set(); this.unsure = new Set(); }
  index(name) { const i = this.sheets.findIndex((s) => s.name.toLowerCase() === name.toLowerCase()); return i < 0 ? fail("#REF!") : i; }
  key(s, r, c) { return (r * MAX_COLS + c) * 1024 + s; }
  range(ref, s) {
    if (ref.sheet !== undefined) s = this.index(ref.sheet);
    const { a, b = a, kind } = ref;
    const top = kind === "cols" ? 0 : Math.min(a.r, b.r), bottom = kind === "cols" ? MAX_ROWS - 1 : Math.max(a.r, b.r);
    return new Range(this, s, top, kind === "rows" ? 0 : Math.min(a.c, b.c), bottom, kind === "rows" ? MAX_COLS - 1 : Math.max(a.c, b.c));
  }
  /** The value of a cell: null, number, text, boolean or Err. */
  value(s, r, c) {
    const cell = this.sheets[s]?.rows[r]?.[c];
    if (!cell) return null;
    if (cell.f === undefined) return cell.v ?? null;
    const key = this.key(s, r, c);
    if (this.done.has(key)) return this.done.get(key);
    if (this.open.has(key)) return err("#CIRC!");
    // Work through what the cell needs with a list of our own: long chains would overflow the call stack.
    const todo = [{ s, r, c, key }];
    while (todo.length) {
      const top = todo.at(-1);
      if (this.done.has(top.key)) { todo.pop(); continue; }
      const f = this.sheets[top.s].rows[top.r][top.c];
      if (!top.seen) { top.seen = true; this.open.add(top.key); if (!f.kept) this.needs(f.f, top.s, todo); if (todo.at(-1) !== top) continue; }
      this.done.set(top.key, this.work(f, top));
      this.open.delete(top.key);
      todo.pop();
    }
    return this.done.get(key);
  }
  needs(src, s, todo, depth = 0) {
    for (const ref of read(src).refs ?? []) {
      if (ref.k === "name") { const f = this.names.get(ref.name.toLowerCase()); if (f && depth < 8) this.needs(f, s, todo, depth + 1); continue; }
      const q = safely(() => this.range(ref, s));
      if (q instanceof Err) continue;
      const rows = this.sheets[q.s].rows;
      for (let r = q.r0; r <= Math.min(q.r1, rows.length - 1); r++) {
        const row = rows[r];
        if (!row) continue;
        for (let c = q.c0; c <= Math.min(q.c1, row.length - 1); c++) if (row[c]?.f !== undefined) { const key = this.key(q.s, r, c); if (!this.done.has(key) && !this.open.has(key)) todo.push({ s: q.s, r, c, key }); }
      }
    }
  }
  work(cell, at) {
    try {
      if (cell.kept) throw new Unknown("array");
      const { tree, error } = read(cell.f);
      if (error) throw error;
      const v = this.plain(this.eval(tree, at), at);
      if (typeof v === "number" && !Number.isFinite(v)) return err("#NUM!");
      return v ?? 0;
    } catch (e) {
      if (e instanceof Err) return e;
      if (e instanceof RangeError) return err("#NUM!");
      if (!(e instanceof Unknown)) throw e;
      if (cell.was === undefined) return err("#NAME?");
      this.unsure.add(at.key); // the value saved by the app that made the file
      return cell.was;
    }
  }
  plain(v, at) {
    if (!many(v)) return v;
    if (v instanceof Range && (v.rows > 1 || v.cols > 1)) { // the cell of the block that lies beside the formula
      if (v.cols === 1 && at.r >= v.r0 && at.r <= v.r1) return this.value(v.s, at.r, v.c0);
      if (v.rows === 1 && at.c >= v.c0 && at.c <= v.c1) return this.value(v.s, v.r0, at.c);
    }
    return v.at(0, 0);
  }
  eval(n, at) {
    switch (n.k) {
      case "lit": return n.v;
      case "arr": return new Arr(n.rows);
      case "ref": { const q = this.range(n, at.s); return n.kind === "cells" && !n.b ? q.at(0, 0) : q; }
      case "name": { const f = this.names.get(n.name.toLowerCase()); if (f === undefined) { if (/[[\]]/.test(n.name)) throw new Unknown(n.name); return fail("#NAME?"); } const e = read(f); if (e.error || (this.depth = (this.depth ?? 0) + 1) > 20) { this.depth = 0; throw e.error ?? err("#REF!"); } try { return this.eval(e.tree, at); } finally { this.depth--; } }
      case "neg": { const v = this.eval(n.e, at); return many(v) ? spread(v, null, (x) => -num(x)) : -num(v); }
      case "pct": { const v = this.eval(n.e, at); return many(v) ? spread(v, null, (x) => num(x) / 100) : num(v) / 100; }
      case "bin": { const a = this.eval(n.l, at), b = this.eval(n.r, at); return many(a) || many(b) ? spread(a, b, (x, y) => binary(n.op, x, y)) : binary(n.op, a, b); }
    }
    if (n.name === "ROW" || n.name === "COLUMN") {
      const x = n.args[0];
      if (!x) return (n.name === "ROW" ? at.r : at.c) + 1;
      if (x.k !== "ref") fail("#VALUE!");
      const q = this.range(x, at.s);
      return (n.name === "ROW" ? q.r0 : q.c0) + 1;
    }
    if (LAZY[n.name]) return LAZY[n.name]((i) => (i < n.args.length ? this.eval(n.args[i], at) : fail("#N/A")), n.args.length);
    const f = Object.hasOwn(F, n.name) && F[n.name];
    if (!f) throw new Unknown(n.name);
    if (n.args.length < Math.min(f.length, 1)) fail("#N/A");
    const args = n.args.map((a) => { const v = this.eval(a, at); return v === null && a.k === "lit" ? (BLOCKS.has(n.name) ? 0 : null) : v; });
    return f(...args);
  }
}

/** What someone typed, as a cell. @returns {{v?, f?, fmt?}|null} null for nothing */
export function typed(text, code = "General") {
  if (text === "") return null;
  if (code === "@") return { v: text };
  if (/^[=+]./.test(text) && !(text[0] === "+" && readNumber(text))) return { f: text.slice(1).trim() };
  if (text.startsWith("'")) return { v: text.slice(1) };
  if (/^(true|false)$/i.test(text.trim())) return { v: /^t/i.test(text.trim()) };
  const n = readNumber(text);
  if (!n) return { v: text };
  if (code.includes("%") && !n.fmt) return { v: Number(`${n.v}e-2`) || 0 };
  return { v: n.v, fmt: n.fmt };
}
/** The text to put in the editor for a cell. */
export function editable(cell, code = "General") {
  if (!cell) return "";
  if (cell.f !== undefined) return `=${cell.f}`;
  const v = cell.v;
  if (v === null || v === undefined) return "";
  if (typeof v === "number") {
    if (isDate(code)) return format(v, v % 1 ? (v < 1 ? "h:mm:ss" : "yyyy-mm-dd h:mm:ss") : "yyyy-mm-dd").text;
    if (code.includes("%")) return `${+(v * 100).toPrecision(15)}%`;
    return String(v);
  }
  if (typeof v === "string") { const t = code === "@" ? null : typed(v); return t && !(t.v === v && t.f === undefined) ? `'${v}` : v; }
  return v instanceof Err ? v.code : v ? "TRUE" : "FALSE";
}
