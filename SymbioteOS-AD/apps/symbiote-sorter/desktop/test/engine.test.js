import assert from "node:assert/strict";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import * as E from "../src/engine.js";
import { createStore } from "../src/store.js";

const shared = (f) => JSON.parse(fs.readFileSync(new URL(`../../shared/${f}`, import.meta.url), "utf8"));
const cases = shared("cases.json");
const kinds = shared("kinds.json");
const ms = (t) => (t ? new Date(t).getTime() : 0);
const room = (t) => { const d = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "sorter-"))); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const put = (root, path, content = path) => { fs.mkdirSync(dirname(join(root, path)), { recursive: true }); fs.writeFileSync(join(root, path), content); };
const read = (root, path) => fs.readFileSync(join(root, path), "utf8");
const has = (root, path) => fs.existsSync(join(root, path));
const finish = (work) => { let s = work.next(); while (!s.done) s = work.next(); return s.value; };
const setup = (t, ...paths) => { const r = room(t); for (const p of paths) put(r, p); return { r, store: createStore(join(r, ".data"), kinds) }; };

test("shared cases: names, filters, schedule", () => {
  for (const [p, n, ok] of cases.wild) assert.equal(E.wild(p, n), ok, `${p} on ${n}`);
  for (const [n, e] of cases.extension) assert.equal(E.extension(n), e, n);
  for (const [n, i, e] of cases.numbered) assert.equal(E.numbered(n, i), e, n);
  const now = Date.now();
  for (const [r, n, size, age, ok] of cases.wanted) assert.equal(E.wanted(E.cleanRule(r), n, size, now - age * 86400000, now, kinds), ok, `${JSON.stringify(r)} ${n}`);
  for (const [skip, path, ok] of cases.skipsFolder) assert.equal(E.skipsFolder({ skip }, path), ok, `${skip} ${path}`);
  for (const [s, last, since, at, ok] of cases.isDue) assert.equal(E.isDue(E.cleanRule({ schedule: s, since: ms(since) }), ms(last), ms(at)), ok, `${JSON.stringify(s)} ${last} ${at}`);
  for (const [r, n] of cases.problems) assert.equal(E.problems(E.cleanRule(r), kinds).length, n, JSON.stringify(r));
});

for (const c of cases.plans) test(`shared plan: ${c.name}`, (t) => {
  const r = room(t);
  for (const p of c.tree) put(r, p);
  const fill = (x) => JSON.parse(JSON.stringify(x).replaceAll("{R}", r));
  const out = E.plan(E.cleanRule(fill(c.rule)), { vaults: fill(c.vaults || {}), kinds });
  const got = out.files.map((f) => [f.from.slice(r.length + 1), f.go ? f.to.replace(`${r}/`, "") : null]);
  assert.deepEqual(got.sort(), c.expect.sort());
  assert.equal(out.notes.length, c.notes || 0, out.notes.join());
  assert.equal(out.crossings.length, c.crossings || 0);
});

test("move, then undo", (t) => {
  const { r, store } = setup(t, "in/a.txt", "in/b.txt");
  const run = finish(store.execute(store.plan({ name: "x", from: [`${r}/in`], to: `${r}/out`, kinds: ["any"] })));
  assert.equal(run.count.moved, 2);
  assert.ok(has(r, "out/a.txt") && !has(r, "in/a.txt"));
  assert.equal(store.undo(run.id, [1]).back, 1);
  assert.ok(has(r, "in/b.txt") && has(r, "out/a.txt"));
  assert.equal(store.undo(run.id).back, 1);
  assert.equal(store.undo(run.id).back, 0);
  assert.equal(read(r, "in/a.txt"), "in/a.txt");
});

test("replace keeps the old file, and undo restores both", (t) => {
  const { r, store } = setup(t, "in/a.txt", "out/a.txt");
  const run = finish(store.execute(store.plan({ name: "x", from: [`${r}/in`], to: `${r}/out`, kinds: ["any"], clash: "replace" })));
  assert.equal(read(r, "out/a.txt"), "in/a.txt");
  store.undo(run.id);
  assert.equal(read(r, "out/a.txt"), "out/a.txt");
  assert.equal(read(r, "in/a.txt"), "in/a.txt");
});

test("bin and undo; old bins are emptied after 30 days", (t) => {
  const { r, store } = setup(t, "in/a.txt");
  const rule = { name: "x", from: [`${r}/in`], action: "bin", kinds: ["any"] };
  let run = finish(store.execute(store.plan(rule)));
  assert.ok(!has(r, "in/a.txt"));
  store.undo(run.id);
  assert.ok(has(r, "in/a.txt"));
  run = finish(store.execute(store.plan(rule)));
  store.cleanUp(Date.now() + 29 * 86400000);
  assert.equal(fs.readdirSync(join(store.bin, run.id)).length, 1);
  store.cleanUp(Date.now() + 31 * 86400000);
  assert.ok(!fs.existsSync(join(store.bin, run.id)));
  assert.match(store.undo(run.id).left[0].note, /bin/);
});

test("copy keeps the time; an edited copy survives undo", (t) => {
  const { r, store } = setup(t, "in/a.txt", "in/b.txt");
  fs.utimesSync(join(r, "in/a.txt"), 1e9, 1e9);
  const run = finish(store.execute(store.plan({ name: "x", from: [`${r}/in`], to: `${r}/out`, action: "copy", kinds: ["any"] })));
  assert.equal(fs.statSync(join(r, "out/a.txt")).mtimeMs, 1e12);
  put(r, "out/b.txt", "edited by hand");
  const back = store.undo(run.id);
  assert.equal(back.back, 1);
  assert.match(back.left[0].note, /changed/);
  assert.ok(!has(r, "out/a.txt") && has(r, "in/a.txt") && read(r, "out/b.txt") === "edited by hand");
});

test("a file that changed or appeared after the preview is left alone", (t) => {
  const { r, store } = setup(t, "in/a.txt", "in/b.txt");
  const planned = store.plan({ name: "x", from: [`${r}/in`], to: `${r}/out`, kinds: ["any"] });
  put(r, "in/a.txt", "longer than it was before");
  put(r, "in/new.txt");
  put(r, "out/b.txt", "in the way");
  const run = finish(store.execute(planned));
  assert.equal(run.count.failed, 2);
  assert.equal(read(r, "out/b.txt"), "in the way");
  assert.ok(has(r, "in/a.txt") && has(r, "in/b.txt") && has(r, "in/new.txt"));
});

test("the Membrane: no crossing without approval, never on a schedule, not through a link", (t) => {
  const { r, store } = setup(t, "Work/a.txt", "Colony/x.txt");
  store.setVault("work", `${r}/Work`);
  store.setVault("colony", `${r}/Colony`);
  assert.throws(() => store.setVault("os", `${r}/Work`), /already/);
  fs.symlinkSync(`${r}/Colony`, `${r}/shortcut`);
  const rule = { name: "x", vault: "work", from: [`${r}/Work`], to: `${r}/shortcut/in`, kinds: ["any"] };
  assert.equal(store.crossings(rule)[0].vault, "colony");
  assert.throws(() => store.saveRule({ ...rule, schedule: { every: "day" } }), /Membrane/);
  assert.throws(() => finish(store.execute(store.plan(rule))), /Membrane/);
  assert.equal(store.runs().length, 0);
  assert.ok(has(r, "Work/a.txt"));
  const run = finish(store.execute(store.plan(rule), { allowCrossing: true }));
  assert.ok(run.crossed && has(r, "Colony/in/a.txt"));
  // A rule saved first, and a vault folder set later, is held when its time comes.
  store.setVault("colony", "");
  put(r, "Work/b.txt");
  const saved = store.saveRule({ ...rule, schedule: { every: "hours", hours: 1 } });
  store.setVault("colony", `${r}/Colony`);
  assert.deepEqual(store.runDue(saved.since + 4e6), [{ name: "x", held: true }]);
  assert.ok(has(r, "Work/b.txt"));
});

test("the timer runs a due rule once, and waits for files that may still arrive", (t) => {
  const { r, store } = setup(t, "in/a.txt", "in/b.txt");
  const rule = store.saveRule({ name: "x", from: [`${r}/in`], to: `${r}/out`, kinds: ["any"], schedule: { every: "hours", hours: 1 } });
  assert.deepEqual(store.runDue(), []);
  const later = rule.since + 3600000;
  fs.utimesSync(join(r, "in/b.txt"), later / 1000, later / 1000);
  assert.equal(store.runDue(later)[0].count.moved, 1);
  assert.ok(has(r, "in/b.txt"));
  assert.deepEqual(store.runDue(later + 1000), []);
});

test("rules travel by file, with schedules off; damaged files are kept", (t) => {
  const { r, store } = setup(t);
  store.saveRule({ name: "x", from: [`${r}/in`], to: `${r}/out`, kinds: ["any"], schedule: { every: "day" } });
  assert.equal(store.importRules(store.exportRules()), 1);
  const [a, b] = store.state().rules;
  assert.notEqual(a.id, b.id);
  assert.equal(b.schedule.every, "off");
  assert.throws(() => store.importRules("{}"), /rules file/);
  put(r, ".data/rules.json", "{broken");
  assert.equal(store.state().rules.length, 0);
  assert.ok(fs.readdirSync(join(r, ".data")).some((f) => f.includes("damaged")));
});

test("one run at a time; stopping keeps what is done undoable", (t) => {
  const { r, store } = setup(t, "in/a.txt", "in/b.txt", "in/c.txt");
  const rule = { name: "x", from: [`${r}/in`], to: `${r}/out`, kinds: ["any"] };
  const planned = store.plan(rule);
  const first = store.execute(planned, { stopped: () => true });
  first.next();
  put(r, ".data/lock", String(process.ppid));
  assert.throws(() => finish(store.execute(planned)), /Another run/);
  const run = finish(first);
  assert.equal(run.count.moved, 1);
  put(r, ".data/lock", "999999999");
  assert.equal(store.undo(run.id).back, 1);
});

test("run names from the page cannot reach other files", (t) => {
  const { store } = setup(t);
  for (const id of ["../rules", "", "a/b"]) assert.throws(() => store.run(id), /Unknown run/);
});
