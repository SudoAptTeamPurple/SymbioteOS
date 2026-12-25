import assert from "node:assert/strict";
import { chmod, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { createFiles } from "../desktop/files.js";
const made = [];
after(() => Promise.all(made.map((d) => rm(d, { recursive: true }))));
const place = async () => { const d = await realpath(await mkdtemp(join(tmpdir(), "office-"))); made.push(d); for (const f of ["home/Work/sub", "home/Colony", "home/Archives", "home/.secret", "else"]) await mkdir(join(d, f), { recursive: true }); return { d, files: await createFiles(join(d, "data"), join(d, "home")) }; };

test("only files in a vault, picked or opened before can be reached", async () => {
  const { d, files } = await place();
  await files.setFolder("work", join(d, "home/Work"));
  await writeFile(join(d, "home/Work/a.md"), "a"); await writeFile(join(d, "else/b.md"), "b"); await writeFile(join(d, "home/Work/key.pem"), "k"); await symlink(join(d, "else/b.md"), join(d, "home/Work/link.md"));
  assert.equal((await files.read(join(d, "home/Work/a.md"))).vault, "work");
  await assert.rejects(files.read(join(d, "else/b.md")), /Open a file/); await assert.rejects(files.read(join(d, "home/Work/link.md")), /Open a file/); await assert.rejects(files.read(join(d, "home/Work/key.pem")), /kind of file/); await assert.rejects(files.read(join(d, "home/Work/../../else/b.md")), /Open a file/);
  const id = await files.grant(join(d, "else/b.md")); assert.equal((await files.read(id)).vault, null);
  await assert.rejects(files.write(join(d, "else/new.md"), Buffer.from("x"), null), /no longer there/);
  await files.settled(); const again = await createFiles(join(d, "data"), join(d, "home")); assert.equal((await again.read(id)).name, "b.md");
});
test("saving swaps the file, keeps its mode and links, and notices other changes", async () => {
  const { d, files } = await place(), real = join(d, "home/Work/a.md"), link = join(d, "home/Work/l.md");
  await files.setFolder("work", join(d, "home/Work")); await writeFile(real, "one"); await chmod(real, 0o640); await symlink(real, link);
  const got = await files.read(link), out = await files.write(link, Buffer.from("two"), got.stamp);
  assert.equal(await readFile(real, "utf8"), "two"); assert.ok((await lstat(link)).isSymbolicLink()); assert.equal((await stat(real)).mode & 0o777, 0o640);
  await writeFile(real, "other app"); assert.deepEqual(await files.write(link, Buffer.from("three"), out.stamp), { changed: true }); assert.equal(await readFile(real, "utf8"), "other app");
  assert.deepEqual((await readdir(join(d, "home/Work"))).sort(), ["a.md", "l.md", "sub"]);
});
test("the list leaves out hidden folders, other vaults and private exports", async () => {
  const { d, files } = await place(), home = join(d, "home");
  for (const f of ["n.md", ".secret/x.md", "Archives/passwords.csv", "Work/w.docx", "Work/sub/s.xlsx", "Colony/c.pdf", "Work/~$w.docx", "Work/pic.png"]) await writeFile(join(home, f), "x");
  await files.setFolder("os", home); await files.setFolder("work", join(home, "Work"));
  assert.deepEqual((await files.list("os")).files.map((f) => f.name).sort(), ["c.pdf", "n.md"]);
  const work = (await files.list("work")).files; assert.deepEqual(work.map((f) => [f.folder, f.name]).sort(), [["", "w.docx"], ["sub", "s.xlsx"]]);
  assert.equal(files.vaultOf(join(home, "Work/w.docx")), "work"); await assert.rejects(files.setFolder("colony", home), /already belongs/); await assert.rejects(files.setFolder("colony", "/"), /whole disk/);
  await files.star(work[0].id, true); assert.equal((await files.list("work")).files.filter((f) => f.star).length, 1);
});
test("new files never replace one that is there; unsaved work comes back", async () => {
  const { d, files } = await place(); await files.setFolder("work", join(d, "home/Work"));
  assert.equal((await files.create("work", "a.md", Buffer.from("1"))).name, "a.md"); assert.equal((await files.create("work", "a.md", Buffer.from("2"))).name, "a (2).md"); assert.equal(await readFile(join(d, "home/Work/a.md"), "utf8"), "1");
  await assert.rejects(files.create("work", "../x.md", Buffer.from("")), /another name/); await assert.rejects(files.create("work", "x.sh", Buffer.from("")), /another name/);
  await files.draft("key-12345", { id: null, name: "Untitled.md" }, Buffer.from("draft")); assert.equal((await files.drafts()).length, 1); assert.equal((await files.drafts(new Set(["key-12345"]))).length, 0);
  assert.equal((await files.readDraft("key-12345")).bytes.toString(), "draft"); assert.equal((await stat(join(d, "data/unsaved/key-12345.bin"))).mode & 0o777, 0o600);
  await assert.rejects(files.draft("../../evil", { name: "x" }, Buffer.from("")), /Unknown draft/); await files.dropDraft("key-12345"); assert.equal((await files.drafts()).length, 0);
});
