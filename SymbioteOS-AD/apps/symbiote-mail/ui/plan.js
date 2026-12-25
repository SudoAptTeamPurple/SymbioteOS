// Calendar arithmetic: days, repeats, reminders and .ics files. No page in here, so test/plan.test.mjs can run it alone.
// An item is { id, d: 'YYYY-MM-DD', tm: 'HH:MM' or '' for all day, len: minutes, days: how many when all day, ch, title, notes, place, done,
//   bell: minutes before or null, rep: null or { freq, every, days, nth, until, count }, skip: [days], doneDays: [days], uid }.
// The first eight and uid are what the desktop calendar uses, so .ics files go both ways.
"use strict";
const Plan = (() => {
  // name, mark (so a type never depends on color alone), label in exported files, usual minutes
  const KINDS = { event: ["Event", "•", "", 60], build: ["Build", "◆", "🛠 BUILD", 120], ship: ["Ship", "▲", "🚀 SHIP", 30], deadline: ["Deadline", "!", "⏳ DEADLINE", 30], review: ["Review", "○", "🔍 REVIEW", 30] };
  const kind = (x) => (KINDS[x.ch] ? x.ch : "event");
  const two = (n) => String(n).padStart(2, "0");
  const key = (d) => `${String(d.getFullYear()).padStart(4, "0")}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  const day = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const add = (s, n) => { const d = day(s); d.setDate(d.getDate() + n); return key(d); };
  const apart = (a, b) => Math.round((day(b) - day(a)) / 864e5);
  const minutes = (tm) => { const [h, m] = tm.split(":").map(Number); return h * 60 + m; };
  /** How many days an item touches. One that ends at midnight does not touch the next day. */
  const span = (x) => (x.tm ? Math.max(1, Math.ceil((minutes(x.tm) + Math.max(1, x.len || 0)) / 1440)) : Math.max(1, x.days || 1));

  /** The start days of an item from `first` to `last`, in order. */
  function starts(x, first, last) {
    if (!x.rep) return x.d >= first && x.d <= last ? [x.d] : [];
    const { freq, every = 1, until = "", count = 0, nth } = x.rep, out = [], skip = new Set(x.skip || []), begin = day(x.d), end = until && until < last ? until : last;
    let n = 0;
    const take = (s) => { // false when there is nothing more to look for
      if (s < x.d) return true;
      if (s > end || (count && n >= count)) return false;
      n++;
      if (s >= first && !skip.has(s)) out.push(s);
      return true;
    };
    const [y, m, d] = [begin.getFullYear(), begin.getMonth(), begin.getDate()];
    for (let i = 0; i < 40000; i++) {
      if (freq === "day") { if (!take(key(new Date(y, m, d + i * every)))) break; }
      else if (freq === "week") {
        const monday = d - ((begin.getDay() + 6) % 7) + i * every * 7;
        const week = (x.rep.days?.length ? x.rep.days : [begin.getDay()]).map((w) => (w + 6) % 7).sort((a, b) => a - b);
        if (!week.every((w) => take(key(new Date(y, m, monday + w))))) break;
      } else {
        const month = new Date(y, m + i * every * (freq === "year" ? 12 : 1), 1);
        let at = d;
        if (nth) {
          const [k, w] = nth, len = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
          at = k > 0 ? 1 + ((w - month.getDay() + 7) % 7) + (k - 1) * 7 : len - ((new Date(month.getFullYear(), month.getMonth(), len).getDay() - w + 7) % 7) + (k + 1) * 7;
        }
        const s = new Date(month.getFullYear(), month.getMonth(), at);
        // A month without a 31st, or a year without February 29, is left out, as calendars do.
        if (s.getMonth() !== month.getMonth() || at < 1) { if (key(month) > end) break; continue; }
        if (!take(key(s))) break;
      }
    }
    return out;
  }
  const isDone = (x, start) => (x.rep ? (x.doneDays || []).includes(start) : !!x.done);
  /** Everything from `first` to `last`, one entry for each day it touches: { item, start, d, part, of, done }. */
  function between(items, first, last) {
    const out = [];
    for (const item of items) {
      const of = span(item);
      for (const start of starts(item, of > 1 ? add(first, 1 - of) : first, last)) for (let part = 0; part < of; part++) {
        const d = part ? add(start, part) : start;
        if (d >= first && d <= last) out.push({ item, start, d, part, of, done: isDone(item, start) });
      }
    }
    const time = (e) => (e.part ? "" : e.item.tm);
    return out.sort((a, b) => a.d.localeCompare(b.d) || time(a).localeCompare(time(b)) || a.item.title.localeCompare(b.item.title));
  }

  const NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  function say(rep, d) {
    if (!rep) return "Does not repeat";
    const unit = rep.freq, n = rep.every || 1, days = rep.days || [];
    let s = n === 1 ? { day: "Every day", week: "Every week", month: "Every month", year: "Every year" }[unit] : `Every ${n} ${unit}s`;
    if (unit === "week" && n === 1 && days.length === 5 && !days.includes(0) && !days.includes(6)) s = "Every weekday";
    else if (unit === "week" && (days.length > 1 || (days.length && days[0] !== day(d).getDay()))) s += ` on ${[...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((w) => NAMES[w]).join(", ")}`;
    if (rep.nth) s += ` on the ${rep.nth[0] < 0 ? "last" : ["first", "second", "third", "fourth", "fifth"][rep.nth[0] - 1]} ${NAMES[rep.nth[1]]}`;
    if (rep.until) s += ` until ${day(rep.until).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })}`;
    if (rep.count) s += `, ${rep.count} times`;
    return s;
  }

  /** What the phone must ring for in the coming year. Times stay as the clock on the wall shows them; the phone turns them into moments. */
  function alarms(items, today) {
    const out = [];
    for (const x of items) if (x.bell !== null && x.bell !== undefined) for (const d of starts(x, today, add(today, 366))) if (!isDone(x, d)) out.push({ key: `${x.id} ${d}`, title: x.title, place: x.place || "", d, tm: x.tm, wall: `${d}T${x.tm || "09:00"}`, bell: x.bell });
    return out.sort((a, b) => a.wall.localeCompare(b.wall)).slice(0, 1500);
  }

  // ---------- .ics files ----------
  const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
  const utc = (d) => `${d.toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`;
  const wall = (d) => `${key(d).replace(/-/g, "")}T${two(d.getHours())}${two(d.getMinutes())}00`;
  function fold(line) { // lines are at most 75 bytes; a longer one goes on after a space
    const enc = new TextEncoder();
    let out = "", len = 0;
    for (const c of line) { const n = enc.encode(c).length; if (len + n > 73) { out += "\r\n "; len = 1; } out += c; len += n; }
    return out;
  }
  function toIcs(items) {
    const e = (s) => String(s).replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SymbioteOS//Calendar//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:SymbioteOS"];
    for (const x of items) {
      const label = KINDS[kind(x)][2], at = x.tm && new Date(`${x.d}T${x.tm}:00`), stamp = x.rep ? wall : utc; // a repeat keeps its clock time through summer and winter
      lines.push("BEGIN:VEVENT", `UID:${x.uid || `${x.id}@user`}`, `DTSTAMP:${utc(new Date())}`);
      if (x.tm) lines.push(`DTSTART:${stamp(at)}`, `DTEND:${stamp(new Date(+at + (x.len || KINDS[kind(x)][3]) * 60000))}`);
      else lines.push(`DTSTART;VALUE=DATE:${x.d.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${add(x.d, x.days || 1).replace(/-/g, "")}`);
      if (x.rep) {
        const r = x.rep, code = { day: "DAILY", week: "WEEKLY", month: "MONTHLY", year: "YEARLY" }[r.freq];
        lines.push(`RRULE:FREQ=${code}${r.every > 1 ? `;INTERVAL=${r.every}` : ""}${r.freq === "week" && r.days?.length ? `;BYDAY=${r.days.map((w) => DAYS[w]).join(",")}` : ""}${r.nth ? `;BYDAY=${r.nth[0]}${DAYS[r.nth[1]]}` : ""}${r.until ? `;UNTIL=${r.until.replace(/-/g, "")}${x.tm ? "T235959" : ""}` : ""}${r.count ? `;COUNT=${r.count}` : ""}`);
        for (const s of x.skip || []) lines.push(x.tm ? `EXDATE:${s.replace(/-/g, "")}T${x.tm.replace(":", "")}00` : `EXDATE;VALUE=DATE:${s.replace(/-/g, "")}`);
      }
      lines.push(`SUMMARY:${e((x.done ? "✓ " : "") + (label ? `${label} — ` : "") + x.title)}`, `DESCRIPTION:${e(x.notes || "")}`);
      if (x.place) lines.push(`LOCATION:${e(x.place)}`);
      if (x.bell !== null && x.bell !== undefined) lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${e(x.title)}`, `TRIGGER:${x.tm ? `-PT${x.bell}M` : x.bell >= 540 ? `-PT${x.bell - 540}M` : `PT${540 - x.bell}M`}`, "END:VALARM");
      lines.push("END:VEVENT");
    }
    return `${lines.concat("END:VCALENDAR").map(fold).join("\r\n")}\r\n`;
  }
  /** The moment that a clock time in another time zone names. */
  function inZone(y, mo, d, h, mi, zone) {
    const said = Date.UTC(y, mo - 1, d, h, mi);
    const offset = (t) => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(t).map((x) => [x.type, +x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - t; };
    let t = said - offset(said);
    t = said - offset(t);
    return new Date(t);
  }
  function readTime(prop) {
    const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/.exec(prop?.value.trim() || "");
    if (!m) return null;
    const n = m.slice(1, 6).map(Number), date = new Date(n[0], n[1] - 1, n[2]);
    if (date.getMonth() !== n[1] - 1 || date.getDate() !== n[2]) return null;
    if (m[4] === undefined) return { d: `${m[1]}-${m[2]}-${m[3]}`, tm: "", at: date };
    let at;
    if (m[7]) at = new Date(Date.UTC(n[0], n[1] - 1, n[2], n[3], n[4]));
    else { const zone = /TZID="?([^";:]+)/i.exec(prop.params)?.[1]; try { at = zone ? inZone(...n, zone) : null; } catch { /* a zone name this phone does not know: keep the time as written */ } at ||= new Date(n[0], n[1] - 1, n[2], n[3], n[4]); }
    return { d: key(at), tm: `${two(at.getHours())}:${two(at.getMinutes())}`, at };
  }
  /** Reads a repeat. Returns undefined for one this calendar can't follow, so it never shows wrong days. */
  function readRepeat(value, start) {
    const r = Object.fromEntries(value.toUpperCase().split(";").map((p) => p.split("="))), freq = { DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year" }[r.FREQ], every = +(r.INTERVAL || 1), at = day(start.d);
    const known = ["FREQ", "INTERVAL", "UNTIL", "COUNT", "BYDAY", "WKST", "BYMONTHDAY", "BYMONTH"];
    if (!freq || !(every >= 1) || Object.keys(r).some((k) => k && !known.includes(k)) || (r.WKST && r.WKST !== "MO" && every > 1 && freq === "week" && /,/.test(r.BYDAY || ""))) return undefined;
    if ((r.BYMONTHDAY && (+r.BYMONTHDAY !== at.getDate() || freq === "day" || freq === "week")) || (r.BYMONTH && (+r.BYMONTH !== at.getMonth() + 1 || freq !== "year"))) return undefined;
    const rep = { freq, every };
    if (r.BYDAY) {
      const all = r.BYDAY.split(",").map((s) => /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(s));
      if (all.some((x) => !x)) return undefined;
      if ((freq === "week" || (freq === "day" && every === 1)) && all.every((x) => !x[1])) { rep.freq = "week"; rep.days = all.map((x) => DAYS.indexOf(x[2])); }
      else if ((freq === "month" || (freq === "year" && r.BYMONTH)) && all.length === 1 && all[0][1] && Math.abs(+all[0][1]) <= 5) rep.nth = [+all[0][1], DAYS.indexOf(all[0][2])];
      else return undefined;
    }
    if (r.UNTIL) { const u = readTime({ value: r.UNTIL, params: "" }); if (!u) return undefined; rep.until = u.d; }
    if (r.COUNT) rep.count = +r.COUNT;
    return rep;
  }
  const hash = (s) => { let h = 5381; for (const c of s) h = ((h * 33) ^ c.codePointAt(0)) >>> 0; return h.toString(36); };
  /** Returns { items, gone, once, skipped, method }. `gone` holds the uids that the file calls off; `once` counts repeats that were too unusual. */
  function fromIcs(text) {
    const plain = (s) => s.replace(/\\([nN\\,;])/g, (m, c) => (/n/i.test(c) ? "\n" : c)), items = [], gone = [], late = [];
    let ev = null, inner = [], once = 0, skipped = 0, method = "";
    for (const line of text.replace(/^\uFEFF/, "").replace(/\r?\n[ \t]/g, "").split(/\r?\n/)) {
      if (/^METHOD:/i.test(line) && !ev) method = line.slice(7).trim().toUpperCase();
      if (/^BEGIN:VEVENT\s*$/i.test(line)) { ev = { ex: [] }; inner = []; continue; }
      if (!ev) continue;
      if (/^BEGIN:/i.test(line)) { inner.push(line.slice(6).trim().toUpperCase()); continue; }
      if (/^END:VEVENT\s*$/i.test(line)) {
        const s = readTime(ev.DTSTART), t = readTime(ev.DTEND), uid = ev.UID?.value.trim() || `${ev.SUMMARY?.value}${ev.DTSTART?.value}`, own = /^([\w-]{1,100})@user$/.exec(uid), rid = readTime(ev["RECURRENCE-ID"]);
        const off = /^CANCELLED$/i.test(ev.STATUS?.value.trim() || "") || method === "CANCEL";
        if (off) { if (rid) late.push({ uid, d: rid.d }); else gone.push(uid); }
        else if (!s) skipped++;
        else {
          let title = plain(ev.SUMMARY?.value || "Untitled").trim(), ch = "event", done = false;
          if (/^✓ /.test(title)) { done = true; title = title.slice(2); }
          for (const [k, [, , label]] of Object.entries(KINDS)) if (label && title.startsWith(`${label} — `)) { ch = k; title = title.slice(label.length + 3); }
          const lasts = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/i.exec(ev.DURATION?.value || ""), long = lasts ? +(lasts[1] || 0) * 10080 + +(lasts[2] || 0) * 1440 + +(lasts[3] || 0) * 60 + +(lasts[4] || 0) : 0;
          const x = { id: own ? own[1] : `i${hash(uid + (rid ? rid.d : ""))}`, d: s.d, tm: s.tm, len: s.tm ? Math.min(44640, Math.max(5, t ? Math.round((t.at - s.at) / 60000) : long || 60)) : 60, ch, title: title.trim().slice(0, 200) || "Untitled", notes: plain(ev.DESCRIPTION?.value || "").slice(0, 5000), place: plain(ev.LOCATION?.value || "").trim().slice(0, 300), done, bell: null, rep: null };
          if (!s.tm) x.days = Math.min(366, Math.max(1, t ? apart(s.d, t.d) : Math.round(long / 1440) || 1));
          if (!own) x.uid = uid;
          const b = /^(-)?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:\d+S)?)?\s*$/i.exec(ev.TRIGGER?.value || "");
          if (b && !/RELATED=END/i.test(ev.TRIGGER.params)) { const n = (+(b[2] || 0) * 10080 + +(b[3] || 0) * 1440 + +(b[4] || 0) * 60 + +(b[5] || 0)) * (b[1] ? 1 : -1) + (s.tm ? 0 : 540); if (n >= 0 && n <= 40320) x.bell = n; }
          if (ev.RRULE && !rid) {
            const rep = readRepeat(ev.RRULE.value.trim(), s);
            if (rep) { x.rep = rep; x.skip = ev.ex.map((p) => readTime(p)?.d).filter(Boolean); x.doneDays = []; } else once++;
          }
          if (rid) late.push({ uid, d: rid.d });
          items.push(x);
        }
        ev = null;
        continue;
      }
      if (/^END:/i.test(line)) { inner.pop(); continue; }
      const m = /^([\w-]+)((?:;(?:"[^"]*"|[^:"])*)?):(.*)$/.exec(line);
      if (!m) continue;
      const name = m[1].toUpperCase(), value = { params: m[2], value: m[3] };
      if (inner.length) { if (inner[0] === "VALARM" && name === "TRIGGER" && !ev.TRIGGER) ev.TRIGGER = value; }
      else if (name === "EXDATE") for (const v of m[3].split(",")) ev.ex.push({ params: m[2], value: v });
      else ev[name] = value;
    }
    return { items, gone, late, once, skipped, method };
  }
  const uidOf = (x) => x.uid || `${x.id}@user`;
  /** Puts what a file holds into the calendar. Never touches anything else. */
  function merge(items, file) {
    const all = new Map(items.map((x) => [x.id, x]));
    for (const x of file.items) { const old = all.get(x.id); all.set(x.id, old ? { ...x, bell: x.bell ?? old.bell, doneDays: old.doneDays || [], ...(x.rep && { skip: [...new Set([...(old.skip || []), ...x.skip])] }), done: x.done || (!x.rep && !!old.done) } : x); }
    for (const [id, x] of all) if (file.gone.includes(uidOf(x))) all.delete(id);
    // A changed or called-off day of a repeat is taken out of the row; a changed one has come in as its own item.
    for (const { uid, d } of file.late) for (const [id, x] of all) if (x.rep && uidOf(x) === uid && !(x.skip || []).includes(d)) all.set(id, { ...x, skip: [...(x.skip || []), d] });
    return [...all.values()];
  }
  return { KINDS, kind, key, day, add, apart, span, starts, between, isDone, say, alarms, toIcs, fromIcs, merge, uidOf, NAMES };
})();
if (typeof module !== "undefined") module.exports = Plan;
