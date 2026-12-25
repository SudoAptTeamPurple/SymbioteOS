// StoryDeck: the one folder readings are kept in, and everything the window may do there.
// Copyright (C) 2026 the SymbioteOS authors. SPDX-License-Identifier: GPL-3.0-or-later
// Rules kept here: the folder itself is never made, a note that is already there is never written over,
// and nothing is ever renamed or deleted.
import { randomBytes } from "node:crypto";
import { constants, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, statSync, writeFileSync } from "node:fs";
import { access, link, mkdir, open, readdir, readFile, rename, rm, stat } from "node:fs/promises";
import { basename, dirname, join, resolve, sep } from "node:path";
import { file as nameOf, isReading, safe, isChat } from "../web/reading.js";

const MAX_NOTE = 4 * 1024 * 1024, MAX_FILES = 20000, MAX_DEPTH = 12;
const stop = (message) => { throw new Error(message); };
const inside = (path, root) => path.startsWith(root + sep);

/** Typed and printed apostrophes look alike but are different letters, so a typed path can miss the folder it means. */
const alike = (s) => s.normalize("NFC").replace(/[\u2018\u2019\u201B\u02BC\u02B9\u2032\u00B4\uFF07`]/g, "'").replace(/[\u00A0\u202F]/g, " ");

/** The path as it is spelled on the disk. A part that isn't there may differ in its kind of apostrophe, when only one folder fits. */
export function spelled(path) {
  let at = sep;
  for (const part of resolve(path).split(sep).filter(Boolean)) {
    let next = join(at, part);
    try { statSync(next); } catch (error) {
      if (error.code !== "ENOENT") return resolve(path);
      let fits = [];
      try { fits = readdirSync(at).filter((n) => alike(n) === alike(part)); } catch { /* it can't be looked into */ }
      if (fits.length !== 1) return resolve(path);
      next = join(at, fits[0]);
    }
    at = next;
  }
  return at;
}

export function createFolder({ home, file }) {
  let path = "";
  try { const s = JSON.parse(readFileSync(file, "utf8")).folder; if (typeof s === "string" && s.startsWith(sep)) path = s; } catch { /* first start */ }

  /** ok, none (not picked yet), missing, closed (no permission), file (not a folder) or locked (can be read, not written). */
  async function look(p = path) {
    if (!p) return { state: "none", path: "", name: "" };
    const at = spelled(p), out = { path: at, name: basename(at) };
    try {
      if (!(await stat(at)).isDirectory()) return { ...out, state: "file" };
      await readdir(at);
    } catch (error) { return { ...out, state: ["EACCES", "EPERM"].includes(error.code) ? "closed" : "missing" }; }
    try { await access(at, constants.W_OK | constants.X_OK); } catch { return { ...out, state: "locked" }; }
    return { ...out, state: "ok" };
  }

  async function root(write = false) {
    const f = await look();
    if (f.state === "ok" || (f.state === "locked" && !write)) return realpathSync(f.path);
    return stop(f.state === "none" ? "Pick a folder first." : f.state === "locked" ? `This account may not write in ${f.name}.` : f.state === "closed" ? `This account may not open ${f.name}.` : `${f.name} isn't there right now, so nothing was saved.`);
  }

  /** A note named by the window, checked against the real folder, links included. */
  function check(base, rel) {
    if (typeof rel !== "string" || rel.includes("\0") || !/\.md$/i.test(rel) || rel.split("/").some((p) => !p || p.startsWith("."))) stop("That is not a note in this folder.");
    const target = join(base, ...rel.split("/"));
    let up = dirname(target);
    while (up !== base && inside(up, base)) { try { up = realpathSync(up); break; } catch { up = dirname(up); } }
    if (up !== base && !inside(up, base)) stop("That is not a note in this folder.");
    try { if (!inside(realpathSync(target), base)) stop("That is not a note in this folder."); } catch (error) { if (error.code !== "ENOENT") throw error; }
    return target;
  }

  async function temp(target, text, mode) {
    const t = join(dirname(target), `.storydeck-${randomBytes(6).toString("hex")}.tmp`);
    try {
      const f = await open(t, "wx", mode);
      try { await f.writeFile(text); await f.sync(); } finally { await f.close(); }
    } catch (error) { await rm(t, { force: true }); throw error; }
    return t;
  }
  /** A new note. False when that name is taken, also when something else took it a moment ago. */
  async function make(target, text) {
    const t = await temp(target, text, 0o666);
    try { await link(t, target); return true; } catch (error) {
      if (error.code === "EEXIST") return false;
      // Some drives have no hard links. "wx" still never writes over a file.
      try { const f = await open(target, "wx"); try { await f.writeFile(text); await f.sync(); } finally { await f.close(); } return true; } catch (e) { if (e.code === "EEXIST") return false; throw e; }
    } finally { await rm(t, { force: true }); }
  }
  /** Changes a note only while it still reads `was`. */
  async function change(target, was, text) {
    if ((await readFile(target, "utf8").catch(() => null)) !== was) return false;
    const t = await temp(target, text, (await stat(target)).mode & 0o777);
    try {
      if ((await readFile(target, "utf8").catch(() => null)) !== was) return false;
      await rename(t, realpathSync(target));
      return true;
    } finally { await rm(t, { force: true }); }
  }

  /** Where new readings go: a StoryDeck folder, or 2.Areas/StoryDeck in a vault with numbered folders, as on the phone. */
  async function place(base) { return (await stat(join(base, "2.Areas")).catch(() => null))?.isDirectory() ? "2.Areas/StoryDeck" : "StoryDeck"; }

  function keep(next) {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    const t = `${file}.${randomBytes(4).toString("hex")}.tmp`;
    writeFileSync(t, JSON.stringify({ folder: next }, null, 2) + "\n", { mode: 0o600 });
    renameSync(t, file);
    path = next;
  }

  return {
    look,
    /** Called with a folder the person picked in the system's own window, or gave when starting the app. */
    async use(p, { typed = false } = {}) {
      const at = spelled(p), f = await look(at);
      if (at === sep || at === resolve(home)) stop("Pick a folder inside your home folder, not all of it.");
      if (at.slice(at.startsWith(resolve(home) + sep) ? resolve(home).length : 0).split(sep).some((x) => x.startsWith("."))) stop("That is a hidden folder. Pick a normal one.");
      if (f.state === "file") stop(`${f.name} is a file, not a folder.`);
      // A folder given at the start may be on a drive that isn't connected yet. It never replaces one that works.
      if (["missing", "closed"].includes(f.state) && (!typed || (await look()).state === "ok")) stop(f.state === "closed" ? `This account may not open ${at}.` : `There is no folder at ${at}.`);
      keep(at);
      return look();
    },
    /** All readings in the folder, wherever they were moved to. */
    async list() {
      const base = await root(), out = [];
      let seen = 0, skipped = 0;
      const walk = async (rel, depth) => {
        let entries;
        try { entries = await readdir(join(base, rel), { withFileTypes: true }); } catch { skipped++; return; }
        for (const e of entries) {
          if (e.name.startsWith(".") || e.name === "node_modules") continue;
          const p = rel ? `${rel}/${e.name}` : e.name;
          if (e.isDirectory()) { if (depth < MAX_DEPTH) await walk(p, depth + 1); else skipped++; continue; }
          if (!e.isFile() || !/\.md$/i.test(e.name)) continue;
          if (++seen > MAX_FILES) { skipped++; return; }
          try {
            const f = await open(join(base, p), "r");
            try {
              const s = await f.stat(), head = Buffer.alloc(Math.min(4096, s.size));
              await f.read(head, 0, head.length, 0);
              if (s.size <= MAX_NOTE && isReading(head.toString("utf8"))) out.push({ path: p, text: await readFile(join(base, p), "utf8") });
            } finally { await f.close(); }
          } catch { skipped++; }
        }
      };
      await walk("", 0);
      return { readings: out, skipped };
    },
    /** Keeps the reading on the table. The note it was last kept in is only changed while nobody else changed it. */
    async save({ text, project, date, spread, path: before, was }) {
      if (typeof text !== "string" || Buffer.byteLength(text) > MAX_NOTE || !(isReading(text) || isChat(text)) || !/^\d{4}-\d\d-\d\d$/.test(date)) stop("This reading can't be saved.");
      const base = await root(true), name = safe(basename(base)), own = safe(project);
      const dir = (await place(base)) + (own === name ? "" : `/${own}`);
      if (before && dirname(before) === dir && await change(check(base, before), was, text)) return { path: before, again: true };
      check(base, `${dir}/x.md`);
      await mkdir(join(base, ...dir.split("/")), { recursive: true });
      for (let i = 1; i < 500; i++) { const p = `${dir}/${nameOf(date, spread, i)}`; if (await make(check(base, p), text)) return { path: p, again: false }; }
      return stop("There are too many readings with that name.");
    },
    async read(rel) { return readFile(check(await root(), rel), "utf8"); },
    /** One more line at the end. The note is read again first, so nothing written elsewhere is lost. */
    async add(rel, end) {
      const target = check(await root(true), rel);
      for (let i = 0; i < 5; i++) { const was = await readFile(target, "utf8"), text = was.replace(/\s+$/, "") + end; if (await change(target, was, text)) return text; }
      return stop("That note is being changed right now. Try again.");
    },
    async where(rel) { return check(await root(), rel); },
  };
}
