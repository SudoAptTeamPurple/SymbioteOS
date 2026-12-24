// Talks to YouTube without an account and turns its answers into small plain objects for the page.
// The YouTube protocol itself is youtubei.js (MIT). FreeTube was read as a reference; none of its code is here.
import { Constants, Innertube, Log, Platform, Player, Session, Utils, YT } from "youtubei.js";
import { buildSabrFormat } from "googlevideo/utils";
import { parseLooseJSON } from "bgutils-js/utils";

Log.setLevel(Log.Level.NONE);
const VIDEO_ID = /^[\w-]{11}$/;
const CHANNEL_ID = /^UC[\w-]{22}$/;
const PLAYLIST_ID = /^(PL|UU|OL|FL|RD|LL)[\w-]{8,}$/;
const PLAYER_AGE = 6 * 3600e3;

const text = (t) => { const s = typeof t === "string" ? t : t?.text ?? t?.toString?.(); return s && s !== "N/A" && !s.startsWith("[object") ? s : ""; };
const picture = (list, width = 360) => {
  const all = [...(list || [])].filter((p) => p?.url).sort((a, b) => a.width - b.width);
  const url = (all.find((p) => p.width >= width) || all.at(-1))?.url || "";
  return url.startsWith("//") ? `https:${url}` : url;
};
const thumb = (id) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
const views = (s) => (/^[\d.,]+\s?[KMB]?$/i.test(s) ? `${s} views` : s);

/** What a pasted address or id points at: { kind: "watch" | "playlist" | "channel" | "handle", id, at } or null. */
export function readAddress(words) {
  const raw = String(words).trim();
  if (/^@[\w.\-·]{3,30}$/.test(raw)) return { kind: "handle", id: raw };
  let url;
  try { url = new URL(/^https?:\/\//i.test(raw) ? raw : /^(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//i.test(raw) ? `https://${raw}` : ""); } catch { return null; }
  const host = url.hostname.replace(/^(www|m|music)\./, "");
  const parts = url.pathname.split("/").filter(Boolean);
  const at = seconds(url.searchParams.get("t") || url.searchParams.get("start") || "");
  const watch = (id) => (VIDEO_ID.test(id || "") ? { kind: "watch", id, at } : null);
  if (host === "youtu.be") return watch(parts[0]);
  if (host !== "youtube.com" && host !== "youtube-nocookie.com") return null;
  if (parts[0] === "watch") return watch(url.searchParams.get("v"));
  if (["shorts", "embed", "live", "v"].includes(parts[0])) return watch(parts[1]);
  if (parts[0] === "playlist") { const id = url.searchParams.get("list") || ""; return PLAYLIST_ID.test(id) ? { kind: "playlist", id } : null; }
  if (parts[0] === "channel" && CHANNEL_ID.test(parts[1] || "")) return { kind: "channel", id: parts[1] };
  if (parts[0]?.startsWith("@")) return { kind: "handle", id: decodeURIComponent(parts[0]) };
  if (["c", "user"].includes(parts[0]) && parts[1]) return { kind: "handle", id: `${parts[0]}/${parts[1]}` };
  return null;
}

/** "1h2m3s", "90" or "1:02:03" in seconds. */
export function seconds(s) {
  if (/^\d+(:\d{1,2}){1,2}$/.test(s)) return s.split(":").reduce((all, n) => all * 60 + Number(n), 0);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(s);
  return m ? (Number(m[1] || 0) * 60 + Number(m[2] || 0)) * 60 + Number(m[3] || 0) : 0;
}

/** One search result, related video, channel or playlist entry. Things the app does not show become null. */
export function toItem(node) {
  if (!node) return null;
  if (node.type === "RichItem") return toItem(node.content);
  if (node.type === "LockupView") return fromLockup(node);
  if (node.type === "Channel") {
    // YouTube puts the handle where the count was, so look for the words instead of trusting the place.
    const counts = [text(node.subscriber_count), text(node.video_count)];
    return { kind: "channel", id: node.id, title: text(node.author?.name), picture: picture(node.author?.thumbnails, 176), note: counts.find((c) => /subscriber/i.test(c)) || "", about: text(node.description_snippet) };
  }
  const id = node.video_id || node.id;
  if (!["Video", "CompactVideo", "GridVideo", "PlaylistVideo"].includes(node.type) || !VIDEO_ID.test(id || "")) return null;
  const live = node.is_live === true && !text(node.length_text); // the library says "live" when it finds no length badge
  return {
    kind: "video", id, title: text(node.title), author: text(node.author?.name), authorId: CHANNEL_ID.test(node.author?.id || "") ? node.author.id : "",
    picture: thumb(id), length: live ? "" : text(node.length_text) || text(node.duration), views: views(text(node.short_view_count) || text(node.view_count) || text(node.views)),
    when: text(node.published), live, soon: node.is_upcoming === true,
  };
}

function fromLockup(node) {
  const id = node.content_id;
  const overlays = (node.content_image?.overlays || node.content_image?.primary_thumbnail?.overlays || []).flatMap((o) => o.badges || []).map((b) => text(b.text)).filter(Boolean);
  const parts = (node.metadata?.metadata?.metadata_rows || []).slice(0, 2).flatMap((r) => r.metadata_parts || []).map((p) => text(p.text)).filter(Boolean);
  const title = text(node.metadata?.title);
  if (node.content_type === "PLAYLIST" || node.content_type === "PODCAST" || node.content_type === "COURSE") {
    return PLAYLIST_ID.test(id || "") ? { kind: "playlist", id, title, author: parts.find((p) => !/^(playlist|course|podcast|view full|updated)/i.test(p)) || "", picture: picture(node.content_image?.primary_thumbnail?.image), length: overlays[0] || "" } : null;
  }
  if ((node.content_type && node.content_type !== "VIDEO") || !VIDEO_ID.test(id || "")) return null;
  const isViews = (p) => /\b(views?|watching|waiting)\b/i.test(p) || /^[\d.,]+\s?[KMB]?$/i.test(p);
  const isWhen = (p) => /\bago\b|^(streamed|premier|scheduled)/i.test(p);
  const channel = node.metadata?.image?.renderer_context?.command_context?.on_tap?.payload?.browseId || "";
  const live = overlays.some((o) => /^live$/i.test(o));
  return {
    kind: "video", id, title, author: parts.find((p) => !isViews(p) && !isWhen(p)) || "", authorId: CHANNEL_ID.test(channel) ? channel : "", picture: thumb(id),
    length: overlays.find((o) => /^\d+(:\d\d)+$/.test(o)) || "", views: views(parts.find(isViews) || ""), when: parts.find(isWhen) || "", live, soon: overlays.some((o) => /upcoming|premiere/i.test(o)),
  };
}

const toItems = (nodes) => { const seen = new Set(); return [...(nodes || [])].map(toItem).filter((i) => i && !seen.has(i.kind + i.id) && seen.add(i.kind + i.id)); };

/** A description as pieces of text, some with a link or a place in the video. */
export function toPieces(t) {
  return (t?.runs || (text(t) ? [{ text: text(t) }] : [])).map((run) => {
    const go = run.endpoint?.payload || {};
    const piece = { text: run.text };
    if (go.url) {
      let url = go.url;
      try { const u = new URL(url, "https://www.youtube.com"); url = /(^|\.)youtube\.com$/.test(u.hostname) && u.pathname === "/redirect" ? u.searchParams.get("q") || "" : u.href; } catch { url = ""; }
      if (/^https?:/i.test(url)) piece.url = url;
    } else if (go.videoId) { piece.video = go.videoId; piece.at = Number(go.startTimeSeconds) || 0; } else if (CHANNEL_ID.test(go.browseId || "")) piece.channel = go.browseId;
    return piece;
  });
}

const reasons = [
  [/not a bot/i, "bot", "YouTube thinks this connection is a bot, even after the app answered its check. A VPN often causes this. Try without the VPN, or use another VPN server."],
  [/confirm your age|inappropriate/i, "age", "YouTube only shows this video to signed-in adults, and this app never signs in."],
  [/private/i, "private", "This video is private."],
  [/members/i, "members", "This video is for paying members of the channel."],
];
const refusal = (status) => {
  const said = text(status?.reason) || "YouTube did not give a reason.";
  const [, code, words] = reasons.find(([r]) => r.test(said)) || [null, "refused", said];
  return { code, words };
};

/**
 * @param fetch the app's own fetch: no cookies, only YouTube's hosts
 * @param run runs a piece of YouTube's player script somewhere it can't touch the app, and gives back the result
 * @param prove answers YouTube's "not a bot" check for one video, the way its own site does, and gives back the proof
 */
export function createYouTube({ fetch, run, prove, country = "US" }) {
  Platform.shim.eval = (script) => run(script.output);
  const later = new Map(); // "Show more" tokens
  const visitors = new Map(); // video -> the session and proof it plays with
  let laterId = 0;
  let player = null;
  let playerAt = 0;

  // Every action starts a new made-up session, so YouTube can't string them together with one visitor id.
  const session = (options) => Innertube.create({ fetch, location: country, lang: "en", enable_session_cache: false, generate_session_locally: true, retrieve_player: false, ...options });
  async function script() {
    if (!player || Date.now() - playerAt > PLAYER_AGE) { player = await Player.create(undefined, fetch); playerAt = Date.now(); }
    return player;
  }
  function keep(next) {
    if (later.size > 60) later.delete(later.keys().next().value);
    later.set(`m${++laterId}`, next);
    return `m${laterId}`;
  }
  const page = (list, nodes, wrap = toItems) => ({ items: wrap(nodes(list)), more: list.has_continuation ? keep(async () => page(await list.getContinuation(), nodes, wrap)) : "" });
  const need = (ok, what) => { if (!ok) throw new Error(`That is not a ${what}.`); };

  const toComment = (c, thread, actions) => ({
    id: c.comment_id, author: text(c.author?.name) || "Unknown", authorId: CHANNEL_ID.test(c.author?.id || "") ? c.author.id : "", picture: picture(c.author?.thumbnails, 48), pieces: toPieces(c.content), when: text(c.published_time), likes: text(c.like_count),
    pinned: c.is_pinned === true, owner: c.author_is_channel_owner === true, replies: thread?.has_replies ? text(c.reply_count) || "1" : "",
    more: thread?.has_replies ? keep(() => replies(actions, thread)) : "",
  });
  /** Replies, asked for directly: YouTube moved their "more" token and the library still looks in the old place. */
  async function replies(actions, from) {
    const data = from.comment_replies_data;
    const next = data ? [...(data.sub_threads || []), ...(data.contents || [])].find((n) => n.type === "ContinuationItem") : from;
    const endpoint = next?.button?.endpoint || next?.endpoint;
    if (!endpoint) throw new Error("YouTube sent no replies.");
    const answer = await endpoint.call(actions, { parse: true });
    const nodes = [...(answer.on_response_received_endpoints || [])].flatMap((e) => [...(e.contents || [])]);
    const again = nodes.find((n) => n.type === "ContinuationItem");
    return { items: nodes.map((n) => (n.type === "CommentThread" ? n.comment : n)).filter((n) => n?.type === "CommentView").map((c) => toComment(c)), more: again ? keep(() => replies(actions, again)) : "" };
  }

  /** Opens YouTube's own page for a video, or its front page, and reads the session and the check it holds. */
  async function visit(address) {
    const html = await (await fetch(address, { headers: { "Accept-Language": "en-US,en;q=0.9" } })).text();
    const config = JSON.parse(/ytcfg\.set\((\{.+?\})\);/s.exec(html)?.[1] || "null");
    const check = /window\.ytAtN\(\s*(\{.*?\})\s*\)/s.exec(html)?.[1];
    if (!config?.INNERTUBE_CONTEXT || !check) throw new Error("YouTube's page had no check in it.");
    return { config, check: parseLooseJSON(check) };
  }
  /** Asks for a video the way YouTube's site does: with a session from its page and a proof made for this video. */
  async function askProven(id) {
    const { config, check } = await visit(`https://www.youtube.com/watch?v=${id}&bpctr=9999999999&has_verified=1`).catch(() => visit("https://www.youtube.com/"));
    const { clickTracking, ...context } = config.INNERTUBE_CONTEXT;
    const yt = new Innertube(new Session(context, config.INNERTUBE_API_KEY, config.INNERTUBE_API_VERSION, 0, undefined, undefined, undefined, fetch));
    const [proof, js] = await Promise.all([prove({ id, context, check, config }), script().catch(() => undefined)]);
    // A copy, because the script is shared between videos and a proof belongs to one.
    if (js) yt.session.player = Object.assign(Object.create(Object.getPrototypeOf(js)), js, { po_token: proof });
    const visitor = { yt, proof };
    const play = await askPlayer(yt, id, undefined, visitor);
    const details = play.data.videoDetails;
    if (details?.isLive && !play.data.streamingData?.hlsManifestUrl) { // the desktop site sends no list for live video
      const phone = (await askPlayer(yt, id, undefined, { ...visitor, client: "MWEB" })).data;
      if (phone.streamingData) Object.assign(play.data, { streamingData: phone.streamingData, playabilityStatus: phone.playabilityStatus });
    }
    return { play, visitor };
  }

  /** Every way this video could be played, best first. The page tries them in order. */
  async function streams(info, yt, videoId, visitor) {
    const data = info.streaming_data;
    if (!data) return [];
    const js = yt.session.player;
    // Without YouTube's script the address goes unchanged. Not every address needs it.
    const read = (url) => (js ? js.decipher(url) : url);
    // In these addresses the part the script has to change ("n") is in the path.
    const list = async (url) => {
      const n = /\/n\/([^/]+)/.exec(url)?.[1];
      const changed = n && js ? new URL(await js.decipher(`https://www.youtube.com/?n=${n}`)).searchParams.get("n") : n;
      return `${n ? url.replace(`/n/${n}`, `/n/${changed}`) : url}${visitor ? `/pot/${encodeURIComponent(visitor.proof)}` : ""}`;
    };
    const ways = [];
    const live = info.basic_info.is_live === true;
    if (!live && data.server_abr_streaming_url && data.adaptive_formats?.length) {
      const own = Constants.CLIENTS.VISIONOS;
      for (const track of (visitor && info.captions?.caption_tracks) || []) {
        const url = new URL(track.base_url, "https://www.youtube.com");
        for (const [k, v] of [["potc", "1"], ["pot", visitor.proof], ["c", "WEB"]]) url.searchParams.set(k, v);
        track.base_url = url.href;
      }
      const web = yt.session.context.client;
      const sabr = {
        kind: "sabr", id: videoId, url: await read(data.server_abr_streaming_url), config: info.player_config?.media_common_config?.media_ustreamer_request_config?.video_playback_ustreamer_config,
        formats: data.adaptive_formats.map(buildSabrFormat), manifest: await info.toDash({ manifest_options: { is_sabr: true, captions_format: "vtt", include_thumbnails: false } }),
      };
      const client = (name, version, osName, osVersion) => ({ clientName: Number(Constants.CLIENT_NAME_IDS[name]), clientVersion: version, osName, osVersion });
      if (visitor) {
        const url = new URL(sabr.url);
        url.searchParams.set("cpn", info.cpn);
        if (sabr.config) ways.push({ ...sabr, url: url.href, proof: visitor.proof, client: client(web.clientName, web.clientVersion, web.osName, web.osVersion) });
      } else if (sabr.config) ways.push({ ...sabr, client: client(web.clientName, web.clientVersion, web.osName, web.osVersion) }, { ...sabr, client: client(own.NAME, own.VERSION, own.OS_NAME, own.OS_VERSION) });
    }
    if (data.hls_manifest_url) ways.push({ kind: "list", url: await list(data.hls_manifest_url), type: "application/x-mpegurl", live });
    if (live && data.dash_manifest_url) ways.push({ kind: "list", url: `${await list(data.dash_manifest_url)}/mpd_version/7`, type: "application/dash+xml", live });
    for (const f of data.formats || []) if (f.url || (js && (f.signature_cipher || f.cipher))) ways.push({ kind: "file", url: js ? await f.decipher(js) : f.url, type: f.mime_type.split(";")[0] });
    return ways;
  }

  const askPlayer = (yt, id, reload, visitor) => yt.actions.execute("/player", {
    videoId: id, contentCheckOk: true, racyCheckOk: true, client: visitor ? visitor.client : "VISIONOS", ...(visitor && { serviceIntegrityDimensions: { poToken: visitor.proof } }),
    playbackContext: { contentPlaybackContext: { signatureTimestamp: yt.session.player?.signature_timestamp }, ...(reload && { reloadPlaybackContext: reload }) },
  });

  return {
    async search(words, { sort, kind, length, date } = {}) {
      const pick = (v, ok) => (ok.includes(v) ? v : undefined);
      const yt = await session();
      const found = await yt.search(String(words).slice(0, 200), { sort_by: pick(sort, ["view_count", "upload_date", "rating"]), type: pick(kind, ["video", "channel", "playlist"]), duration: pick(length, ["short", "medium", "long", "under_three_mins", "three_to_twenty_mins", "over_twenty_mins"]), upload_date: pick(date, ["today", "week", "month", "year"]) });
      return page(found, (s) => s.results);
    },
    suggest: async (words) => (await session()).getSearchSuggestions(String(words).slice(0, 100)),
    async more(token) {
      const next = later.get(token);
      if (!next) throw new Error("This list is too old to continue. Load the page again.");
      return next();
    },
    async video(id) {
      need(VIDEO_ID.test(id), "video");
      const yt = await session();
      yt.session.player = await script().catch(() => undefined);
      // Two ways to ask: with a proof, like YouTube's site, and plainly, like one of its apps. Either can be refused.
      const [proven, plain, next] = await Promise.all([
        prove ? askProven(id).catch((error) => ({ error })) : {}, askPlayer(yt, id).catch((error) => ({ error })),
        yt.actions.execute("/next", { videoId: id, contentCheckOk: true, racyCheckOk: true }),
      ]);
      visitors.delete(id);
      if (visitors.size > 5) visitors.delete(visitors.keys().next().value);
      if (proven.visitor) visitors.set(id, proven.visitor);
      const tries = [["proven", proven.play, proven.visitor?.yt, proven.visitor, proven.error], ["plain", plain.data && plain, yt, undefined, plain.error]];
      let info = null;
      let problem = null;
      const ways = [];
      const notes = [];
      for (const [name, play, from, visitor, error] of tries) {
        if (error) notes.push(`${name}: ${error.message}`);
        if (!play) continue;
        const one = new YT.VideoInfo([play, next], from.actions, Utils.generateRandomString(16));
        const status = one.playability_status;
        info ||= one;
        if (status?.status !== "OK") { problem ||= refusal(status); notes.push(`${name}: ${status?.status} ${text(status?.reason)}`); continue; }
        try {
          const found = await streams(one, from, id, visitor);
          if (found.length && !ways.length) info = one;
          ways.push(...found);
          notes.push(`${name}: ${found.length} ways`);
        } catch (e) { problem ||= { code: "changed", words: "YouTube changed how its videos are served and this version can't read it." }; notes.push(`${name}: ${e.message}`); }
      }
      if (!info) throw plain.error;
      problem = ways.length ? null : { ...(problem || { code: "none", words: "YouTube sent no video for this page." }), detail: notes.join("; ") };
      const one = info.primary_info;
      const owner = info.secondary_info?.owner;
      const basic = info.basic_info;
      return {
        id, title: text(one?.title) || basic.title || "", author: text(owner?.author?.name) || basic.author || "", authorId: owner?.author?.id || basic.channel_id || "", authorPicture: picture(owner?.author?.thumbnails, 88),
        followers: text(owner?.subscriber_count), views: text(one?.view_count?.view_count) || text(one?.view_count?.short_view_count), when: text(one?.published), ago: text(one?.relative_date),
        length: basic.duration || 0, live: basic.is_live === true, about: toPieces(info.secondary_info?.description), related: toItems(info.watch_next_feed).filter((i) => i.kind !== "channel"), ways, problem,
      };
    },
    /** The server sometimes asks for a fresh address in the middle of a video. */
    async reload(id, context, proven) {
      need(VIDEO_ID.test(id), "video");
      const visitor = proven === true ? visitors.get(id) : undefined;
      const yt = visitor?.yt || await session();
      if (!visitor) yt.session.player = await script().catch(() => undefined);
      const info = new YT.VideoInfo([await askPlayer(yt, id, context, visitor)], yt.actions, Utils.generateRandomString(16));
      const url = info.streaming_data?.server_abr_streaming_url;
      if (!url) throw new Error(refusal(info.playability_status).words);
      return { url: yt.session.player ? await yt.session.player.decipher(url) : url, config: info.player_config?.media_common_config?.media_ustreamer_request_config?.video_playback_ustreamer_config };
    },
    async comments(id, sort) {
      need(VIDEO_ID.test(id), "video");
      const yt = await session();
      const list = await yt.getComments(id, sort === "new" ? "NEWEST_FIRST" : "TOP_COMMENTS");
      return page(list, (l) => l.contents, (threads) => [...threads].filter((t) => t.comment).map((t) => toComment(t.comment, t, yt.actions)));
    },
    async channel(id, tab = "videos") {
      need(CHANNEL_ID.test(id), "channel");
      const ch = await (await session()).getChannel(id);
      const tabs = [["videos", ch.has_videos], ["live", ch.has_live_streams], ["playlists", ch.has_playlists]].filter(([, has]) => has).map(([name]) => name);
      const now = tabs.includes(tab) ? tab : tabs[0];
      const list = now === "videos" ? await ch.getVideos() : now === "live" ? await ch.getLiveStreams() : now === "playlists" ? await ch.getPlaylists() : null;
      const title = ch.metadata.title || "";
      const { items, more } = list ? page(list, now === "playlists" ? (l) => l.playlists : (l) => l.videos) : { items: [], more: "" };
      return { id, title, picture: picture(ch.metadata.avatar, 176), about: ch.metadata.description || "", tabs, tab: now || "", items: items.map((i) => ({ ...i, author: i.author || title, authorId: i.authorId || id })), more };
    },
    async playlist(id) {
      need(PLAYLIST_ID.test(id), "playlist");
      const list = await (await session()).getPlaylist(id);
      return { id, title: text(list.info.title), author: text(list.info.author?.name), authorId: CHANNEL_ID.test(list.info.author?.id || "") ? list.info.author.id : "", count: text(list.info.total_items), ...page(list, (l) => l.items) };
    },
    async find(handle) {
      const went = await (await session()).resolveURL(`https://www.youtube.com/${handle}`);
      const id = went?.payload?.browseId || "";
      if (!CHANNEL_ID.test(id)) throw new Error("No channel has that name.");
      return id;
    },
    /** The newest 15 videos of one channel, from its public feed. */
    async newest(id) {
      need(CHANNEL_ID.test(id), "channel");
      const answer = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`);
      if (!answer.ok) throw new Error(`YouTube answered ${answer.status}`);
      return readFeed(await answer.text(), id);
    },
  };
}

const plain = (s) => s.replace(/&(#x?[\da-f]+|amp|lt|gt|quot|apos);/gi, (all, e) => ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" })[e.toLowerCase()] ?? String.fromCodePoint(Number(e[1].toLowerCase() === "x" ? `0${e.slice(1)}` : e.slice(1)) || 32));

export function readFeed(xml, channelId) {
  const one = (part, tag) => plain(new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)</${tag}>`).exec(part)?.[1] || "");
  const author = one(xml, "name");
  return xml.split("<entry>").slice(1).flatMap((part) => {
    const id = one(part, "yt:videoId");
    if (!VIDEO_ID.test(id)) return [];
    const count = Number(/<media:statistics views="(\d+)"/.exec(part)?.[1]);
    return [{ kind: "video", id, title: one(part, "title"), author, authorId: channelId, picture: thumb(id), length: "", views: count ? `${new Intl.NumberFormat("en", { notation: "compact" }).format(count)} views` : "", at: Date.parse(one(part, "published")) || 0, short: part.includes("/shorts/") }];
  });
}
