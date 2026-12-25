// A stand-in for YouTube on this computer: made-up pages, and a video server that speaks SABR, YouTube's streaming protocol.
// It checks the app's own work. It can't show that the real YouTube still behaves like this.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MediaHeader, NextRequestPolicy, SabrRedirect, UMPPartId, VideoPlaybackAbrRequest } from "googlevideo/protos";
import { CompositeBuffer, UmpWriter } from "googlevideo/ump";

const LENGTH = 40;
const boxes = (b) => { const out = []; for (let at = 0; at < b.length;) { const size = b.readUInt32BE(at); out.push({ name: b.toString("latin1", at + 4, at + 8), at, end: at + size }); at += size; } return out; };
function readFilm(path, itag) {
  const data = readFileSync(path);
  const all = boxes(data);
  const [moov, sidx] = ["moov", "sidx"].map((n) => all.find((b) => b.name === n));
  let p = sidx.at + 16;
  const scale = data.readUInt32BE(p);
  p += data[sidx.at + 8] ? 20 : 12;
  const pieces = [];
  let from = sidx.end;
  let time = 0;
  for (let n = data.readUInt16BE(p + 2), i = 0, q = p + 4; i < n; i++, q += 12) {
    const size = data.readUInt32BE(q) & 0x7fffffff;
    const span = (data.readUInt32BE(q + 4) / scale) * 1000;
    pieces.push({ from, to: from + size, start: time, span });
    from += size;
    time += span;
  }
  return { itag, data, pieces, init: { start: 0, end: moov.end - 1 }, index: { start: sidx.at, end: sidx.end - 1 }, lmt: String(1700000000000000 + itag) };
}
const runs = (t) => ({ runs: [{ text: t }] });
const pictures = { thumbnails: [{ url: "https://i.ytimg.com/vi/x/mqdefault.jpg", width: 320, height: 180 }] };
const CHANNEL = "UCaaaaaaaaaaaaaaaaaaaaaa";
export const FILMS = [["filmfilm001", "Growing moss on a north wall", "Quiet Garden", "12:04"], ["filmfilm002", "How a sundial keeps time", "Quiet Garden", "8:31"], ["filmfilm003", "Fixing a bicycle wheel by hand", "Slow Workshop", "21:15"], ["filmfilm004", "Bread with four ingredients", "Slow Workshop", "15:40"], ["filmfilm005", "The night sky without a telescope", "Field Notes", "9:58"], ["filmfilm006", "Walking the old canal path", "Field Notes", "31:20"]];
const byline = (name) => ({ runs: [{ text: name, navigationEndpoint: { browseEndpoint: { browseId: CHANNEL, canonicalBaseUrl: "/@quiet" }, commandMetadata: { webCommandMetadata: { url: "/@quiet", webPageType: "WEB_PAGE_TYPE_CHANNEL" } } } }] });
const videoRenderer = ([id, title, by, length]) => ({ videoRenderer: { videoId: id, thumbnail: pictures, title: runs(title), longBylineText: byline(by), ownerText: byline(by), shortBylineText: byline(by), publishedTimeText: { simpleText: "2 weeks ago" }, lengthText: { simpleText: length, accessibility: { accessibilityData: { label: length } } }, viewCountText: { simpleText: "48,201 views" }, shortViewCountText: { simpleText: "48K views" }, navigationEndpoint: { watchEndpoint: { videoId: id } }, channelThumbnailSupportedRenderers: { channelThumbnailWithLinkRenderer: { thumbnail: pictures, navigationEndpoint: { browseEndpoint: { browseId: CHANNEL } } } } } });
const compact = (f) => ({ compactVideoRenderer: videoRenderer(f).videoRenderer });

export async function fakeYouTube({ script } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "fake-youtube-"));
  const sh = (cmd, ...args) => execFileSync(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
  sh("openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", join(dir, "k.pem"), "-out", join(dir, "c.pem"), "-days", "2", "-subj", "/CN=www.youtube.com");
  const mp4 = ["-movflags", "+frag_keyframe+empty_moov+default_base_moof+global_sidx", "-frag_duration", "5000000"];
  const film = (h, itag) => { const path = join(dir, `${itag}.mp4`); sh("ffmpeg", "-y", "-f", "lavfi", "-i", `gradients=s=${(h * 16) / 9}x${h}:c0=0x130A22:c1=0x9D5CFF:c2=0x3F1E73:n=3:speed=0.02:d=${LENGTH}:r=24:seed=4`, "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-g", "120", "-keyint_min", "120", "-sc_threshold", "0", ...mp4, path); return { ...readFilm(path, itag), height: h, mime: 'video/mp4; codecs="avc1.4d401f"' }; };
  const tone = () => { const path = join(dir, "140.mp4"); sh("ffmpeg", "-y", "-f", "lavfi", "-i", `sine=f=220:d=${LENGTH}:r=44100`, "-ac", "2", "-c:a", "aac", "-b:a", "128k", ...mp4, path); return { ...readFilm(path, 140), mime: 'audio/mp4; codecs="mp4a.40.2"' }; };
  const formats = [film(360, 134), film(720, 136), tone()];
  sh("ffmpeg", "-y", "-i", join(dir, "134.mp4"), "-frames:v", "1", join(dir, "still.jpg"));
  const still = readFileSync(join(dir, "still.jpg"));

  const seen = { calls: [], sabr: [], cookies: 0, mode: "ok", redirected: false, waited: 0, proofs: 0, stale: 0, addresses: [] };
  // Like the real one: without a proof made for this video, it calls the app a bot.
  const proven = (token, id) => Buffer.from(token || "", "base64url").toString("latin1").endsWith(`proof for ${id}`);
  const player = (id, ok) => ({
    responseContext: {}, playabilityStatus: !ok ? { status: "LOGIN_REQUIRED", reason: "Sign in to confirm you’re not a bot" } : { status: "OK", playableInEmbed: true },
    ...(ok && {
      streamingData: { expiresInSeconds: "21540", serverAbrStreamingUrl: "https://rr1---test.googlevideo.com/videoplayback?expire=1&sabr=1&n=abcdefghijklmnop", adaptiveFormats: formats.map((f) => ({ itag: f.itag, mimeType: f.mime, bitrate: Math.round((f.data.length * 8) / LENGTH), averageBitrate: Math.round((f.data.length * 8) / LENGTH), lastModified: f.lmt, contentLength: String(f.data.length), approxDurationMs: String(LENGTH * 1000), initRange: { start: "0", end: String(f.init.end) }, indexRange: { start: String(f.index.start), end: String(f.index.end) }, projectionType: "RECTANGULAR", ...(f.height ? { width: (f.height * 16) / 9, height: f.height, quality: "medium", qualityLabel: `${f.height}p`, fps: 24 } : { quality: "tiny", audioQuality: "AUDIO_QUALITY_MEDIUM", audioSampleRate: "44100", audioChannels: 2 }) })) },
      playerConfig: { mediaCommonConfig: { mediaUstreamerRequestConfig: { videoPlaybackUstreamerConfig: Buffer.from("made-up config").toString("base64") } } },
      captions: { playerCaptionsTracklistRenderer: { captionTracks: [{ baseUrl: `https://www.youtube.com/api/timedtext?v=${id}&lang=en`, name: { simpleText: "English" }, vssId: ".en", languageCode: "en", isTranslatable: false }], audioTracks: [{ captionTrackIndices: [0] }], translationLanguages: [], defaultAudioTrackIndex: 0 } },
    }),
    videoDetails: { videoId: id, title: "x", lengthSeconds: String(LENGTH), channelId: CHANNEL, shortDescription: "", thumbnail: pictures, viewCount: "1", author: "Quiet Garden", isLiveContent: false, isPrivate: false },
  });
  const next = (id) => {
    const [, title, by] = FILMS.find((f) => f[0] === id) || FILMS[0];
    const at = (t, s) => ({ text: t, navigationEndpoint: { watchEndpoint: { videoId: id, startTimeSeconds: s }, commandMetadata: { webCommandMetadata: { url: `/watch?v=${id}&t=${s}s`, webPageType: "WEB_PAGE_TYPE_WATCH" } } } });
    return { responseContext: {}, contents: { twoColumnWatchNextResults: { results: { results: { contents: [
      { videoPrimaryInfoRenderer: { title: runs(title), viewCount: { videoViewCountRenderer: { viewCount: { simpleText: "48,201 views" }, shortViewCount: { simpleText: "48K views" } } }, dateText: { simpleText: "Dec 9, 2026" }, relativeDateText: { simpleText: "2 weeks ago" } } },
      { videoSecondaryInfoRenderer: { owner: { videoOwnerRenderer: { thumbnail: pictures, title: byline(by), subscriberCountText: { simpleText: "12.4K subscribers" } } }, description: { runs: [{ text: "A slow film about moss, stone and patience.\n\n" }, at("0:25", 25), { text: " The second week\n\nMore: " }, { text: "example.org/moss", navigationEndpoint: { urlEndpoint: { url: "https://www.youtube.com/redirect?q=https%3A%2F%2Fexample.org%2Fmoss" }, commandMetadata: { webCommandMetadata: { url: "https://www.youtube.com/redirect?q=https%3A%2F%2Fexample.org%2Fmoss" } } } }] } } },
    ] } }, secondaryResults: { secondaryResults: { results: FILMS.filter((f) => f[0] !== id).map(compact) } } } } };
  };
  const search = () => ({ responseContext: {}, estimatedResults: "6", contents: { twoColumnSearchResultsRenderer: { primaryContents: { sectionListRenderer: { contents: [{ itemSectionRenderer: { contents: FILMS.map(videoRenderer) } }] } } } } });
  const feed = (id) => `<feed><title>x</title><author><name>Quiet Garden</name></author>${FILMS.slice(0, 4).map(([v, t], n) => `<entry><yt:videoId>${v}</yt:videoId><yt:channelId>${id.slice(2)}</yt:channelId><title>${t} &amp; more</title><link rel="alternate" href="https://www.youtube.com/${n === 3 ? "shorts/" : "watch?v="}${v}"/><published>${new Date(Date.now() - (n + 1) * 86400e3).toISOString()}</published><media:statistics views="${1200 * (n + 1)}"/></entry>`).join("")}</feed>`;

  function sabr(body) {
    const ask = VideoPlaybackAbrRequest.decode(body);
    const wantsVideo = ask.clientAbrState.enabledTrackTypesBitfield === 2;
    const want = (wantsVideo ? ask.selectedVideoFormatIds : ask.selectedAudioFormatIds)[0];
    const f = formats.find((x) => x.itag === want?.itag);
    if (!f) throw new Error("no such format");
    const isInit = !ask.initializationFormatIds.some((i) => i.itag === f.itag);
    const ms = Number(ask.clientAbrState.playerTimeMs);
    const n = Math.max(0, f.pieces.findLastIndex((p) => p.start <= ms + 20));
    const piece = f.pieces[n];
    seen.sabr.push({ itag: f.itag, isInit, ms, client: ask.streamerContext.clientInfo.clientName });
    if (!Buffer.from(ask.streamerContext.poToken || []).toString("latin1").includes("proof for filmfilm")) throw new Error("no proof in the video request");
    const buffer = new CompositeBuffer();
    const out = new UmpWriter(buffer);
    out.write(UMPPartId.NEXT_REQUEST_POLICY, NextRequestPolicy.encode({ backoffTimeMs: !isInit && seen.waited < 2 ? 700 : 0, playbackCookie: undefined }).finish());
    if (!seen.redirected) { seen.redirected = true; out.write(UMPPartId.SABR_REDIRECT, SabrRedirect.encode({ url: "https://rr2---test.googlevideo.com/videoplayback?expire=1&sabr=1" }).finish()); return buffer.chunks; }
    if (!isInit && seen.waited < 2) { seen.waited++; return buffer.chunks; } // only "wait", as before an ad
    const data = isInit ? f.data.subarray(0, f.index.end + 1) : f.data.subarray(piece.from, piece.to);
    out.write(UMPPartId.MEDIA_HEADER, MediaHeader.encode({ headerId: 1, itag: f.itag, lmt: f.lmt, xtags: "", formatId: { itag: f.itag, lastModified: f.lmt, xtags: "" }, isInitSeg: isInit, isInitializationSegment: isInit, segmentNum: isInit ? undefined : n + 1, sequenceNumber: isInit ? undefined : n + 1, startMs: String(Math.round(piece.start)), durationMs: String(Math.round(piece.span)), segmentLengthBytes: String(data.length), contentLength: String(data.length) }).finish());
    for (let i = 0; i < data.length; i += 50000) out.write(UMPPartId.MEDIA, Buffer.concat([Buffer.from([1]), data.subarray(i, i + 50000)]));
    out.write(UMPPartId.MEDIA_END, Buffer.from([1]));
    return buffer.chunks;
  }

  const server = createServer({ key: readFileSync(join(dir, "k.pem")), cert: readFileSync(join(dir, "c.pem")) }, async (request, response) => {
    const parts = [];
    for await (const p of request) parts.push(p);
    const body = Buffer.concat(parts);
    const url = new URL(request.url, `https://${request.headers.host}`);
    seen.calls.push({ host: url.hostname, path: url.pathname, origin: request.headers.origin, referer: request.headers.referer, agent: request.headers["user-agent"] });
    if (request.headers.cookie && !(url.pathname === "/watch" && request.headers.cookie === "SOCS=CAI")) seen.cookies++;
    const json = (o) => { response.setHeader("set-cookie", "VISITOR=follow-me; Secure; SameSite=None"); response.setHeader("content-type", "application/json"); response.end(JSON.stringify(o)); };
    try {
      if (url.hostname.endsWith(".googlevideo.com")) {
        seen.addresses.push(url.href);
        if (seen.mode === "refuse" || seen.stale > 0) { response.statusCode = 403; return response.end(); }
        response.setHeader("content-type", "application/vnd.yt-ump");
        for (const chunk of sabr(body)) response.write(chunk);
        return response.end();
      }
      if (url.hostname.endsWith("ytimg.com")) { response.setHeader("content-type", "image/jpeg"); return response.end(still); }
      if (url.pathname === "/watch") {
        const check = JSON.stringify({ bgChallenge: { interpreterUrl: { privateDoNotAccessOrElseTrustedResourceUrlWrappedValue: "//www.google.com/js/th/made-up.js" }, program: "made-up program", globalName: "madeUp" } }).replace(/[{}"]/g, (c) => `\\x${c.charCodeAt(0).toString(16)}`);
        const config = { INNERTUBE_API_KEY: "made-up", INNERTUBE_API_VERSION: "v1", INNERTUBE_CONTEXT: { client: { hl: "en", gl: "US", clientName: "WEB", clientVersion: "2.20261222.00.00", visitorData: "made-up", osName: "X11", osVersion: "" }, user: {}, request: {} } };
        return response.end(`<script>ytcfg.set(${JSON.stringify(config)});</script><script>window.ytAtN({'R': '${check}', 'T': 'x'}); delete window.ytAtN;</script>`);
      }
      if (url.pathname.startsWith("/js/th/")) return response.end(`window.madeUp = { a: (program, ready) => { ready((done, args) => { args[2][0] = async (key) => async (id) => new Uint8Array([...key, ...new TextEncoder().encode("proof for "), ...id]); done("signals"); }); return [() => ""]; } };`);
      if (url.pathname === "/api/jnn/v1/GenerateIT") { response.setHeader("content-type", "application/json+protobuf"); if (request.method === "POST") { seen.proofs++; if (JSON.parse(body)[1] !== "signals") throw new Error("no signals"); } return response.end(JSON.stringify([Buffer.from("made-up integrity ").toString("base64")])); }
      if (script && (url.pathname === "/iframe_api" || url.pathname.startsWith("/s/player/"))) return response.end(await script(url.href));
      if (url.pathname === "/feeds/videos.xml") return response.end(feed(url.searchParams.get("channel_id")));
      if (url.pathname === "/api/timedtext") { response.setHeader("content-type", "text/vtt"); return response.end("WEBVTT\n\n00:00:00.000 --> 00:00:40.000\nMoss takes its time.\n"); }
      if (url.pathname.startsWith("/embed/")) { response.setHeader("content-type", "text/html"); return response.end("<body style='color:#fff;background:#222'>official player"); }
      const asked = body.length ? JSON.parse(body) : {};
      if (url.pathname.endsWith("/v1/player") && proven(asked.serviceIntegrityDimensions?.poToken, asked.videoId)) seen.stale--;
      if (url.pathname.endsWith("/v1/player")) return json(player(asked.videoId, seen.mode !== "bot" && proven(asked.serviceIntegrityDimensions?.poToken, asked.videoId)));
      if (url.pathname.endsWith("/v1/next")) return json(next(asked.videoId));
      if (url.pathname.endsWith("/v1/search")) return json(search());
    } catch (error) { seen.error = error; }
    response.statusCode = 404;
    response.end();
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return { port: server.address().port, seen, formats, close: () => { server.closeAllConnections(); server.close(); rmSync(dir, { recursive: true, force: true }); } };
}
