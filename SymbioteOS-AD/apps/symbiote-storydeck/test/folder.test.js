// The rules of the folder: nothing is written over, renamed, deleted or made in the wrong place.
import assert from "node:assert/strict";
import * as fs from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { createFolder, spelled } from "../desktop/folder.js";
import * as deckOf from "../web/deck.js";
import { added, note, read } from "../web/reading.js";
import { CURLY, files, home, STRAIGHT } from "./helpers.js";

const deck = JSON.parse(fs.readFileSync(new URL("../web/deck.json", import.meta.url), "utf8")), seed = deck.spreads.find((s) => s.id === "seed");
const drawn = deckOf.deal(deck.cards, seed, "", true);
const reading = (project, more = {}) => ({ text: note(seed, project, "2026-12-24", drawn), project, date: "2026-12-24", spread: seed.name, path: "", was: "", ...more });
const make = (h) => createFolder({ home: h, file: join(h, ".config", "symbiote-storydeck", "settings.json") });
const root = process.getuid?.() === 0;

test("connects to a path with a space, a dot and an apostrophe, and keeps it", async (t) => {
  const h = home(t), f = make(h.home);
  assert.equal((await f.look()).state, "none");
  assert.deepEqual(await f.use(h.folder), { state: "ok", path: h.folder, name: STRAIGHT });
  assert.deepEqual(await make(h.home).look(), { state: "ok", path: h.folder, name: STRAIGHT });
  assert.equal(fs.statSync(join(h.home, ".config/symbiote-storydeck/settings.json")).mode & 0o777, 0o600);
  assert.deepEqual(files(h.folder), {}); // connecting writes nothing there
});

test("finds the folder when its apostrophe is of the other kind, both ways", async (t) => {
  for (const [disk, typed] of [[CURLY, STRAIGHT], [STRAIGHT, CURLY]]) {
    const h = home(t, disk), f = make(h.home);
    assert.equal((await f.use(join(h.home, "Vault.Of Mine", typed), { typed: true })).path, h.folder);
    const { path } = await f.save(reading("Harbor"));
    assert.ok(fs.existsSync(join(h.folder, path)));
    assert.deepEqual(fs.readdirSync(join(h.home, "Vault.Of Mine")), [disk]);
  }
  // with both on the disk, the one that was typed is meant
  const h = home(t, STRAIGHT); fs.mkdirSync(join(h.home, "Vault.Of Mine", CURLY));
  assert.equal(spelled(h.folder), h.folder);
  assert.equal(spelled(join(h.home, "Vault.Of Mine", CURLY)), join(h.home, "Vault.Of Mine", CURLY));
  // two that fit equally well: no guess
  const other = join(h.home, "Vault.Of Mine", "Mira`s Harbor");
  assert.equal(spelled(other), other);
});

test("a missing folder is never made", async (t) => {
  const h = home(t), f = make(h.home);
  await f.use(h.folder);
  fs.renameSync(h.folder, `${h.folder} moved`);
  assert.equal((await f.look()).state, "missing");
  await assert.rejects(f.save(reading("Harbor")), /isn't there/);
  await assert.rejects(f.list(), /isn't there/);
  assert.ok(!fs.existsSync(h.folder));
  fs.renameSync(`${h.folder} moved`, h.folder);
  assert.equal((await f.look()).state, "ok");
  // the start command: a missing folder is remembered only when none works yet
  const gone = join(h.home, "Not There");
  await assert.rejects(f.use(gone, { typed: true }), /There is no folder/);
  assert.equal((await f.look()).path, h.folder);
  const g = createFolder({ home: h.home, file: join(h.home, "other.json") });
  assert.equal((await g.use(gone, { typed: true })).state, "missing");
  assert.ok(!fs.existsSync(gone));
});

test("a folder that may not be opened or written says so", { skip: root && "root may open everything" }, async (t) => {
  const h = home(t), f = make(h.home);
  await f.use(h.folder);
  fs.chmodSync(h.folder, 0o500);
  assert.equal((await f.look()).state, "locked");
  await assert.rejects(f.save(reading("Harbor")), /may not write/);
  fs.chmodSync(join(h.home, "Vault.Of Mine"), 0o000);
  assert.equal((await f.look()).state, "closed");
  fs.chmodSync(join(h.home, "Vault.Of Mine"), 0o700);
});

test("saves, saves again, and never touches a note that was changed by hand", async (t) => {
  const h = home(t), f = make(h.home), mine = { "Chapter 1.md": "# Mine\n", "StoryDeck/2026-12-24 The Scene Seed.md": "an older note of my own" };
  await f.use(h.folder);
  fs.mkdirSync(join(h.folder, "StoryDeck"));
  for (const [p, s] of Object.entries(mine)) fs.writeFileSync(join(h.folder, p), s);
  const a = reading(STRAIGHT), one = await f.save(a);
  assert.deepEqual(one, { path: "StoryDeck/2026-12-24 The Scene Seed 2.md", again: false }); // the name was taken
  drawn[0].note = "The boat is empty.";
  const b = reading(STRAIGHT, { path: one.path, was: a.text }), two = await f.save(b);
  assert.deepEqual(two, { path: one.path, again: true });
  fs.appendFileSync(join(h.folder, one.path), "\nBy hand.\n");
  const three = await f.save(reading(STRAIGHT, { path: one.path, was: b.text }));
  assert.equal(three.path, "StoryDeck/2026-12-24 The Scene Seed 3.md");
  assert.equal(files(h.folder)[one.path], `${b.text}\nBy hand.\n`);
  for (const [p, s] of Object.entries(mine)) assert.equal(files(h.folder)[p], s);
  // another project gets its own folder
  assert.equal((await f.save(reading("Book: two"))).path, "StoryDeck/Book two/2026-12-24 The Scene Seed.md");
  assert.deepEqual(fs.readdirSync(join(h.folder, "StoryDeck")).filter((n) => n.startsWith(".")), []); // no leftovers
  drawn[0].note = "";
});

test("many saves at the same moment each get their own note", async (t) => {
  const h = home(t), f = make(h.home);
  await f.use(h.folder);
  const got = await Promise.all(Array.from({ length: 25 }, () => f.save(reading("Harbor"))));
  assert.equal(new Set(got.map((g) => g.path)).size, 25);
  assert.equal((await f.list()).readings.length, 25);
});

test("lists readings wherever they are, and nothing else", async (t) => {
  const h = home(t), f = make(h.home), r = reading("Harbor").text;
  await f.use(h.folder);
  for (const p of ["2.Areas/StoryDeck/Harbor", ".hidden", "Old"]) fs.mkdirSync(join(h.folder, p), { recursive: true });
  for (const p of ["2.Areas/StoryDeck/Harbor/from the phone.md", ".hidden/no.md", "Old/moved.MD", "Old/text.txt"]) fs.writeFileSync(join(h.folder, p), r);
  fs.writeFileSync(join(h.folder, "windows.md"), `\ufeff${r.replace(/\n/g, "\r\n")}`);
  fs.writeFileSync(join(h.folder, "essay.md"), "I wrote type: storydeck-reading in a sentence.");
  fs.writeFileSync(join(h.home, "outside.md"), r);
  fs.symlinkSync(join(h.home, "outside.md"), join(h.folder, "link.md"));
  const l = (await f.list()).readings;
  assert.deepEqual(l.map((x) => x.path).sort(), ["2.Areas/StoryDeck/Harbor/from the phone.md", "Old/moved.MD", "windows.md"]);
  for (const x of l) assert.equal(read(x.path, x.text).cards.length, 3);
  // in a vault with numbered folders, new ones go where the phone keeps them
  assert.equal((await f.save(reading("Harbor"))).path, "2.Areas/StoryDeck/Harbor/2026-12-24 The Scene Seed.md");
});

test("adds a line to what the note says now", async (t) => {
  const h = home(t), f = make(h.home);
  await f.use(h.folder);
  const { path } = await f.save(reading("Harbor"));
  fs.appendFileSync(join(h.folder, path), "\nMeanwhile.\n\n\n");
  const now = await f.add(path, added("2026-12-25", " It rains\n all night. "));
  assert.ok(now.endsWith("\nMeanwhile.\n\n**Note (2026-12-25):** It rains all night.\n"));
  assert.equal(files(h.folder)[path], now);
});

test("the window can't reach outside the folder", async (t) => {
  const h = home(t), f = make(h.home), r = reading("x");
  await f.use(h.folder);
  fs.writeFileSync(join(h.home, "secret.md"), "s");
  fs.mkdirSync(join(h.home, "elsewhere"));
  fs.symlinkSync(join(h.home, "elsewhere"), join(h.folder, "StoryDeck"));
  for (const p of ["../../secret.md", "/etc/passwd", "a/../../../secret.md", ".x.md", "a//b.md", "note.txt", "x\0.md", ""]) { await assert.rejects(f.read(p), /not a note/); await assert.rejects(f.add(p, "x"), /not a note/); }
  await assert.rejects(f.save(r), /not a note/); // StoryDeck is a link that leads out of the folder
  assert.deepEqual(fs.readdirSync(join(h.home, "elsewhere")), []);
  for (const bad of ["/", h.home, join(h.home, ".config")]) await assert.rejects(f.use(bad), /Pick/);
  await assert.rejects(f.save({ ...r, text: "not a reading" }), /can't be saved/);
});
