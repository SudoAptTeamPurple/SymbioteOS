// StoryDeck: a drawn spread, and the Markdown note it is kept as. The same note as on the phone, so Symbiote Mycelium,
// Obsidian and StoryDeck for Android all read it.
// Copyright (C) 2026 the SymbioteOS authors. SPDX-License-Identifier: GPL-3.0-or-later
import { family, meaning } from "./deck.js";

const quoted = (s) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n]+/g, " ")}"`;
const oneLine = (s) => s.trim().replace(/\s*[\r\n]+\s*/g, " ");

export function note(spread, project, date, drawn) {
  let b = `---\ntype: storydeck-reading\nproject: ${quoted(project)}\nspread: ${quoted(spread.name)}\ndate: ${date}\ncards:\n`;
  for (const d of drawn) b += `  - ${quoted(d.card.name + (d.reversed ? " (reversed)" : ""))}\n`;
  b += `tags:\n  - storydeck\n---\n# ${spread.name} \u00b7 ${oneLine(project)}\n\n*${date} \u00b7 Based on ${spread.based_on}*\n`;
  drawn.forEach((d, i) => {
    b += `\n## ${i + 1}. ${oneLine(d.label)}: ${d.card.name}\n*${d.card.tarot_name ? `\u201c${d.card.tarot_name}\u201d \u00b7 ` : ""}${family(d.card)} \u00b7 ${d.reversed ? "Reversed" : "Upright"}*\n\n${meaning(d.card, d.reversed)}\n`;
    if (d.card.hides) b += `\n**Hides:** ${d.card.hides}\n`;
    b += `\n> ${d.card.prompt}\n`;
    if (d.note.trim()) b += `\n**Notes:** ${oneLine(d.note)}\n`;
  });
  return b;
}

/** The reading as plain text, for copying. */
export function plain(spread, drawn) {
  let b = `StoryDeck: ${spread.name}\n`;
  drawn.forEach((d, i) => {
    b += `\n${i + 1}. ${d.label}\n${d.card.name}${d.card.tarot_name ? ` (\u201c${d.card.tarot_name}\u201d)` : ""}${d.reversed ? ", reversed" : ""}\n${meaning(d.card, d.reversed)}\nPrompt: ${d.card.prompt}\n`;
    if (d.note.trim()) b += `Notes: ${d.note.trim()}\n`;
  });
  return b;
}

/** What Claude gets to see of the table: the cards that were turned, their notes, and the project when one was typed. */
export function table(spread, project, drawn) {
  let b = `Spread: ${spread.name} (${spread.use})\n`;
  if (project.trim()) b += `Project: ${oneLine(project)}\n`;
  drawn.forEach((d, i) => {
    b += `\n${i + 1}. ${oneLine(d.label)}\n`;
    if (!d.up) { b += "Still face down.\n"; return; }
    b += `Card: ${d.card.name}${d.card.tarot_name ? ` (\u201c${d.card.tarot_name}\u201d)` : ""}, ${family(d.card)}, ${d.reversed ? "reversed" : "upright"}\nMeaning: ${meaning(d.card, d.reversed)}\n`;
    if (d.card.hides) b += `Hides: ${d.card.hides}\n`;
    b += `Prompt: ${d.card.prompt}\n`;
    if (d.note.trim()) b += `The writer's notes: ${d.note.trim()}\n`;
  });
  return b;
}

/** The chat as a note of its own. It is not a reading, so it stays out of the list of readings. */
export function chatNote(project, date, chat) {
  let b = `---\ntype: storydeck-chat\nproject: ${quoted(project)}\ndate: ${date}\ntags:\n  - storydeck\n---\n# Chat with Claude \u00b7 ${oneLine(project)}\n`;
  for (const m of chat) b += `\n**${m.who === "you" ? "You" : "Claude"}:**\n\n${m.text.trim()}\n`;
  return b;
}

/** A name that every phone, computer and note link can use. */
export function safe(s) {
  let n = s.replace(/[\\/:*?"<>|#^[\]\x00-\x1f\x7f]/g, " ").replace(/\s+/g, " ").replace(/^[\s.]+|[\s.]+$/g, "");
  if (n.length > 80) n = n.slice(0, /[\ud800-\udbff]/.test(n[79]) ? 79 : 80).trim();
  return n || "Untitled";
}
export const file = (date, spread, copy) => `${date} ${safe(spread)}${copy > 1 ? ` ${copy}` : ""}.md`;

function unquoted(v) {
  v = v.trim();
  if (v.length > 1 && v[0] === '"' && v.endsWith('"')) return v.slice(1, -1).replace(/\\([\s\S])/g, "$1");
  return v.length > 1 && v[0] === "'" && v.endsWith("'") ? v.slice(1, -1).replace(/''/g, "'") : v;
}

/** The properties of a note, or null when it has none. `whole` is false for the first part of a file. */
function head(text, whole = true) {
  const l = text.replace(/^\ufeff/, "").replace(/\r\n/g, "\n").split("\n");
  if (l[0].trim() !== "---") return null;
  const p = { cards: [] };
  let list = "", i = 1;
  for (; i < l.length && l[i].trim() !== "---"; i++) {
    const t = l[i].trim(), c = l[i].indexOf(":");
    if (t.startsWith("- ")) { if (list === "cards") p.cards.push(unquoted(t.slice(2))); continue; }
    if (c <= 0 || /^\s/.test(l[i])) continue;
    const k = l[i].slice(0, c).trim(), v = unquoted(l[i].slice(c + 1));
    list = v ? "" : k;
    if (["type", "project", "spread", "date"].includes(k)) p[k] = v;
  }
  return i >= l.length && whole ? null : { ...p, body: l.slice(i + 1) };
}
export const isReading = (text) => head(text, false)?.type === "storydeck-reading";
export const isChat = (text) => head(text, false)?.type === "storydeck-chat";

/** Reads a note back; null when it isn't a StoryDeck reading. */
export function read(path, text) {
  const h = head(text);
  if (h?.type !== "storydeck-reading") return null;
  return { path, text, project: h.project || "Untitled", spread: h.spread || "", date: h.date || "", cards: h.cards, body: h.body };
}

/** The note as parts to show, whatever was changed or added elsewhere: [kind, text]. Only **bold** is turned into bold. */
export const page = (reading) => parts(reading.body);
export function parts(lines) {
  const out = [];
  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;
    const h = /^(#{1,6}) (.*)/.exec(t);
    if (h) out.push([h[1].length === 1 ? "h2" : h[1].length === 2 ? "h3" : "h4", h[2].trim()]);
    else if (t.startsWith(">")) out.push(["quote", t.slice(1).trim()]);
    else if (t.length > 2 && /^\*(?![* ])/.test(t) && t.endsWith("*")) out.push(["dim", t.slice(1, -1)]);
    else if (/^[-*+] /.test(t)) out.push(["item", t.slice(2)]);
    else out.push(["text", t]);
  }
  return out;
}

/** One more line of the person's own, for the end of a note. */
export const added = (date, words) => `\n\n**Note (${date}):** ${oneLine(words)}\n`;
