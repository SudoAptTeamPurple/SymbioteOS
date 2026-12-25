import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createStore, readChannels, writeChannels } from "../src/store.js";
import { readAddress, readFeed, seconds, toPieces } from "../src/youtube.js";

const A = "UCaaaaaaaaaaaaaaaaaaaaaa";
const B = "UCbbbbbbbbbbbbbbbbbbbbbb";

test("addresses", () => {
  const film = { kind: "watch", id: "aqz-KE-bpKQ", at: 0 };
  for (const a of ["https://www.youtube.com/watch?v=aqz-KE-bpKQ", "youtu.be/aqz-KE-bpKQ", "https://m.youtube.com/shorts/aqz-KE-bpKQ?feature=x", "https://www.youtube.com/embed/aqz-KE-bpKQ"]) assert.deepEqual(readAddress(a), film);
  assert.equal(readAddress("https://youtu.be/aqz-KE-bpKQ?t=1m5s").at, 65);
  assert.deepEqual(readAddress(`https://www.youtube.com/channel/${A}/videos`), { kind: "channel", id: A });
  assert.deepEqual(readAddress("@quiet"), { kind: "handle", id: "@quiet" });
  for (const a of ["moss", "https://example.org/watch?v=aqz-KE-bpKQ", "https://youtube.com.example.org/watch?v=aqz-KE-bpKQ", "https://www.youtube.com/watch?v=<script>", "what is youtube.com/", ""]) assert.equal(readAddress(a), null, a);
  assert.deepEqual(["90", "1h2m3s", "1:02:03", "x"].map(seconds), [90, 3723, 3723, 0]);
});

test("links in a description lose YouTube's tracking hop and can't run anything", () => {
  const link = (url) => toPieces({ runs: [{ text: "x", endpoint: { payload: { url } } }] })[0].url;
  assert.equal(link("https://www.youtube.com/redirect?event=v&q=https%3A%2F%2Fexample.org%2Fa"), "https://example.org/a");
  assert.equal(link("javascript:alert(1)"), undefined);
  assert.equal(link("https://www.youtube.com/redirect?q=javascript:alert(1)"), undefined);
});

test("a channel feed", () => {
  const [a, b] = readFeed(`<feed><name>One &amp; Two</name><entry><yt:videoId>aqz-KE-bpKQ</yt:videoId><title>A &lt;b&gt; &#39;c&#39;</title><link href="https://www.youtube.com/shorts/aqz-KE-bpKQ"/><published>2026-12-01T00:00:00+00:00</published><media:statistics views="1234567"/></entry><entry><yt:videoId>bad id</yt:videoId></entry></feed>`, A);
  assert.equal(b, undefined);
  assert.deepEqual([a.title, a.author, a.views, a.short, a.at], ["A <b> 'c'", "One & Two", "1.2M views", true, Date.UTC(2026, 11, 1)]);
});

test("subscriptions from other apps, and back", () => {
  const both = [{ id: A, title: "One, \"two\"" }, { id: B, title: "B" }];
  assert.deepEqual(readChannels(`Channel Id,Channel Url,Channel Title\r\n${A},http://www.youtube.com/channel/${A},"One, ""two"""\r\n${B},http://www.youtube.com/channel/${B},B\r\n`), both);
  assert.deepEqual(readChannels(writeChannels(both)), both); // NewPipe
  assert.deepEqual(readChannels(`{"name":"All","subscriptions":[{"id":"${A}","name":"One, \\"two\\""}]}\n{"name":"Other","subscriptions":[{"id":"${B}","name":"B"}]}\n`), both); // FreeTube
  assert.deepEqual(readChannels(`<opml><outline text="B" xmlUrl="https://www.youtube.com/feeds/videos.xml?channel_id=${B}"/></opml>`), [both[1]]);
  assert.deepEqual(readChannels("hello"), []);
});

test("the private file", () => {
  const dir = mkdtempSync(join(tmpdir(), "tube-"));
  let s = createStore(dir);
  const v = { id: "aqz-KE-bpKQ", title: "Film", author: "A", authorId: A, ways: ["not kept"] };
  s.follow({ id: A, title: "A", picture: "https://evil.example/x.png" }, true);
  assert.equal(s.followAll([{ id: A, title: "A" }, { id: B, title: "B" }]), 1);
  s.watched(v, 100.4, 600);
  s.keep("later", v, true);
  const id = s.makeList("Garden");
  assert.throws(() => s.makeList("garden"), /already/);
  assert.throws(() => s.dropList("later"), /stays/);
  assert.throws(() => s.set("__proto__", {}), /Unknown/);
  assert.throws(() => s.watched({ id: "../x" }, 1, 2), /not a video/);
  assert.equal(statSync(join(dir, "stylet.json")).mode & 0o777, 0o600);
  s = createStore(dir);
  assert.equal(s.channels().find((c) => c.id === A).picture, "");
  assert.deepEqual([s.spot(v.id), s.history()[0].ways, s.state().lists.map((l) => l.name)], [100, undefined, ["Watch later", "Garden"]]);
  s.watched(v, 590, 600);
  assert.equal(s.spot(v.id), 0); // finished videos start over
  s.set("history", false);
  s.watched({ ...v, id: "bbbbbbbbbbb" }, 1, 2);
  assert.equal(s.history().length, 1);
  s.dropList(id);
  writeFileSync(join(dir, "stylet.json"), "{broken");
  assert.deepEqual(createStore(dir).channels(), []);
  assert.ok(readdirSync(dir).some((f) => f.includes("damaged")));
  rmSync(dir, { recursive: true });
});
