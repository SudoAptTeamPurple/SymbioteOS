// The computer's side of the library: vault folders, recent files, favorites, safe saving and unsaved work.
// Paths are the ids of files. The page can only reach files in a vault folder, files that were opened
// before, and files that someone picked in a file window or opened from the file manager.
import { constants } from "node:fs";
import { access, chmod, lstat, mkdir, open, readFile, readdir, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, extname, isAbsolute, join, sep } from "node:path";
import { randomBytes } from "node:crypto";

export const VAULTS = { os: "Symbiote OS", colony: "Symbiote Colony", work: "Work/Personal" };
export const TYPES = [".docx", ".md", ".markdown", ".txt", ".html", ".htm", ".xlsx", ".xlsm", ".csv", ".tsv", ".pdf"];
const MOST = 5000, DEEP = 10, LARGEST = 300e6;
const inside = (path, folder) => path === folder || path.startsWith(folder.endsWith(sep) ? folder : folder + sep);
const plainError = (e, name) => new Error({ ENOENT: `${name} is no longer there.`, EACCES: `You don’t have permission for ${name}.`, EPERM: `You don’t have permission for ${name}.`, EROFS: "That place can’t be written to.", ENOSPC: "The disk is full. Nothing was saved.", EISDIR: `${name} is a folder.` }[e.code] ?? e.message);

export async function createFiles(folder, home = homedir()) {
  const drafts = join(folder, "unsaved"), book = join(folder, "library.json");
  await mkdir(drafts, { recursive: true, mode: 0o700 });
  let state = { folders: {}, recent: [], stars: [] };
  try { const got = JSON.parse(await readFile(book, "utf8")); state = { folders: got.folders ?? {}, recent: got.recent ?? [], stars: got.stars ?? [] }; }
  catch (e) { if (e.code !== "ENOENT") await rename(book, `${book}.damaged`).catch(() => {}); }
  const granted = new Set();
  let writing = Promise.resolve();
  const keep = () => (writing = writing.catch(() => {}).then(() => replace(book, JSON.stringify(state, null, 1), 0o600)));

  /** Write next to the file and swap, so that a crash never leaves half a file. */
  async function replace(path, bytes, mode) {
    const temp = join(dirname(path), `.${basename(path).slice(0, 60)}.${randomBytes(4).toString("hex")}.part`);
    try {
      const f = await open(temp, "wx", mode ?? 0o666);
      try { await f.writeFile(bytes); await f.sync(); } finally { await f.close(); }
      if (mode !== undefined) await chmod(temp, mode);
      await rename(temp, path);
    } catch (e) { await rm(temp, { force: true }); throw e; }
  }
  const known = (path) => TYPES.includes(extname(path).toLowerCase());
  const vaultOf = (path) => Object.entries(state.folders).filter(([, f]) => inside(path, f)).sort((a, b) => b[1].length - a[1].length)[0]?.[0] ?? null;
  const label = (path) => (inside(path, home) ? `~${path.slice(home.length)}` : path);
  async function allowed(id) {
    if (typeof id !== "string" || !isAbsolute(id)) throw new Error("Unknown file.");
    const path = await realpath(id).catch((e) => { throw plainError(e, basename(id)); });
    if (!known(path)) throw new Error("This app can’t open this kind of file.");
    if (!granted.has(path) && !vaultOf(path) && !state.recent.some((r) => r.path === path)) throw new Error("Open this file with “Open a file” first.");
    return path;
  }
  const stampOf = (s) => `${s.mtimeMs}-${s.size}`;
  const touch = (path) => { state.recent = [{ path, time: Date.now() }, ...state.recent.filter((r) => r.path !== path)].slice(0, 100); keep(); };
  const draftFile = (key) => { if (!/^[\w-]{5,40}$/.test(key ?? "")) throw new Error("Unknown draft."); return join(drafts, key); };

  return {
    vaults: () => Object.entries(VAULTS).map(([id, name]) => ({ id, name, folder: !!state.folders[id], label: state.folders[id] ? label(state.folders[id]) : "" })),
    folderOf: (vault) => state.folders[vault],
    async setFolder(vault, path) {
      if (!VAULTS[vault]) throw new Error("Unknown vault.");
      const real = await realpath(path);
      if (dirname(real) === real) throw new Error("Choose a folder, not the whole disk.");
      const taken = Object.entries(state.folders).find(([v, f]) => v !== vault && f === real);
      if (taken) throw new Error(`That folder already belongs to ${VAULTS[taken[0]]}. Each vault needs its own.`);
      state.folders[vault] = real;
      await keep();
      return true;
    },
    /** Files someone picked or opened from outside. @returns the id */
    async grant(path) { const real = await realpath(path).catch((e) => { throw plainError(e, basename(path)); }); granted.add(real); return real; },
    async list(vault) {
      const root = state.folders[vault];
      if (!root) return { files: [], more: false };
      const others = Object.entries(state.folders).filter(([v]) => v !== vault).map(([, f]) => f), files = [], stars = new Set(state.stars), atHome = root === await realpath(home).catch(() => home);
      let more = false;
      const walk = async (dir, deep) => {
        const entries = await readdir(dir, { withFileTypes: true }).catch((e) => { if (dir === root) throw plainError(e, "The folder"); return []; });
        for (const e of entries) {
          if (files.length >= MOST) { more = true; return; }
          const path = join(dir, e.name);
          if (e.name.startsWith(".") || e.name.startsWith("~$")) continue;
          if (e.isDirectory()) {
            if (deep >= DEEP || e.name === "node_modules" || others.includes(path)) continue;
            if (atHome && dir === root && /^(Archives|Downloads)$/.test(e.name)) continue; // private exports and unsorted files
            await walk(path, deep + 1);
          } else if (e.isFile() && known(e.name)) {
            const s = await stat(path).catch(() => null);
            if (s) files.push({ id: path, name: e.name, time: s.mtimeMs, size: s.size, folder: dir === root ? "" : dir.slice(root.length + 1), star: stars.has(path) });
          }
        }
      };
      await walk(root, 0);
      return { files, more };
    },
    async recent() {
      const got = await Promise.all(state.recent.map(async (r) => ((await stat(r.path).catch(() => null))?.isFile() ? { id: r.path, name: basename(r.path), time: r.time, vault: vaultOf(r.path), folder: "", star: state.stars.includes(r.path) } : null)));
      return got.filter(Boolean);
    },
    async star(id, on) { const path = await allowed(id); state.stars = state.stars.filter((s) => s !== path); if (on === true) state.stars.push(path); await keep(); },
    async read(id) {
      const path = await allowed(id), name = basename(path);
      try {
        const s = await stat(path);
        if (!s.isFile()) throw new Error(`${name} is not a file.`);
        if (s.size > LARGEST) throw new Error(`${name} is too large to open here.`);
        const bytes = await readFile(path), readonly = await access(path, constants.W_OK).then(() => false, () => true);
        touch(path);
        return { name, vault: vaultOf(path), bytes, stamp: stampOf(s), readonly, path };
      } catch (e) { throw plainError(e, name); }
    },
    async write(id, bytes, stamp) {
      let path = id;
      const there = await lstat(id).catch(() => null);
      if (there) path = await allowed(id);
      else if (granted.has(id)) path = join(await realpath(dirname(id)), basename(id));
      else throw new Error(`${basename(String(id))} is no longer there. Save a copy instead.`);
      const name = basename(path);
      try {
        const s = there && (await stat(path));
        if (s && stamp !== null && stamp !== stampOf(s)) return { changed: true };
        try { await replace(path, bytes, s ? s.mode & 0o777 : undefined); }
        catch (e) { if (!s || !["EACCES", "EPERM"].includes(e.code)) throw e; await writeFile(path, bytes); } // the folder is closed, but the file itself may be open
        const now = await stat(path);
        granted.add(path); touch(path);
        return { stamp: stampOf(now) };
      } catch (e) { throw plainError(e, name); }
    },
    async create(vault, name, bytes) {
      const root = state.folders[vault];
      if (!root) throw new Error("Choose the vault’s folder first.");
      if (typeof name !== "string" || name !== basename(name) || name.startsWith(".") || !known(name)) throw new Error("Use another name.");
      const ext = extname(name), stem = name.slice(0, -ext.length);
      for (let n = 1; ; n++) {
        const path = join(root, n === 1 ? name : `${stem} (${n})${ext}`);
        try { const f = await open(path, "wx"); try { await f.writeFile(bytes); await f.sync(); } finally { await f.close(); } touch(path); return { id: path, name: basename(path), stamp: stampOf(await stat(path)) }; }
        catch (e) { if (e.code !== "EEXIST" || n > 99) throw plainError(e, name); }
      }
    },
    /** A place picked in the save window. The file may not exist yet. */
    async target(path) { const full = await realpath(path).catch(async () => join(await realpath(dirname(path)), basename(path))); granted.add(full); return { id: full, name: basename(full), vault: vaultOf(full) }; },
    untarget(id) { granted.delete(id); },
    allowed, known, vaultOf,
    async drafts(open = new Set()) {
      const out = [];
      for (const f of await readdir(drafts)) if (f.endsWith(".json") && !open.has(f.slice(0, -5))) try { const meta = JSON.parse(await readFile(join(drafts, f), "utf8")); out.push({ key: f.slice(0, -5), name: meta.name, time: meta.time }); } catch { /* half written: skip */ }
      return out.sort((a, b) => b.time - a.time);
    },
    async draft(key, { id, name, vault, stamp }, bytes) { const at = draftFile(key); await replace(`${at}.bin`, bytes, 0o600); await replace(`${at}.json`, JSON.stringify({ id: id ?? null, name, vault: vault ?? null, stamp: stamp ?? null, time: Date.now() }), 0o600); },
    async readDraft(key) { const at = draftFile(key), meta = JSON.parse(await readFile(`${at}.json`, "utf8")); if (meta.id && (await lstat(meta.id).catch(() => null))) granted.add(await realpath(meta.id)); else meta.id = null; return { meta, bytes: await readFile(`${at}.bin`) }; },
    async dropDraft(key) { const at = draftFile(key); await rm(`${at}.json`, { force: true }); await rm(`${at}.bin`, { force: true }); },
    settled: () => writing,
  };
}
