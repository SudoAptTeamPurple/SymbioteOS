// StoryDeck: draws one card, face and back. The drawings and colors are StoryDeck's own, the same as on the phone.
// Copyright (C) 2026 the SymbioteOS authors. SPDX-License-Identifier: GPL-3.0-or-later
import { corner, court, family, under } from "./deck.js";

const BAYOU = "#1C1F1A", BONE = "#EDE6D8", GOLD = "#C9A45C", MOSS = "#4A5243";
const COLOR = { Majors: GOLD, Places: GOLD, Hearts: "#5A1E1B", Flames: "#A86A5E", Quills: BAYOU, Roots: MOSS };
const SHAPE = {
  Hearts: "M0 6C-9-2-14 -9-9-14C-5-18 0-14 0-10C0-14 5-18 9-14C14-9 9-2 0 6Z",
  Flames: "M0-16C4-9 10-5 8 2C6 8 2 10 0 10C-4 10-9 7-8 0C-7-5-3-6-3-11C-1-8 0-7 1-5C2-9 1-12 0-16Z",
  Quills: "M7-16C-2-12-7-3-6 8L-8 14L-6 14L-4 9C6 6 10-4 7-16Z",
  Roots: "M0-16C8-16 12-10 11-4C10 1 5 3 1 2L1 6C3 8 6 9 8 12L6 13C4 11 2 10 1 9L1 14L-1 14L-1 9C-2 10-4 11-6 13L-8 12C-6 9-3 8-1 6L-1 2C-5 3-10 1-11-4C-12-10-8-16 0-16Z",
  Knight: "M38 22L50 12L62 22Z", Queen: "M36 24L40 12L46 20L50 10L54 20L60 12L64 24Z", King: "M34 24L36 10L43 18L50 6L57 18L64 10L66 24Z",
};
const RANKS = ["Ace", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const mark = (c, x, y, size, color) => `<g transform="translate(${x} ${y}) scale(${size})"><path d="${SHAPE[c.suit]}" fill="${color}"/>${c.suit === "Quills" ? `<path d="M-5 11L4-10" stroke="${BONE}" stroke-width="1.2" fill="none"/>` : ""}</g>`;

/** The drawing in the middle, 100 by 120. Only the drawing stands upside down on a reversed card, never the words. */
function art(c, reversed) {
  const k = COLOR[family(c)];
  let s = "", words = "";
  if (c.deck === "majors") {
    for (let i = 0; i < 16; i++) { const a = (i * Math.PI) / 8, x = Math.cos(a), y = Math.sin(a), far = i % 2 ? 36 : 44; s += `M${(50 + x * 24).toFixed(2)} ${(60 + y * 24).toFixed(2)}L${(50 + x * far).toFixed(2)} ${(60 + y * far).toFixed(2)}`; }
    s = `<path d="${s}" stroke="${k}" stroke-width="2.2" stroke-linecap="round"/><circle cx="50" cy="60" r="19" fill="${k}"/><circle cx="50" cy="60" r="19" fill="none" stroke="${BONE}" stroke-width="1.5" stroke-dasharray="2 3"/>`;
    words = `<text x="50" y="66" font-size="${c.number.length > 3 ? 12 : 16}">${c.number}</text>`;
  } else if (c.deck === "places") {
    s = `<path d="M22 104V54A28 28 0 0 1 78 54V104Z" fill="${k}"/><path d="M32 104V58A18 18 0 0 1 68 58V104Z" fill="${BAYOU}"/><path d="M32 104V58A18 18 0 0 1 50 40V104Z" fill="${MOSS}"/><rect x="14" y="104" width="72" height="5" rx="2" fill="${k}"/><circle cx="50" cy="30" r="3" fill="${k}"/>`;
  } else if (court(c)) {
    if (SHAPE[c.rank]) s = `<path d="${SHAPE[c.rank]}" fill="${k}"/><rect x="34" y="26" width="32" height="3" rx="1.5" fill="${k}"/>`;
    s += mark(c, 50, 66, 2.4, k);
    words = `<text x="50" y="117" font-size="11">${c.character_type}</text>`;
  } else {
    const n = RANKS.indexOf(c.rank) + 1;
    if (n === 1) s = `<circle cx="50" cy="60" r="34" fill="none" stroke="${k}" stroke-width="1.5" stroke-dasharray="3 4"/>${mark(c, 50, 62, 2.6, k)}`;
    else {
      const cols = n <= 3 ? 1 : 2, rows = Math.ceil(n / cols), size = n > 8 ? 0.85 : n > 5 ? 1 : 1.25;
      for (let i = 0; i < n; i++) { const row = Math.floor(i / cols), alone = cols === 1 || (row === rows - 1 && n % cols); s += mark(c, alone ? 50 : i % cols ? 66 : 34, 18 + (rows === 1 ? 42 : row * (84 / (rows - 1))), size, k); }
    }
  }
  return `<svg viewBox="0 0 100 120" aria-hidden="true"><g${reversed ? ` transform="rotate(180 50 ${court(c) ? 52 : 60})"` : ""}>${s}</g><g class="w">${words}</g></svg>`;
}

const back = (() => {
  let d = "";
  for (let i = -1; i < 7; i++) for (let j = -1; j < 13; j++) d += `M${i * 20 + (j % 2 ? 10 : 0)} ${j * 14}l6 7l-6 7l-6-7Z`;
  return `<svg viewBox="0 0 100 160" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path fill="${BAYOU}" d="M-20-20H120V180H-20Z"/><path fill="${MOSS}" d="${d}"/><g transform="translate(0 20)"><circle cx="50" cy="60" r="22" fill="#5A1E1B" stroke="${GOLD}" stroke-width="1.2"/><path fill="${GOLD}" d="M50 44L54 56L66 60L54 64L50 76L46 64L34 60L46 56Z"/></g></svg>`;
})();

export function face(c, reversed) {
  const e = document.createElement("span");
  e.className = "face";
  e.innerHTML = `<i class="corner"></i>${art(c, reversed)}<b></b><i class="under"></i>${reversed ? "<em>Reversed</em>" : ""}`;
  e.querySelector(".corner").textContent = corner(c);
  e.querySelector("b").textContent = c.name;
  e.querySelector(".under").textContent = under(c);
  return e;
}
/** Both sides, to turn over. `up` is set as data-up on the button around it. */
export function sides(c, reversed) {
  const e = document.createElement("span"), b = document.createElement("span");
  e.className = "sides";
  b.className = "back";
  b.innerHTML = back;
  e.append(b, face(c, reversed));
  return e;
}
