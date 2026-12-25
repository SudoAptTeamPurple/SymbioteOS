// The deck, the dealing and the note format.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as D from "../web/deck.js";
import { file, note, page, plain, read, safe } from "../web/reading.js";
const deck = JSON.parse(readFileSync(new URL("../web/deck.json", import.meta.url), "utf8"));

test("deals every spread without a card twice, from the right cards", () => {
  assert.equal(deck.cards.length, 102); assert.equal(deck.spreads.length, 8);
  let turned = 0, all = 0;
  for (const s of deck.spreads) for (let i = 0; i < 300; i++) {
    const who = "Ann, Bo,, Cy", l = D.deal(deck.cards, s, who, true), p = D.positions(s, who);
    assert.equal(l.length, p.length); assert.equal(new Set(l.map((d) => d.card.id)).size, l.length);
    l.forEach((d, k) => { assert.ok(D.pool(deck.cards, p[k].deck).includes(d.card)); turned += d.reversed; all++; });
    assert.ok(D.deal(deck.cards, s, who, false).every((d) => !d.reversed));
  }
  assert.ok(Math.abs(turned / all - 0.3) < 0.03, `${turned / all}`);
  assert.equal(D.names(Array.from({ length: 40 }, (_, i) => `n${i}`).join()).length, 12);
});
test("a note reads back as it was, with awkward names", () => {
  for (const project of ["Mira's Harbor", "A \"quoted\" \\ name", "#1: [draft]", "Ünïcode 🌙", "' '", "two\nlines"]) for (const s of deck.spreads) {
    const l = D.deal(deck.cards, s, "O'Hara, \"Jo\"", true); l[0].note = "one\n\ntwo **bold**";
    const r = read("x.md", note(s, project, "2026-12-24", l));
    assert.equal(r.project, project.replace("\n", " ")); assert.equal(r.spread, s.name); assert.equal(r.date, "2026-12-24");
    assert.deepEqual(r.cards, l.map((d) => d.card.name + (d.reversed ? " (reversed)" : "")));
    assert.equal(page(r).filter(([k]) => k === "h3").length, l.length);
    assert.ok(page(r).some(([, t]) => t === "**Notes:** one two **bold**")); assert.ok(plain(s, l).includes(l[0].card.prompt));
  }
  for (const t of ["", "---", "---\ntype: storydeck-reading", "# hi", "---\ntype: other\n---\n"]) assert.equal(read("x.md", t), null);
});
test("file names work everywhere", () => {
  assert.equal(safe("Mira's Harbor"), "Mira's Harbor"); assert.equal(safe("../../etc"), "etc"); assert.equal(safe("a/b:c*?"), "a b c"); assert.equal(safe(" . "), "Untitled");
  assert.ok(safe("🌙".repeat(60)).length <= 80); assert.ok(!/[\ud800-\udbff]$/.test(safe("x" + "🌙".repeat(60))));
  assert.equal(file("2026-12-24", "Setup, Twist, Fallout", 2), "2026-12-24 Setup, Twist, Fallout 2.md");
});
test("search finds by every word and kind", () => {
  assert.equal(D.search(deck.cards, "", "").length, 102); assert.equal(D.FAMILIES.reduce((n, f) => n + D.search(deck.cards, f, "").length, 0), 102);
  assert.ok(D.search(deck.cards, "", "queen dread").every((c) => c.suit === "Quills")); assert.equal(D.search(deck.cards, "", "zzz").length, 0);
});
