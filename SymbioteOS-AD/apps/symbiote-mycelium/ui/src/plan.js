// The calendar and the scheduler. Everything is a line of text in a note:
//   - 2026-12-20 14:00-15:00 Dentist 🔁 yearly 🔔 30       an event, in the vault's Calendar note
//   - [ ] Send the form 📅 2026-12-20 14:00                a to-do with a day and time, in any note
import { DUE, dayOf, nextTime, parseRepeat, parseWhen, plain } from "./text.js";

const EVENT = /^\s*[-*+]\s+(?:\[([^\]])\]\s+)?(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2})(?:-(\d{2}:\d{2}))?)?\s+(.*\S)\s*$/;
export const isCalendar = (path) => /(^|\/)calendar\.md$/i.test(path);
const goodTime = (t) => !t || /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

export function eventsIn(text) {
  const real = text.split("\n");
  return plain(text).split("\n").flatMap((l, line) => {
    const m = EVENT.exec(l);
    if (!m || !parseWhen(m[2]) || !goodTime(m[3]) || !goodTime(m[4])) return [];
    const repeat = /🔁\s*([a-z0-9 ]+)/u.exec(m[5])?.[1].trim() || "", bell = /🔔\s*(\d+)/u.exec(m[5]);
    return [{ line, raw: real[line], day: m[2], from: m[3] || "", to: m[4] || "", done: /[xX]/.test(m[1] || ""), repeat: parseRepeat(repeat) ? repeat : "", bell: bell ? +bell[1] : null, text: m[5].replace(/\s*(🔁\s*[a-z0-9 ]+|🔔\s*\d+)/gu, "").trim() }];
  });
}
export function eventLine(e) {
  return `- ${e.day}${e.from ? ` ${e.from}${e.to && e.to > e.from ? `-${e.to}` : ""}` : ""} ${e.text.replace(/\s+/g, " ").trim()}${e.repeat ? ` 🔁 ${e.repeat}` : ""}${e.from && e.bell !== null && e.bell !== undefined && e.bell !== "" ? ` 🔔 ${e.bell}` : ""}`;
}
/** Give a to-do line a day and time, or take them off with an empty day. */
export function planTask(raw, { day, from = "", to = "" }) {
  const end = /\r?$/.exec(raw)[0], bare = raw.replace(DUE, "").trimEnd();
  return (day ? `${bare} 📅 ${day}${from ? ` ${from}${to && to > from ? `-${to}` : ""}` : ""}` : bare) + end;
}
/** Swap or remove one line, found by its number and text. null when it is not there any more. */
export function swapLine(text, line, raw, next) {
  const lines = text.split("\n");
  if (lines[line] !== raw) line = lines.indexOf(raw);
  if (line < 0) return null;
  lines.splice(line, 1, ...(next === null ? [] : [next]));
  return lines.join("\n");
}
/** Add a line after the last list line, or at the end. */
export function addLine(text, line) {
  const lines = text.replace(/\s*$/, "").split("\n");
  let at = -1;
  lines.forEach((l, i) => { if (/^[-*+]\s/.test(l)) at = i; });
  if (at < 0) return `${lines.join("\n")}${lines.join("") ? "\n\n" : ""}${line}\n`;
  lines.splice(at + 1, 0, line);
  return `${lines.join("\n")}\n`;
}

/** The days between `first` and `last` on which something with a repeat happens. */
export function daysOf(day, repeat, first, last) {
  if (!repeat) return day >= first && day <= last ? [day] : [];
  const out = day >= first && day <= last ? [day] : [], start = parseWhen(day);
  let after = new Date(parseWhen(first).getTime() - 1);
  for (let i = 0; i < 400; i++) {
    const next = nextTime(start, repeat, after < start ? start : after);
    if (!next || dayOf(next) > last) break;
    if (dayOf(next) >= first) out.push(dayOf(next));
    after = next;
  }
  return out;
}
/** Everything with a day in one vault: events, to-dos and note reminders, in order. */
export function agenda(vault, first, last, events = true) {
  const out = [];
  for (const n of vault.notes.values()) {
    if (vault.isTemplate(n.path)) continue;
    if (events && isCalendar(n.path)) for (const e of (n.events ??= eventsIn(n.text))) for (const day of daysOf(e.day, e.repeat, first, last)) out.push({ ...e, kind: "event", start: e.day, day, path: n.path });
    for (const t of n.tasks) if (t.due >= first && t.due <= last && t.due && t.text) out.push({ ...t, kind: "task", day: t.due, path: n.path, note: n.name });
    if (n.remind) { const day = dayOf(n.remind.at); if (day >= first && day <= last) out.push({ kind: "remind", day, from: `${String(n.remind.at.getHours()).padStart(2, "0")}:${String(n.remind.at.getMinutes()).padStart(2, "0")}`, to: "", text: n.name, path: n.path, repeat: n.remind.repeat }); }
  }
  return out.sort((a, b) => a.day.localeCompare(b.day) || a.from.localeCompare(b.from) || a.text.localeCompare(b.text));
}
export const shiftDay = (day, n) => { const d = parseWhen(day); return dayOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };

const say = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** The daily brief of one vault. */
export function briefOf(vault, day) {
  const now = agenda(vault, day, day), before = shiftDay(day, -1), items = [...agenda(vault, "1970-01-01", before, false).filter((i) => !i.done), ...now];
  const events = now.filter((i) => i.kind === "event" && !i.done), timed = now.filter((i) => i.from && !i.done), tasks = items.filter((i) => i.kind === "task" && !i.done), late = tasks.filter((t) => t.day < day);
  const reminders = items.filter((i) => i.kind === "remind");
  return { events, timed, tasks, late, reminders, all: events.length + tasks.length + reminders.length,
    line: [events.length && say(events.length, "event"), tasks.length && `${say(tasks.length, "to-do")}${late.length ? ` (${late.length} late)` : ""}`, reminders.length && say(reminders.length, "reminder")].filter(Boolean).join(" · ") || "Nothing planned" };
}
/** Alerts for the coming days, for the system's own notifications: events, timed to-dos and the morning brief. */
export function alerts(vaults, { now = new Date(), days = 14, briefAt = "" } = {}) {
  const first = dayOf(now), last = shiftDay(first, days), out = [];
  for (const V of vaults) for (const i of agenda(V, first, last)) {
    if (i.kind === "remind" || i.done || !i.from || (i.kind === "event" && i.bell === null)) continue;
    const at = parseWhen(`${i.day}T${i.from}`).getTime() - (i.kind === "event" ? i.bell : 0) * 60000;
    if (at > now.getTime() - 60000) out.push({ kind: "event", v: V.id, path: i.path, title: i.text, at, body: `${i.from}${i.to ? `–${i.to}` : ""}${i.kind === "task" ? " · To-do" : ""}` });
  }
  if (briefAt) for (let n = 0; n < days; n++) {
    const day = shiftDay(first, n), at = parseWhen(`${day}T${briefAt}`)?.getTime();
    if (!(at > now.getTime() - 60000)) continue;
    const parts = vaults.map((V) => ({ V, b: briefOf(V, day) })).filter((x) => x.b.all);
    if (!parts.length) continue;
    // Names stay out of this one: it can show on a locked screen. Counts are enough to open the app.
    out.push({ kind: "brief", v: parts[0].V.id, path: "", title: "Daily brief", at, body: parts.map((x) => x.b.line).join("\n") });
  }
  return out.sort((a, b) => a.at - b.at).slice(0, 400);
}
