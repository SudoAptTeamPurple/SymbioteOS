import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "../ui/src/text.js";

const cases = JSON.parse(readFileSync(new URL("../shared/cases.json", import.meta.url)));
test("reminders: the cases shared with the phone", () => {
  for (const c of cases.read) {
    const r = T.reminderOf(c.text);
    assert.equal(r ? T.stampOf(r.at) : "", c.at, c.text);
    assert.equal(r?.repeat || "", c.repeat, c.text);
  }
  for (const c of cases.done) assert.equal(T.doneReminder(c.text, T.parseWhen(c.now)), c.want, c.why);
});

test("properties change without touching other lines", () => {
  const t = "---\ntags:\n  - a\n  - \"b c\"\nx: 1 # keep\n---\nBody\n";
  assert.deepEqual(T.listProp(t, "tags"), ["a", "b c"]);
  assert.equal(T.setProps(t, { tags: null }), "---\nx: 1 # keep\n---\nBody\n");
  assert.equal(T.setProps(t, { pinned: "true" }), t.replace("# keep\n", "# keep\npinned: true\n"));
  assert.equal(T.setProps("Body", { pinned: "true" }), "---\npinned: true\n---\nBody");
  assert.equal(T.setProps("---\n---\nBody", { pinned: "true" }), "---\npinned: true\n---\nBody");
  assert.equal(T.setProps("---\npinned: true\n---\nBody", { pinned: null }), "Body");
});

test("links, tags and headings inside code or properties do not count", () => {
  const t = "---\ntags: [os, \"net/work\"]\nup: \"[[Hidden]]\"\n---\n# Top #\n[[A]] `[[B]]` ![[pic.png|200]] [c](Sub/C%20d.md#Part%20one) [w](https://x.y) #real #1 a#no\n```\n[[C]] #no\n# no\n```\n## Two\n";
  assert.deepEqual(T.linksIn(t).map((l) => [l.target, l.head, l.embed]), [["A", "", false], ["pic.png", "", true], ["Sub/C d.md", "#Part one", false]]);
  assert.deepEqual(T.tagsIn(t), ["os", "net/work", "real"]);
  assert.deepEqual(T.headingsIn(t).map((h) => [h.level, h.text]), [[1, "Top"], [2, "Two"]]);
  assert.deepEqual(T.linksIn("```\n[[never closed]]\n"), []);
});

test("tasks: found, dated and ticked, and never the wrong line", () => {
  const t = "- [ ] One 📅 2026-12-30\n  1. [x] Two\n- [?] Later\n```\n- [ ] code\n```\n> - [ ] quoted `x`";
  const all = T.tasksIn(t);
  assert.deepEqual(all.map((x) => [x.line, x.text, x.done, x.due, x.later]), [[0, "One", false, "2026-12-30", false], [1, "Two", true, "", false], [2, "Later", false, "", true], [6, "quoted `x`", false, "", false]]);
  assert.match(T.toggleTask(t, 0, all[0].raw), /^- \[x\] One/);
  assert.match(T.toggleTask(`new first line\n${t}`, 0, all[0].raw), /\n- \[x\] One/);
  assert.equal(T.toggleTask(t, 0, "- [ ] gone"), null);
});

test("a link finds its note like Obsidian does", () => {
  const find = T.resolver(["Home.md", "A/Note.md", "B/Note.md", "B/Deep/Only.md", "Keynote.md"]);
  assert.equal(find("home"), "Home.md");
  assert.equal(find("Note", "B/x.md"), "B/Note.md");
  assert.equal(find("Note", "x.md"), "A/Note.md");
  assert.equal(find("Deep/Only"), "B/Deep/Only.md");
  assert.equal(find("../A/Note", "B/x.md"), "A/Note.md");
  assert.equal(find("note.md", "A/y.md"), "A/Note.md");
  assert.equal(find("Missing"), null);
  assert.equal(find("ote"), null);
});

test("renaming keeps every link pointing at the same note", () => {
  const old = ["Home.md", "A/Note.md", "B/Note.md"], now = ["Home.md", "A/Plan.md", "B/Note.md"];
  const go = (text, from = "Home.md") => T.relink(text, from, from, T.resolver(old), T.resolver(now), new Map([["A/Note.md", "A/Plan.md"]]));
  assert.equal(go("[[Note]] [[Note#H|see]] ![[A/Note]] [[B/Note]] `[[Note]]`"), "[[Plan]] [[Plan#H|see]] ![[A/Plan]] [[B/Note]] `[[Note]]`");
  assert.equal(go("[t](A/Note.md#Part%20one)"), "[t](A/Plan.md#Part%20one)");
  assert.equal(go("[[Note]]", "B/Note.md"), "[[Note]]"); // it means the note itself
  // a new name that already exists elsewhere needs the folder
  const clash = T.relink("[[Note]]", "Home.md", "Home.md", T.resolver(old), T.resolver(["Home.md", "A/x/Home.md", "B/Note.md"]), new Map([["A/Note.md", "A/x/Home.md"]]));
  assert.equal(clash, "[[A/x/Home]]");
  // moving a note keeps its own short links right
  const moved = T.relink("[[Note]]", "A/me.md", "B/me.md", T.resolver(["A/me.md", "A/Note.md", "B/Note.md"]), T.resolver(["B/me.md", "A/Note.md", "B/Note.md"]), new Map([["A/me.md", "B/me.md"]]));
  assert.equal(moved, "[[A/Note]]");
});

test("names, templates and previews", () => {
  assert.equal(T.cleanName(" ../a/b: [c]? "), "a b c");
  assert.equal(T.cleanName("..."), "");
  assert.equal(T.fillTemplate("{{title}} {{date}} {{date:dddd D}} {{date:ddd DD MMM}} {{time:HH}} {{other}}", { title: "$& T", now: new Date(2026, 11, 24, 8, 5) }), "$& T 2026-12-24 Thursday 24 Thu 24 Dec 08 {{other}}");
  assert.equal(T.preview("---\na: 1\n---\n# Title\n**Bold** [[A|b]] and [x](http://y)\n- [ ] do\n- item"), "Bold b and x\n☐ do\n• item");
});

test("page icon and cover: read, set, and right after a move", () => {
  assert.equal(T.iconOf("---\nicon: 🌿\n---\n"), "🌿");
  assert.equal(T.iconOf("---\nicon: ◈\n---\n"), "◈");
  assert.equal(T.iconOf("---\nicon: LiHome\n---\n"), ""); // the name of an icon pack, for another app
  assert.equal(T.iconOf("No properties 🌿"), "");
  const cover = (v) => T.coverOf(`---\ncover: ${v}\n---\n`);
  assert.equal(cover('"[[Moss.png]]"'), "Moss.png");
  assert.equal(cover('"![[Media/Moss.png|300]]"'), "Media/Moss.png");
  assert.equal(cover("Media/Moss.webp"), "Media/Moss.webp");
  assert.equal(cover("https://example.com/moss.png"), ""); // nothing is fetched
  assert.equal(cover('"[[Moss Atlas]]"'), "");
  const old = ["Media/Moss.png", "A/Note.md"], now = ["Pictures/Moss.png", "A/Note.md"], moved = new Map([["Media/Moss.png", "Pictures/Moss.png"]]);
  const go = (t) => T.relinkCover(t, "A/Note.md", "A/Note.md", T.resolver(old), T.resolver(now), moved);
  assert.equal(go('---\nx: 1\ncover: "[[Media/Moss.png]]"\n---\nBody'), '---\nx: 1\ncover: "[[Moss.png]]"\n---\nBody');
  assert.equal(go('---\ncover: "[[Moss.png]]"\n---\nBody'), '---\ncover: "[[Moss.png]]"\n---\nBody');
  assert.equal(go("Body"), "Body");
});
