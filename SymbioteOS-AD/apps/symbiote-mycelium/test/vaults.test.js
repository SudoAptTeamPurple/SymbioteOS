import assert from "node:assert/strict";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createReminders } from "../desktop/reminders.js";
import { createVaults } from "../desktop/vaults.js";

function place(t) {
  const home = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "notes-vaults-")));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  fs.mkdirSync(join(home, "Colony"));
  const vaults = createVaults({ home, file: join(home, ".config", "vaults.json") });
  vaults.use("colony", join(home, "Colony"));
  return { home, root: join(home, "Colony"), vaults };
}

test("a path never leaves its vault", async (t) => {
  const { home, root, vaults } = place(t);
  fs.writeFileSync(join(home, "secret.md"), "secret");
  fs.symlinkSync(home, join(root, "out"));
  fs.mkdirSync(join(root, ".git"));
  for (const p of ["../secret.md", "/etc/hosts.md", "out/secret.md", "a/../../secret.md", ".git/x.md", "a//b.md", "", "x\0.md"]) {
    await assert.rejects(vaults.write("colony", p, "x", null), p);
    assert.deepEqual(await vaults.read("colony", [p]), {});
  }
  await assert.rejects(vaults.write("colony", "run.sh", "x", null), /Only notes/);
  await assert.rejects(vaults.write("work", "a.md", "x", null), /Choose a folder/);
  await assert.rejects(vaults.write("constructor", "a.md", "x", null), /Unknown vault/);
  assert.equal(fs.readFileSync(join(home, "secret.md"), "utf8"), "secret");
});

test("one vault inside another keeps to itself, and no folder is used twice", async (t) => {
  const { root, vaults } = place(t);
  fs.mkdirSync(join(root, "Work"));
  fs.writeFileSync(join(root, "Work", "pay.md"), "pay");
  vaults.use("work", join(root, "Work"));
  assert.deepEqual((await vaults.list("colony")).files, []);
  assert.deepEqual(await vaults.read("colony", ["Work/pay.md"]), {});
  await assert.rejects(vaults.move("colony", "Work/pay.md", "pay.md"), /another vault/);
  assert.throws(() => vaults.use("os", join(root, "Work")), /already/);
});

test("in a home folder only the vault's own folders are notes", async (t) => {
  const { home, vaults } = place(t);
  for (const d of ["1.Home", "Downloads", "Archives"]) { fs.mkdirSync(join(home, d)); fs.writeFileSync(join(home, d, "a.md"), "a"); }
  vaults.use("os", home);
  assert.deepEqual((await vaults.list("os")).files.map((f) => f.path), ["1.Home/a.md"]);
  await assert.rejects(vaults.write("os", "Archives/a.md", "b", null), /not part of the vault/);
  await assert.rejects(vaults.folder("os", "Downloads"), /not part of the vault/);
});

test("a newer file is never written over", async (t) => {
  const { root, vaults } = place(t);
  const { rev } = await vaults.write("colony", "New/a.md", "one", null);
  await assert.rejects(vaults.write("colony", "New/a.md", "two", null), /already there/);
  const next = await vaults.write("colony", "New/a.md", "two!", rev);
  fs.writeFileSync(join(root, "New", "a.md"), "from another app");
  const r = await vaults.write("colony", "New/a.md", "three", next.rev);
  assert.equal(r.changed, true); assert.equal(r.text, "from another app");
  assert.equal(fs.readFileSync(join(root, "New", "a.md"), "utf8"), "from another app");
  assert.deepEqual(fs.readdirSync(join(root, "New")), ["a.md"]);
  await vaults.write("colony", "b.md", "b", null);
  await assert.rejects(vaults.move("colony", "b.md", "New/a.md"), /already there/);
  await assert.rejects(vaults.move("colony", "New", "New/deeper"), /into itself/);
});

test("the folders are remembered", (t) => {
  const { home, root } = place(t);
  assert.equal(createVaults({ home, file: join(home, ".config", "vaults.json") }).roots().colony, root);
});

test("a reminder shows once, on time, and again after it is set to a new time", () => {
  let now = 1000, job = null; const shown = [];
  const r = createReminders((items) => shown.push(items.map((i) => i.title)), { now: () => now, set: (f, ms) => { job = { f, at: now + ms }; return 1; }, clear: () => { job = null; } });
  const item = { v: "os", path: "a.md", title: "A", at: 5000 };
  r.set([item]);
  assert.equal(job.at, 5000); assert.deepEqual(shown, []);
  now = 5000; job.f(); r.look(); r.set([item]);
  assert.deepEqual(shown, [["A"]]);
  r.set([{ ...item, at: 9000 }, { ...item, title: "B", at: 9000 }]); now = 9000; job.f();
  assert.deepEqual(shown, [["A"], ["A", "B"]]);
});
