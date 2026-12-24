// Spreadsheet number formats: turns a value and a format code into the text a cell shows.
export const BUILTIN = {
  0: "General", 1: "0", 2: "0.00", 3: "#,##0", 4: "#,##0.00", 9: "0%", 10: "0.00%", 11: "0.00E+00", 12: "# ?/?", 13: "# ??/??",
  14: "yyyy-mm-dd", 15: "d-mmm-yy", 16: "d-mmm", 17: "mmm-yy", 18: "h:mm AM/PM", 19: "h:mm:ss AM/PM", 20: "h:mm", 21: "h:mm:ss", 22: "yyyy-mm-dd h:mm",
  37: "#,##0 ;(#,##0)", 38: "#,##0 ;[Red](#,##0)", 39: "#,##0.00;(#,##0.00)", 40: "#,##0.00;[Red](#,##0.00)", 45: "mm:ss", 46: "[h]:mm:ss", 47: "mm:ss.0", 48: "##0.0E+0", 49: "@",
};
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const COLORS = { black: "#000000", red: "#E24A4A", green: "#2E9E5B", blue: "#3D7BE0", yellow: "#C79A00", magenta: "#C04AC0", cyan: "#1FA3B5", white: "#FFFFFF" };
const DAY = 864e5;

/** Day numbers count from 1899-12-30. Before March 1900 they are off by one on purpose, as in every spreadsheet app. */
export const toDate = (serial) => new Date(Math.round((serial + (serial < 60 ? 1 : 0)) * 86400) * 1000 + Date.UTC(1899, 11, 30));
export const toSerial = (y, m, d) => { const n = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / DAY); return n <= 60 ? n - 1 : n; };

export function general(n) {
  if (Number.isInteger(n) && Math.abs(n) < 1e15) return String(n);
  const size = Math.abs(n);
  if (size >= 1e15 || (size < 1e-9 && size > 0)) return n.toExponential(5).replace(/\.?0+e/, "e").replace("e", "E").replace(/E([+-])(\d)$/, "E$10$2");
  return String(+n.toPrecision(11));
}

const parsed = new Map();
function split(code) {
  const sections = [[]];
  let color = [];
  let cond = [];
  for (let i = 0; i < code.length;) {
    const rest = code.slice(i);
    const at = sections.length - 1;
    const push = (t) => sections[at].push(t);
    let m;
    if (rest[0] === ";") { sections.push([]); i++; continue; }
    if (rest[0] === '"') { const e = code.indexOf('"', i + 1); push({ text: code.slice(i + 1, e < 0 ? undefined : e) }); i = e < 0 ? code.length : e + 1; continue; }
    if (rest[0] === "\\") { push({ text: rest[1] ?? "" }); i += 2; continue; }
    if (rest[0] === "_") { push({ text: " " }); i += 2; continue; }
    if (rest[0] === "*") { i += 2; continue; }
    if ((m = /^\[([^\]]*)\]/.exec(rest))) {
      const c = m[1];
      const money = /^\$([^-]*)/.exec(c);
      if (/^(h+|m+|s+)$/i.test(c)) push({ total: c[0].toLowerCase(), width: c.length });
      else if (money) push({ text: money[1] });
      else if (COLORS[c.toLowerCase()]) color[at] = COLORS[c.toLowerCase()];
      else { const test = /^(<=|>=|<>|<|>|=)(-?[\d.]+)$/.exec(c); if (test) cond[at] = { op: test[1], n: +test[2] }; }
      i += m[0].length; continue;
    }
    if ((m = /^General/i.exec(rest))) { push({ general: true }); i += 7; continue; }
    if ((m = /^(AM\/PM|A\/P)/i.exec(rest))) { push({ half: m[0].length > 3 ? ["AM", "PM"] : ["A", "P"] }); i += m[0].length; continue; }
    if ((m = /^(y+|m+|d+|h+|s+)/i.exec(rest))) { push({ date: m[0][0].toLowerCase(), width: m[0].length }); i += m[0].length; continue; }
    if ((m = /^\.(0+)/.exec(rest)) && ["s"].includes(sections[at].findLast((t) => t.date || t.total)?.date)) { push({ fraction: m[1].length }); i += m[0].length; continue; }
    if ((m = /^E([+-])(0+)/i.exec(rest))) { push({ exp: m[2].length, plus: m[1] === "+" }); i += m[0].length; continue; }
    if (rest[0] === "@") { push({ at: true }); i++; continue; }
    if (rest[0] === "%") { push({ percent: true }); i++; continue; }
    if ((m = /^[0#?]+(?:[0#?,]*[0#?])?,*(?:\.[0#?]*)?,*|^\.[0#?]+/.exec(rest))) { push({ digits: m[0] }); i += m[0].length; continue; }
    push({ text: rest[0] }); i++;
  }
  return sections.map((tokens, n) => {
    // "m" means minutes next to hours or seconds, months elsewhere.
    const times = tokens.filter((t) => t.date || t.total);
    times.forEach((t, k) => { if (t.date === "m" && t.width < 3 && ("h" === (times[k - 1]?.date ?? times[k - 1]?.total) || "s" === times[k + 1]?.date)) t.date = "min"; });
    return { tokens, color: color[n], cond: cond[n], dated: times.length > 0, half: tokens.some((t) => t.half) };
  });
}
const read = (code) => { let f = parsed.get(code); if (!f) parsed.set(code, f = split(code)); return f; };
export const isDate = (code) => code !== "General" && !!read(code)[0]?.dated;

const group = (digits) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

function number(n, pattern) {
  const scaled = /,+$/.exec(pattern.replace(/\..*/, "")) || /,+$/.exec(pattern);
  if (scaled) { n /= 1000 ** scaled[0].length; }
  const [whole, part = ""] = pattern.split(".");
  const places = part.replace(/,/g, "").length;
  let [int, frac = ""] = (n < 1e21 ? n.toFixed(Math.min(places, 20)) : BigInt(Math.round(n)).toString()).split(".");
  // toFixed rounds the binary value; spreadsheets round the 15 digits people see (1.005 -> 1.01).
  if (n < 1e15 && places < 15) { const up = Number(`${Math.round(Number(`${Number(n.toPrecision(15))}e${places}`))}e-${places}`); if (Number.isFinite(up)) [int, frac = ""] = up.toFixed(places).split("."); }
  const least = (whole.replace(/,/g, "").match(/0/g) || []).length;
  if (int === "0" && !least) int = "";
  int = int.padStart(least, "0");
  if (/[0#?],[0#?]/.test(whole)) int = group(int);
  let keep = part.replace(/,/g, "").replace(/[#?]+$/, "").length;
  while (frac.length > keep && frac.endsWith("0")) frac = frac.slice(0, -1);
  return int + (frac || (pattern.includes(".") && places) ? (frac ? `.${frac}` : pattern.replace(/,/g, "").endsWith(".") ? "." : "") : "");
}

function fraction(n, most) {
  let best = [0, 1];
  for (let d = 1; d <= most; d++) { const t = Math.round(n * d); if (Math.abs(n - t / d) < Math.abs(n - best[0] / best[1]) - 1e-12) best = [t, d]; }
  return best;
}

/** @returns {{text: string, color?: string}} */
export function format(value, code = "General") {
  if (value === null || value === undefined) return { text: "" };
  if (typeof value === "boolean") return { text: value ? "TRUE" : "FALSE" };
  const sections = read(code);
  if (typeof value === "string") {
    const s = sections[3] ?? sections.find((x) => x.tokens.some((t) => t.at));
    if (!s) return { text: value };
    return { text: s.tokens.map((t) => (t.at ? value : t.text ?? "")).join(""), color: s.color };
  }
  let n = value;
  let s;
  const tested = sections.find((x) => x.cond);
  if (tested) {
    const ok = ({ op, n: k }) => op === "<" ? n < k : op === ">" ? n > k : op === "<=" ? n <= k : op === ">=" ? n >= k : op === "=" ? n === k : n !== k;
    s = sections.find((x) => x.cond && ok(x.cond)) ?? sections.findLast((x) => !x.cond) ?? sections[0];
  } else {
    const zero = !s && sections.length > 2 && n === 0;
    s = zero ? sections[2] : n < 0 && sections.length > 1 ? sections[1] : sections[0];
    if (n < 0 && s === sections[1]) n = -n;
  }
  if (!s.tokens.length) return { text: "", color: s.color };
  if (s.dated) {
    if (n < 0 || n > 2958466) return { text: "########" };
    const fine = s.tokens.find((t) => t.fraction)?.fraction ?? 0;
    const seconds = Math.round(n * 86400 * 10 ** fine) / 10 ** fine;
    const d = toDate(Math.floor(seconds) / 86400);
    const pad = (v, w) => String(v).padStart(Math.min(w, 2), "0");
    return { color: s.color, text: s.tokens.map((t) => {
      if (t.total) return String(Math.floor(seconds / { h: 3600, m: 60, s: 1 }[t.total])).padStart(t.width, "0");
      if (t.half) return t.half[d.getUTCHours() < 12 ? 0 : 1];
      if (t.fraction) return `.${(seconds % 1).toFixed(t.fraction).split(".")[1] ?? "0"}`;
      switch (t.date) {
        case "y": return t.width > 2 ? String(d.getUTCFullYear()).padStart(4, "0") : pad(d.getUTCFullYear() % 100, 2);
        case "m": return t.width === 5 ? MONTHS[d.getUTCMonth()][0] : t.width > 3 ? MONTHS[d.getUTCMonth()] : t.width === 3 ? MONTHS[d.getUTCMonth()].slice(0, 3) : pad(d.getUTCMonth() + 1, t.width);
        case "d": return t.width > 3 ? DAYS[d.getUTCDay()] : t.width === 3 ? DAYS[d.getUTCDay()].slice(0, 3) : pad(d.getUTCDate(), t.width);
        case "h": return pad(s.half ? d.getUTCHours() % 12 || 12 : d.getUTCHours(), t.width);
        case "min": return pad(d.getUTCMinutes(), t.width);
        case "s": return pad(d.getUTCSeconds(), t.width);
        default: return t.text ?? t.digits ?? "";
      }
    }).join("") };
  }
  const minus = n < 0;
  n = Math.abs(n);
  for (const t of s.tokens) if (t.percent) n *= 100;
  const slots = s.tokens.filter((t) => t.digits);
  const exp = s.tokens.find((t) => t.exp);
  let power = 0;
  if (exp && n) { power = Math.floor(Math.log10(n) + 1e-12); n /= 10 ** power; if (+n.toFixed((slots[0]?.digits.split(".")[1] ?? "").length) >= 10) { n /= 10; power++; } }
  const slash = s.tokens.findIndex((t) => t.text === "/");
  if (slash > 0 && slots.length > 1) { // fractions such as "# ?/?"
    const under = s.tokens.slice(slash).find((t) => t.digits || /\d/.test(t.text ?? ""));
    const split = slots.length > 2;
    let whole = split ? Math.floor(n + 1e-12) : 0;
    let [top, bottom] = fraction(n - whole, 10 ** (under?.digits?.length ?? 1) - 1);
    if (split && top === bottom) { whole++; top = 0; }
    return { color: s.color, text: `${minus ? "-" : ""}${split && (whole || !top) ? whole : ""}${split && top && whole ? " " : ""}${top || !split ? `${top}/${bottom}` : ""}` };
  }
  let used = false;
  const text = s.tokens.map((t) => {
    if (t.general) return general(n);
    if (t.digits) { if (used) return ""; used = true; return number(n, t.digits); }
    if (t.exp) return `E${power < 0 ? "-" : t.plus ? "+" : ""}${String(Math.abs(power)).padStart(t.exp, "0")}`;
    if (t.percent) return "%";
    if (t.at) return general(n);
    return t.text ?? "";
  }).join("");
  return { text: minus && /[1-9]/.test(text) ? `-${text}` : text, color: s.color };
}

/** One more or one fewer digit behind the point. */
export function decimals(code, by, value) {
  let base = code === "General" ? "0" : code;
  if (code === "General" && typeof value === "number") { const shown = general(value).split(".")[1]; if (shown && !/E/.test(shown)) base = `0.${"0".repeat(shown.length)}`; }
  if (isDate(base) || base === "@") return code;
  return base.replace(/(?<!E[+-]0*)([0#?])(\.[0#?]+)?(?![0#?,.])/g, (_, d, part = "") => {
    const n = Math.max(0, Math.min(10, (part ? part.length - 1 : 0) + by));
    return d + (n ? `.${"0".repeat(n)}` : "");
  });
}
