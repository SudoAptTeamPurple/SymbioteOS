// The sorting engine for the desktop. No Electron here, so it also runs from the timer and in tests.
// The phone has the same engine in Java (android/src/.../Engine.java); shared/cases.json tests both.
import { randomBytes } from "node:crypto";
import * as fs from "node:fs";
import { basename, dirname, join, sep } from "node:path";

export const VAULTS = ["os", "colony", "work"];
export const VAULT_NAMES = { os: "Symbiote OS", colony: "Symbiote Colony", work: "Work/Personal" };
export const LIMITS = { files: 20000, depth: 24, settleMs: 120000, runs: 300 };
const ACTIONS = ["move", "copy", "bin"];
const CLASHES = ["both", "skip", "replace"];
const LAYOUTS = ["flat", "keep", "month", "kind"];
const UNFINISHED = new Set(["part", "partial", "crdownload", "download", "tmp"]);
const SYSTEM = ["/bin", "/boot", "/dev", "/etc", "/lib", "/lib64", "/opt", "/proc", "/root", "/run", "/sbin", "/sys", "/usr", "/var"];
const REMOVABLE = ["/run/media", "/var/mnt", "/var/home"];
const DAY = 86400000;
export const newId = () => randomBytes(6).toString("hex");

// ---------- names ----------
/** Wildcards: * is any text, ? is one character. Case does not matter. Never backtracks more than once per star. */
export function wild(pattern, name) {
  const p = [...pattern.toLowerCase()];
  const n = [...name.toLowerCase()];
  let i = 0, j = 0, star = -1, mark = 0;
  while (j < n.length) {
    if (i < p.length && p[i] === "*") { star = i++; mark = j; }
    else if (i < p.length && (p[i] === "?" || p[i] === n[j])) { i++; j++; }
    else if (star >= 0) { i = star + 1; j = ++mark; }
    else return false;
  }
  while (p[i] === "*") i++;
  return i === p.length;
}

export function extension(name) {
  const dot = name.lastIndexOf(".");
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : "";
}

export function kindOf(name, kinds) {
  const ext = extension(name);
  return Object.keys(kinds).find((k) => kinds[k].includes(ext)) || "other";
}

export function numbered(name, n) {
  const ext = extension(name);
  const stem = ext ? name.slice(0, -(ext.length + 1)) : name;
  return `${stem} (${n})${ext ? name.slice(stem.length) : ""}`;
}

// ---------- vaults and the Membrane ----------
export const inside = (path, folder) => Boolean(folder) && (path === folder || path.startsWith(folder.endsWith(sep) ? folder : folder + sep));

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

/** The vault whose folder holds this path. The deepest folder wins, so one vault can sit inside another. */
export function ownerOf(path, vaults) {
  let best = null;
  let length = -1;
  for (const v of VAULTS) {
    const folder = vaults[v] && real(vaults[v]);
    if (folder && inside(path, folder) && folder.length > length) { best = v; length = folder.length; }
  }
  return best;
}

/** Folders of a rule that belong to another vault. Any entry means the rule crosses the Membrane. */
export function crossings(rule, vaults) {
  const folders = [...rule.from, ...(rule.action === "bin" ? [] : [rule.to])].filter(Boolean);
  return folders.map((path) => ({ path, vault: ownerOf(real(path), vaults) })).filter((c) => c.vault && c.vault !== rule.vault);
}

// ---------- rules ----------
const text = (v, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const list = (v, max = 100) => (Array.isArray(v) ? [...new Set(v.map((x) => text(x, 4096)).filter(Boolean))].slice(0, max) : []);
const whole = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
const oneOf = (v, options) => (options.includes(v) ? v : options[0]);
const tidy = (p) => (p.length > 1 ? p.replace(/\/+$/, "") || "/" : p);

/** Keep only the fields a rule has, each with a safe value. Everything from the page or a file goes through here. */
export function cleanRule(raw = {}) {
  const s = raw.schedule || {};
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(s.time) ? s.time : "09:00";
  return {
    id: /^[a-f0-9]{12}$/.test(raw.id) ? raw.id : newId(),
    name: text(raw.name, 80),
    vault: oneOf(raw.vault, VAULTS),
    from: list(raw.from, 20).map(tidy),
    to: tidy(text(raw.to, 4096)),
    kinds: list(raw.kinds, 10),
    types: list(raw.types).map((t) => t.replace(/^\*?\./, "").toLowerCase()).filter(Boolean),
    only: list(raw.only),
    skip: list(raw.skip),
    minSize: whole(raw.minSize), maxSize: whole(raw.maxSize),
    olderDays: whole(raw.olderDays), newerDays: whole(raw.newerDays),
    deep: raw.deep === true,
    hidden: raw.hidden === true,
    action: oneOf(raw.action, ACTIONS),
    clash: oneOf(raw.clash, CLASHES),
    layout: oneOf(raw.layout, LAYOUTS),
    schedule: { every: oneOf(s.every, ["off", "hours", "day", "week"]), hours: Math.min(whole(s.hours) || 6, 168), time, days: (Array.isArray(s.days) ? [...new Set(s.days)] : []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) },
    since: whole(raw.since),
  };
}

const forbidden = (path) => path === "/" || path === "/home" || (SYSTEM.some((s) => inside(path, s)) && !REMOVABLE.some((r) => inside(path, r) && path !== r));

/** What stops a rule from being saved, as sentences for the person. */
export function problems(rule, kinds) {
  const out = [];
  if (!rule.name) out.push("Give the rule a name.");
  if (!rule.from.length) out.push("Choose at least one folder to look in.");
  if (rule.action !== "bin" && !rule.to) out.push("Choose where the files go.");
  if (!rule.kinds.length && !rule.types.length) out.push("Choose at least one kind of file.");
  if (rule.kinds.some((k) => !["any", "none", ...Object.keys(kinds)].includes(k))) out.push("One kind of file is not known.");
  const folders = [...rule.from, ...(rule.action === "bin" ? [] : [rule.to])].filter(Boolean);
  for (const f of folders) {
    if (!f.startsWith("/")) out.push(`Use a full folder path, not "${f}".`);
    else if (forbidden(real(f))) out.push(`${f} is a system folder, so it is not sorted.`);
  }
  if (rule.action !== "bin" && rule.to && rule.from.some((f) => real(f) === real(rule.to)) && ["flat", "keep"].includes(rule.layout)) out.push("The files would stay where they are. Choose a different destination, or sort into subfolders.");
  if (rule.maxSize && rule.minSize > rule.maxSize) out.push("The smallest size is larger than the largest size.");
  if (rule.newerDays && rule.olderDays >= rule.newerDays) out.push("No file can be that old and that new. Check the two ages.");
  if (rule.schedule.every === "week" && !rule.schedule.days.length) out.push("Choose at least one day of the week.");
  return out;
}

/** Does this file belong to the rule? */
export function wanted(rule, name, size, mtime, now, kinds) {
  const ext = extension(name);
  if (UNFINISHED.has(ext)) return false;
  if (!rule.hidden && name.startsWith(".")) return false;
  const byKind = rule.kinds.some((k) => k === "any" || (k === "none" ? !ext : (kinds[k] || []).includes(ext)));
  if (!byKind && !(ext && rule.types.includes(ext))) return false;
  if (rule.only.length && !rule.only.some((p) => wild(p, name))) return false;
  if (rule.skip.some((p) => !p.endsWith("/") && wild(p, name))) return false;
  if (rule.minSize && size < rule.minSize) return false;
  if (rule.maxSize && size > rule.maxSize) return false;
  const days = (now - mtime) / DAY;
  if (rule.olderDays && days < rule.olderDays) return false;
  if (rule.newerDays && days > rule.newerDays) return false;
  return true;
}

/** "name/" skips that folder anywhere, "/a/b/" only that path below the source folder. */
export function skipsFolder(rule, relative) {
  const name = relative.slice(relative.lastIndexOf("/") + 1);
  return rule.skip.some((p) => {
    if (!p.endsWith("/")) return false;
    const body = p.replace(/^\/+|\/+$/g, "");
    return body && wild(body, p.startsWith("/") || body.includes("/") ? relative : name);
  });
}

// ---------- schedule ----------
export function isDue(rule, last, now) {
  const s = rule.schedule;
  const from = Math.max(last || 0, rule.since || 0);
  if (s.every === "off") return false;
  if (s.every === "hours") return now - from >= s.hours * 3600000;
  const [h, m] = s.time.split(":").map(Number);
  for (let back = 0; back < 8; back++) {
    const at = new Date(now);
    at.setDate(at.getDate() - back);
    at.setHours(h, m, 0, 0);
    if (at.getTime() > now || (s.every === "week" && !s.days.includes(at.getDay()))) continue;
    return at.getTime() > from;
  }
  return false;
}

// ---------- plan ----------
const month = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const exists = (p) => { try { fs.lstatSync(p); return true; } catch { return false; } };

/** Look, and decide what would happen to each file. Changes nothing. */
export function plan(rule, { vaults, kinds, bin, now = Date.now(), scheduled = false, max = LIMITS.files }) {
  const files = [];
  const notes = [];
  const taken = new Set();
  const seen = new Set();
  const to = rule.action === "bin" ? "" : real(rule.to);
  const own = bin ? real(dirname(bin)) : ""; // this app's rules, records and bin
  const free = new Map();
  /** A folder below the destination can itself be a vault, or a link into one. */
  const mayEnter = (folder) => {
    if (!free.has(folder)) { const owner = ownerOf(real(folder), vaults); free.set(folder, !owner || owner === rule.vault || owner === ownerOf(to, vaults)); }
    return free.get(folder);
  };

  const add = (root, folder, name, st) => {
    const from = join(folder, name);
    if (seen.has(from)) return;
    seen.add(from);
    const file = { from, to: "", size: st.size, mtime: Math.floor(st.mtimeMs), go: true, note: "" };
    if (rule.action !== "bin") {
      const below = { flat: "", keep: folder.slice(root.length), month: month(st.mtimeMs), kind: kindOf(name, kinds) }[rule.layout];
      const target = join(to, below);
      file.to = join(target, name);
      if (file.to === from) return; // already sorted
      if (!mayEnter(target)) { file.go = false; file.note = "Stopped at the Membrane"; }
      else if (taken.has(file.to) || exists(file.to)) {
        if (rule.clash === "skip" || (rule.clash === "replace" && taken.has(file.to))) { file.go = false; file.note = "Same name is already there"; }
        else if (rule.clash === "replace") file.note = "Replaces a file; the old one goes to the bin";
        else {
          let n = 2;
          while (taken.has(join(target, numbered(name, n))) || exists(join(target, numbered(name, n)))) n++;
          file.to = join(target, numbered(name, n));
          file.note = "Renamed, same name is already there";
        }
      }
      if (file.go) taken.add(file.to);
    }
    files.push(file);
  };

  const walk = (root, folder, depth) => {
    let entries;
    try { entries = fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)); } catch (e) { notes.push(`Could not open ${folder} (${e.code || e.message}).`); return; }
    for (const entry of entries) {
      if (files.length >= max) return;
      const path = join(folder, entry.name);
      if (entry.isDirectory()) {
        if (!rule.deep || depth >= LIMITS.depth) continue;
        if (!rule.hidden && entry.name.startsWith(".")) continue;
        if (skipsFolder(rule, path.slice(root.length + (root === "/" ? 0 : 1)))) continue;
        if (path === to || path === own) continue;                           // do not sort the sorted
        if (exists(join(path, ".git"))) continue;                            // a project stays in one piece
        const owner = ownerOf(path, vaults);
        if (owner && owner !== rule.vault && VAULTS.some((v) => vaults[v] && real(vaults[v]) === path)) { notes.push(`Stopped at the Membrane: ${path} is the ${VAULT_NAMES[owner]} vault.`); continue; }
        walk(root, path, depth + 1);
      } else if (entry.isFile()) {
        let st;
        try { st = fs.lstatSync(path); } catch { continue; }
        if (scheduled && now - st.mtimeMs < LIMITS.settleMs) continue;       // may still be arriving
        if (wanted(rule, entry.name, st.size, st.mtimeMs, now, kinds)) add(root, folder, entry.name, st);
      }
    }
  };
  for (const source of rule.from) {
    const root = real(source);
    if (!fs.existsSync(root)) { notes.push(`${source} was not found.`); continue; }
    walk(root, root, 0);
  }
  if (files.length >= max) notes.push(`Stopped at ${max} files. Run the rule again for the rest.`);
  return { rule, files, notes, crossings: crossings(rule, vaults), scheduled };
}

// ---------- moving files ----------
const near = (a, b) => Math.abs(a - b) < 2100; // some drives round times to two seconds

function copyInto(from, to) {
  const part = join(dirname(to), `.${newId()}.sorter-part`);
  try {
    fs.copyFileSync(from, part, fs.constants.COPYFILE_EXCL);
    const st = fs.statSync(from);
    const fd = fs.openSync(part, "r+");
    try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    if (fs.statSync(part).size !== st.size) throw new Error("The copy is not complete.");
    fs.utimesSync(part, st.atime, st.mtime);
    if (exists(to)) throw new Error("Same name is already there");
    fs.renameSync(part, to);
  } catch (e) {
    fs.rmSync(part, { force: true });
    throw e;
  }
}

export function moveFile(from, to) {
  if (exists(to)) throw new Error("Same name is already there");
  fs.mkdirSync(dirname(to), { recursive: true });
  try { fs.renameSync(from, to); } catch (e) {
    if (e.code !== "EXDEV") throw e;
    copyInto(from, to); // another drive: copy, check, then remove the original
    fs.unlinkSync(from);
  }
}

const why = (e) => ({ EACCES: "No permission", EPERM: "No permission", ENOENT: "File is gone", ENOSPC: "The drive is full", EROFS: "The drive is read-only" }[e.code] || e.message);

/**
 * Carry out a plan. `log(line)` is called after every file, so a run that is cut off can still be undone.
 * A plan that crosses the Membrane needs allowCrossing, and never runs on a schedule.
 */
export function* carryOut(planned, { bin, runId, log, allowCrossing = false, vaults }) {
  const { rule } = planned;
  const crossing = crossings(rule, vaults);
  if (crossing.length && (planned.scheduled || !allowCrossing)) throw new Error("This rule crosses the Membrane. Open it and approve the crossing first.");
  let index = 0;
  for (const file of planned.files) {
    const line = { from: file.from, to: file.to, size: file.size, mtime: file.mtime, status: "skipped", note: file.note };
    if (file.go) {
      let saved = "";
      try {
        const st = fs.lstatSync(file.from);
        if (!st.isFile() || st.size !== file.size || Math.floor(st.mtimeMs) !== file.mtime) throw new Error("Changed since the preview, left alone");
        if (rule.action === "bin") {
          line.to = join(bin, runId, `${index}-${basename(file.from)}`);
          moveFile(file.from, line.to);
          line.status = "binned";
        } else {
          if (rule.clash === "replace" && exists(file.to)) {
            if (!fs.lstatSync(file.to).isFile()) throw new Error("A folder with this name is already there");
            saved = join(bin, runId, `${index}-old-${basename(file.to)}`);
            moveFile(file.to, saved);
          }
          if (rule.action === "move") moveFile(file.from, file.to);
          else { fs.mkdirSync(dirname(file.to), { recursive: true }); copyInto(file.from, file.to); }
          line.status = rule.action === "move" ? "moved" : "copied";
          if (saved) line.saved = saved;
        }
      } catch (e) {
        if (saved && !exists(file.to) && exists(saved)) moveFile(saved, file.to);
        line.status = "failed";
        line.note = why(e);
      }
    }
    log(line);
    index++;
    yield { done: index, total: planned.files.length, line };
  }
}

/** Put one file back. Returns "" when done, or the reason it was left alone. */
export function putBack(line, { bin, runId, index }) {
  try {
    if (line.status === "copied") {
      const st = fs.lstatSync(line.to);
      if (st.size !== line.size || !near(st.mtimeMs, line.mtime)) return "The copy was changed, so it was kept";
      moveFile(line.to, join(bin, runId, `${index}-copy-${basename(line.to)}`));
    } else {
      if (!exists(line.to)) return line.status === "binned" ? "No longer in the bin" : "File is gone";
      if (exists(line.from)) return "Another file has its old name now";
      moveFile(line.to, line.from);
    }
    if (line.saved && exists(line.saved) && !exists(line.to)) moveFile(line.saved, line.to);
    return "";
  } catch (e) { return why(e); }
}
export const canPutBack = (line) => ["moved", "copied", "binned"].includes(line.status) && !line.undone;
