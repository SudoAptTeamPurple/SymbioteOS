// The chat with Claude. It runs outside the window, which stays offline: the window hands over what the person typed
// and the cards on the table, and gets the answer back. No note or file is ever read for the chat.
// Copyright (C) 2026 the SymbioteOS authors. SPDX-License-Identifier: GPL-3.0-or-later
import Anthropic from "@anthropic-ai/sdk";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export const MODEL = "claude-opus-5-6";
export const KEYS = "https://platform.claude.com/settings/keys";
const MOST = 100_000; // letters in one message
// It stays the same for a whole chat, because Claude's earlier thoughts only count with the words they were made for.
const SYSTEM = `You are Claude, talking with a fiction writer inside StoryDeck, an app that deals story cards as writing prompts. The writer's messages may start with the cards on their table: each has a position, a meaning, a prompt, and sometimes the writer's own notes. Cards that still lie face down are not known to you or to the writer. When the table changes, you get it again, and the newest one counts.

Help with the story the writer is making: read the cards as story material, offer turns, characters, scenes and questions, and write drafts when asked. The story is theirs, so build on their notes and names, and do not contradict them. The cards are prompts for fiction, not fortune telling.

You only see this chat and the table. You cannot open their notes, their manuscript or the web, so ask when you need something from them.

Keep answers short unless the writer asks for a draft or for more. Write plain paragraphs. A short list with hyphens is fine. Use no headings, tables or code blocks.`;

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const t = `${file}.${randomBytes(4).toString("hex")}.tmp`;
  try { writeFileSync(t, text, { mode: 0o600 }); renameSync(t, file); } catch (error) { rmSync(t, { force: true }); throw error; }
}
const words = (content) => content.filter((b) => b.type === "text").map((b) => b.text).join("").trim();

/** What went wrong, in the person's words. The key itself is never part of it. */
export function why(error) {
  if (error instanceof Anthropic.APIConnectionTimeoutError) return "Claude took too long to answer. Try again.";
  if (error instanceof Anthropic.APIConnectionError) return "Claude can't be reached. Check that this computer is online, then try again.";
  if (!(error instanceof Anthropic.APIError)) return "The answer broke off. Try again.";
  const s = error.status, kind = error.type;
  if (s === 401) return "Claude doesn't accept this key. It may be mistyped or switched off. Put in another one under Key.";
  if (s === 402 || kind === "billing_error") return "There is no credit left for this key. You can add some in the Claude Console.";
  if (s === 403) return "This key may not use this Claude model. Check it in the Claude Console.";
  if (s === 429) return "This key has reached its limit for now. Wait a minute, then try again.";
  if (s === 529 || s >= 500 || kind === "overloaded_error" || kind === "api_error") return "Claude is very busy right now. Try again in a minute.";
  const said = error.error?.error?.message;
  return `Claude couldn't take that message${typeof said === "string" ? `: ${said.slice(0, 300)}` : "."}`;
}

/**
 * `seal` keeps the key safe: ready() says whether this account has a keyring, close() and open() lock and unlock text with it.
 * `base` is only for the tests.
 */
export function createClaude({ keyFile, chatFile, seal, send, base = "https://api.anthropic.com" }) {
  let key = "", kept = false, running = null;
  let chat = { messages: [], table: "", path: "", text: "" }; // messages is only ever added to
  const stop = (m) => { throw new Error(m); };
  const client = (apiKey) => new Anthropic({ apiKey, authToken: null, baseURL: base, maxRetries: 2, logLevel: "off" });
  const remember = () => put(chatFile, JSON.stringify(chat));

  try { key = seal.open(readFileSync(keyFile)); kept = true; } catch { key = ""; }
  try {
    const c = JSON.parse(readFileSync(chatFile, "utf8"));
    if (Array.isArray(c.messages) && c.messages.every((m, i) => m.role === (i % 2 ? "assistant" : "user") && Array.isArray(m.content)) && c.messages.length % 2 === 0) chat = { messages: c.messages, table: String(c.table), path: String(c.path || ""), text: String(c.text || "") };
  } catch { /* a new chat */ }

  const look = () => ({
    key: key ? (kept ? "kept" : "now") : "", keyring: seal.ready(), busy: !!running,
    chat: chat.messages.map((m) => ({ who: m.role === "user" ? "you" : "claude", text: m.role === "user" ? m.content.at(-1).text : words(m.content) })),
  });

  return {
    look,
    /** Tries the key first; that costs nothing. It is locked with the account's keyring, or only used until the app closes. */
    async use(typed) {
      const k = String(typed ?? "").trim();
      if (!k) stop("Paste your key first.");
      if (!/^[\x21-\x7e]{20,400}$/.test(k)) stop("That doesn't look like a key. Copy it again from the Claude Console.");
      try { await client(k).models.retrieve(MODEL); } catch (error) { stop(error instanceof Anthropic.APIError && error.status === 404 ? "This key may not use this Claude model. Check it in the Claude Console." : why(error).replace(" Put in another one under Key.", "")); }
      key = k; kept = false;
      rmSync(keyFile, { force: true });
      if (seal.ready()) { put(keyFile, seal.close(k)); kept = true; }
      return look();
    },
    forget() { running?.abort(); key = ""; kept = false; rmSync(keyFile, { force: true }); return look(); },

    /** Sends one message, with the table when it changed since the last one. The answer comes in pieces through `send`. */
    async say(text, table) {
      if (running) stop("Claude is still answering.");
      if (!key) stop("Put in your key first.");
      const mine = String(text ?? "").trim(), cards = String(table ?? "").trim();
      if (!mine) stop("Type something first.");
      if (mine.length + cards.length > MOST) stop("That is too long for one message.");
      const news = cards && cards !== chat.table, now = chat;
      const asked = { role: "user", content: [...(news ? [{ type: "text", text: `<table>\n${cards}\n</table>` }] : []), { type: "text", text: mine }] };
      const abort = running = new AbortController();
      let got = "", note = "", content;
      try {
        const stream = client(key).beta.messages.stream({
          model: MODEL, max_tokens: 16000, system: SYSTEM, messages: [...now.messages, asked], output_config: { effort: "low" }, cache_control: { type: "ephemeral" },
          betas: ["server-side-fallback-2026-07-01"], fallbacks: "default", // another Claude model answers when this one's safety check stops a harmless question
        }, { signal: abort.signal });
        stream.on("text", (t) => { got += t; send({ kind: "claude", text: t }); });
        const m = await stream.finalMessage();
        if (m.stop_reason === "refusal") stop("Claude didn't answer that one. Try asking it another way.");
        content = m.content;
        if (!words(content)) stop("Claude sent back an empty answer. Try again.");
        if (m.stop_reason === "max_tokens") note = "The answer stopped here because it got too long. Ask Claude to go on.";
        if (m.stop_reason === "model_context_window_exceeded") note = "This chat is full. Start a new one.";
      } catch (error) {
        if (!abort.signal.aborted) throw error instanceof Anthropic.AnthropicError ? new Error(why(error)) : error;
        if (now !== chat || !got.trim()) return { ...look(), busy: false, stopped: true, lost: true };
        content = [{ type: "text", text: got.trim() }]; note = "You stopped this answer.";
      } finally { if (running === abort) running = null; }
      if (now !== chat) return { ...look(), lost: true };
      chat = { ...chat, messages: [...chat.messages, asked, { role: "assistant", content }], table: news ? cards : chat.table };
      remember();
      return { ...look(), note };
    },
    stop() { running?.abort(); return true; },
    fresh() { running?.abort(); chat = { messages: [], table: "", path: "", text: "" }; rmSync(chatFile, { force: true }); return look(); },
    /** The note this chat was last kept in, so saving again updates it. */
    get note() { return { path: chat.path, was: chat.text }; },
    set note({ path, was }) { chat = { ...chat, path, text: was }; remember(); },
  };
}
