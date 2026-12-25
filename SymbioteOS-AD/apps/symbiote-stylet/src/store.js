// Subscriptions, history, saved lists and settings: one private file on this computer.
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const HISTORY = 2000;
export const SETTINGS = { history: true, shorts: true, comments: false, next: false, quality: 1080, speed: 1, captions: false, volume: 1 };
const CHANNEL_ID = /^UC[\w-]{22}$/;
const VIDEO_ID = /^[\w-]{11}$/;
const cut = (s, n = 300) => String(s ?? "").slice(0, n);
const video = (v) => {
  if (!VIDEO_ID.test(v?.id || "")) throw new Error("That is not a video.");
  return { kind: "video", id: v.id, title: cut(v.title), author: cut(v.author), authorId: CHANNEL_ID.test(v.authorId || "") ? v.authorId : "", picture: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`, length: cut(v.length, 12) };
};

export function createStore(folder) {
  const file = join(folder, "stylet.json");
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const before = join(folder, "tube.json"); // its name until 1.1.0
  if (!existsSync(file) && existsSync(before)) renameSync(before, file);
  const state = { channels: [], history: [], lists: [{ id: "later", name: "Watch later", items: [] }], settings: { ...SETTINGS } };
  try {
    const old = JSON.parse(readFileSync(file, "utf8"));
    for (const k of ["channels", "history", "lists"]) if (Array.isArray(old[k])) state[k] = old[k];
    for (const k of Object.keys(SETTINGS)) if (typeof old.settings?.[k] === typeof SETTINGS[k]) state.settings[k] = old.settings[k];
  } catch (error) {
    // Keep a damaged file for a person to look at, instead of writing over it.
    if (error.code !== "ENOENT") try { renameSync(file, `${file}.damaged-${Date.now()}`); } catch { /* the save below reports it */ }
  }
  const save = () => {
    writeFileSync(`${file}.new`, JSON.stringify(state), { mode: 0o600 });
    chmodSync(`${file}.new`, 0o600);
    renameSync(`${file}.new`, file);
  };
  const list = (id) => { const l = state.lists.find((x) => x.id === id); if (!l) throw new Error("That list is gone."); return l; };
  const byName = () => state.channels.sort((a, b) => a.title.localeCompare(b.title));

  return {
    state: () => ({ channels: state.channels, lists: state.lists.map(({ id, name, items }) => ({ id, name, count: items.length, has: items.map((i) => i.id) })), settings: state.settings }),
    channels: () => state.channels,
    follow(channel, on) {
      if (!CHANNEL_ID.test(channel?.id || "")) throw new Error("That is not a channel.");
      state.channels = state.channels.filter((c) => c.id !== channel.id);
      if (on) state.channels.push({ id: channel.id, title: cut(channel.title) || channel.id, picture: /^https:\/\/yt3\.(ggpht|googleusercontent)\.com\//.test(channel.picture || "") ? cut(channel.picture, 500) : "" });
      byName();
      save();
    },
    /** Adds the channels that are not there yet and says how many that were. */
    followAll(channels) {
      const have = new Set(state.channels.map((c) => c.id));
      const fresh = channels.filter((c) => CHANNEL_ID.test(c.id) && !have.has(c.id) && have.add(c.id));
      state.channels.push(...fresh.map((c) => ({ id: c.id, title: cut(c.title) || c.id, picture: "" })));
      byName();
      save();
      return fresh.length;
    },
    history: () => state.history,
    spot: (id) => { const h = state.history.find((x) => x.id === id); return h && h.of && h.spot > 10 && h.spot < h.of - Math.min(15, h.of / 10) ? h.spot : 0; },
    watched(v, spot, of) {
      if (!state.settings.history) return;
      const entry = { ...video(v), at: Date.now(), spot: Math.max(0, Math.round(Number(spot) || 0)), of: Math.max(0, Math.round(Number(of) || 0)) };
      state.history = [entry, ...state.history.filter((h) => h.id !== entry.id)].slice(0, HISTORY);
      save();
    },
    forget(id) { state.history = id ? state.history.filter((h) => h.id !== id) : []; save(); },
    list: (id) => list(id),
    makeList(name) {
      const clean = cut(name, 80).trim();
      if (!clean) throw new Error("Give the list a name.");
      if (state.lists.some((l) => l.name.toLowerCase() === clean.toLowerCase())) throw new Error("A list with that name is already there.");
      const id = `l${Date.now().toString(36)}`;
      state.lists.push({ id, name: clean, items: [] });
      save();
      return id;
    },
    dropList(id) { if (id === "later") throw new Error("Watch later always stays."); list(id); state.lists = state.lists.filter((l) => l.id !== id); save(); },
    keep(id, v, on) { const l = list(id); l.items = l.items.filter((i) => i.id !== v.id); if (on) l.items.push(video(v)); save(); },
    set(key, value) {
      if (!Object.hasOwn(SETTINGS, key) || typeof value !== typeof SETTINGS[key] || (typeof value === "number" && !Number.isFinite(value))) throw new Error("Unknown setting.");
      state.settings[key] = value;
      save();
    },
  };
}

/** Reads subscriptions from Google Takeout (CSV), NewPipe or FreeTube (JSON, or one JSON per line) or any OPML list. */
export function readChannels(words) {
  const found = new Map();
  const add = (id, title) => { if (CHANNEL_ID.test(id || "")) found.set(id, String(title || "").trim()); };
  const idIn = (s) => /(?:channel\/|channel_id=)(UC[\w-]{22})/.exec(s || "")?.[1];
  let data = null;
  try { data = JSON.parse(words); } catch { try { data = words.trim().split("\n").map((l) => JSON.parse(l)); } catch { /* not JSON */ } }
  if (data) {
    for (const part of Array.isArray(data) ? data : [data]) {
      for (const s of Array.isArray(part?.subscriptions) ? part.subscriptions : []) add(s.id || idIn(s.url), s.name);
      add(part?.snippet?.resourceId?.channelId, part?.snippet?.title); // Google's older JSON
    }
  } else if (/<opml/i.test(words)) {
    for (const [tag] of words.matchAll(/<outline\b[^>]*>/gi)) add(idIn(tag), (/\b(?:title|text)="([^"]*)"/i.exec(tag)?.[1] || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">"));
  } else {
    for (const line of words.split(/\r?\n/)) { const m = /^\uFEFF?"?(UC[\w-]{22})"?,[^,]*,(.*)$/.exec(line); if (m) add(m[1], m[2].replace(/^"|"$/g, "").replace(/""/g, '"')); }
  }
  return [...found].map(([id, title]) => ({ id, title }));
}

/** The JSON shape NewPipe and FreeTube both read, so the same list works on the phone. */
export const writeChannels = (channels) => JSON.stringify({ app_version: "0.28.0", app_version_int: 1005, subscriptions: channels.map((c) => ({ service_id: 0, url: `https://www.youtube.com/channel/${c.id}`, name: c.title })) }, null, 1);
