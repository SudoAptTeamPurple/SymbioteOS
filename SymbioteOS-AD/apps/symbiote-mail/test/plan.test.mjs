// The calendar's days, repeats, reminders and .ics files, on their own. Run: node --test test/plan.test.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
process.env.TZ = "America/New_York";
const Plan = createRequire(import.meta.url)("../ui/plan.js");
const item = (x) => ({ id: "a", d: "2026-12-24", tm: "10:00", len: 60, ch: "event", title: "T", notes: "", place: "", done: false, bell: null, rep: null, ...x });
const file = (...lines) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${lines.join("\r\n")}\r\nEND:VCALENDAR\r\n`;
const event = (...lines) => file("BEGIN:VEVENT", "UID:x@example.org", "DTSTAMP:20261224T100000Z", ...lines, "END:VEVENT");

test("repeats", () => {
  const s = (x, a, b) => Plan.starts(item(x), a, b);
  assert.deepEqual(s({}, "2026-12-24", "2026-12-24"), ["2026-12-24"]);
  assert.deepEqual(s({ rep: { freq: "day", every: 3 } }, "2026-12-26", "2027-01-03"), ["2026-12-27", "2026-12-30", "2027-01-02"]);
  assert.deepEqual(s({ rep: { freq: "week", every: 1 } }, "2027-01-01", "2027-01-15"), ["2027-01-07", "2027-01-14"]);
  assert.deepEqual(s({ rep: { freq: "week", every: 2, days: [1, 5] } }, "2026-12-01", "2027-01-31"), ["2026-12-25", "2027-01-04", "2027-01-08", "2027-01-18", "2027-01-22"]);
  assert.deepEqual(s({ d: "2027-01-31", rep: { freq: "month", every: 1 } }, "2027-01-01", "2027-06-30"), ["2027-01-31", "2027-03-31", "2027-05-31"]);
  assert.deepEqual(s({ d: "2024-02-29", rep: { freq: "year", every: 1 } }, "2024-01-01", "2032-12-31"), ["2024-02-29", "2028-02-29", "2032-02-29"]);
  assert.deepEqual(s({ d: "2027-01-12", rep: { freq: "month", every: 1, nth: [2, 2] } }, "2027-01-01", "2027-03-31"), ["2027-01-12", "2027-02-09", "2027-03-09"]);
  assert.deepEqual(s({ d: "2027-01-29", rep: { freq: "month", every: 1, nth: [-1, 5] } }, "2027-01-01", "2027-03-31"), ["2027-01-29", "2027-02-26", "2027-03-26"]);
  assert.deepEqual(s({ rep: { freq: "day", every: 1, count: 3 }, skip: ["2026-12-25"] }, "2026-01-01", "2027-12-31"), ["2026-12-24", "2026-12-26"]);
  assert.deepEqual(s({ rep: { freq: "day", every: 1, until: "2026-12-25" } }, "2026-01-01", "2027-12-31"), ["2026-12-24", "2026-12-25"]);
  const t = Date.now();
  assert.equal(s({ d: "1990-01-01", rep: { freq: "day", every: 1 } }, "2027-01-01", "2027-01-31").length, 31);
  assert.ok(Date.now() - t < 300);
});
test("days", () => {
  assert.equal(Plan.add("2027-03-13", 1), "2027-03-14"); assert.equal(Plan.add("2027-03-14", 1), "2027-03-15"); // the clocks change
  assert.equal(Plan.apart("2027-03-01", "2027-04-01"), 31);
  assert.equal(Plan.span(item({ tm: "23:00", len: 60 })), 1); assert.equal(Plan.span(item({ tm: "23:00", len: 90 })), 2);
  const got = Plan.between([item({ id: "trip", tm: "", days: 3 }), item({ id: "b", d: "2026-12-25", tm: "08:00" }), item({ id: "c", d: "2026-12-25", tm: "07:00" })], "2026-12-25", "2026-12-25");
  assert.deepEqual(got.map((e) => [e.item.id, e.part, e.of]), [["trip", 1, 3], ["c", 0, 1], ["b", 0, 1]]);
});
test("reminders", () => {
  const got = Plan.alarms([item({ bell: 30, rep: { freq: "day", every: 1, until: "2026-12-27" }, doneDays: ["2026-12-25"] }), item({ id: "n" }), item({ id: "d", tm: "", bell: 0 }), item({ id: "x", bell: 0, done: true }), item({ id: "old", d: "2026-12-01", bell: 0 })], "2026-12-24");
  assert.deepEqual(got.map((b) => [b.key, b.wall, b.bell]), [["d 2026-12-24", "2026-12-24T09:00", 0], ["a 2026-12-24", "2026-12-24T10:00", 30], ["a 2026-12-26", "2026-12-26T10:00", 30], ["a 2026-12-27", "2026-12-27T10:00", 30]]);
});
test("a file goes out and comes back the same", () => {
  const all = [
    item({ id: "one", ch: "build", title: "Fix; the, \\ thing\nnow ⛴".replace("\n", " "), notes: "Line 1\nLine 2 — ünï".repeat(9), place: "Pier 4, north", bell: 10 }),
    item({ id: "day", tm: "", days: 3, len: 60, bell: 1440 }), item({ id: "day0", tm: "", days: 1, bell: 0 }),
    item({ id: "rep", tm: "18:30", len: 90, rep: { freq: "week", every: 2, days: [1, 3] }, d: "2026-12-28", skip: ["2026-12-30"], doneDays: [] }),
    item({ id: "nth", d: "2027-01-12", rep: { freq: "month", every: 1, nth: [2, 2], until: "2027-06-08" }, skip: [], doneDays: [] }),
    item({ id: "birthday", tm: "", days: 1, d: "2027-02-01", rep: { freq: "year", every: 1, count: 5 }, skip: ["2028-02-01"], doneDays: [] }),
    item({ id: "done", ch: "ship", done: true, title: "Out" }),
  ];
  const text = Plan.toIcs(all), back = Plan.fromIcs(text);
  assert.ok(text.split("\r\n").every((l) => Buffer.byteLength(l) <= 75));
  assert.equal(back.items.length, all.length);
  for (const [i, x] of all.entries()) assert.deepEqual({ days: undefined, ...back.items[i] }, { days: undefined, ...x }, x.id);
  const full = (list) => list.map((x) => ({ days: 1, doneDays: [], skip: [], ...x }));
  assert.deepEqual(full(Plan.merge(all, back)), full(all));
});
test("a file from the computer's calendar", () => {
  const f = Plan.fromIcs(event("DTSTART:20261224T150000Z", "DTEND:20261224T170000Z", "SUMMARY:🔍 REVIEW — Check the draft", "DESCRIPTION:a\\nb").replace("x@example.org", "u123@user"));
  assert.deepEqual([f.items[0].id, f.items[0].d, f.items[0].tm, f.items[0].len, f.items[0].ch, f.items[0].title, f.items[0].notes, f.items[0].uid], ["u123", "2026-12-24", "10:00", 120, "review", "Check the draft", "a\nb", undefined]);
});
test("files from other calendars", () => {
  const read = (...l) => Plan.fromIcs(event(...l)), one = (...l) => read(...l).items[0];
  let x = one("DTSTART;TZID=Europe/Copenhagen:20270315T090000", "DURATION:PT1H30M", "SUMMARY:Call"); // Europe changes its clocks two weeks later
  assert.deepEqual([x.d, x.tm, x.len], ["2027-03-15", "04:00", 90]);
  x = one('DTSTART;TZID="Mars/Base":20270315T090000', "SUMMARY;LANGUAGE=en:Odd zone"); assert.deepEqual([x.tm, x.len, x.title], ["09:00", 60, "Odd zone"]);
  x = one("DTSTART;VALUE=DATE:20270315", "SUMMARY:Day"); assert.deepEqual([x.tm, x.days], ["", 1]);
  x = one("DTSTART:20270315T090000", "SUMMARY:Bell", "BEGIN:VALARM", "TRIGGER:-PT15M", "DESCRIPTION:not the notes", "END:VALARM"); assert.deepEqual([x.bell, x.notes], [15, ""]);
  assert.equal(read("DTSTART:20270315T090000", "RRULE:FREQ=MONTHLY;BYDAY=MO,TU;BYSETPOS=1", "SUMMARY:Rare").once, 1);
  assert.equal(read("DTSTART:20270315T090000", "RRULE:FREQ=HOURLY", "SUMMARY:Rare").once, 1);
  x = one("DTSTART:20270315T090000", "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270401T035959Z", "EXDATE:20270317T090000", "SUMMARY:R"); assert.deepEqual([x.rep, x.skip], [{ freq: "week", every: 1, days: [1, 3], until: "2027-03-31" }, ["2027-03-17"]]);
  assert.equal(read("DTSTART:99999999T999999", "SUMMARY:Bad").skipped, 1);
  assert.deepEqual(Plan.fromIcs("hello").items, []);
});
test("changes and cancellations", () => {
  const start = Plan.merge([item({ id: "mine" })], Plan.fromIcs(event("DTSTART:20270104T090000", "RRULE:FREQ=WEEKLY", "SUMMARY:Class")));
  start[1].bell = 10;
  const moved = Plan.merge(start, Plan.fromIcs(event("RECURRENCE-ID:20270111T090000", "DTSTART:20270112T100000", "SUMMARY:Class, moved")));
  assert.deepEqual(Plan.between(moved, "2027-01-01", "2027-01-20").map((e) => [e.d, e.item.title]), [["2027-01-04", "Class"], ["2027-01-12", "Class, moved"], ["2027-01-18", "Class"]]);
  const less = Plan.merge(moved, Plan.fromIcs(event("RECURRENCE-ID:20270118T090000", "STATUS:CANCELLED", "DTSTART:20270118T090000", "SUMMARY:Class")));
  assert.deepEqual(Plan.starts(less[1], "2027-01-01", "2027-01-31"), ["2027-01-04", "2027-01-25"]);
  const again = Plan.merge(less, Plan.fromIcs(event("DTSTART:20270104T110000", "RRULE:FREQ=WEEKLY", "SUMMARY:Class")));
  assert.deepEqual([again.length, again[1].tm, again[1].bell, again[1].skip.length], [3, "11:00", 10, 2]);
  const gone = Plan.merge(less, Plan.fromIcs(event("DTSTART:20270104T090000", "SUMMARY:Class").replace("VERSION:2.0", "VERSION:2.0\r\nMETHOD:CANCEL")));
  assert.ok(gone.some((x) => x.id === "mine") && !gone.some((x) => x.title === "Class"));
});
