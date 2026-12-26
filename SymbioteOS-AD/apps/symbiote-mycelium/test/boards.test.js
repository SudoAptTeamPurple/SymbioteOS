// The parts of a .base view that a screen is not needed for, together with the reader the older Notes app shares.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as B from "../ui/src/boards.js";

globalThis.window ||= {};
await import("../ui/gen/bases.js");
const { SNB } = globalThis.window;
const file = (name, props, folder = "Plants") => ({ path: `${folder}/${name}.md`, name, base: `${name}.md`, folder, ext: "md", mtime: 0, tags: [], links: [], props });
const plants = [file("Basil", { status: "Doing", year: 2026 }), file("Fern", { status: "Done" }), file("Ivy", {}), file("Moss", { status: "Lost" }), file("Mint", { status: "Doing" })];
const run = (text, name) => { const base = SNB.yaml(text), view = B.viewOf(base, name); return { base, view, ...SNB.run(text, view.name, plants, { resolve: (x) => x }) }; };

test("a board has the columns its file asks for, also empty ones", () => {
  const r = run(B.boardFile("Plants")), { columns, left } = B.columnsOf(r.view, r.groups);
  assert.equal(r.view.type, "kanban");
  assert.deepEqual(columns.map((c) => [c.key, c.value, c.rows.map((x) => x.file.name)]), [["To do", "To do", []], ["Doing", "Doing", ["Basil", "Mint"]], ["Done", "Done", ["Fern"]], ["", null, ["Ivy"]]]);
  assert.equal(left, 1); // Moss has another status, and the screen says so
  assert.deepEqual(B.viewsOf(r.base).map((v) => v.name), ["Board", "Cards", "Table"]);
});
test("without an order every value is a column and keeps its kind", () => {
  const r = run("views:\n  - type: kanban\n    groupBy: note.year\n"), { columns } = B.columnsOf(r.view, r.groups);
  assert.deepEqual(columns.map((c) => c.value), [null, 2026]);
  assert.equal(B.groupProp(r.view), "year");
  assert.equal(B.groupProp({ groupBy: { property: "file.folder" } }), "");
  assert.equal(B.groupProp({ groupBy: { property: "formula.age" } }), "");
  assert.equal(B.groupProp({ groupBy: "tags" }), "");
});
test("what a move writes is read back as the same value", () => {
  for (const v of ["Doing", "To do", "NEW FORMAT", "a: b", "# no", "12", "true", "-", "Salt & Pepper (1g)", "it's", 'say "hi"', "ends ", "2026-12-25", "[x]", "é"]) assert.equal(SNB.yaml(`k: ${B.yamlValue(v)}`).k, v, v);
  assert.equal(B.yamlValue(12), "12");
  assert.equal(B.yamlValue(false), "false");
  assert.equal(B.yamlValue(""), null);
  assert.equal(B.yamlValue(null), null);
});
test("a new card gets what the filters promise and nothing else", () => {
  const f = SNB.yaml("filters:\n  and:\n    - file.inFolder(\"Plants\")\n    - 'file.hasTag(\"green\")'\n    - 'kind == \"herb\"'\n    - or:\n        - file.hasTag(\"x\")\n    - not:\n        - file.hasTag(\"y\")\n").filters;
  assert.deepEqual(B.seedOf(f, undefined), { folder: "Plants", tags: ["green"], props: { kind: "herb" } });
  assert.deepEqual(B.seedOf('file.hasTag("a") || file.hasTag("b")', null), { folder: "", tags: [], props: {} });
  for (const name of ["Plants", "It's here", "A/B (old)"]) assert.equal(B.seedOf(SNB.yaml(B.boardFile(name)).filters).folder, name);
});
test("names of properties are found with and without note.", () => {
  const base = SNB.yaml("properties:\n  note.sow:\n    displayName: Sow in\n");
  assert.equal(B.labelOf(base, "sow"), "Sow in");
  assert.equal(B.labelOf(base, "note.sow"), "Sow in");
  assert.equal(B.labelOf(base, "file.name"), "Name");
  assert.equal(B.labelOf(base, "formula.age"), "age");
});
