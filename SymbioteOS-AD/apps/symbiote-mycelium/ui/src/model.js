// One vault in memory: what its notes say and how they connect. Files change only through `call`.
import { baseOf, cleanName, dirOf, headingsIn, iconOf, join, linksIn, nameOf, plain, preview, relink, relinkCover, reminderOf, resolver, tagsIn, tasksIn, getProp } from "./text.js";

const isNote = (p) => /\.md$/i.test(p);

export class Vault {
  constructor(id, call) { this.id = id; this.call = call; this.notes = new Map(); this.bases = new Map(); this.pictures = new Map(); this.folders = []; this.ready = false; this.error = ""; this.changed(); }

  #index(path, text, rev, time) {
    const n = { path, text, rev, time, name: nameOf(path), folder: dirOf(path), low: text.toLowerCase(), links: linksIn(text), tags: tagsIn(text), tasks: tasksIn(text), remind: reminderOf(text), icon: iconOf(text), pinned: getProp(text, "pinned") === "true" };
    (isNote(path) ? this.notes : this.bases).set(path, n);
    return n;
  }
  changed() { this.find = null; this.cache = {}; }
  /** The note or file a link means. */
  resolve(target, from = "") {
    this.find ||= resolver([...this.notes.keys(), ...this.bases.keys()]);
    this.findPicture ||= resolver([...this.pictures.keys()]);
    return this.find(target, from) || this.findPicture(target, from);
  }

  /** One file job at a time, so a slow look at the disk can never undo a newer save in memory. */
  #turn(job) { const run = (this.last || Promise.resolve()).then(job); this.last = run.catch(() => {}); return run; }

  /** Read what is new or different on disk. Returns the paths that changed. */
  refresh() { return this.#turn(() => this.#refresh()); }
  async #refresh() {
    const { files, folders } = await this.call("list", this.id);
    const seen = new Set(), stale = [], touched = [];
    const before = this.pictures;
    this.pictures = new Map();
    for (const f of files) {
      if (!/\.(md|base)$/i.test(f.path)) { this.pictures.set(f.path, f.rev); if (before.get(f.path) !== f.rev) this.findPicture = null; continue; }
      seen.add(f.path);
      const n = this.get(f.path);
      if (!n || n.rev !== f.rev) stale.push(f);
    }
    if (before.size !== this.pictures.size) this.findPicture = null;
    for (const map of [this.notes, this.bases]) for (const p of [...map.keys()]) if (!seen.has(p)) { map.delete(p); touched.push(p); }
    for (let i = 0; i < stale.length; i += 150) {
      const part = stale.slice(i, i + 150), got = await this.call("read", this.id, part.map((f) => f.path));
      for (const f of part) if (got[f.path]) { this.#index(f.path, got[f.path].text, got[f.path].rev, f.time); touched.push(f.path); }
    }
    this.folders = folders.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    this.ready = true; this.error = "";
    if (touched.length) this.changed();
    return touched;
  }

  /** Save over the version we know. `{ conflict }` comes back when the file changed elsewhere. */
  save(path, text) { return this.#turn(() => this.#save(path, text)); }
  async #save(path, text) {
    const old = this.get(path);
    if (old && old.text === text) return {};
    const r = await this.call("write", this.id, path, text, old ? old.rev : null);
    if (r.changed) { this.#index(path, r.text, r.rev, Date.now()); this.changed(); return { conflict: r.text }; }
    this.#index(path, text, r.rev, Date.now());
    this.changed();
    return {};
  }
  get(path) { return this.notes.get(path) || this.bases.get(path); }
  /** Change a note with a function of its newest text. */
  edit(path, change) { return this.#turn(() => this.#edit(path, change)); }
  async #edit(path, change) {
    for (let i = 0; i < 3; i++) {
      const next = change(this.get(path).text);
      if (next === null) return false;
      if (!(await this.#save(path, next)).conflict) return true; // it changed under us: try once more on the new text
    }
    throw new Error("This note keeps changing in another app.");
  }
  freePath(folder, name) {
    const taken = new Set([...this.notes.keys()].map((p) => p.toLowerCase()));
    const clean = cleanName(name) || "Note";
    for (let i = 1; ; i++) { const p = join(folder, `${clean}${i > 1 ? ` ${i}` : ""}.md`); if (!taken.has(p.toLowerCase())) return p; }
  }

  /** Move or rename a note or a folder, then point every link at the new place. Returns how many notes had links changed. */
  move(from, to) { return this.#turn(() => this.#move(from, to)); }
  async #move(from, to) {
    const isFolder = this.folders.includes(from), moved = new Map();
    const next = (p) => (isFolder && p.startsWith(`${from}/`) ? to + p.slice(from.length) : p === from ? to : p);
    const all = [...this.notes.keys(), ...this.bases.keys(), ...this.pictures.keys()];
    for (const p of all) if (next(p) !== p) moved.set(p, next(p));
    const before = resolver(all), after = resolver(all.map(next));
    const work = [...this.notes.values()].map((n) => ({ to: next(n.path), old: n, text: relinkCover(relink(n.text, n.path, next(n.path), before, after, moved), n.path, next(n.path), before, after, moved) })).filter((w) => w.text !== w.old.text);
    await this.call("move", this.id, from, to);
    for (const map of [this.notes, this.bases]) for (const [p, n] of [...map]) if (moved.has(p)) { map.delete(p); this.#index(moved.get(p), n.text, n.rev, n.time); }
    for (const [p, rev] of [...this.pictures]) if (moved.has(p)) { this.pictures.delete(p); this.pictures.set(moved.get(p), rev); }
    this.findPicture = null;
    this.folders = this.folders.map(next);
    for (let d = dirOf(to); d; d = dirOf(d)) if (!this.folders.includes(d)) this.folders.push(d);
    this.folders.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    this.changed();
    const failed = [];
    for (const w of work) {
      try { if ((await this.#save(w.to, w.text)).conflict) failed.push(w.to); } catch { failed.push(w.to); }
    }
    return { links: work.length - failed.length, failed };
  }
  trash(path) { return this.#turn(async () => { await this.call("trash", this.id, path); await this.#refresh(); }); }

  // ---------- asking ----------
  list() { return (this.cache.list ||= [...this.notes.values()].sort((a, b) => b.pinned - a.pinned || b.time - a.time)); }
  tags() {
    if (this.cache.tags) return this.cache.tags;
    const count = new Map();
    for (const n of this.notes.values()) for (const t of n.tags) count.set(t, (count.get(t) || 0) + 1);
    return (this.cache.tags = [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
  }
  tasks() { return [...this.notes.values()].filter((n) => !this.isTemplate(n.path)).flatMap((n) => n.tasks.filter((t) => t.text).map((t) => ({ ...t, path: n.path, name: n.name, time: n.time }))); }
  reminders() { return [...this.notes.values()].filter((n) => n.remind && !this.isTemplate(n.path)).map((n) => ({ v: this.id, path: n.path, title: n.name, at: +n.remind.at, repeat: n.remind.repeat })).sort((a, b) => a.at - b.at); }
  backlinks(path) {
    const out = [];
    for (const n of this.notes.values()) {
      if (n.path === path) continue;
      const l = n.links.find((x) => x.target && this.resolve(x.target, n.path) === path);
      if (l) out.push({ path: n.path, name: n.name, line: lineAt(n.text, l.at), at: l.at });
    }
    return out;
  }
  /** Notes that say this note's name without linking to it. */
  mentions(path, linked) {
    const name = nameOf(path), skip = new Set(linked.map((l) => l.path));
    if (name.length < 4) return [];
    const re = new RegExp(`(?<![\\p{L}\\p{N}_[/|#])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}_\\]|/])`, "iu"), out = [];
    for (const n of this.notes.values()) {
      if (n.path === path || skip.has(n.path) || !n.low.includes(name.toLowerCase()) || this.isTemplate(n.path)) continue;
      const text = plain(n.text), m = [...text.matchAll(new RegExp(re.source, "giu"))].find((x) => !n.links.some((l) => x.index >= l.at && x.index < l.end));
      if (m) out.push({ path: n.path, name: n.name, line: lineAt(n.text, m.index), at: m.index, words: m[0] });
      if (out.length >= 20) break;
    }
    return out;
  }
  search(query) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean), out = [];
    if (!words.length) return out;
    for (const n of this.notes.values()) {
      const name = n.name.toLowerCase();
      let score = 0, first = -1;
      const all = words.every((w) => {
        if (/^#./.test(w)) { const t = w.slice(1); if (!n.tags.some((x) => x.toLowerCase() === t || x.toLowerCase().startsWith(`${t}/`))) return false; score += 3; return true; }
        const at = n.low.indexOf(w), inName = name.includes(w);
        if (at < 0 && !inName) return false;
        score += (name === w ? 20 : name.startsWith(w) ? 10 : inName ? 6 : 0) + (at >= 0 ? 1 : 0);
        if (at >= 0 && first < 0) first = at;
        return true;
      });
      if (all) out.push({ note: n, score, at: first, words: words.filter((w) => !w.startsWith("#")) });
    }
    return out.sort((a, b) => b.score - a.score || b.note.time - a.note.time);
  }
  preview(n) { return (n.preview ??= preview(n.text)); }
  headings(path) { return headingsIn(this.get(path).text); }

  // ---------- where things go in this vault ----------
  #place(re, fallback) { return this.folders.find((f) => re.test(f)) ?? fallback; }
  inbox() { return this.#place(/^(\d+\.\s*)?inbox$/i, ""); }
  daily() { return this.#place(/^(\d+\.\s*)?(journal\/)?daily( notes)?$/i, null) ?? this.#place(/(^|\/)daily( notes)?$/i, "Daily"); }
  templates() { const t = this.#place(/^(\d+\.\s*)?templates$/i, null); return t ? [...this.notes.values()].filter((n) => n.path.startsWith(`${t}/`)) : []; }
  isTemplate(path) { return /^(\d+\.\s*)?templates\//i.test(path); }
}

function lineAt(text, at) {
  const from = text.lastIndexOf("\n", at - 1) + 1, to = text.indexOf("\n", at);
  const line = text.slice(from, to < 0 ? undefined : to).trim();
  const start = Math.max(0, at - from - 60);
  return (start ? "…" : "") + line.slice(start, start + 160).replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1");
}
export { baseOf, dirOf, nameOf };
