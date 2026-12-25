// Comma, semicolon and tab separated files. Numbers become numbers only when nothing is lost by it,
// and cells nobody touched are written back exactly as they were (007 stays 007).
import { Err, readNumber } from "./calc.js";
import { emptySheet } from "./xlsx.js";
import { format } from "./numfmt.js";

export function parseCsv(text, delimiter) {
  const rows = [];
  let row = [], field = "", quoted = false, was = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) { if (ch !== '"') field += ch; else if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; }
    else if (ch === '"' && field === "" && !was) { quoted = true; was = true; }
    else if (ch === delimiter) { row.push([field, was]); field = ""; was = false; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push([field, was]); rows.push(row); row = []; field = ""; was = false; }
    else field += ch;
  }
  if (field !== "" || was || row.length) { row.push([field, was]); rows.push(row); }
  return rows;
}
function guess(text, name) {
  if (/\.tsv$/i.test(name)) return "\t";
  const head = text.slice(0, 20000);
  const score = (d) => { const n = parseCsv(head, d).slice(0, 20).map((r) => r.length); return n[0] > 1 && n.slice(0, -1).every((x) => x === n[0]) ? 1000 + n[0] : n[0]; };
  return [",", ";", "\t", "|"].map((d) => [d, score(d)]).sort((a, b) => b[1] - a[1])[0][0];
}
export function decodeText(bytes) {
  if (bytes[0] === 0xFF && bytes[1] === 0xFE) return { text: new TextDecoder("utf-16le").decode(bytes), kind: "utf-16le" };
  const bom = bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF;
  try { return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes), kind: bom ? "utf-8-bom" : "utf-8" }; } catch { return { text: new TextDecoder("windows-1252").decode(bytes), kind: "utf-8" }; }
}
export function openCsv(bytes, name) {
  const { text, kind } = decodeText(bytes);
  const delimiter = guess(text, name);
  const all = parseCsv(text, delimiter), width = Math.max(1, ...all.map((r) => r.length));
  if (all.length > 1048576) throw new Error("This file has more rows than a spreadsheet can hold.");
  const rows = [];
  all.forEach((fields, r) => {
    const out = [];
    fields.forEach(([t, q], c) => {
      if (t === "") return;
      const n = !q && /^-?(0|[1-9]\d*)(\.\d+)?$/.test(t) && t.replace(/\D/g, "").length < 16 ? readNumber(t) : null;
      out[c] = { v: n ? n.v : t, raw: q ? `"${t.replace(/"/g, '""')}"` : t };
    });
    rows[r] = out;
  });
  return { sheet: { ...emptySheet((name.replace(/\.\w+$/, "").replace(/[\\/?*[\]:']/g, " ").trim() || "Sheet1").slice(0, 31), 1), rows }, format: { delimiter, kind, eol: /\r\n/.test(text) ? "\r\n" : "\n", last: /[\r\n]$/.test(text) || !text, width, widths: all.map((r) => r.length) } };
}
export function saveCsv(sheet, valueAt, codeOf, { delimiter = ",", kind = "utf-8", eol = "\n", last = true, widths = [] } = {}) {
  const lines = [];
  let end = sheet.rows.length;
  while (end > 0 && !sheet.rows[end - 1]?.some((c) => c && (c.f !== undefined || (c.v ?? null) !== null))) end--;
  let wide = 1;
  sheet.rows.forEach((row) => row?.forEach((c, k) => { if (c && (c.f !== undefined || (c.v ?? null) !== null)) wide = Math.max(wide, k + 1); }));
  for (let r = 0; r < end; r++) {
    const row = sheet.rows[r] ?? [], out = [];
    let used = 0;
    row.forEach((c, k) => { if (c && (c.f !== undefined || (c.v ?? null) !== null)) used = k + 1; });
    const n = Math.max(used, widths[r] ?? wide);
    for (let c = 0; c < n; c++) {
      const cell = row[c];
      if (cell?.raw !== undefined) { out.push(cell.raw); continue; }
      const v = valueAt(r, c);
      const text = v === null ? "" : v instanceof Err ? v.code : typeof v === "string" ? v : typeof v === "number" ? (/[ymdhs]/i.test(codeOf(cell).replace(/"[^"]*"|\[[^\]]*\]|General/g, "")) ? format(v, codeOf(cell)).text : String(v)) : v ? "TRUE" : "FALSE";
      out.push(text.includes(delimiter) || /["\n\r]|^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);
    }
    lines.push(out.join(delimiter));
  }
  const text = lines.join(eol) + (last && lines.length ? eol : "");
  if (kind === "utf-16le") { const out = new Uint8Array(text.length * 2 + 2), v = new DataView(out.buffer); v.setUint16(0, 0xFEFF, true); for (let i = 0; i < text.length; i++) v.setUint16(i * 2 + 2, text.charCodeAt(i), true); return out; }
  return new TextEncoder().encode((kind === "utf-8-bom" ? "\ufeff" : "") + text);
}
