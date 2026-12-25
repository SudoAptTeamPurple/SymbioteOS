// The chat with Claude, against a stand-in: what is sent, what is kept, and what goes wrong.
import assert from "node:assert/strict";
import * as fs from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { createClaude } from "../desktop/claude.js";
import { fake, GOOD } from "./fake-claude.js";
import { home } from "./helpers.js";

const flip = (s) => Buffer.from(s).map((b) => b ^ 0x5a);
const ring = (on = true) => ({ ready: () => on, close: (s) => flip(s), open: (b) => { if (!on) throw new Error("no"); return flip(b).toString(); } });
async function start(t, on) {
  const f = await fake(t), h = home(t).home, pieces = [];
  const make = () => createClaude({ keyFile: join(h, "c", "claude.key"), chatFile: join(h, "c", "chat.json"), seal: ring(on), send: (m) => pieces.push(m.text), base: f.base });
  return { ...f, h, pieces, make, c: make(), all: () => fs.readdirSync(join(h, "c")).map((n) => fs.readFileSync(join(h, "c", n), "latin1")).join("\n") };
}

test("the key: checked, locked away, private, and gone when taken out", async (t) => {
  const s = await start(t);
  assert.equal(s.c.look().key, "");
  await assert.rejects(s.c.say("Hi", ""), /Put in your key/);
  await assert.rejects(s.c.use("  "), /Paste your key/);
  await assert.rejects(s.c.use("two words and more letters"), /doesn't look like a key/);
  await assert.rejects(s.c.use("sk-ant-wrong-0123456789abcdef"), (e) => /doesn't accept this key/.test(e.message) && !e.message.includes("wrong"));
  assert.ok(!fs.existsSync(join(s.h, "c", "claude.key")));
  assert.equal((await s.c.use(` ${GOOD}\n`)).key, "kept");
  assert.equal(fs.statSync(join(s.h, "c", "claude.key")).mode & 0o777, 0o600);
  await s.c.say("Hello there", "");
  assert.ok(!s.all().includes(GOOD)); assert.ok(!JSON.stringify(s.c.look()).includes(GOOD));
  assert.equal(s.make().look().key, "kept");
  assert.equal(s.c.forget().key, "");
  assert.equal(s.make().look().key, "");
});
test("without a keyring the key is never written down", async (t) => {
  const s = await start(t, false);
  assert.equal((await s.c.use(GOOD)).key, "now");
  await s.c.say("Hello there", "");
  assert.ok(!s.all().includes(GOOD)); assert.ok(!fs.existsSync(join(s.h, "c", "claude.key")));
  assert.equal(s.make().look().key, "");
});
test("the table goes along only when it changed, and earlier messages never change", async (t) => {
  const s = await start(t);
  await s.c.use(GOOD);
  const r = await s.c.say("First one", "cards A");
  assert.equal(s.pieces.join(""), r.chat[1].text);
  assert.deepEqual(r.chat.map((m) => m.who), ["you", "claude"]); assert.equal(r.chat[0].text, "First one");
  await s.c.say("Second one", "cards A");
  const c = s.make(); // as after a restart
  assert.deepEqual(c.look().chat, s.c.look().chat);
  await c.say("Third one", "cards B");
  const m = s.asked.map((a) => a.q);
  assert.deepEqual(m.map((q) => q.messages.at(-1).content.map((b) => b.text)), [["<table>\ncards A\n</table>", "First one"], ["Second one"], ["<table>\ncards B\n</table>", "Third one"]]);
  for (let i = 1; i < m.length; i++) { assert.deepEqual(m[i].messages.slice(0, m[i - 1].messages.length), m[i - 1].messages); assert.equal(m[i].system, m[0].system); }
  assert.deepEqual(m[2].messages[1].content[0], { type: "thinking", thinking: "", signature: "sig-1" });
  assert.equal(m[0].model, "claude-opus-5-6"); assert.equal(m[0].fallbacks, "default"); assert.ok(!("tools" in m[0]));
  assert.match(s.asked[0].headers["anthropic-beta"], /server-side-fallback-2026-07-01/);
  assert.equal(c.fresh().chat.length, 0); assert.equal(s.make().look().chat.length, 0);
});
test("what goes wrong is said plainly, and the chat stays as it was", async (t) => {
  const s = await start(t);
  await s.c.use(GOOD);
  await s.c.say("Hello there", "");
  const before = JSON.stringify(s.c.look());
  for (const [w, say] of [["broke", /no credit left/], ["limit", /reached its limit/], ["busy", /very busy/], ["odd", /couldn't take that message: messages: too odd/], ["refuse", /didn't answer that one/], ["cut", /broke off|can't be reached/]]) {
    await assert.rejects(s.c.say(`this is ${w}`, ""), (e) => say.test(e.message) || assert.fail(`${w}: ${e.message}`));
    assert.equal(JSON.stringify(s.c.look()), before);
  }
  await assert.rejects(s.c.say("x".repeat(100_001), ""), /too long/);
  assert.match((await s.c.say("this is long", "")).note, /too long/);
  const off = createClaude({ keyFile: join(s.h, "c", "claude.key"), chatFile: join(s.h, "c", "none.json"), seal: ring(), send() {}, base: "http://127.0.0.1:9" });
  await assert.rejects(off.say("Hello", ""), /can't be reached/);
});
test("stopping keeps what was said so far, and nothing when nothing was said", async (t) => {
  const s = await start(t);
  await s.c.use(GOOD);
  let p = s.c.say("this is slow", "cards");
  await assert.rejects(s.c.say("again", ""), /still answering/);
  while (s.pieces.length < 5) await new Promise((r) => setTimeout(r, 10));
  s.c.stop();
  let r = await p;
  assert.match(r.note, /You stopped/); assert.equal(r.chat.length, 2); assert.match(r.chat[1].text, /^word word/); assert.equal(r.busy, false);
  p = s.c.say("this is quiet", "other cards");
  await new Promise((x) => setTimeout(x, 200)); s.c.stop(); r = await p;
  assert.ok(r.stopped && r.lost); assert.equal(r.chat.length, 2);
  await s.c.say("go on", "other cards"); // still counts as new, since it never arrived
  assert.equal(s.asked.at(-1).q.messages.at(-1).content.length, 2);
  p = s.c.say("this is slow", ""); await new Promise((x) => setTimeout(x, 150)); assert.equal(s.c.fresh().chat.length, 0); await p;
  assert.equal(s.c.look().chat.length, 0); assert.equal(s.make().look().chat.length, 0);
});
