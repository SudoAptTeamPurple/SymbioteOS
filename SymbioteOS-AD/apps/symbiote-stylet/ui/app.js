import { icon } from "./icons.js";
import { createPlayer } from "./player.js";

const { call, on } = window.tube;
const $ = (id) => document.getElementById(id);
const main = $("main");
let state = null; // subscriptions, lists and settings
let turn = 0; // counts page changes, so a slow answer can't land on the wrong page
let leave = null; // what to do when the watch page closes

/** h("button.main", { onclick }, "Words", child): text is always text, never HTML. */
function h(kind, props = {}, ...children) {
  const [tag, ...classes] = kind.split(".");
  const el = document.createElement(tag);
  if (classes.length) el.className = classes.join(" ");
  if (tag === "button") el.type = "button";
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== "string") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false && c !== ""));
  return el;
}
const clock = (s) => { const n = Math.floor(s); const p = (x) => String(x).padStart(2, "0"); return n >= 3600 ? `${Math.floor(n / 3600)}:${p(Math.floor(n / 60) % 60)}:${p(n % 60)}` : `${Math.floor(n / 60)}:${p(n % 60)}`; };
const ago = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
function since(at) {
  const s = (at - Date.now()) / 1000;
  for (const [unit, size] of [["year", 31536000], ["month", 2592000], ["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60]]) if (Math.abs(s) >= size) return ago.format(Math.trunc(s / size), unit);
  return "just now";
}
const go = (hash) => { if (location.hash === `#${hash}`) route(); else location.hash = hash; };
const goTo = (at) => at.kind === "watch" ? go(`/watch/${at.id}${at.at ? `/${at.at}` : ""}`) : go(`/${at.kind}/${encodeURIComponent(at.id)}`);

let toastTimer;
function toast(words, action, act) {
  clearTimeout(toastTimer);
  $("toast").replaceChildren(h("span", {}, words), action ? h("button.plain", { onclick: () => { $("toast").replaceChildren(); act(); } }, action) : "");
  toastTimer = setTimeout(() => $("toast").replaceChildren(), 7000);
}
/** Runs a call and says so when it fails. Gives back undefined then. */
const attempt = async (work) => { try { return await work(); } catch (error) { toast(error.message); return undefined; } };
async function refresh() { state = await call("state"); places(); }

function openMenu(button, rows) {
  const menu = $("menu");
  menu.replaceChildren(...rows.map(([name, words, act, checked]) => h("button.plain", { onclick: () => { menu.hidePopover(); act(); } }, icon(checked ? "check" : name), words)));
  const r = button.getBoundingClientRect();
  menu.showPopover();
  menu.style.left = `${Math.max(8, Math.min(r.right - menu.offsetWidth, innerWidth - menu.offsetWidth - 8))}px`;
  menu.style.top = `${r.bottom + menu.offsetHeight + 8 > innerHeight ? Math.max(8, r.top - menu.offsetHeight - 4) : r.bottom + 4}px`;
  menu.querySelector("button")?.focus();
}
/** Asks one question. Gives back the typed words, true, or null when it was cancelled. */
function ask(title, words, yes, field) {
  const sheet = $("sheet");
  const input = field ? h("input", { type: "text", "aria-label": field, placeholder: field, maxlength: "80" }) : null;
  return new Promise((done) => {
    const end = (value) => { sheet.onclose = null; sheet.close(); done(value); };
    sheet.replaceChildren(h("form", { onsubmit: (e) => { e.preventDefault(); end(input ? input.value : true); } }, h("h2", { id: "sheetTitle" }, title), words ? h("p.muted", {}, words) : "", input, h("div.row", {}, h("button", { onclick: () => end(null) }, "Cancel"), h("button.main", { type: "submit" }, yes))));
    sheet.onclose = () => done(null);
    sheet.showModal();
  });
}

// ---- Lists of videos ----
const inList = (id, list) => state.lists.find((l) => l.id === list)?.has.includes(id);
async function keep(list, video, put) {
  await call("keep", list.id, video, put);
  await refresh();
  toast(put ? `Saved to ${list.name}.` : `Removed from ${list.name}.`, "Undo", () => attempt(() => keep(list, video, !put).then(route)));
}
function saveMenu(button, video, extra = []) {
  openMenu(button, [
    ...state.lists.map((l) => ["list", l.name, () => attempt(() => keep(l, video, !inList(video.id, l.id))), inList(video.id, l.id)]),
    ["add", "New list", () => attempt(async () => { const name = await ask("New list", "", "Make list", "Name"); if (name === null) return; const id = await call("makeList", name); await refresh(); await keep(state.lists.find((l) => l.id === id), video, true); })],
    ...extra,
  ]);
}
const hidden = (img) => { img.addEventListener("error", () => { img.style.visibility = "hidden"; }); return img; };
const face = (url, size) => (url ? hidden(h("img.round", { src: url, width: String(size), height: String(size), alt: "", loading: "lazy" })) : h("span.round.blank", { style: `width:${size}px;height:${size}px` }));

function card(i, extra) {
  if (i.kind === "channel") return h("a.card.channel", { href: `#/channel/${i.id}` }, face(i.picture, 88), h("div", {}, h("b", {}, i.title), h("small", {}, i.note), i.about ? h("p", {}, i.about) : ""));
  const list = i.kind === "playlist";
  const href = list ? `#/playlist/${i.id}` : `#/watch/${i.id}`;
  const more = list ? "" : h("button.plain.icon", { "aria-label": `Save or share ${i.title}`, onclick: () => saveMenu(more, i, [["link", "Copy link", () => attempt(async () => { await call("copyLink", i.id, 0); toast("Link copied."); })], ...(extra || [])]) }, icon("more"));
  const badge = i.live ? "Live" : i.soon ? "Soon" : i.length;
  return h("article.card", {},
    h("a.still", { href, tabIndex: -1, "aria-hidden": "true" }, i.picture ? hidden(h("img", { src: i.picture, alt: "", loading: "lazy" })) : "", badge ? h(`span.badge${i.live ? ".live" : ""}`, {}, badge) : "", i.of && i.spot ? h("i.seen", { style: `width:${Math.min(100, (i.spot / i.of) * 100)}%` }) : ""),
    h("div.words", {}, h("a.title", { href, title: i.title }, i.title), more,
      i.author ? (i.authorId ? h("a.by", { href: `#/channel/${i.authorId}` }, i.author) : h("span.by", {}, i.author)) : "",
      h("small", {}, [i.views, i.when || (i.at ? since(i.at) : "")].filter(Boolean).join(" · "))));
}
/** A grid that asks for its next page when the end comes near. */
function grid(first, { empty = "Nothing here.", draw = card, kind = "div.grid", button = false } = {}) {
  const box = h(kind, {}, first.items.map((i) => draw(i)));
  if (!first.items.length && !first.more) return h("p.empty", {}, empty);
  const wrap = h("div", {}, box);
  let token = first.more;
  const foot = h("button.wide", { onclick: () => next() }, "Show more");
  const eye = new IntersectionObserver((seen) => { if (seen[0].isIntersecting) next(); }, { rootMargin: "600px" });
  let busy = false;
  async function next() {
    if (busy || !token) return;
    busy = true;
    foot.disabled = true;
    try {
      const page = await call("more", token);
      box.append(...page.items.map((i) => draw(i)));
      token = page.items.length ? page.more : "";
    } catch (error) { eye.disconnect(); toast(error.message); }
    busy = false;
    foot.disabled = false;
    if (!token) { eye.disconnect(); foot.remove(); } else if (!button) { eye.unobserve(foot); eye.observe(foot); }
  }
  if (token) { wrap.append(foot); if (!button) eye.observe(foot); }
  return wrap;
}

// ---- Pages ----
function show(title, ...parts) { document.title = title ? `${title} · Symbiote Stylet` : "Symbiote Stylet"; main.replaceChildren(...parts.flat()); }
const head = (title, ...tools) => h("div.head", {}, h("h2", {}, title), h("span.grow"), ...tools);
const waiting = (words) => h("p.empty.busy", {}, words);
/** Shows a page's frame, then its content when it arrives, or what went wrong with a way to try again. */
async function load(title, words, get, draw) {
  const mine = turn;
  show(title, waiting(words));
  try { const got = await get(); if (mine === turn) await draw(got); } catch (error) {
    if (mine === turn) show(title, h("div.empty", {}, h("p", {}, error.message), h("button.main", { onclick: route }, "Try again")));
  }
}
const followButton = (channel) => {
  const now = () => state.channels.some((c) => c.id === channel.id);
  const b = h("button", { onclick: () => attempt(async () => { await call("follow", channel, !now()); await refresh(); draw(); }) });
  const draw = () => { b.className = now() ? "" : "main"; b.textContent = now() ? "Subscribed" : "Subscribe"; b.setAttribute("aria-pressed", String(now())); };
  draw();
  return b;
};
const bringIn = () => attempt(async () => {
  const got = await call("importChannels");
  if (!got) return;
  await refresh();
  toast(`${got.added} new of ${got.found} channels added.`);
  if (/^#?\/?(new|subscriptions)?$/.test(location.hash.replace("#/", ""))) route();
});

const pages = {
  new: () => {
    if (!state.channels.length) {
      return show("New", h("div.empty.start", {}, h("h2", {}, "Watch without an account"), h("p", {}, "Subscribe to channels here and their new videos show up on this page. Your subscriptions and history stay on this computer. YouTube is never signed in to."),
        h("div.row", {}, h("button.main", { onclick: () => $("words").focus() }, "Find a channel"), h("button", { onclick: bringIn }, "Bring in subscriptions")), h("p.muted", {}, "Works with the files that Google Takeout, FreeTube and NewPipe make.")));
    }
    return load("New", "Looking for new videos…", () => call("newest", false), (got) => {
      const again = h("button", { onclick: async () => { again.disabled = true; const mine = turn; await attempt(() => call("newest", true)); if (mine === turn) route(); } }, icon("refresh"), "Refresh");
      show("New", head("New", again), got.failed ? h("p.note", {}, `${got.failed} ${got.failed === 1 ? "channel" : "channels"} could not be checked. Refresh to try again.`) : "", grid({ items: got.items }, { empty: "No videos yet." }));
    });
  },
  search: (words, kind = "", sort = "") => load(words, "Searching…", () => call("search", words, { kind, sort }), (got) => {
    $("words").value = words;
    const pick = (name, value, options, change) => h("select", { "aria-label": name, onchange: (e) => change(e.target.value) }, options.map(([v, w]) => h("option", { value: v, selected: v === value }, w)));
    const again = (k, s) => go(`/search/${encodeURIComponent(words)}/${k}/${s}`);
    show(words, head(words, pick("Kind", kind, [["", "Everything"], ["video", "Videos"], ["channel", "Channels"], ["playlist", "Playlists"]], (v) => again(v, sort)), pick("Order", sort, [["", "Best match"], ["view_count", "Most viewed"], ["upload_date", "Newest"]], (v) => again(kind, v))), grid(got, { empty: "YouTube found nothing for that." }));
  }),
  channel: (id, tab = "videos") => load("Channel", "Opening the channel…", () => call("channel", id, tab), (got) => {
    const names = { videos: "Videos", live: "Live", playlists: "Playlists" };
    show(got.title, h("div.head", {}, face(got.picture, 72), h("div.grow", {}, h("h2", {}, got.title), got.about ? h("p.muted.two", { title: got.about }, got.about) : ""), followButton(got)),
      got.tabs.length > 1 ? h("div.tabs", {}, got.tabs.map((t) => h("a", { href: `#/channel/${id}/${t}`, "aria-current": t === got.tab ? "page" : null }, names[t]))) : "", grid(got, { empty: "This channel has no videos to show." }));
  }),
  handle: (handle) => load("Channel", "Opening the channel…", () => call("find", handle), (id) => location.replace(`#/channel/${id}`)),
  playlist: (id) => load("Playlist", "Opening the playlist…", () => call("playlist", id), (got) => show(got.title, h("div.head", {}, h("div.grow", {}, h("h2", {}, got.title), h("p.muted", {}, got.authorId ? h("a", { href: `#/channel/${got.authorId}` }, got.author) : got.author, got.count ? ` · ${got.count}` : ""))), grid(got, { empty: "This playlist has no videos to show." }))),
  history: () => load("History", "Opening history…", () => call("history"), (items) => {
    const find = h("input", { type: "search", placeholder: "Search history", "aria-label": "Search history", oninput: () => draw() });
    const box = h("div");
    const draw = () => { const w = find.value.toLowerCase(); box.replaceChildren(grid({ items: items.filter((i) => `${i.title} ${i.author}`.toLowerCase().includes(w)).slice(0, 300) }, { empty: items.length ? "No match." : "Videos you watch show up here.", draw: (i) => card(i, [["bin", "Remove from history", () => attempt(async () => { await call("forget", i.id); route(); })]]) })); };
    draw();
    show("History", state.settings.history ? "" : h("p.note", {}, "History is off, so new videos are not added."), head("History", find, h("button", { disabled: !items.length, onclick: () => attempt(async () => { if (await ask("Clear all history?", "This also forgets where you stopped in each video. It can't be undone.", "Clear history")) { await call("forget"); route(); } }) }, "Clear")), box);
  }),
  list: (id) => load("List", "Opening the list…", () => call("list", id), (list) => show(list.name, head(list.name, id === "later" ? "" : h("button", { onclick: () => attempt(async () => { if (await ask(`Delete ${list.name}?`, "The videos on YouTube are not touched.", "Delete list")) { await call("dropList", id); await refresh(); go("/new"); } }) }, "Delete list")),
    grid({ items: list.items }, { empty: "Nothing saved here yet. Use the three dots on any video.", draw: (i) => card(i, [["close", `Remove from ${list.name}`, () => attempt(async () => { await keep(list, i, false); route(); })]]) }))),
  subscriptions: () => show("Subscriptions", head("Subscriptions", h("button", { onclick: bringIn }, "Bring in"), h("button", { disabled: !state.channels.length, onclick: () => attempt(async () => { const n = await call("exportChannels"); if (n !== null) toast(`${n} channels saved. FreeTube and NewPipe can read the file.`); }) }, "Save to a file")),
    state.channels.length ? h("div.people", {}, state.channels.map((c) => h("div.person", {}, h("a", { href: `#/channel/${c.id}` }, face(c.picture, 40), h("span", {}, c.title)), followButton(c)))) : h("p.empty", {}, "No subscriptions yet.")),
  settings: async () => {
    const set = (key, value) => attempt(async () => { await call("set", key, value); await refresh(); });
    const toggle = (key, name, words) => h("label.set", {}, h("span", {}, h("b", {}, name), h("small", {}, words)), h("input", { type: "checkbox", role: "switch", checked: state.settings[key], onchange: (e) => set(key, e.target.checked) }));
    const pick = (key, name, words, options) => h("label.set", {}, h("span", {}, h("b", {}, name), h("small", {}, words)), h("select", { onchange: (e) => set(key, Number(e.target.value)) }, options.map(([v, w]) => h("option", { value: String(v), selected: v === state.settings[key] }, w))));
    const { version } = await call("info");
    show("Settings", h("div.narrow", {}, head("Settings"),
      h("h3", {}, "Playing"), pick("quality", "Highest quality", "Lower it to save data. The player picks the best that the connection can carry.", [[360, "360p"], [480, "480p"], [720, "720p"], [1080, "1080p"], [1440, "1440p"], [2160, "4K"]]), pick("speed", "Speed", "Videos start at this speed.", [0.75, 1, 1.25, 1.5, 1.75, 2].map((n) => [n, `${n}×`])), toggle("captions", "Captions", "Turn captions on when a video has them."), toggle("next", "Play the next video", "Start the first related video when one ends."),
      h("h3", {}, "Pages"), toggle("shorts", "Shorts on the New page", "Show short vertical videos from your subscriptions."), toggle("comments", "Load comments right away", "Off means comments load only when you ask."),
      h("h3", {}, "Privacy"), toggle("history", "Keep history", "Remember what you watched and where you stopped, on this computer only."),
      h("p.muted", {}, "This app never signs in to YouTube and drops YouTube's cookies. YouTube still sees this computer's internet address and which videos it asks for."),
      h("p.muted", {}, `Symbiote Stylet ${version}. Built with YouTube.js, googlevideo, Shaka Player and Electron. FreeTube was the model.`)));
  },
  watch,
};

// ---- Watching ----
const linkText = (pieces, jump) => pieces.map((p) => {
  if (p.url) return h("a", { href: p.url, onclick: (e) => { e.preventDefault(); attempt(() => call("openLink", p.url)); } }, p.text);
  if (p.video) return h("a", { href: `#/watch/${p.video}${p.at ? `/${p.at}` : ""}`, onclick: (e) => { if (p.video === jump.id) { e.preventDefault(); jump.to(p.at); } } }, p.text);
  if (p.channel) return h("a", { href: `#/channel/${p.channel}` }, p.text);
  return p.text;
});

async function watch(id, start) {
  const mine = turn;
  const video = h("video", { autoplay: true });
  const box = h("div.player", {}, video);
  const stage = h("div.stage", {}, box, h("div.cover", {}, h("p.busy", {}, "Opening the video…")));
  const side = h("aside", { "aria-label": "Related videos" });
  const under = h("div.under");
  show("", h("div.watch", {}, h("div", {}, stage, under), side));
  const cover = (...parts) => { stage.querySelector(".cover")?.remove(); if (parts.length) stage.append(h("div.cover", {}, ...parts)); };

  let player = null;
  let got = null;
  let started = false;
  let timer = null;
  const spot = () => { if (started && got && !got.live && video.currentTime > 0) attempt(() => call("watched", got, video.currentTime, video.duration || got.length)); };
  let usingOfficial = false;
  leave = async () => {
    clearInterval(timer);
    if (mine !== turn) $("toast").replaceChildren();
    spot();
    started = false;
    if (usingOfficial) { stage.replaceChildren(); call("official", false).catch(() => {}); }
    navigator.mediaSession.metadata = null;
    keys = null;
    await player?.stop().catch(() => {});
  };

  /** YouTube's own player, only when the person asks for it. */
  async function official() {
    spot();
    started = false;
    await player?.stop().catch(() => {});
    await call("official", true);
    if (mine !== turn) return;
    usingOfficial = true;
    const at = Math.floor(video.currentTime || start || 0);
    stage.replaceChildren(h("iframe", { src: `https://www.youtube.com/embed/${id}?autoplay=1&rel=0${at ? `&start=${at}` : ""}`, title: "YouTube's own player", allow: "autoplay; encrypted-media; fullscreen; picture-in-picture" }));
  }
  const broken = (problem) => {
    const detail = problem.detail ? h("details", {}, h("summary", {}, "Details for a bug report"), h("code", {}, problem.detail)) : "";
    cover(h("p", {}, problem.words), h("div.row", {}, h("button.main", { onclick: () => route() }, "Try again"), h("button", { onclick: () => attempt(official) }, "Use YouTube's own player"), h("button", { onclick: () => attempt(() => call("openVideo", id, video.currentTime || start || 0)) }, icon("out"), "Open in the browser")),
      h("p.small", {}, "YouTube's own player can show ads and sends more to Google. Its cookies are dropped when you leave the page."), detail);
  };

  try { got = await call("video", id); } catch (error) { if (mine === turn) broken({ words: error.message }); return; }
  if (mine !== turn) return;
  const jump = { id, to: (at) => { video.currentTime = at; main.scrollTo({ top: 0, behavior: "smooth" }); } };
  document.title = `${got.title || "Video"} · Symbiote Stylet`;

  const save = h("button", { onclick: () => saveMenu(save, got) }, icon("list"), "Save");
  const share = h("button", { onclick: () => openMenu(share, [["link", "Copy link", () => attempt(async () => { await call("copyLink", id, 0); toast("Link copied."); })], ["later", "Copy link to this moment", () => attempt(async () => { await call("copyLink", id, video.currentTime); toast(`Link to ${clock(video.currentTime)} copied.`); })], ["out", "Open in the browser", () => attempt(() => call("openVideo", id, video.currentTime))], ["play", "Use YouTube's own player", () => attempt(official)]]) }, icon("link"), "Share");
  const channel = { id: got.authorId, title: got.author, picture: got.authorPicture };
  const about = h("div.about", {}, h("p.muted", {}, [got.views, got.when, got.ago].filter(Boolean).join(" · ")), h("div.text", {}, linkText(got.about, jump)));
  const longer = h("button.plain", { onclick: () => { const open = about.classList.toggle("open"); longer.textContent = open ? "Show less" : "Show all"; } }, "Show all");
  const talk = h("section", { "aria-label": "Comments" });
  under.append(h("h2", {}, got.title || "Video"), h("div.owner", {}, got.authorId ? h("a", { href: `#/channel/${got.authorId}` }, face(got.authorPicture, 44), h("span", {}, h("b", {}, got.author), h("small", {}, got.followers))) : "", got.authorId ? followButton(channel) : "", h("span.grow"), save, share), about, talk);
  if (about.scrollHeight > about.clientHeight + 4) about.after(longer); else about.classList.add("open");
  side.append(h("h3", {}, "Related"), grid({ items: got.related }, { empty: "YouTube sent no related videos.", kind: "div.column" }));

  const comment = (c) => h("article.comment", {}, face(c.picture, 36), h("div", {}, h("p", {}, c.authorId ? h("a", { href: `#/channel/${c.authorId}` }, c.author) : h("b", {}, c.author), h("small", {}, [c.when, c.owner && "channel owner", c.pinned && "pinned"].filter(Boolean).map((w) => ` · ${w}`).join(""))), h("div.text", {}, linkText(c.pieces, jump)), c.likes && c.likes !== "0" ? h("small", {}, `${c.likes} likes`) : "", c.more ? more(c) : ""));
  const more = (c) => { const b = h("button.plain", { onclick: () => attempt(async () => { b.disabled = true; try { b.replaceWith(grid(await call("more", c.more), { draw: comment, kind: "div.comments", button: true, empty: "The replies are gone." })); } finally { b.disabled = false; } }) }, `Replies (${c.replies})`); return b; };
  const comments = () => attempt(async () => { talk.replaceChildren(h("h3", {}, "Comments"), waiting("Loading comments…")); try { const list = await call("comments", id, "top"); talk.replaceChildren(h("h3", {}, "Comments"), grid(list, { draw: comment, kind: "div.comments", button: true, empty: "No comments." })); } catch (error) { talk.replaceChildren(h("h3", {}, "Comments"), h("p.muted", {}, "Comments can't be shown. They may be turned off for this video."), ask4()); throw error; } });
  const ask4 = () => h("button", { onclick: comments }, "Load comments");
  if (state.settings.comments) comments(); else talk.append(ask4());

  if (got.problem) return broken(got.problem);
  const from = Number(start) || got.spot || 0;
  // An address stops working when the connection changes (a VPN, another network). Then ask once more from the start.
  let asked = 0;
  const load = async (at) => {
    const options = { quality: state.settings.quality };
    try { return await player.load(got.ways, at, options); } catch (error) {
      if (mine !== turn || Date.now() - asked < 60000) throw error;
      asked = Date.now();
      const next = await call("video", id).catch(() => null);
      if (mine !== turn) return null;
      if (!next?.ways.length) throw error;
      got.ways = next.ways;
      return player.load(got.ways, at, options);
    }
  };
  const failed = (error) => { if (mine === turn) { started = false; broken({ words: "This video could not be played here.", detail: (error.failures || [error.message]).join("; ") }); } };
  try {
    player = await createPlayer(box, video, {
      reload: (videoId, context, proven) => call("reload", videoId, context, proven),
      onBroken: () => {
        if (mine !== turn) return;
        const at = video.currentTime;
        spot();
        started = false;
        cover(waiting("Opening the video again…"));
        load(at).then((done) => { if (done && mine === turn) { started = true; cover(); } }, failed);
      },
    });
    if (mine !== turn) return void player.stop();
    video.volume = Math.min(1, Math.max(0, state.settings.volume));
    video.defaultPlaybackRate = state.settings.speed;
    const failures = await load(from);
    if (failures === null || mine !== turn) return;
    if (failures.length) console.info("Ways that did not work:", failures);
  } catch (error) {
    return failed(error);
  }
  started = true;
  cover();
  video.playbackRate = got.live ? 1 : state.settings.speed;
  if (state.settings.captions) player.captions(true);
  if (from && !start && from === got.spot) toast(`Going on from ${clock(from)}.`, "Start over", () => { video.currentTime = 0; });
  navigator.mediaSession.metadata = new MediaMetadata({ title: got.title, artist: got.author });
  timer = setInterval(() => { if (!video.paused) spot(); }, 20000);
  let volumeTimer;
  video.addEventListener("volumechange", () => { clearTimeout(volumeTimer); volumeTimer = setTimeout(() => { state.settings.volume = video.volume; call("set", "volume", video.volume).catch(() => {}); }, 500); });
  video.addEventListener("pause", spot);
  video.addEventListener("ended", () => { const next = got.related.find((i) => i.kind === "video" && !i.soon); if (mine === turn && state.settings.next && !video.loop && next) go(`/watch/${next.id}`); });
  const seek = (n) => { video.currentTime = Math.max(0, Math.min((video.duration || 1e9) - 0.1, video.currentTime + n)); };
  keys = {
    " ": () => (video.paused ? video.play() : video.pause()), k: () => keys[" "](), j: () => seek(-10), l: () => seek(10), ArrowLeft: () => seek(-5), ArrowRight: () => seek(5),
    ArrowUp: () => { video.volume = Math.min(1, video.volume + 0.05); }, ArrowDown: () => { video.volume = Math.max(0, video.volume - 0.05); }, m: () => { video.muted = !video.muted; }, f: () => player.fullscreen(), c: () => { if (!player.captions(!player.captionsOn())) toast("This video has no captions."); },
    "<": () => { video.playbackRate = Math.max(0.25, video.playbackRate - 0.25); toast(`Speed ${video.playbackRate}×`); }, ">": () => { video.playbackRate = Math.min(3, video.playbackRate + 0.25); toast(`Speed ${video.playbackRate}×`); },
  };
  for (let n = 0; n <= 9; n++) keys[n] = () => { if (!got.live) video.currentTime = (video.duration * n) / 10; };
}
let keys = null; // the watch page's keyboard, while a video is open

// ---- Around the pages ----
function places() {
  const at = location.hash.slice(1) || "/new";
  const link = (to, name, words, face_) => h("a.place", { href: `#${to}`, "aria-current": at === to || at.startsWith(`${to}/`) ? "page" : null }, face_ || icon(name), h("span", {}, words));
  $("places").replaceChildren(
    h("section", {}, link("/new", "fresh", "New"), link("/history", "history", "History"), link("/settings", "settings", "Settings")),
    h("section", {}, h("p.label", {}, "Lists"), state.lists.map((l) => link(`/list/${l.id}`, l.id === "later" ? "later" : "list", l.count ? `${l.name} (${l.count})` : l.name))),
    h("section", {}, link("/subscriptions", "people", "Subscriptions"), state.channels.map((c) => link(`/channel/${c.id}`, "", c.title, face(c.picture, 24)))));
}
function route() {
  turn++;
  leave?.();
  leave = null;
  const [name, ...rest] = (location.hash.slice(2) || "new").split("/").map((p) => { try { return decodeURIComponent(p); } catch { return ""; } });
  if (name !== "search") $("words").value = "";
  main.scrollTop = 0;
  places();
  (Object.hasOwn(pages, name) ? pages[name] : pages.new)(...rest);
}

const words = $("words");
const hints = $("hints");
let picked = -1;
let asked = 0;
const closeHints = () => { hints.hidden = true; picked = -1; asked++; words.setAttribute("aria-expanded", "false"); words.removeAttribute("aria-activedescendant"); };
async function find(value) {
  closeHints();
  const clean = value.trim();
  if (!clean) return;
  const at = await call("address", clean);
  if (at) goTo(at); else go(`/search/${encodeURIComponent(clean)}`);
  main.focus();
}
$("find").addEventListener("submit", (e) => { e.preventDefault(); find(picked >= 0 ? hints.children[picked].textContent : words.value); });
let hintTimer;
words.addEventListener("input", () => {
  clearTimeout(hintTimer);
  if (words.value.trim().length < 2 || /^https?:|youtu/i.test(words.value)) return closeHints();
  hintTimer = setTimeout(async () => {
    const mine = ++asked;
    let list = [];
    try { list = await call("suggest", words.value); } catch { /* suggestions are optional */ }
    if (mine !== asked || !list.length) return;
    picked = -1;
    hints.replaceChildren(...list.slice(0, 8).map((s, n) => h("div", { role: "option", id: `hint${n}`, onpointerdown: (e) => { e.preventDefault(); find(s); } }, s)));
    hints.hidden = false;
    words.setAttribute("aria-expanded", "true");
  }, 250);
});
words.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeHints();
  if (hints.hidden || !["ArrowDown", "ArrowUp"].includes(e.key)) return;
  e.preventDefault();
  const n = hints.children.length;
  picked = e.key === "ArrowDown" ? (picked + 1) % n : (picked <= 0 ? n : picked) - 1;
  [...hints.children].forEach((o, i) => o.setAttribute("aria-selected", String(i === picked)));
  words.setAttribute("aria-activedescendant", `hint${picked}`);
});
words.addEventListener("blur", closeHints);

$("back").append(icon("back"));
$("back").addEventListener("click", () => history.back());
addEventListener("mouseup", (e) => { if (e.button === 3) history.back(); if (e.button === 4) history.forward(); });
addEventListener("keydown", (e) => {
  if ((e.ctrlKey && e.key === "l") || (e.key === "/" && !e.target.closest("input, select"))) { e.preventDefault(); words.focus(); words.select(); return; }
  if (e.altKey && e.key === "ArrowLeft") return void history.back();
  if (e.altKey && e.key === "ArrowRight") return void history.forward();
  if (!keys || e.ctrlKey || e.altKey || e.metaKey || e.target.closest("input:not([type=range]), select, dialog, [popover]")) return;
  if ([" "].includes(e.key) && e.target.closest("button, a")) return;
  const act = keys[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (act) { e.preventDefault(); act(); }
});
addEventListener("hashchange", route);
addEventListener("beforeunload", () => leave?.());
on((message) => {
  if (message.kind === "go") goTo(message.at);
  if (message.kind === "back") history.back();
  if (message.kind === "feed") { const p = main.querySelector(".empty.busy"); if (p && /^#?\/?(new)?$/.test(location.hash.replace("#/", ""))) p.textContent = `Looking for new videos… ${message.done} of ${message.of} channels`; }
});
(async () => {
  await refresh();
  const { start } = await call("info");
  if (start) goTo(start); else route();
})();
