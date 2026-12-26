// Reading and changing the text of a note. No screen and no files here, so all of it can be tested.
// The phone has its own copy of the reminder part (android/.../Remind.java); shared/cases.json keeps both equal.

const pad = (n) => String(n).padStart(2, "0");
export const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const stampOf = (d) => `${dayOf(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const baseOf = (p) => p.slice(p.lastIndexOf("/") + 1);
export const dirOf = (p) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
export const nameOf = (p) => baseOf(p).replace(/\.md$/i, "");
export const join = (dir, name) => (dir ? `${dir}/${name}` : name);

/** The characters links and Android's storage cannot hold in a file name. */
export const cleanName = (s) => s.replace(/[\\/:*?"<>|#^[\]\u0000-\u001f]/g, " ").replace(/\s+/g, " ").replace(/^[\s.]+|[\s.]+$/g, "").slice(0, 120).trim();

// ---------- properties (YAML between --- lines) ----------
/** Where the properties end: { end: first character after them, from, to: the lines between }. */
export function frontMatter(text) {
  const m = /^---[ \t]*\r?\n([\s\S]*?)(?:\r?\n)?^---[ \t]*(?:\r?\n|$)/m.exec(text);
  if (!m || m.index !== 0) return null;
  const from = text.indexOf("\n") + 1;
  return { end: m[0].length, from, to: from + m[1].length, body: m[1] };
}
const unquote = (v) => v.trim().replace(/^(["'])(.*)\1$/, "$2");

/** One plain property, or "" when it is missing or not a single value. */
export function getProp(text, key) {
  const f = frontMatter(text);
  if (!f) return "";
  const m = new RegExp(`^${key}:[ \\t]*(.*?)[ \\t]*\\r?$`, "m").exec(f.body);
  return m ? unquote(m[1]) : "";
}
/** Set properties; null removes one. Every other line stays exactly as it was. */
export function setProps(text, changes) {
  const f = frontMatter(text);
  let lines = f ? (f.body ? f.body.split("\n") : []) : [];
  for (const [key, value] of Object.entries(changes)) {
    const at = lines.findIndex((l) => l.startsWith(`${key}:`));
    let after = at + 1;
    while (at >= 0 && after < lines.length && /^(\s+\S|-\s)/.test(lines[after])) after++; // a list below the key belongs to it
    const line = value === null ? [] : [`${key}: ${value}`];
    if (at >= 0) lines.splice(at, after - at, ...line);
    else lines.push(...line);
  }
  const rest = f ? text.slice(f.end) : text;
  if (!lines.length) return rest;
  return `---\n${lines.join("\n")}\n---\n${rest}`;
}
/** A property that may be a list: `tags: a, b`, `tags: [a, b]` or lines with dashes. */
export function listProp(text, key) {
  const f = frontMatter(text);
  if (!f) return [];
  const lines = f.body.split(/\r?\n/), at = lines.findIndex((l) => l.startsWith(`${key}:`));
  if (at < 0) return [];
  const inline = lines[at].slice(key.length + 1).trim();
  const items = inline ? inline.replace(/^\[|\]$/g, "").split(",") : [];
  if (!inline) for (let i = at + 1; i < lines.length && /^\s*-\s/.test(lines[i]); i++) items.push(lines[i].replace(/^\s*-\s+/, ""));
  return items.map(unquote).filter(Boolean);
}

/** The page icon: `icon: 🌿`. Names of icon packs (plain letters) are for other apps and are left alone. */
export function iconOf(text) {
  const v = getProp(text, "icon");
  return v.length <= 12 && /[^\x00-\x7f]/.test(v) ? v : "";
}
/** The picture a property means: `"[[Rose.png]]"` or `Media/Rose.png`. Web addresses give "", because nothing is fetched. */
export function pictureIn(value) {
  const v = String((Array.isArray(value) ? value[0] : value) ?? "").trim().replace(/^!?\[\[([^\]|#]*).*\]\]$/, "$1").trim();
  return /\.(png|jpe?g|gif|webp|svg|avif)$/i.test(v) && !/^([a-z][\w+.-]*:|\/\/)/i.test(v) ? v : "";
}
export const coverOf = (text) => pictureIn(getProp(text, "cover"));

// ---------- links, tags, headings, tasks ----------
/** The same text with code and properties blanked, so nothing inside them counts as a link or a tag. */
export function plain(text) {
  const blank = (s) => s.replace(/[^\n]/g, " ");
  const f = frontMatter(text);
  const t = f ? blank(text.slice(0, f.end)) + text.slice(f.end) : text;
  return t.replace(/^([ \t>]*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t>]*\2[`~]*[ \t]*$|(?![\s\S]))/gm, blank).replace(/(`+)(?!`)[^\n]*?[^`]\1(?!`)/g, blank);
}
const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

/** Every link to a note or file in the vault, with its place in the text. */
export function linksIn(text) {
  const t = plain(text), out = [];
  for (const m of t.matchAll(/(!?)\[\[([^[\]\n|#]*)(#[^[\]\n|]*)?(?:\|([^[\]\n]*))?\]\]/g)) {
    out.push({ at: m.index, end: m.index + m[0].length, embed: !!m[1], target: m[2].trim().replace(/\\$/, ""), head: m[3] || "", alias: m[4] ?? null, wiki: true });
  }
  for (const m of t.matchAll(/(!?)\[([^\]\n]*)\]\(<?([^)>\s]+(?: [^)>"]+)*)>?(?: +"[^"]*")?\)/g)) {
    if (/^[a-z][\w+.-]*:|^#|^\/\//i.test(m[3])) continue; // an address, not a file
    const [target, head] = decode(m[3]).split("#");
    out.push({ at: m.index, end: m.index + m[0].length, embed: !!m[1], target, head: head ? `#${head}` : "", alias: m[2], wiki: false });
  }
  return out.sort((a, b) => a.at - b.at);
}
const TAG = /(^|[\s(>,;])#([\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*)/gu;
export function tagsIn(text) {
  const out = new Set(listProp(text, "tags").map((t) => t.replace(/^#/, "")));
  for (const m of plain(text).matchAll(TAG)) out.add(m[2]);
  return [...out];
}
export function headingsIn(text) {
  return [...plain(text).matchAll(/^(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/gm)].map((m) => ({ level: m[1].length, text: text.slice(m.index + m[1].length, m.index + m[0].length).replace(/^[ \t]+|[ \t]+#*[ \t]*$/g, ""), at: m.index }));
}
const TASK = /^([ \t>]*(?:[-*+]|\d+[.)])[ \t]+\[)([^\]\n])(\][ \t]+)(.*\S)\s*$/;
/** When a task is due: 📅 2026-12-30, or with a time, 📅 2026-12-30 14:00-15:00. */
export const DUE = /\s*(?:📅\s*|\bdue:\s*)(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2})(?:-(\d{2}:\d{2}))?)?/u;
export function tasksIn(text) {
  const real = text.split("\n");
  return plain(text).split("\n").flatMap((l, line) => {
    const m = TASK.exec(l);
    if (!m) return [];
    const words = real[line].slice(m[1].length + 1 + m[3].length).trim();
    const d = DUE.exec(words);
    return [{ line, raw: real[line], done: /[xX]/.test(m[2]), later: m[2] === "?", due: d?.[1] || "", from: d?.[2] || "", to: d?.[3] || "", text: words.replace(DUE, "").trim() }];
  });
}
/** Tick or untick one task. The line must still read the same, or nothing changes and null comes back. */
export function toggleTask(text, line, raw) {
  const lines = text.split("\n");
  if (lines[line] !== raw) line = lines.indexOf(raw); // the note was edited above it
  const m = line < 0 ? null : TASK.exec(lines[line].replace(/\r$/, ""));
  if (!m) return null;
  lines[line] = lines[line].replace(TASK_BOX, (_, a, c, b) => a + (/[xX]/.test(c) ? " " : "x") + b);
  return lines.join("\n");
}
const TASK_BOX = /^([ \t>]*(?:[-*+]|\d+[.)])[ \t]+\[)([^\]\n])(\])/;

/** The first lines as plain words, for lists. */
export function preview(text, max = 180) {
  const f = frontMatter(text);
  return (f ? text.slice(f.end) : text).replace(/^\s*#\s+.*\n?/, "").replace(/^\s*(?:[-*+]|\d+[.)])\s+(\[.\]\s+)?/gm, (_, box) => (box ? (/x/i.test(box) ? "☑ " : "☐ ") : "• ")).replace(/!?\[\[([^\]|]*\|)?([^\]]*)\]\]/g, "$2").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/^[#>\s]+|[*_`~=]{2,}|`/gm, "").replace(/\n{2,}/g, "\n").trim().slice(0, max);
}

// ---------- finding and renaming ----------
/** Which note a link means: the full path first, then the closest note with that name. */
export function resolver(paths) {
  const full = new Map(), byName = new Map();
  for (const p of paths) {
    const key = p.replace(/\.md$/i, "").toLowerCase();
    full.set(key, p);
    const name = baseOf(key);
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name).push(p);
  }
  const depth = (p) => p.split("/").length;
  return (target, from = "") => {
    let key = target.replace(/\.md$/i, "").replace(/^\/+/, "").toLowerCase();
    if (!key) return from || null;
    if (/^\.\.?\//.test(key)) {
      const parts = dirOf(from).toLowerCase().split("/").filter(Boolean);
      for (const s of key.split("/")) { if (s === "..") parts.pop(); else if (s !== ".") parts.push(s); }
      key = parts.join("/");
    }
    if (full.has(key)) return full.get(key);
    const near = join(dirOf(from), key).toLowerCase();
    if (full.has(near)) return full.get(near);
    const some = (byName.get(baseOf(key)) || []).filter((p) => p.replace(/\.md$/i, "").toLowerCase().endsWith(key));
    return some.filter((p) => { const k = p.replace(/\.md$/i, "").toLowerCase(); return k === key || k.endsWith(`/${key}`); })
      .sort((a, b) => (dirOf(b) === dirOf(from)) - (dirOf(a) === dirOf(from)) || depth(a) - depth(b) || a.localeCompare(b))[0] || null;
  };
}
/**
 * Point links at notes that moved. `before` finds a link's note with the old names, `after` with the new ones,
 * `moved` maps old paths to new ones. `oldPath` and `newPath` are the note this text is in.
 */
export function relink(text, oldPath, newPath, before, after, moved) {
  let out = "", last = 0;
  for (const l of linksIn(text)) {
    if (!l.target) continue;
    const was = before(l.target, oldPath);
    if (!was) continue;
    const goal = moved.get(was) || was;
    if (after(l.target, newPath) === goal) continue; // still right
    const isNote = /\.md$/i.test(goal);
    const file = isNote ? goal.replace(/\.md$/i, "") : goal;
    const short = baseOf(file);
    let next;
    if (l.wiki) {
      const target = !l.target.includes("/") && after(short, newPath) === goal ? short : file;
      next = `${l.embed ? "!" : ""}[[${target}${l.head}${l.alias === null ? "" : `|${l.alias}`}]]`;
    } else {
      next = `${l.embed ? "!" : ""}[${l.alias}](${encodeURI(isNote ? `${file}.md` : file).replace(/[()]/g, (c) => (c === "(" ? "%28" : "%29"))}${l.head ? `#${encodeURIComponent(l.head.slice(1))}` : ""})`;
    }
    out += text.slice(last, l.at) + next;
    last = l.end;
  }
  return out + text.slice(last);
}

/** The same for the picture in `cover`, which is a property and so no link in the text. */
export function relinkCover(text, oldPath, newPath, before, after, moved) {
  const target = coverOf(text), was = target && before(target, oldPath);
  if (!was) return text;
  const goal = moved.get(was) || was, short = baseOf(goal);
  return after(target, newPath) === goal ? text : setProps(text, { cover: `"[[${after(short, newPath) === goal ? short : goal}]]"` });
}

// ---------- templates ----------
export function fillTemplate(text, { title, now = new Date(), day = dayOf(now) }) {
  const [y, m, d] = day.split("-").map(Number), at = new Date(y, m - 1, d, now.getHours(), now.getMinutes());
  const format = (f) => f.replace(/YYYY|MMMM|MMM|MM|DD|dddd|ddd|HH|mm|\b[DM]\b/g, (t) => ({
    YYYY: y, MM: pad(m), DD: pad(d), M: m, D: d, HH: pad(at.getHours()), mm: pad(at.getMinutes()),
    MMMM: at.toLocaleString("en", { month: "long" }), MMM: at.toLocaleString("en", { month: "short" }), dddd: at.toLocaleString("en", { weekday: "long" }), ddd: at.toLocaleString("en", { weekday: "short" }),
  })[t]);
  return text.replace(/\{\{\s*(title|date|time|content)\s*(?::([^}]*))?\}\}/g, (_, what, f) => (what === "title" ? title : what === "content" ? "" : format(f || (what === "date" ? "YYYY-MM-DD" : "HH:mm"))));
}

// ---------- reminders ----------
// A reminder is two properties, so any editor can read and change it:
//   remind: 2026-12-25T09:00
//   repeat: weekly          (daily, weekdays, weekly, monthly, yearly, or "every 3 days"; optional)
export const parseWhen = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::\d{2})?)?$/.exec(s);
  if (!m) return null;
  const d = new Date(+m[1], m[2] - 1, +m[3], +(m[4] ?? 9), +(m[5] ?? 0));
  return d.getMonth() === m[2] - 1 && d.getDate() === +m[3] ? d : null;
};
export function parseRepeat(s) {
  const t = s.trim().toLowerCase();
  const m = /^(?:(daily|weekdays|weekly|monthly|yearly)|every (\d{1,3}) (day|week|month|year)s?)(?: on (\d{1,2}))?$/.exec(t);
  if (!m) return null;
  if (m[1] === "weekdays") return { n: 1, unit: "weekday", on: 0 };
  const unit = m[3] || { daily: "day", weekly: "week", monthly: "month", yearly: "year" }[m[1]];
  const n = +(m[2] || 1);
  return n ? { n, unit, on: unit === "month" && +m[4] <= 31 ? +m[4] || 0 : 0 } : null;
}
export function reminderOf(text) {
  const at = parseWhen(getProp(text, "remind"));
  return at && { at, repeat: parseRepeat(getProp(text, "repeat")) ? getProp(text, "repeat") : "" };
}
/** The first repeat after `now`. */
export function nextTime(at, repeat, now) {
  const r = parseRepeat(repeat);
  if (!r) return null;
  const day = r.on || at.getDate();
  for (let k = 1; k < 100000; k++) {
    let d;
    if (r.unit === "month" || r.unit === "year") {
      const months = at.getMonth() + k * r.n * (r.unit === "year" ? 12 : 1);
      const last = new Date(at.getFullYear(), months + 1, 0).getDate();
      d = new Date(at.getFullYear(), months, Math.min(day, last), at.getHours(), at.getMinutes());
    } else d = new Date(at.getFullYear(), at.getMonth(), at.getDate() + k * r.n * (r.unit === "week" ? 7 : 1), at.getHours(), at.getMinutes());
    if (r.unit === "weekday" && (d.getDay() === 0 || d.getDay() === 6)) continue;
    if (d > now) return d;
  }
  return null;
}
/** Mark the reminder done: move to the next repeat, or take it off. */
export function doneReminder(text, now = new Date()) {
  const r = reminderOf(text);
  if (!r) return text;
  const next = r.repeat ? nextTime(r.at, r.repeat, now) : null;
  if (!next) return setProps(text, { remind: null, repeat: null });
  const rule = parseRepeat(r.repeat);
  // A month without a 31st must not turn "the 31st" into "the 28th" for good.
  const keep = rule.unit === "month" && !rule.on && r.at.getDate() > 28 ? { repeat: `${r.repeat} on ${r.at.getDate()}` } : {};
  return setProps(text, { remind: stampOf(next), ...keep });
}
