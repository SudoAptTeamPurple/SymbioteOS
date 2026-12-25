// StoryDeck: the cards and spreads of deck.json, dealing and searching.
// Copyright (C) 2026 the SymbioteOS authors. SPDX-License-Identifier: GPL-3.0-or-later
export const FAMILIES = ["Majors", "Hearts", "Flames", "Quills", "Roots", "Places"];
export const MOST_CHARACTERS = 12;

export const court = (c) => !!c.character_type;
export const family = (c) => (c.deck === "majors" ? "Majors" : c.deck === "places" ? "Places" : c.suit);
export const corner = (c) => (c.deck === "majors" ? c.number : c.deck === "places" ? "Place" : c.suit);
export const under = (c) => (c.tarot_name ? `\u201c${c.tarot_name}\u201d` : "Bonus place card");
export const meaning = (c, reversed) => (reversed ? c.reversed : c.upright);
export const perCharacter = (s) => !Array.isArray(s.positions);

/** The cards a position may get. Only positions that ask for a place get one. */
export function pool(cards, deck) {
  if (["majors", "suits", "places"].includes(deck)) return cards.filter((c) => c.deck === deck);
  return cards.filter((c) => (deck === "courts" ? c.deck === "suits" && court(c) : c.deck !== "places"));
}

export const names = (s) => s.split(/[,\n]/).map((n) => n.trim()).filter(Boolean).slice(0, MOST_CHARACTERS);
export function positions(spread, characters) {
  if (!perCharacter(spread)) return spread.positions;
  const l = names(characters).map((n) => ({ label: `${n} is hiding`, deck: "suits" }));
  return l.length ? [...l, { label: "Where the scene happens", deck: "places" }] : l;
}

/** A fair number from 0 up to n. */
export function chance(n) {
  const a = new Uint32Array(1), top = 2 ** 32 - (2 ** 32 % n);
  do crypto.getRandomValues(a); while (a[0] >= top);
  return a[0] % n;
}
/** Deals one card to each position, never the same card twice. About three in ten lie upside down when `turns` is on. */
export function deal(cards, spread, characters, turns, rnd = chance) {
  const used = new Set();
  return positions(spread, characters).map((p) => {
    const l = pool(cards, p.deck).filter((c) => !used.has(c.id)), card = l[rnd(l.length)];
    used.add(card.id);
    return { label: p.label, card, reversed: turns && rnd(100) < 30, up: false, note: "" };
  });
}

export function search(cards, fam, words) {
  const w = words.trim().toLowerCase().split(/\s+/);
  return cards.filter((c) => {
    if (fam && family(c) !== fam) return false;
    const all = [c.name, c.tarot_name, c.emotion, c.character_type, c.hides, c.upright, c.reversed, c.prompt].filter(Boolean).join(" ").toLowerCase();
    return w.every((x) => all.includes(x));
  });
}
