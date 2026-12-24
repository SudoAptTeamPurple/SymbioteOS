// The video player: Shaka Player (Apache-2.0) fed by googlevideo's SabrStreamingAdapter (MIT).
// ShakaSource follows the ShakaPlayerAdapter example in https://github.com/LuanRT/googlevideo
// (MIT License, Copyright (c) 2024 LuanRT), rewritten for this app.
import shaka from "shaka-player/dist/shaka-player.ui.js";
import { SabrStreamingAdapter, SabrUmpProcessor } from "googlevideo/sabr-streaming-adapter";
import { createSegmentCacheKeyFromMetadata, getUniqueFormatId } from "googlevideo/utils";

const { NetworkingEngine } = shaka.net;
const SEGMENT = NetworkingEngine.RequestType.SEGMENT;
const { Severity, Category, Code } = shaka.util.Error;
const netError = (code, ...data) => new shaka.util.Error(Severity.RECOVERABLE, Category.NETWORK, code, ...data);
const isMedia = (url) => url.startsWith("sabr:") || /\.googlevideo\.com$/.test(new URL(url).hostname);

let source = null; // the one ShakaSource in use; Shaka keeps its network plugins for the whole page
shaka.polyfill.installAll();

function answer(uri, request, type, response, data) {
  const headers = Object.fromEntries(response.headers);
  if (response.status >= 200 && response.status <= 299 && response.status !== 202) return { uri: response.url || uri, originalUri: uri, data: data || new ArrayBuffer(0), status: response.status, headers, originalRequest: request, fromCache: false };
  throw new shaka.util.Error([401, 403].includes(response.status) ? Severity.CRITICAL : Severity.RECOVERABLE, Category.NETWORK, Code.BAD_HTTP_STATUS, uri, response.status, "", headers, type, response.url || uri);
}

/** Reads YouTube's own container until the wanted piece is whole, then drops the rest of the answer. */
async function readUmp(response, meta, cache, abort, onProgress, smallest) {
  const reader = response.body.getReader();
  const ump = new SabrUmpProcessor(meta, cache);
  let at = Date.now();
  let loaded = 0;
  let told = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) {
        const { redirect, sabrContextUpdate, nextRequestPolicy } = (meta.isSABR && meta.streamInfo) || {};
        if (redirect || sabrContextUpdate || nextRequestPolicy?.backoffTimeMs > 0) return null; // asked again, after the wait YouTube wants
        throw netError(Code.HTTP_ERROR, "The answer held no video.");
      }
      loaded += value.byteLength;
      const result = await ump.processChunk(value);
      const now = Date.now();
      if (result || (now - at > 100 && loaded - told >= smallest)) {
        const size = Number(ump.getSegmentInfo()?.mediaHeader.segmentLengthBytes || 0);
        onProgress(now - at, loaded - told, result ? 0 : Math.max(0, size - loaded));
        at = now;
        told = loaded;
      }
      if (!result) continue;
      const refused = meta.error || meta.streamInfo?.streamProtectionStatus?.status === 3;
      if (!result.data && refused && !meta.streamInfo?.sabrContextUpdate) throw netError(Code.HTTP_ERROR, "YouTube refused to send this part.");
      abort.abort();
      return result.data ? result.data.slice().buffer : null;
    }
  } finally { ump.dispose(); }
}

function plugin(uri, request, type, onProgress, onHeaders, config) {
  const abort = new AbortController();
  const why = { stopped: false, late: false };
  const work = async () => {
    const meta = source?.requests?.getRequestMetadata(uri);
    if (meta?.byteRange && source.cache) {
      const key = createSegmentCacheKeyFromMetadata(meta);
      const kept = meta.isInit ? source.cache.getInitSegment(key) : source.cache.getSegment(key);
      if (kept) {
        const data = (meta.isInit ? kept.slice(meta.byteRange.start, meta.byteRange.end + 1) : kept.slice()).buffer;
        return { uri, originalUri: uri, data, status: 200, headers: { "content-type": meta.format?.mimeType?.split(";")[0] || "" }, originalRequest: request, fromCache: true };
      }
    }
    try {
      const response = await fetch(uri, { method: request.method, body: request.body || undefined, headers: request.headers, signal: abort.signal, credentials: "omit" });
      onHeaders(Object.fromEntries(response.headers));
      if (meta && response.ok && response.headers.get("content-type") === "application/vnd.yt-ump") return answer(uri, request, type, response, await readUmp(response, meta, source?.cache, abort, onProgress, config.minBytesForProgressEvents || 0));
      const from = Date.now();
      const data = await response.arrayBuffer();
      onProgress(Date.now() - from, data.byteLength, 0);
      return answer(uri, request, type, response, data);
    } catch (error) {
      if (why.stopped) throw netError(Code.OPERATION_ABORTED, uri, type);
      if (why.late) throw netError(Code.TIMEOUT, uri, type);
      throw error instanceof shaka.util.Error ? error : netError(Code.HTTP_ERROR, uri, error, type);
    }
  };
  const operation = new shaka.util.AbortableOperation(work(), async () => { why.stopped = true; abort.abort(); });
  const limit = request.retryParameters.timeout;
  if (limit) {
    const timer = setTimeout(() => { why.late = true; abort.abort(); }, limit);
    operation.finally(() => clearTimeout(timer));
  }
  return operation;
}
for (const scheme of ["https", "sabr"]) NetworkingEngine.registerScheme(scheme, plugin, NetworkingEngine.PluginPriority.PREFERRED);

/** The part googlevideo asks for: it links the adapter's requests to one Shaka player. */
class ShakaSource {
  initialize(player, requests, cache) { Object.assign(this, { player, requests, cache }); source = this; }
  getPlayerTime() { return this.player.getMediaElement()?.currentTime || 0; }
  getPlaybackRate() { return this.player.getPlaybackRate(); }
  getBandwidthEstimate() { return this.player.getStats().estimatedBandwidth; }
  getActiveTrackFormats(active, formats) {
    const id = getUniqueFormatId(active);
    const tracks = this.player.getVariantTracks().filter((t) => id === (active.width ? t.originalVideoId : t.originalAudioId));
    const track = tracks.find((t) => t.active) || tracks[0];
    const find = (want) => (want ? formats.find((f) => getUniqueFormatId(f) === want) : undefined);
    return { videoFormat: find(track?.originalVideoId), audioFormat: find(track?.originalAudioId) };
  }
  registerRequestInterceptor(change) {
    this.onRequest = async (type, request, context) => {
      if (type !== SEGMENT || !isMedia(request.uris[0])) return;
      request.first = { uri: request.uris[0], headers: { ...request.headers } };
      const now = await change({ headers: request.headers, url: request.uris[0], method: request.method, body: request.body, segment: { getStartTime: () => context?.segment?.getStartTime() ?? null, isInit: () => !context?.segment } });
      if (now) Object.assign(request, { uris: [now.url], method: now.method, headers: now.headers, body: now.body });
    };
    this.player.getNetworkingEngine().registerRequestFilter(this.onRequest);
  }
  registerResponseInterceptor(change) {
    const net = this.player.getNetworkingEngine();
    this.onResponse = async (type, response, context) => {
      if (type !== SEGMENT || !isMedia(response.uri)) return;
      const makeRequest = async (url, headers) => {
        const again = NetworkingEngine.makeRequest([url], this.player.getConfiguration().streaming.retryParameters);
        Object.assign(again.headers, headers);
        const got = await net.request(type, again, context).promise;
        return { url: got.uri, method: got.originalRequest.method, headers: got.headers, data: got.data };
      };
      const now = await change({ url: response.originalRequest.uris[0], method: response.originalRequest.method, headers: response.headers, data: response.data, makeRequest });
      if (now) { response.data = now.data ?? response.data; Object.assign(response.headers, now.headers); }
      const { first } = response.originalRequest;
      if (response.data.byteLength || !first?.uri.startsWith("sabr:") || source !== this) return;
      response.data = (await makeRequest(first.uri, first.headers)).data; // only "wait" came back; the adapter holds this one until then
    };
    net.registerResponseFilter(this.onResponse);
  }
  dispose() {
    const net = this.player?.getNetworkingEngine();
    if (net) { net.unregisterRequestFilter(this.onRequest); net.unregisterResponseFilter(this.onResponse); }
    if (source === this) source = null;
  }
}

const toDataUrl = (xml) => `data:application/dash+xml;base64,${btoa(Array.from(new TextEncoder().encode(xml), (b) => String.fromCharCode(b)).join(""))}`;

/**
 * @param box the element that holds the video and its controls
 * @param reload asks YouTube for a fresh address: (videoId, context) => { url, config }
 * @param onBroken called when a video that was playing can't go on
 */
export async function createPlayer(box, video, { reload, onBroken }) {
  const player = new shaka.Player();
  await player.attach(video);
  const overlay = new shaka.ui.Overlay(player, box, video);
  overlay.configure({
    enableKeyboardPlaybackControls: false, customContextMenu: false,
    controlPanelElements: ["play_pause", "mute", "volume", "time_and_duration", "spacer", "captions", "overflow_menu", "picture_in_picture", "fullscreen"],
    overflowMenuButtons: ["quality", "language", "playback_rate", "loop"], playbackRates: [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3],
    seekBarColors: { base: "rgba(243,239,248,.25)", buffered: "rgba(205,174,255,.45)", played: "#9D5CFF" }, volumeBarColors: { base: "rgba(243,239,248,.3)", level: "#CDAEFF" },
  });
  let sabr = null;
  let turn = 0;
  let playing = false;
  const drop = () => { try { sabr?.dispose(); } catch { /* already gone */ } sabr = null; };
  player.addEventListener("error", (event) => { if (playing && event.detail?.severity === Severity.CRITICAL) onBroken(event.detail); });

  /** Loads one way of playing and waits until there is a picture (or sound) to show. */
  async function open(way, at, { quality }) {
    drop();
    await player.unload();
    player.resetConfiguration();
    player.configure({
      abr: { enabled: true, restrictions: { maxHeight: quality } },
      streaming: { bufferingGoal: 60, rebufferingGoal: 2, bufferBehind: 60, retryParameters: { maxAttempts: 4, timeout: 30000 } },
      manifest: { retryParameters: { maxAttempts: 2 } }, preferredVideo: ["avc1", "vp09", "av01"].map((codec) => ({ codec, hdrLevel: "", label: "", language: "", layout: "", role: "" })),
    });
    let stop;
    const failed = new Promise((_, no) => {
      const timer = setTimeout(() => no(new Error("The video did not start in 45 seconds.")), 45000);
      const wrong = (event) => no(event.detail);
      player.addEventListener("error", wrong);
      stop = () => { clearTimeout(timer); player.removeEventListener("error", wrong); };
    });
    const ready = async () => {
      if (way.kind === "sabr") {
        sabr = new SabrStreamingAdapter({ playerAdapter: new ShakaSource(), clientInfo: way.client });
        const mine = sabr;
        sabr.onReloadPlayerResponse(async (context) => {
          const next = await reload(way.id, context, !!way.proof);
          if (mine.isDisposed) return;
          mine.setStreamingURL(next.url);
          if (next.config) mine.setUstreamerConfig(next.config);
        });
        if (way.proof) sabr.onMintPoToken(async () => way.proof);
        sabr.attach(player);
        sabr.setStreamingURL(way.url);
        sabr.setUstreamerConfig(way.config);
        sabr.setServerAbrFormats(way.formats);
        await player.load(toDataUrl(way.manifest), at || null, "application/dash+xml");
      } else await player.load(way.url, way.live ? null : at || null, way.type);
      if (video.readyState < 2) await new Promise((ok) => video.addEventListener("loadeddata", ok, { once: true }));
    };
    try { await Promise.race([ready(), failed]); } finally { stop(); }
  }

  return {
    video,
    /** Tries every way in order. Gives back the ways that failed, and throws when all did. */
    async load(ways, at, options) {
      const mine = ++turn;
      playing = false;
      const failures = [];
      for (const way of ways) {
        try {
          await open(way, at, options);
          if (mine !== turn) return null;
          playing = true;
          return failures;
        } catch (error) {
          if (mine !== turn) return null;
          failures.push(`${way.kind}: ${error?.code ? `Shaka ${error.code} ${(error.data || []).filter((d) => typeof d === "number" || d instanceof Error).map((d) => (d.code ? `Shaka ${d.code} ${d.data?.find((x) => x instanceof Error || typeof x === "number" || / /.test(x)) ?? ""}` : d)).join(" ")}`.trim() : error?.message || error}`);
        }
      }
      drop();
      await player.unload();
      throw Object.assign(new Error("None of the ways to play this video worked."), { failures });
    },
    captions(on) {
      const tracks = player.getTextTracks();
      player.selectTextTrack(on ? tracks.find((t) => t.language.startsWith("en")) || tracks[0] || null : null);
      return tracks.length;
    },
    captionsOn: () => player.getTextTracks().some((t) => t.active),
    size: () => ({ height: video.videoHeight, live: player.isLive() }),
    toEdge: () => player.goToLive(),
    fullscreen: () => overlay.getControls().toggleFullScreen(),
    async stop() { turn++; playing = false; drop(); await player.unload(); },
  };
}
