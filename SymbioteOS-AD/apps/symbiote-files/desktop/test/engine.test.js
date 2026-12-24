import assert from "node:assert/strict";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { createEngine, encodePath, extension, inside, matches, nameProblem, numbered } from "../src/engine.js";
import { desktopPlace } from "../src/place.js";

const shared = (f) => JSON.parse(fs.readFileSync(new URL(`../../shared/${f}.json`, import.meta.url), "utf8"));
const cases = shared("cases");
const DAY = 86400000;

function room({ drive = "" } = {}) {
  const r = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "files-")));
  process.env.XDG_DATA_HOME = join(r, ".local");
  const place = desktopPlace(shared("kinds"), shared("folders"), { home: r, folder: join(r, ".app"), listDrives: () => (drive ? [{ name: "stick", path: drive }] : []) });
  return {
    r, place, e: createEngine(place),
    put(path, text = path) { fs.mkdirSync(dirname(join(r, path)), { recursive: true }); fs.writeFileSync(join(r, path), text); return join(r, path); },
    read: (path) => fs.readFileSync(join(r, path), "utf8"),
    has: (path) => fs.existsSync(join(r, path)),
    at: (...paths) => paths.map((p) => join(r, p)),
  };
}
const names = (dir) => fs.readdirSync(dir).sort();

test("shared cases", () => {
  for (const [n, x] of cases.extension) assert.equal(extension(n), x, n);
  for (const [n, i, dir, x] of cases.numbered) assert.equal(numbered(n, i, dir), x);
  for (const [n, ok] of cases.nameOk) assert.equal(nameProblem(n) === "", ok, n);
  for (const [n, w, x] of cases.matches) assert.equal(matches(n, w), x, n);
  for (const [p, f, x] of cases.inside) assert.equal(inside(p, f), x, p);
  for (const [p, x] of cases.encodePath) assert.equal(encodePath(p), x);
  for (const c of cases.tidy) {
    const t = room();
    for (const f of c.tree) t.put(f);
    for (const [v, p] of Object.entries(c.vaults || {})) t.e.setVault(v, p.replace("{R}", t.r));
    const plan = t.e.previewTidy(t.r, c.by);
    assert.deepEqual(plan.files.map((f) => `${f.name} > ${f.to}`), c.expect, c.name);
    assert.deepEqual(plan.stay.map((f) => f.name), c.stay, c.name);
  }
  for (const c of cases.check) {
    const t = room();
    for (const f of c.tree) t.put(f);
    for (const [v, p] of Object.entries(c.vaults || {})) t.e.setVault(v, p.replace("{R}", t.r));
    const p = t.e.checkTransfer(c.action, t.at(...c.paths), join(t.r, c.dest));
    for (const k of ["items", "crossings", "clashes", "refused"]) assert.equal(p[k].length, c[k], `${c.name}: ${k}`);
  }
});

test("copy and move: clashes, folders, links, times, undo", async () => {
  const t = room();
  t.put("in/a.txt", "new"); t.put("in/sub/b.txt"); t.put("out/a.txt", "old");
  fs.symlinkSync("a.txt", join(t.r, "in/sub/link"));
  fs.utimesSync(join(t.r, "in/a.txt"), 1e9, 1e9);
  fs.chmodSync(join(t.r, "in/a.txt"), 0o640);
  let done = await t.e.transfer("copy", t.at("in/a.txt", "in/sub"), join(t.r, "out"));
  assert.equal(done.done, 2);
  assert.equal(t.read("out/a.txt"), "old");
  assert.equal(t.read("out/a (2).txt"), "new");
  assert.equal(fs.statSync(join(t.r, "out/a (2).txt")).mtimeMs, 1e12);
  assert.equal(fs.statSync(join(t.r, "out/a (2).txt")).mode & 0o777, 0o640);
  assert.equal(fs.readlinkSync(join(t.r, "out/sub/link")), "a.txt");
  await t.e.undo(done.id);
  assert.deepEqual(names(join(t.r, "out")), ["a.txt"]);

  done = await t.e.transfer("move", t.at("in/a.txt"), join(t.r, "out"), { clash: "replace" });
  assert.equal(t.read("out/a.txt"), "new");
  assert.equal(t.has("in/a.txt"), false);
  await t.e.undo(done.id);
  assert.equal(t.read("out/a.txt"), "old");
  assert.equal(t.read("in/a.txt"), "new");

  done = await t.e.transfer("move", t.at("in/a.txt"), join(t.r, "out"), { clash: "skip" });
  assert.deepEqual([done.done, done.skipped, done.id], [0, 1, ""]);
  done = await t.e.transfer("copy", t.at("in/a.txt"), join(t.r, "in"));
  assert.equal(t.read("in/a (2).txt"), "new");
  // Replacing a folder with something from inside it would lose both.
  t.put("box/box/deep");
  done = await t.e.transfer("move", t.at("box/box"), t.r, { clash: "replace" });
  assert.match(done.failed[0].note, /inside the folder/);
  assert.equal(t.has("box/box/deep"), true);
  assert.equal(names(join(t.r, "in")).some((n) => n.startsWith(".symbiote-part")), false);
});

test("undo some, then the rest", async () => {
  const t = room();
  t.put("in/a"); t.put("in/b"); t.put("out/x");
  const done = await t.e.transfer("move", t.at("in/a", "in/b"), join(t.r, "out"));
  await t.e.undo(done.id, [1]);
  assert.deepEqual(names(join(t.r, "in")), ["b"]);
  t.put("in/a", "someone else");
  const back = await t.e.undo(done.id);
  assert.match(back.failed[0].note, /old name/);
  assert.equal(t.read("in/a"), "someone else");
  fs.rmSync(join(t.r, "in/a"));
  assert.equal((await t.e.undo(done.id)).done, 1);
  assert.equal(t.e.history()[0].open, false);
});

test("the Membrane", async () => {
  const t = room();
  t.put("Work/a"); t.put("Colony/x"); t.put("Colony/in/y"); t.put("loose");
  t.e.setVault("work", join(t.r, "Work")); t.e.setVault("colony", join(t.r, "Colony"));
  assert.throws(() => t.e.setVault("os", join(t.r, "Work")), /already/);
  fs.symlinkSync(join(t.r, "Colony/in"), join(t.r, "door"));
  await assert.rejects(t.e.transfer("copy", t.at("Work/a"), join(t.r, "door")), /Membrane/);
  await assert.rejects(t.e.transfer("copy", t.at("Work/a"), join(t.r, "door"), { allowCrossing: "yes" }), /Membrane/);
  const done = await t.e.transfer("copy", t.at("Work/a"), join(t.r, "door"), { allowCrossing: true });
  assert.equal(t.has("Colony/in/a"), true);
  assert.equal(t.e.history()[0].crossed, true);
  assert.equal(done.done, 1);
  for (const what of ["Work", ".app", ".local"]) assert.equal((await t.e.bin(t.at(what))).failed.length, 1, what);
  assert.equal((await t.e.bin([t.r])).failed.length, 1);
  await assert.rejects(t.e.rename(join(t.r, "Work"), "Other"), /stays here/);
  const all = await t.e.search(t.r, "a");
  assert.equal(all.hits.some((h) => h.path.includes("Work/a")), false);
  assert.equal(all.notes.length, 2);
  assert.equal((await t.e.search(join(t.r, "Work"), "a")).hits.length, 1);
  assert.equal((await t.e.list(t.r)).entries.find((x) => x.name === "Work").vault, "work");
  assert.equal((await t.e.list(join(t.r, "door"))).vault, "colony");
});

test("the bin: put in, restore, erase, strange names, clean-up", async () => {
  const t = room();
  t.put("d/50% ü&.txt", "one");
  const done = await t.e.bin(t.at("d/50% ü&.txt"));
  t.put("d/50% ü&.txt", "two");
  await t.e.bin(t.at("d/50% ü&.txt"));
  let list = await t.e.binList();
  assert.equal(list.length, 2);
  assert.ok(list.every((x) => x.from === join(t.r, "d/50% ü&.txt") && x.name === "50% ü&.txt"));
  assert.match(fs.readFileSync(join(t.r, ".local/Trash/info/50% ü&.txt.trashinfo"), "utf8"), /^\[Trash Info\]\nPath=\/.*%25%20%C3%BC%26\.txt\nDeletionDate=\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\n$/);
  await t.e.undo(done.id);
  assert.equal(t.read("d/50% ü&.txt"), "one");
  await t.e.restore([(await t.e.binList())[0].id]);
  assert.equal(t.read("d/50% ü& (2).txt"), "two");
  assert.equal(names(join(t.r, ".local/Trash/info")).length, 0);
  t.put("tree/x/y"); fs.symlinkSync(join(t.r, "d"), join(t.r, "tree/link"));
  await t.e.bin(t.at("tree"));
  assert.match((await t.e.erase([join(t.r, "d")])).failed[0].note, /not in the bin/);
  assert.match((await t.e.erase([join(t.r, ".local/Trash/files/..")])).failed[0].note, /not in the bin/);
  list = await t.e.binList();
  await t.e.erase(list.map((x) => x.id));
  assert.equal((await t.e.binList()).length, 0);
  assert.equal(names(join(t.r, "d")).length, 2);
  await t.e.bin(t.at("d"));
  t.e.cleanUp(Date.now() + 29 * DAY); assert.equal((await t.e.binList()).length, 1);
  t.e.cleanUp(Date.now() + 31 * DAY); assert.equal((await t.e.binList()).length, 0);
});

test("rename, make, text, details", async () => {
  const t = room();
  t.put("a.txt", "hello"); t.put("b.txt");
  await assert.rejects(t.e.rename(join(t.r, "a.txt"), "b.txt"), /already there/);
  await assert.rejects(t.e.rename(join(t.r, "a.txt"), "../c"), /cannot contain/);
  const done = await t.e.rename(join(t.r, "a.txt"), "c.txt");
  assert.equal(t.read("c.txt"), "hello");
  await t.e.undo(done.id);
  const made = await t.e.make(t.r, "new", true);
  t.put("new/x");
  assert.match((await t.e.undo(made.id)).failed[0].note, /not empty/);
  fs.rmSync(join(t.r, "new/x"));
  await t.e.undo(made.id);
  assert.equal(t.has("new"), false);
  assert.deepEqual(await t.e.text(join(t.r, "a.txt")), { text: "hello", cut: false });
  fs.writeFileSync(join(t.r, "bin.dat"), Buffer.from([1, 0, 2]));
  await assert.rejects(t.e.text(join(t.r, "bin.dat")), /not a text/);
  t.put("f/g/h", "12345"); t.put("f/i", "1");
  const d = await t.e.details(t.at("f"));
  assert.deepEqual([d.files, d.folders, d.bytes], [2, 1, 6]);
});

test("tidy does what the list showed, and can be undone", async () => {
  const t = room();
  for (const f of ["a.jpg", "b.pdf", "c.pdf"]) t.put(`dl/${f}`);
  const list = t.e.previewTidy(join(t.r, "dl"), "kind");
  t.put("dl/c.pdf", "changed since"); t.put("dl/new.jpg");
  const done = await t.e.tidy(list.id);
  assert.deepEqual([done.done, done.failed.length], [2, 1]);
  assert.deepEqual(names(join(t.r, "dl")), ["Documents", "Pictures", "c.pdf", "new.jpg"]);
  await assert.rejects(t.e.tidy(list.id), /again/);
  await t.e.undo(done.id);
  assert.deepEqual(names(join(t.r, "dl")), ["a.jpg", "b.pdf", "c.pdf", "new.jpg"]);
  assert.throws(() => t.e.previewTidy("/usr/share", "kind"), /system folder/);
});

test("another drive: copy, check, remove; its own bin; stop and cut-off", { skip: fs.existsSync("/dev/shm") ? false : "no second drive" }, async (c) => {
  const drive = fs.mkdtempSync("/dev/shm/stick-");
  c.after(() => fs.rmSync(drive, { recursive: true, force: true }));
  const t = room({ drive });
  if (fs.statSync(drive).dev === fs.statSync(t.r).dev) return c.skip("same drive");
  t.put("in/a", "a"); t.put("in/s/big", "x".repeat(5e6));
  let done = await t.e.transfer("move", t.at("in"), drive);
  assert.deepEqual([t.has("in"), fs.statSync(join(drive, "in/s/big")).size], [false, 5e6]);
  await t.e.undo(done.id);
  assert.equal(t.read("in/a"), "a");
  assert.deepEqual(names(drive), []);

  // Binning on the drive stays on the drive, with a path relative to it.
  fs.writeFileSync(join(drive, "f"), "f");
  await t.e.bin([join(drive, "f")]);
  const uid = process.getuid();
  assert.match(fs.readFileSync(join(drive, `.Trash-${uid}/info/f.trashinfo`), "utf8"), /^Path=f$/m);
  await t.e.restore([(await t.e.binList())[0].id]);
  assert.equal(fs.readFileSync(join(drive, "f"), "utf8"), "f");
  fs.rmSync(join(drive, `.Trash-${uid}`), { recursive: true });
  fs.rmSync(join(drive, "f"));

  // Stop in the middle: the original is whole and nothing half is left behind.
  t.put("in/s/bigger", Buffer.alloc(3e8));
  const run = t.e.transfer("move", t.at("in"), drive);
  setTimeout(() => t.e.stop(), 20);
  await assert.rejects(t.e.bin(t.at("in")), /Wait/);
  done = await run;
  assert.deepEqual([done.stopped, done.done, names(drive).length, fs.statSync(join(t.r, "in/s/bigger")).size], [true, 0, 0, 3e8]);

  // Cut off by a power loss: the next start clears the half copy, and only that.
  const part = join(drive, ".symbiote-part-0123456789ab");
  fs.mkdirSync(part); fs.writeFileSync(join(t.r, ".app/job.json"), JSON.stringify({ part }));
  createEngine(t.place);
  assert.equal(fs.existsSync(part), false);
  fs.writeFileSync(join(t.r, ".app/job.json"), JSON.stringify({ part: join(t.r, "in") }));
  createEngine(t.place);
  assert.equal(t.has("in/a"), true);
});
