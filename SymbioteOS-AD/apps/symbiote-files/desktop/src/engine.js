// The file engine for the desktop. No Electron here, so the tests run it as it is.
// The phone has the same engine in Java (android/src/.../Engine.java); shared/cases.json tests both.
import { randomBytes } from "node:crypto";
import * as fs from "node:fs";
import * as fsp from "node:fs/promises";
import { basename, dirname, join } from "node:path";

export const VAULTS = ["os", "colony", "work"];
export const VAULT_NAMES = { os: "Symbiote OS", colony: "Symbiote Colony", work: "Work/Personal" };
export const LIMITS = { hits: 500, depth: 40, text: 256 * 1024, history: 200, tidy: 5000 };
const CLASHES = ["both", "skip", "replace"];
const SIDECARS = ["xmp", "aae", "srt", "vtt", "nfo"];
const UNFINISHED = ["part", "partial", "crdownload", "download", "tmp"];
const DAY = 86400000;
export const newId = () => randomBytes(6).toString("hex");

// ---------- names and paths ----------
export function extension(name) {
  const dot = name.lastIndexOf(".");
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : "";
}
export function kindOf(name, kinds) {
  const ext = extension(name);
  return Object.keys(kinds).find((k) => kinds[k].includes(ext)) || "other";
}
export function numbered(name, n, folder = false) {
  const ext = folder ? "" : extension(name);
  const stem = ext ? name.slice(0, -(ext.length + 1)) : name;
  return `${stem} (${n})${name.slice(stem.length)}`;
}
/** What is wrong with a name, as a sentence, or "". */
export function nameProblem(name) {
  if (typeof name !== "string" || !name.trim()) return "Type a name.";
  if (name === "." || name === "..") return "That name is reserved.";
  if (/[/\0]/.test(name)) return "A name cannot contain /.";
  if (Buffer.byteLength(name) > 255) return "That name is too long.";
  return "";
}
export const inside = (path, folder) => Boolean(folder) && (path === folder || path.startsWith(folder.endsWith("/") ? folder : `${folder}/`));
const fold = (s) => s.normalize("NFC").toLowerCase();
/** Every word has to be in the name, in any order. */
export function matches(name, words) {
  const n = fold(name);
  const w = fold(words).split(/\s+/).filter(Boolean);
  return w.length > 0 && w.every((x) => n.includes(x));
}
export const encodePath = (p) => p.split("/").map(encodeURIComponent).join("/");
const decodePath = (p) => { try { return decodeURIComponent(p); } catch { return p; } };

/** The real path, also when the last parts do not exist yet, so a link cannot hide where a folder is. */
export function real(path) {
  let head = path;
  const tail = [];
  for (;;) {
    try { return join(fs.realpathSync(head), ...tail); } catch { /* go up one */ }
    const up = dirname(head);
    if (up === head) return path;
    tail.unshift(basename(head));
    head = up;
  }
}
/** Where an item itself lies: links above it are followed, the item is not. */
export const spot = (path) => (path === "/" ? "/" : join(real(dirname(path)), basename(path)));

/** The vault whose folder holds this path. The deepest folder wins, so one vault can sit inside another. */
export function ownerOf(path, vaults) {
  let best = "";
  let length = -1;
  for (const v of VAULTS) {
    const folder = vaults[v] && real(vaults[v]);
    if (folder && inside(path, folder) && folder.length > length) { best = v; length = folder.length; }
  }
  return best;
}

const lstat = (p) => { try { return fs.lstatSync(p); } catch { return null; } };
const month = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const stamp = (ms) => { const d = new Date(ms); return new Date(ms - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19); };
const why = (e) => ({ EACCES: "No permission", EPERM: "No permission", ENOENT: "It is gone", ENOSPC: "The drive is full", EROFS: "The drive is read-only", ENAMETOOLONG: "The name is too long", ENOTEMPTY: "The folder is not empty", EBUSY: "It is in use", EINVAL: "This drive does not allow that name", ENOTDIR: "That is not a folder" }[e.code] || e.message);
const say = (e) => (e.code ? Object.assign(new Error(`${why(e)}.`), { cause: e }) : e);
class Stopped extends Error { constructor() { super("Stopped"); } }

/**
 * place: { folder: own data folder, kinds, homeBin: {dir, top: ""}, binAt(path): {dir, top} or null for another drive,
 *          bins(): every bin there is now, keep(): paths that stay where they are, phone: shared storage only, roots() }
 */
export function createEngine(place) {
  const { folder, kinds } = place;
  const stateFile = join(folder, "state.json");
  const jobFile = join(folder, "job.json");
  const historyDir = join(folder, "history");
  fs.mkdirSync(historyDir, { recursive: true, mode: 0o700 });

  // ---------- state ----------
  const writeJson = (file, value) => { fs.writeFileSync(`${file}.new`, JSON.stringify(value), { mode: 0o600, flush: true }); fs.renameSync(`${file}.new`, file); };
  const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };
  function state() {
    const s = readJson(stateFile) || {};
    return {
      vaults: Object.fromEntries(VAULTS.map((v) => [v, typeof s.vaults?.[v] === "string" && !(place.phone && v === "os") ? s.vaults[v] : ""])),
      stars: (Array.isArray(s.stars) ? s.stars : []).filter((x) => typeof x === "string").slice(0, 50),
      view: { grid: s.view?.grid === true, hidden: s.view?.hidden === true, sort: ["name", "date", "size", "kind"].includes(s.view?.sort) ? s.view.sort : "name", down: s.view?.down === true },
    };
  }
  const setState = (change) => writeJson(stateFile, { ...state(), ...change });
  const vaults = () => state().vaults;

  // ---------- checks ----------
  function allowed(path) {
    if (typeof path !== "string" || !path.startsWith("/") || path.includes("\0")) throw new Error("That is not a full path.");
    if (place.phone && !place.roots().some((r) => inside(real(path), real(r)))) throw new Error("That is not in the phone's storage.");
    return path;
  }
  const several = (paths) => { if (!Array.isArray(paths) || !paths.length) throw new Error("Choose something first."); return [...new Set(paths.map((p) => spot(allowed(p))))]; };
  function goodName(name) { const wrong = nameProblem(name); if (wrong) throw new Error(wrong); return name; }
  /** Home folders, drives and vault folders are not moved, renamed or binned, and neither is a folder around one. */
  function held(at) {
    const v = vaults();
    for (const id of VAULTS) if (v[id] && inside(real(v[id]), at)) return at === real(v[id]) ? `This is the ${VAULT_NAMES[id]} vault, so it stays here` : `The ${VAULT_NAMES[id]} vault is in here, so it stays`;
    for (const k of [...place.keep(), folder, ...place.bins().map((b) => b.dir)]) if (inside(real(k), at)) return "The system needs this folder, so it stays";
    return "";
  }
  /** Vaults that a copy of this item would take something from. */
  const touched = (at, v) => new Set([ownerOf(at, v), ...VAULTS.filter((id) => v[id] && inside(real(v[id]), at))].filter(Boolean));

  // ---------- one job at a time ----------
  let busy = null;
  async function job(work, tell = () => {}) {
    if (busy) throw new Error("Wait until the other job is done, or stop it.");
    const b = busy = { stop: false, done: 0, total: 0, bytes: 0, all: 0, name: "", shown: 0 };
    b.tell = (force) => { if (force || Date.now() - b.shown > 80) { b.shown = Date.now(); tell({ done: b.done, total: b.total, bytes: b.bytes, all: b.all, name: b.name }); } };
    try { return await work(b); } finally { busy = null; }
  }
  /** A copy grows under a hidden name. Its path is written down first, so a cut-off copy can be cleared away later. */
  const partName = (dir) => join(dir, `.symbiote-part-${newId()}`);
  function clearPart() {
    const left = readJson(jobFile)?.part;
    if (typeof left === "string" && /^\.symbiote-part-[a-f0-9]{12}$/.test(basename(left))) fs.rmSync(left, { recursive: true, force: true });
    fs.rmSync(jobFile, { force: true });
  }

  async function weigh(at, b) {
    const st = await fsp.lstat(at);
    if (st.isFile()) b.all += st.size;
    if (st.isDirectory()) for (const name of await fsp.readdir(at)) { if (b.stop) throw new Stopped(); await weigh(join(at, name), b); }
  }

  async function copyFile(from, to, st, b) {
    try { await fsp.copyFile(from, to, fs.constants.COPYFILE_EXCL | fs.constants.COPYFILE_FICLONE_FORCE); b.bytes += st.size; } catch (e) {
      if (["ENOENT", "EACCES", "ENOSPC"].includes(e.code)) throw e;
      await fsp.rm(to, { force: true }); // this drive cannot share blocks, so read and write
      const input = await fsp.open(from, "r");
      try {
        const output = await fsp.open(to, "wx", 0o600);
        try {
          const buffer = Buffer.allocUnsafe(1 << 20);
          for (;;) {
            if (b.stop) throw new Stopped();
            const { bytesRead } = await input.read(buffer, 0, buffer.length, null);
            if (!bytesRead) break;
            for (let sent = 0; sent < bytesRead;) sent += (await output.write(buffer, sent, bytesRead - sent)).bytesWritten;
            b.bytes += bytesRead;
            b.tell();
          }
          await output.sync();
        } finally { await output.close(); }
      } finally { await input.close(); }
    }
    const [after, copy] = await Promise.all([fsp.lstat(from), fsp.lstat(to)]);
    if (after.size !== st.size || after.mtimeMs !== st.mtimeMs) throw new Error(`${basename(from)} changed while it was copied`);
    if (copy.size !== st.size) throw new Error(`The copy of ${basename(from)} is not complete`);
    await fsp.chmod(to, st.mode & 0o777).catch(() => {}); // some drives have no permissions
    await fsp.utimes(to, st.atime, st.mtime).catch(() => {});
  }

  /** Copies one item. `list` gets everything copied, children first, for the clean-up after a move. */
  async function copyTree(from, to, b, list) {
    if (b.stop) throw new Stopped();
    const st = await fsp.lstat(from);
    if (st.isSymbolicLink()) await fsp.symlink(await fsp.readlink(from), to);
    else if (st.isFile()) await copyFile(from, to, st, b);
    else if (st.isDirectory()) {
      await fsp.mkdir(to, { mode: 0o700 });
      for (const name of await fsp.readdir(from)) await copyTree(join(from, name), join(to, name), b, list);
      await fsp.chmod(to, st.mode & 0o777).catch(() => {});
      await fsp.utimes(to, st.atime, st.mtime).catch(() => {});
    } else throw new Error(`${basename(from)} is a device or socket, not a file`);
    list.push({ path: from, dir: st.isDirectory(), size: st.size, mtime: st.mtimeMs });
  }

  async function copyItem(from, to, b, list = []) {
    if (lstat(to)) throw new Error("Same name is already there");
    const part = partName(dirname(to));
    writeJson(jobFile, { part });
    try {
      await copyTree(from, part, b, list);
      if (lstat(to)) throw new Error("Same name is already there");
      await fsp.rename(part, to);
    } catch (e) { await fsp.rm(part, { recursive: true, force: true }).catch(() => {}); throw e; } finally { fs.rmSync(jobFile, { force: true }); }
    return list;
  }

  /** Moves by name where possible. To another drive: copy, check, then remove exactly what was copied. */
  async function moveItem(from, to, b) {
    if (lstat(to)) throw new Error("Same name is already there");
    try { await fsp.rename(from, to); return ""; } catch (e) { if (e.code !== "EXDEV") throw e; }
    await weigh(from, b);
    const list = await copyItem(from, to, b);
    let left = 0;
    for (const x of list) {
      try {
        if (x.dir) await fsp.rmdir(x.path);
        else { const st = await fsp.lstat(x.path); if (st.size !== x.size || st.mtimeMs !== x.mtime) throw new Error("changed"); await fsp.unlink(x.path); }
      } catch { left++; }
    }
    return left ? "Copied, but part of the original could not be removed" : "";
  }

  // ---------- the bin (the desktop's own Trash, also used by the other file managers) ----------
  const infoOf = (bin, name) => join(bin.dir, "info", `${name}.trashinfo`);
  async function binItem(at, b) {
    const hold = held(at);
    if (hold) throw new Error(hold);
    if (!lstat(at)) throw Object.assign(new Error(), { code: "ENOENT" });
    let bin = place.binAt(at);
    try { for (const d of ["files", "info"]) fs.mkdirSync(join(bin.dir, d), { recursive: true, mode: 0o700 }); } catch { bin = null; }
    if (!bin) { bin = place.homeBin; for (const d of ["files", "info"]) fs.mkdirSync(join(bin.dir, d), { recursive: true, mode: 0o700 }); }
    if (place.bins().some((x) => inside(at, real(x.dir)))) throw new Error("It is in the bin already");
    const base = Buffer.byteLength(basename(at)) > 200 ? newId() : basename(at);
    const where = bin.top && inside(at, bin.top) ? at.slice(bin.top.length).replace(/^\/+/, "") : at;
    let name = base;
    for (let n = 2; ; n++) {
      try {
        if (lstat(join(bin.dir, "files", name))) throw Object.assign(new Error(), { code: "EEXIST" });
        fs.writeFileSync(infoOf(bin, name), `[Trash Info]\nPath=${encodePath(where)}\nDeletionDate=${stamp(Date.now())}\n`, { flag: "wx", mode: 0o600 });
        break;
      } catch (e) { if (e.code !== "EEXIST") throw e; name = numbered(base, n); }
    }
    const to = join(bin.dir, "files", name);
    let note;
    try { note = await moveItem(at, to, b); } catch (e) { fs.rmSync(infoOf(bin, name), { force: true }); throw e; }
    return { to, note };
  }
  function binned(id) {
    const bin = typeof id === "string" && nameProblem(basename(id)) === "" && place.bins().find((x) => join(x.dir, "files") === dirname(id));
    if (!bin) throw new Error("That is not in the bin.");
    const name = basename(id);
    const info = (() => { try { return fs.readFileSync(infoOf(bin, name), "utf8"); } catch { return ""; } })();
    const path = decodePath(/^Path=(.*)$/m.exec(info)?.[1] || "");
    const from = !path ? "" : path.startsWith("/") ? path : join(bin.top || "/", path);
    return { bin, name, info: infoOf(bin, name), from, when: Date.parse(/^DeletionDate=(.*)$/m.exec(info)?.[1] || "") || 0 };
  }
  async function unbin(id, b) {
    const x = binned(id);
    if (!x.from) throw new Error("Its old place is not known");
    allowed(x.from);
    if (!lstat(id)) throw new Error("No longer in the bin");
    await fsp.mkdir(dirname(x.from), { recursive: true });
    const to = free(x.from, lstat(id).isDirectory());
    await moveItem(id, to, b);
    fs.rmSync(x.info, { force: true });
    return to;
  }

  function free(path, dir, taken = new Set()) {
    let to = path;
    for (let n = 2; taken.has(to) || lstat(to); n++) to = join(dirname(path), numbered(basename(path), n, dir));
    return to;
  }

  // ---------- history ----------
  const ID = /^\d{13}-[a-f0-9]{12}$/;
  const recordFile = (id) => { if (!ID.test(id)) throw new Error("Unknown entry."); return join(historyDir, `${id}.json`); };
  const recordIds = () => fs.readdirSync(historyDir).map((f) => f.replace(/\.json$/, "")).filter((x) => ID.test(x)).sort().reverse();
  function open(action, more = {}) {
    const record = { id: `${Date.now()}-${newId()}`, action, at: Date.now(), done: [], ...more };
    let saved = 0;
    /** Written while it runs, so a job that is cut off can still be undone. Long jobs are written at most once a second. */
    record.add = (line) => { record.done.push(line); if (Date.now() - saved > 1000 || record.done.length < 20) { writeJson(recordFile(record.id), { ...record }); saved = Date.now(); } };
    record.close = () => {
      if (record.done.length) writeJson(recordFile(record.id), { ...record });
      for (const old of recordIds().slice(LIMITS.history)) fs.rmSync(recordFile(old), { force: true });
    };
    return record;
  }
  const canUndo = (r) => r.done.some((d) => !d.undone);
  const result = (record, failed, skipped = 0, stopped = false) => ({ id: record.done.length ? record.id : "", action: record.action, done: record.done.length, skipped, failed, stopped, notes: record.done.filter((d) => d.note).map((d) => ({ path: d.to, note: d.note })) });

  // ---------- copy, move and tidy ----------
  function checkTransfer(action, paths, dest) {
    if (!["copy", "move"].includes(action)) throw new Error("Unknown action.");
    const target = real(allowed(dest));
    if (!fs.statSync(target, { throwIfNoEntry: false })?.isDirectory()) throw new Error("That folder is not there any more.");
    if (place.bins().some((x) => inside(target, real(x.dir)))) throw new Error("Use the bin button to put something in the bin.");
    const v = vaults();
    const to = ownerOf(target, v);
    const out = { action, dest: target, to, items: [], crossings: [], clashes: [], refused: [] };
    const names = new Set();
    for (const at of several(paths)) {
      const name = basename(at);
      const refuse = (note) => out.refused.push({ path: at, note });
      const st = lstat(at);
      const here = dirname(at) === target;
      if (!st) { refuse("It is gone"); continue; }
      if (st.isDirectory() && inside(target, at)) { refuse("A folder cannot go into itself"); continue; }
      if (action === "move" && here) { refuse("It is here already"); continue; }
      if (action === "move") { const hold = held(at); if (hold) { refuse(hold); continue; } }
      const from = [...touched(at, v)].filter((x) => to && x !== to);
      if (from.length) out.crossings.push({ path: at, from, to });
      const clash = !here && (Boolean(lstat(join(target, name))) || names.has(name));
      if (clash) out.clashes.push(name);
      names.add(name);
      out.items.push({ from: at, to: join(target, name), dir: st.isDirectory(), here });
    }
    return out;
  }

  async function transfer(action, paths, dest, { clash = "both", allowCrossing = false } = {}, tell) {
    const plan = checkTransfer(action, paths, dest);
    if (plan.crossings.length && allowCrossing !== true) throw new Error("This crosses the Membrane. Approve the crossing first.");
    if (!CLASHES.includes(clash)) throw new Error("Unknown choice.");
    return job(async (b) => {
      const record = open(action, { dest: plan.dest, crossed: plan.crossings.length > 0 });
      const failed = [...plan.refused];
      let skipped = 0;
      b.total = plan.items.length;
      try {
        if (action === "copy") for (const i of plan.items) await weigh(i.from, b).catch((e) => { if (e instanceof Stopped) throw e; });
        for (const item of plan.items) {
          if (b.stop) throw new Stopped();
          b.name = basename(item.from);
          b.tell(true);
          const line = { from: item.from, to: item.to };
          let saved = "";
          try {
            if (lstat(item.to)) {
              if (item.here || clash === "both") line.to = free(item.to, item.dir);
              else if (clash === "skip") { skipped++; b.done++; continue; }
              else {
                if (inside(item.from, item.to)) throw new Error("It is inside the folder it would replace");
                saved = (await binItem(item.to, b)).to;
              }
            }
            if (action === "copy") await copyItem(item.from, line.to, b); else line.note = await moveItem(item.from, line.to, b);
            if (saved) line.saved = saved;
            record.add(line);
          } catch (e) {
            if (saved && !lstat(item.to)) await unbin(saved, { ...b, stop: false }).catch(() => {}); // the old one comes back
            if (e instanceof Stopped) throw e;
            failed.push({ path: item.from, note: why(e) });
          }
          b.done++;
        }
      } catch (e) { if (!(e instanceof Stopped)) throw e; } finally { record.close(); }
      return result(record, failed, skipped, b.stop);
    }, tell);
  }

  /** Files in one folder, each with the subfolder it would go to. Looks only; `tidy` does exactly what was listed. */
  function planTidy(dir, by) {
    const root = real(allowed(dir));
    if (!["kind", "month"].includes(by)) throw new Error("Unknown choice.");
    if (root === "/" || ["/etc", "/usr", "/bin", "/lib", "/lib64", "/sbin", "/boot", "/dev", "/proc", "/sys", "/run", "/var", "/opt"].some((s) => inside(root, s) && !inside(root, "/run/media") && !inside(root, "/var/home"))) throw new Error("This is a system folder, so it is not tidied.");
    if (lstat(join(root, ".git"))) throw new Error("This folder is a Git project, so it stays in one piece.");
    const v = vaults();
    const owner = ownerOf(root, v);
    const files = new Map();
    const names = fs.readdirSync(root).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    for (const name of names) {
      const st = lstat(join(root, name));
      if (!st?.isFile() || name.startsWith(".") || UNFINISHED.includes(extension(name))) continue;
      files.set(name, st);
    }
    const goes = (name) => (by === "month" ? month(files.get(name).mtimeMs) : place.folders[kindOf(name, kinds)]);
    const out = { dir: root, by, files: [], stay: [], more: files.size > LIMITS.tidy };
    for (const [name, st] of [...files].slice(0, LIMITS.tidy)) {
      let to = goes(name);
      if (SIDECARS.includes(extension(name))) { // a sidecar follows its photo or video, or stays when two of them part
        const stem = name.slice(0, name.lastIndexOf(".")).toLowerCase();
        const mains = [...files.keys()].filter((m) => !SIDECARS.includes(extension(m)) && ["pictures", "video"].includes(kindOf(m, kinds)) && (m.toLowerCase() === stem || m.slice(0, m.lastIndexOf(".")).toLowerCase() === stem));
        const targets = new Set(mains.map(goes));
        if (targets.size > 1) { out.stay.push({ name, note: "Belongs to two files that part here" }); continue; }
        if (targets.size === 1) [to] = targets;
      }
      if (!to) { out.stay.push({ name, note: "Kind not known" }); continue; }
      const folderAt = join(root, to);
      const there = lstat(folderAt);
      if (there && !there.isDirectory()) { out.stay.push({ name, note: `${to} is not a folder` }); continue; }
      if (ownerOf(folderAt, v) !== owner) { out.stay.push({ name, note: "Stopped at the Membrane" }); continue; }
      out.files.push({ name, to, size: st.size, mtime: st.mtimeMs });
    }
    return out;
  }
  let planned = null;
  const previewTidy = (dir, by) => { planned = { id: newId(), plan: planTidy(dir, by) }; return { id: planned.id, ...planned.plan }; };
  async function tidy(id, tell) {
    if (!planned || planned.id !== id) throw new Error("Look at the list again first.");
    const { plan } = planned;
    planned = null;
    return job(async (b) => {
      const record = open("tidy", { dest: plan.dir });
      const failed = [];
      b.total = plan.files.length;
      try {
        for (const f of plan.files) {
          if (b.stop) break;
          const from = join(plan.dir, f.name);
          b.name = f.name;
          b.tell();
          try {
            const st = lstat(from);
            if (!st) throw Object.assign(new Error(), { code: "ENOENT" });
            if (st.size !== f.size || st.mtimeMs !== f.mtime) throw new Error("Changed since the list was made, left alone");
            const made = !lstat(join(plan.dir, f.to));
            if (made) await fsp.mkdir(join(plan.dir, f.to));
            const to = free(join(plan.dir, f.to, f.name), false);
            await moveItem(from, to, b);
            record.add({ from, to, ...(made ? { made: join(plan.dir, f.to) } : {}) });
          } catch (e) { failed.push({ path: from, note: why(e) }); }
          b.done++;
        }
      } finally { record.close(); }
      return result(record, failed, 0, b.stop);
    }, tell);
  }

  // ---------- undo ----------
  async function undoLine(action, d, b) {
    if (action === "make") {
      const st = lstat(d.to);
      if (!st) return;
      if (st.isDirectory() ? fs.readdirSync(d.to).length : st.size) throw new Error("It is not empty any more, so it stays");
      if (st.isDirectory()) fs.rmdirSync(d.to); else fs.unlinkSync(d.to);
      return;
    }
    if (action === "bin") { d.back = await unbin(d.to, b); return; }
    if (action === "copy") { if (lstat(d.to)) await binItem(d.to, b); } else {
      if (!lstat(d.to)) throw new Error("It is not there any more");
      const hold = held(d.to);
      if (hold) throw new Error(hold);
      const same = lstat(d.from);
      if (same && !(same.ino === lstat(d.to).ino && same.dev === lstat(d.to).dev)) throw new Error("Another item has its old name now");
      await fsp.mkdir(dirname(d.from), { recursive: true });
      if (same) await fsp.rename(d.to, d.from); else await moveItem(d.to, d.from, b);
    }
    if (d.saved && lstat(d.saved)) await unbin(d.saved, b);
  }
  async function undo(id, only, tell) {
    const file = recordFile(id);
    const r = readJson(file);
    if (!r) throw new Error("That entry is gone.");
    return job(async (b) => {
      const failed = [];
      let done = 0;
      const picked = r.done.map((d, i) => i).filter((i) => !r.done[i].undone && (!Array.isArray(only) || only.includes(i))).reverse();
      b.total = picked.length;
      try {
        for (const i of picked) {
          if (b.stop) break;
          b.name = basename(r.done[i].from || r.done[i].to);
          b.tell();
          try { await undoLine(r.action, r.done[i], b); r.done[i].undone = true; done++; } catch (e) { if (e instanceof Stopped) break; failed.push({ path: r.done[i].to, note: why(e) }); }
          b.done++;
        }
        for (const d of r.done) if (d.made && d.undone) try { fs.rmdirSync(d.made); } catch { /* still in use */ }
      } finally { writeJson(file, r); }
      return { id: "", action: "undo", done, skipped: 0, failed, stopped: b.stop, notes: [] };
    }, tell);
  }

  // ---------- looking ----------
  async function entry(dir, name) {
    const path = join(dir, name);
    try {
      const st = await fsp.lstat(path);
      const e = { name, path, dir: st.isDirectory(), size: st.size, mtime: Math.floor(st.mtimeMs) };
      if (st.isSymbolicLink()) {
        e.link = true;
        try { const t = await fsp.stat(path); e.dir = t.isDirectory(); e.size = t.size; } catch { e.broken = true; }
      } else if (!e.dir && !st.isFile()) e.special = true;
      return e;
    } catch { return null; } // gone since the folder was read
  }
  async function list(dir) {
    allowed(dir);
    const path = dir.length > 1 ? dir.replace(/\/+$/, "") || "/" : dir;
    let names;
    try { names = await fsp.readdir(path); } catch (e) { throw say(e); }
    const v = vaults();
    const roots = Object.fromEntries(VAULTS.filter((x) => v[x]).map((x) => [real(v[x]), x]));
    const at = real(path);
    const entries = [];
    for (let i = 0; i < names.length; i += 256) entries.push(...(await Promise.all(names.slice(i, i + 256).map((n) => entry(path, n)))).filter(Boolean));
    for (const e of entries) { const r = roots[join(at, e.name)]; if (r) e.vault = r; }
    let writable = true;
    try { fs.accessSync(path, fs.constants.W_OK); } catch { writable = false; }
    const top = path === "/" || (place.phone && place.roots().some((r) => real(r) === at));
    return { path, up: top ? "" : dirname(path), vault: ownerOf(at, v), writable, entries };
  }

  let searching = 0;
  /** Looks for names below a folder. Stays in the vault it starts in, and out of links. A new search ends the last one. */
  async function search(dir, words, hidden = false) {
    const mine = ++searching;
    const v = vaults();
    const root = real(allowed(dir));
    const owner = ownerOf(root, v);
    const hits = [];
    const notes = [];
    let closed = 0;
    const walk = async (at, shown, depth) => {
      if (mine !== searching || hits.length >= LIMITS.hits) return;
      let items;
      try { items = await fsp.readdir(at, { withFileTypes: true }); } catch { closed++; return; }
      for (const x of items) {
        if (!hidden && x.name.startsWith(".")) continue;
        if (hits.length >= LIMITS.hits) return;
        const path = join(at, x.name);
        const crossing = x.isDirectory() && VAULTS.find((id) => id !== owner && v[id] && real(v[id]) === path);
        if (matches(x.name, words)) { const e = await entry(shown, x.name); if (e) hits.push(crossing ? { ...e, vault: crossing } : e); }
        if (!x.isDirectory()) continue;
        if (crossing) notes.push(`Did not look inside the ${VAULT_NAMES[crossing]} vault.`);
        else if (depth < LIMITS.depth && !["/proc", "/sys", "/dev"].includes(path)) await walk(path, join(shown, x.name), depth + 1);
      }
    };
    await walk(root, dir, 0);
    if (mine !== searching) return null;
    if (hits.length >= LIMITS.hits) notes.push(`Showing the first ${LIMITS.hits}.`);
    if (closed) notes.push(`${closed} folder${closed === 1 ? "" : "s"} could not be opened.`);
    return { hits, notes };
  }

  async function details(paths) {
    const sum = { files: 0, folders: 0, bytes: 0, closed: 0 };
    const items = several(paths);
    const until = Date.now() + 20000;
    const walk = async (at, top) => {
      const st = await fsp.lstat(at).catch(() => null);
      if (!st) { sum.closed++; return; }
      if (!st.isDirectory()) { sum.files++; sum.bytes += st.size; return; }
      if (!top) sum.folders++;
      if (Date.now() > until) { sum.cut = true; return; }
      let names;
      try { names = await fsp.readdir(at); } catch { sum.closed++; return; }
      for (const n of names) await walk(join(at, n), false);
    };
    for (const p of items) await walk(p, items.length === 1);
    if (items.length === 1) {
      const st = lstat(items[0]);
      if (!st) throw new Error("It is gone.");
      Object.assign(sum, { path: items[0], name: basename(items[0]), dir: st.isDirectory(), mtime: Math.floor(st.mtimeMs), vault: ownerOf(items[0], vaults()) });
      if (!place.phone) sum.mode = (st.mode & 0o777).toString(8).padStart(3, "0");
      if (st.isSymbolicLink()) sum.target = fs.readlinkSync(items[0]);
    }
    return sum;
  }

  async function text(path) {
    const file = await fsp.open(allowed(path), fs.constants.O_RDONLY | fs.constants.O_NONBLOCK).catch((e) => { throw say(e); });
    try {
      const st = await file.stat();
      if (!st.isFile()) throw new Error("That is not a file.");
      const buffer = Buffer.alloc(Math.min(st.size, LIMITS.text));
      const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
      const part = buffer.subarray(0, bytesRead);
      if (part.includes(0)) throw new Error("This is not a text file.");
      return { text: part.toString("utf8"), cut: st.size > LIMITS.text };
    } finally { await file.close(); }
  }

  clearPart();
  return {
    state, list, search, details, text, checkTransfer, transfer, previewTidy, tidy, undo, allowed, held,
    stop: () => { if (busy) busy.stop = true; },
    stopSearch: () => { searching++; },
    isBusy: () => Boolean(busy),
    setView: (view) => setState({ view: { ...state().view, ...view } }),
    star(path, on) { allowed(path); const stars = state().stars.filter((s) => s !== path); setState({ stars: on ? [...stars, path] : stars }); },
    setVault(vault, path) {
      if (!VAULTS.includes(vault) || (place.phone && vault === "os")) throw new Error(vault === "os" ? "The Symbiote OS vault stays on the computer." : "Unknown vault.");
      const s = state();
      let target = "";
      if (path) {
        target = real(allowed(path));
        if (!fs.statSync(target, { throwIfNoEntry: false })?.isDirectory()) throw new Error("Choose a folder.");
        if (target === "/") throw new Error("Choose a folder, not the whole computer.");
        const twin = VAULTS.find((v) => v !== vault && s.vaults[v] && real(s.vaults[v]) === target);
        if (twin) throw new Error(`That folder is already the ${VAULT_NAMES[twin]} vault.`);
      }
      setState({ vaults: { ...s.vaults, [vault]: target } });
    },
    async make(dir, name, isFolder) {
      const to = join(real(allowed(dir)), goodName(name));
      if (lstat(to)) throw new Error("Same name is already there.");
      try { if (isFolder) await fsp.mkdir(to); else await fsp.writeFile(to, "", { flag: "wx" }); } catch (e) { throw say(e); }
      const record = open("make");
      record.add({ from: "", to });
      return { ...result(record, []), path: join(dir, name) };
    },
    async rename(path, name) {
      const [from] = several([path]);
      const to = join(dirname(from), goodName(name));
      if (to === from) return { id: "", action: "rename", done: 0, skipped: 0, failed: [], notes: [] };
      const hold = held(from);
      if (hold) throw new Error(`${hold}.`);
      const a = lstat(from);
      const c = lstat(to);
      if (!a) throw new Error("It is gone.");
      if (c && !(a.ino === c.ino && a.dev === c.dev && fold(name) === fold(basename(from)))) throw new Error("Same name is already there.");
      try { await fsp.rename(from, to); } catch (e) { throw say(e); }
      const record = open("rename");
      record.add({ from, to });
      return result(record, []);
    },
    bin: (paths, tell) => job(async (b) => {
      const items = several(paths);
      const record = open("bin");
      const failed = [];
      b.total = items.length;
      try {
        for (const at of items) {
          if (b.stop) break;
          b.name = basename(at);
          b.tell();
          try { const { to, note } = await binItem(at, b); record.add({ from: at, to, ...(note ? { note } : {}) }); } catch (e) { if (e instanceof Stopped) break; failed.push({ path: at, note: why(e) }); }
          b.done++;
        }
      } finally { record.close(); }
      return result(record, failed, 0, b.stop);
    }, tell),
    async binList() {
      const v = vaults();
      const out = [];
      for (const bin of place.bins()) {
        let names;
        try { names = await fsp.readdir(join(bin.dir, "files")); } catch { continue; }
        for (const n of names) {
          const e = await entry(join(bin.dir, "files"), n);
          if (!e) continue;
          const x = binned(e.path);
          out.push({ ...e, id: e.path, name: x.from ? basename(x.from) : n, from: x.from, mtime: x.when, vault: x.from ? ownerOf(spot(x.from), v) : "" });
        }
      }
      return out.sort((a, b) => b.mtime - a.mtime);
    },
    restore: (ids, tell) => job(async (b) => {
      const failed = [];
      let done = 0;
      b.total = ids.length;
      for (const id of ids) {
        if (b.stop) break;
        b.name = basename(id);
        b.tell();
        try { await unbin(id, b); done++; } catch (e) { if (e instanceof Stopped) break; failed.push({ path: id, note: why(e) }); }
        b.done++;
      }
      return { id: "", action: "restore", done, skipped: 0, failed, stopped: b.stop, notes: [] };
    }, tell),
    /** For good. Only for what is in the bin. */
    erase: (ids, tell) => job(async (b) => {
      const failed = [];
      let done = 0;
      b.total = ids.length;
      for (const id of ids) {
        if (b.stop) break;
        b.name = basename(id);
        b.tell();
        try { const x = binned(id); await fsp.rm(id, { recursive: true, force: true }); fs.rmSync(x.info, { force: true }); done++; } catch (e) { failed.push({ path: id, note: why(e) }); }
        b.done++;
      }
      return { id: "", action: "erase", done, skipped: 0, failed, stopped: b.stop, notes: [] };
    }, tell),
    /** The phone has no system bin that empties itself, so the app does it. */
    cleanUp(now = Date.now(), days = 30) {
      for (const bin of place.bins()) {
        let names;
        try { names = fs.readdirSync(join(bin.dir, "files")); } catch { continue; }
        for (const n of names) { const x = binned(join(bin.dir, "files", n)); if (x.when && now - x.when > days * DAY) { fs.rmSync(join(bin.dir, "files", n), { recursive: true, force: true }); fs.rmSync(x.info, { force: true }); } }
      }
    },
    history: () => recordIds().map((id) => readJson(recordFile(id))).filter((r) => r && Array.isArray(r.done)).map((r) => ({ id: r.id, action: r.action, at: r.at, dest: r.dest || "", crossed: r.crossed === true, count: r.done.length, undone: r.done.filter((d) => d.undone).length, open: canUndo(r), first: r.done[0]?.from || r.done[0]?.to || "" })),
    record: (id) => readJson(recordFile(id))?.done.map(({ from, to, undone, note }) => ({ from, to, undone: undone === true, note: note || "" })) || [],
  };
}
