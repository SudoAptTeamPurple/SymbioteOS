// The three vault folders and everything the window may do in them. The page only names a vault and a
// path inside it; every path is checked here, so a mistake in the page (or in a note) cannot reach further.
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { lstat, mkdir, open, readdir, readFile, rename, rm, stat } from "node:fs/promises";
import { basename, dirname, join, sep } from "node:path";
import { real } from "./gen/rules.js";

export const VAULTS = { os: "Symbiote OS", colony: "Symbiote Colony", work: "Work/Personal" };
const PICTURE = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", avif: "image/avif" };
const MAX_NOTE = 4 * 1024 * 1024, MAX_PICTURE = 40 * 1024 * 1024, MAX_FILES = 20000;
// When a vault is the home folder itself, only its numbered folders and these two are notes.
const HOME_FOLDER = /^(\d+\.|SymbioteOS-AD$|brand$)/;
const stop = (message) => { throw new Error(message); };
const inside = (path, root) => path === root || path.startsWith(root + sep);
const kindOf = (name) => (/\.(md|base)$/i.test(name) ? "note" : Object.hasOwn(PICTURE, name.split(".").pop().toLowerCase()) ? "picture" : "");
const revOf = (s) => `${Math.floor(s.mtimeMs)}-${s.size}`;

export function createVaults({ home, file }) {
  let roots = {};
  try {
    const saved = JSON.parse(readFileSync(file, "utf8"));
    for (const v of Object.keys(VAULTS)) if (typeof saved[v] === "string" && saved[v].startsWith("/")) roots[v] = saved[v];
  } catch { /* first start */ }

  function rootOf(v) {
    if (!Object.hasOwn(VAULTS, v)) stop("Unknown vault.");
    return roots[v] ? real(roots[v]) : stop(`Choose a folder for ${VAULTS[v]} first.`);
  }
  /** Other vaults that sit inside this one. They keep to themselves. */
  const nested = (v, root) => Object.keys(roots).filter((o) => o !== v).map((o) => real(roots[o])).filter((r) => r !== root && inside(r, root));

  function check(v, path, { folder = false } = {}) {
    const root = rootOf(v);
    if (typeof path !== "string" || path.includes("\0") || path.startsWith("/") || (!path && !folder)) stop("That is not a place in this vault.");
    const parts = path ? path.split("/") : [];
    const target = real(join(root, ...parts));
    if (parts.some((p) => !p || p.startsWith(".")) || !inside(target, root)) stop("That is not a place in this vault.");
    const found = target.slice(root.length).split(sep).filter(Boolean);
    if (found.some((p) => p.startsWith("."))) stop("Hidden files are not part of the vault.");
    if (root === real(home) && (found.length > 1 || folder) && found[0] && !HOME_FOLDER.test(found[0])) stop(`${found[0]} is not part of the vault.`);
    if (nested(v, root).some((r) => inside(target, r))) stop("That folder belongs to another vault.");
    return target;
  }
  function checkNote(v, path) {
    if (kindOf(basename(String(path))) !== "note") stop("Only notes can be opened here.");
    return check(v, path);
  }

  async function put(target, data) {
    const old = await stat(target).catch(() => null);
    const temp = join(dirname(target), `.${basename(target).slice(0, 100)}.${randomBytes(4).toString("hex")}.tmp`);
    try {
      const f = await open(temp, "wx", old ? old.mode & 0o777 : 0o666);
      try { await f.writeFile(data); await f.sync(); } finally { await f.close(); }
      await rename(temp, target); // the note is either the old one or the new one, never half of it
    } catch (error) { await rm(temp, { force: true }); throw error; }
    return revOf(await stat(target));
  }

  return {
    roots: () => ({ ...roots }),
    check,
    /** Only main.js calls this, with a folder the person picked in the system's own window or a guess they confirmed. */
    use(v, folder) {
      if (!Object.hasOwn(VAULTS, v)) stop("Unknown vault.");
      const target = real(folder);
      if (target === "/" || target.slice(real(home).length).split(sep).some((p) => p.startsWith("."))) stop("Choose a normal folder for your notes.");
      const taken = Object.keys(roots).find((o) => o !== v && real(roots[o]) === target);
      if (taken) stop(`That folder is already ${VAULTS[taken]}. Each vault needs its own.`);
      const next = { ...roots, [v]: target };
      mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
      writeFileSync(`${file}.tmp`, JSON.stringify(next, null, 2), { mode: 0o600 });
      renameSync(`${file}.tmp`, file);
      roots = next;
      return target;
    },

    async list(v) {
      const root = rootOf(v), skip = nested(v, root), isHome = root === real(home);
      if (!(await stat(root).catch(() => null))?.isDirectory()) stop("The folder of this vault is missing. Is its drive connected?");
      const files = [], folders = [];
      const walk = async (rel, depth) => {
        const entries = await readdir(join(root, rel), { withFileTypes: true }).catch(() => []);
        await Promise.all(entries.map(async (e) => {
          if (e.name.startsWith(".") || files.length >= MAX_FILES) return;
          const path = rel ? `${rel}/${e.name}` : e.name;
          if (e.isDirectory()) {
            if (e.name === "node_modules" || depth > 20 || (isHome && !rel && !HOME_FOLDER.test(e.name)) || skip.includes(join(root, path))) return;
            folders.push(path);
            await walk(path, depth + 1);
          } else if (e.isFile() && kindOf(e.name)) {
            const s = await lstat(join(root, path)).catch(() => null);
            if (s) files.push({ path, rev: revOf(s), time: Math.floor(s.mtimeMs), size: s.size });
          }
        }));
      };
      await walk("", 0);
      return { files, folders };
    },
    async read(v, paths) {
      const out = {};
      for (const path of paths) {
        try {
          const target = checkNote(v, path), s = await stat(target);
          if (s.size <= MAX_NOTE) out[path] = { text: await readFile(target, "utf8"), rev: revOf(s) };
        } catch { /* deleted since it was listed */ }
      }
      return out;
    },
    /** `rev` is the version the window last saw, or null for a new note. A newer file is never written over. */
    async write(v, path, text, rev) {
      const target = checkNote(v, path);
      if (typeof text !== "string" || Buffer.byteLength(text) > MAX_NOTE) stop("This note is too large to save.");
      const now = await stat(target).catch(() => null);
      if (rev === null && now) stop("A note with that name is already there.");
      if (rev !== null && now && revOf(now) !== rev) return { changed: true, text: await readFile(target, "utf8"), rev: revOf(now) };
      await mkdir(dirname(target), { recursive: true });
      return { rev: await put(target, text) };
    },
    async picture(v, path) {
      const target = check(v, path), type = PICTURE[path.split(".").pop().toLowerCase()];
      if (!type || (await stat(target)).size > MAX_PICTURE) stop("That picture cannot be shown.");
      return `data:${type};base64,${await readFile(target, "base64")}`;
    },
    async addPicture(v, path, base64) {
      const target = check(v, path);
      if (kindOf(path) !== "picture" || /\.svg$/i.test(path) || typeof base64 !== "string" || base64.length > MAX_PICTURE) stop("That picture cannot be added.");
      if (await stat(target).catch(() => null)) stop("A picture with that name is already there.");
      await mkdir(dirname(target), { recursive: true });
      return put(target, Buffer.from(base64, "base64"));
    },
    async folder(v, path) { await mkdir(check(v, path, { folder: true }), { recursive: true }); return true; },
    async move(v, from, to) {
      const a = check(v, from), old = await stat(a), b = check(v, to, { folder: old.isDirectory() });
      if (!old.isDirectory() && kindOf(from) !== kindOf(to)) stop("The end of the file name has to stay the same.");
      if (inside(b, a) && a !== b) stop("A folder cannot move into itself.");
      const there = await stat(b).catch(() => null);
      if (there && !(there.ino === old.ino && there.dev === old.dev)) stop("Something with that name is already there.");
      await mkdir(dirname(b), { recursive: true });
      await rename(a, b);
      return true;
    },
  };
}
