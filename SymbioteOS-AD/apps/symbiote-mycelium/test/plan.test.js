import test from "node:test";
import assert from "node:assert/strict";
import * as P from "../ui/src/plan.js";
import { reminderOf, tasksIn } from "../ui/src/text.js";

const note = (path, text) => ({ path, name: path.replace(/\.md$/, ""), text, tasks: tasksIn(text), remind: reminderOf(text) });
const vault = (id, notes) => ({ id, notes: new Map(notes.map((n) => [n.path, n])), isTemplate: (p) => p.startsWith("6.Templates/") });

test("events are read and written as one line", () => {
  const lines = ["- 2026-12-20 14:00-15:00 Dentist 🔁 yearly 🔔 30", "- 2026-12-21 Holiday", "- 2026-12-22 09:00 Call 🔔 0"];
  const got = P.eventsIn(`# Calendar\n\n${lines.join("\n")}\n- [x] 2026-12-23 Old\n- 2026-13-40 No\n- 2026-12-24 25:00 No\nplain 2026-12-20 text\n`);
  assert.deepEqual(got.map((e) => [e.day, e.from, e.to, e.text, e.repeat, e.bell, e.done]), [["2026-12-20", "14:00", "15:00", "Dentist", "yearly", 30, false], ["2026-12-21", "", "", "Holiday", "", null, false], ["2026-12-22", "09:00", "", "Call", "", 0, false], ["2026-12-23", "", "", "Old", "", null, true]]);
  assert.deepEqual(got.slice(0, 3).map(P.eventLine), lines);
});

test("a to-do gets a time, moves and loses it again", () => {
  const raw = "  - [ ] Send form 📅 2026-12-20 #post\r";
  const next = P.planTask(raw, { day: "2026-12-21", from: "14:00", to: "15:30" });
  assert.equal(next, "  - [ ] Send form #post 📅 2026-12-21 14:00-15:30\r");
  assert.deepEqual(tasksIn(next).map((t) => [t.text, t.due, t.from, t.to]), [["Send form #post", "2026-12-21", "14:00", "15:30"]]);
  assert.equal(P.planTask(next, { day: "" }), "  - [ ] Send form #post\r");
  assert.equal(P.planTask("- [ ] a", { day: "2026-12-21", from: "14:00", to: "13:00" }), "- [ ] a 📅 2026-12-21 14:00");
});

test("lines are added, swapped and removed by their text, not only their number", () => {
  assert.equal(P.addLine("# C\n\n- a\n\nEnd\n", "- b"), "# C\n\n- a\n- b\n\nEnd\n");
  assert.equal(P.addLine("", "- b"), "- b\n");
  assert.equal(P.addLine("---\nx: 1\n---\n", "- b"), "---\nx: 1\n---\n\n- b\n");
  assert.equal(P.swapLine("new\na\nb", 0, "a", "c"), "new\nc\nb");
  assert.equal(P.swapLine("a\nb", 0, "a", null), "b");
  assert.equal(P.swapLine("a\nb", 0, "z", "c"), null);
});

test("repeats land on the right days", () => {
  assert.deepEqual(P.daysOf("2026-12-01", "weekly", "2026-12-10", "2026-12-31"), ["2026-12-15", "2026-12-22", "2026-12-29"]);
  assert.deepEqual(P.daysOf("2026-12-25", "weekdays", "2026-12-25", "2026-12-29"), ["2026-12-25", "2026-12-28", "2026-12-29"]);
  assert.deepEqual(P.daysOf("2026-10-31", "monthly", "2026-11-01", "2027-01-31"), ["2026-11-30", "2026-12-31", "2027-01-31"]);
  assert.deepEqual(P.daysOf("2027-01-05", "daily", "2026-12-01", "2026-12-31"), []);
  assert.equal(P.shiftDay("2026-12-31", 1), "2027-01-01");
});

test("the brief and its alerts", () => {
  const V = vault("work", [
    note("Calendar.md", "- 2026-12-24 14:00 Call 🔔 10\n- 2026-12-24 Quiet day\n- 2026-12-25 10:00 No alert"),
    note("To Do.md", "- [ ] Late 📅 2026-12-20\n- [ ] Now 📅 2026-12-24 16:00\n- [x] Finished 📅 2026-12-24\n- [ ] Someday"),
    note("Plan.md", "---\nremind: 2026-12-23T09:00\n---\n"),
    note("6.Templates/Day.md", "- [ ] Not real 📅 2026-12-24"),
  ]);
  const b = P.briefOf(V, "2026-12-24");
  assert.equal(b.line, "2 events · 2 to-dos (1 late) · 1 reminder");
  assert.deepEqual(b.timed.map((i) => i.text), ["Call", "Now"]);
  const list = P.alerts([V], { now: new Date(2026, 11, 24, 8, 0), briefAt: "07:30", days: 3 });
  assert.deepEqual(list.filter((a) => a.kind === "event").map((a) => [a.title, new Date(a.at).getHours(), new Date(a.at).getMinutes()]), [["Call", 13, 50], ["Now", 16, 0]]);
  assert.equal(list.filter((a) => a.kind === "brief").length, 2); // the 25th and 26th; today's time has passed
  assert.ok(!list.some((a) => a.kind === "brief" && /Call|Late/.test(a.body)));
});

test("a daily event from years ago is still in the brief, once", () => {
  const vault = { id: "os", isTemplate: () => false, notes: new Map([["Calendar.md", { path: "Calendar.md", text: "- 2020-01-01 08:00 Stretch 🔁 daily\n", tasks: [], name: "Calendar" }]]) };
  assert.equal(P.briefOf(vault, "2026-12-24").line, "1 event");
});
