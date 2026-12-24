// Asks the real YouTube, so it needs the internet and can fail when YouTube changes. Run it by hand: npm run test:live
import assert from "node:assert/strict";
import { test } from "node:test";
import { createYouTube } from "../src/youtube.js";

const tube = createYouTube({ fetch, run: async (script) => new Function(script)() });
const CHANNEL = "UCSMOQeBJ2RAnuFungnQOxLg"; // Blender
const FILM = "aqz-KE-bpKQ"; // Big Buck Bunny
const whole = (i) => i.kind === "video" && i.id.length === 11 && i.title && i.author;

test("search finds videos and channels, and goes on", async () => {
  const first = await tube.search("big buck bunny", { kind: "video" });
  assert.ok(first.items.length > 5 && first.items.every(whole), JSON.stringify(first.items.find((i) => !whole(i))));
  assert.ok(first.items.some((i) => /views/.test(i.views) && i.length));
  assert.ok((await tube.more(first.more)).items.length > 5);
  const channels = await tube.search("blender", { kind: "channel" });
  assert.ok(channels.items.length && channels.items.every((i) => i.kind === "channel" && i.title));
  assert.ok((await tube.search("linux course", { kind: "playlist" })).items.some((i) => i.kind === "playlist" && i.title && i.length));
});

test("a channel, its handle, its feed and its playlists", async () => {
  assert.equal(await tube.find("@BlenderOfficial"), CHANNEL);
  const videos = await tube.channel(CHANNEL);
  assert.equal(videos.title, "Blender");
  assert.ok(videos.items.length > 5 && videos.items.every(whole));
  assert.ok((await tube.more(videos.more)).items.length > 5);
  const lists = await tube.channel(CHANNEL, "playlists");
  const list = lists.items.find((i) => i.kind === "playlist");
  const opened = await tube.playlist(list.id);
  assert.ok(opened.title && opened.items.length && opened.items.every(whole), JSON.stringify(opened).slice(0, 600));
  const feed = await tube.newest(CHANNEL);
  assert.ok(feed.length > 5 && feed.every((i) => whole(i) && i.at));
});

test("a video page with its related videos and comments", async (t) => {
  const v = await tube.video(FILM);
  assert.match(v.title, /Big Buck Bunny/);
  assert.equal(v.authorId, CHANNEL);
  assert.ok(v.about.some((p) => p.url) && v.related.length > 5);
  const talk = await tube.comments(FILM);
  assert.ok(talk.items.length > 5 && talk.items.every((c) => c.author && c.id));
  const busy = talk.items.find((c) => c.more);
  const answers = await tube.more(busy.more);
  assert.ok(answers.items.length && answers.items.every((c) => c.author && c.pieces.length), JSON.stringify(answers).slice(0, 600));
  // Data centers are refused as bots, so the video itself can only be checked from a home connection.
  if (v.problem) t.diagnostic(`no stream here: ${v.problem.words}`);
  else assert.ok(v.ways.length, "no way to play");
});
