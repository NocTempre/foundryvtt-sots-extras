import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { differences, fromSheet, toSheet } from "../scripts/importer/sheet-hero.mjs";

const { layouts } = JSON.parse(fs.readFileSync("sheets/places.json", "utf8"));

/** A hero as typed by hand, with more of some things than any sheet has room for. */
const HERO = /** @type {import("../scripts/importer/sheet-hero.mjs").SheetHero} */ ({
  said: { name: "A Hero", profession: "Ship’s cook", ancestry: "Some folk", adjectives: "Loud, kind", trueName: true, wealth: 2, lifestyle: "Middling", ap: 3, hitThreshold: 4, armor: 1, moraleThreshold: 3, grit: 0, spheresHealth: false, spheresMorale: true, frailtyHealth: false, frailtyMorale: true },
  ranks: { charm: { rating: 2, pool: 1 }, athletics: { rating: 8, pool: 3 }, health: { rating: 10, pool: -2 }, morale: { rating: 8, pool: 8 } },
  others: [{ name: "Own craft", rating: 2 }],
  best: ["One", "Two", "Three", "Four"],
  allegiances: [1, 2, 3, 4, 5, 6].map((n) => ({ name: `Faction ${n}`, side: n % 2 ? "for" : "against", rating: n % 3 + 1 })),
  owed: [{ name: "Faction 9", side: "against", rating: 2 }],
  gear: ["A stick (old; Damage +1)", "A pot"],
  spheres: ["First", "Second"],
  languages: ["Some tongue"],
  changes: ["A tail"],
});

/** What a reader finds on the sheet a hero was written on. */
const off = (/** @type {import("../scripts/importer/sheet-hero.mjs").Written} */ { values, more, kept }) => ({ ...values, ...Object.fromEntries([...Object.entries(more).map(([k, v]) => [`more.${k}`, v]), ...Object.entries(kept).map(([k, v]) => [`kept.${k}`, v])]) });

void test("a hero written on any sheet and read back is the hero typed by hand", () => {
  for (const layout of layouts) {
    const { hero, now, left } = fromSheet(off(toSheet(HERO, layout)));
    assert.equal(now, false);
    assert.deepEqual(left, []);
    assert.deepEqual(differences(HERO, hero), [], layout.id);
    assert.deepEqual(differences(hero, HERO), [], layout.id);
  }
});

void test("points as they stand come back with the ratings behind them", () => {
  for (const layout of layouts) {
    const written = toSheet(HERO, layout, true);
    assert.equal(written.values.health, -2);
    const { hero, now } = fromSheet(off(written));
    assert.equal(now, true);
    assert.deepEqual(hero.ranks.health, { rating: 10, pool: -2 });
    assert.deepEqual(hero.ranks.athletics, { rating: 8, pool: 3 }, layout.id);
    assert.deepEqual(differences(HERO, hero, now), [], layout.id);
  }
});

void test("only what differs is listed, and a blank box takes nothing away", () => {
  const { hero } = fromSheet({ "name": "Other", "adjectives": null, "ability.charm": 3, "allegiance1": "Ally: faction 1", "allegiance1Rating": "3", "gear": "A pot; A rope" });
  const found = differences({ ...HERO, best: [], owed: [], others: [], spheres: [], languages: [], changes: [], allegiances: HERO.allegiances.slice(0, 1) }, hero);
  assert.deepEqual(found, [
    { key: "said.name", was: "A Hero", now: "Other" },
    { key: "ranks.charm", was: 2, now: 3 },
    { key: "gear", was: undefined, now: "A rope" },
    { key: "gear", was: "A stick (old; Damage +1)", now: undefined },
    { key: "allegiances", was: { name: "Faction 1", side: "for", rating: 2 }, now: { name: "faction 1", side: "for", rating: 3 } },
  ]);
});

void test("a number past the sheet's circles is named beside them, and read back whole", () => {
  const [low, high] = [{ rating: 17, pool: -14 }, { rating: 17, pool: 17 }];
  const ranks = { charm: { rating: 5, pool: 5 }, taunt: { rating: 6, pool: 4 }, warfare: { rating: 16, pool: 16 }, health: low, morale: high };
  const allegiances = [{ name: "Faction 1", side: /** @type {const} */ ("against"), rating: 7 }, { name: "Faction 2", side: /** @type {const} */ ("for"), rating: 5 }];
  const big = { ...HERO, ranks, allegiances };
  for (const layout of layouts) {
    for (const now of [false, true]) {
      const written = toSheet(big, layout, now);
      assert.equal(written.more.over, `Taunt 6\nWarfare 16\nHealth ${now ? -14 : 17}\nMorale 17\nEnemy: Faction 1 7`, layout.id);
      // what the circles take is all they can say
      const drawn = { ...written.values, "ability.taunt": 5, "ability.warfare": 15, "health": null, "morale": null, "allegiance1Rating": "5" };
      const read = fromSheet(off({ ...written, values: drawn }));
      assert.deepEqual(differences(big, read.hero, read.now), [], `${layout.id} ${now}`);
      // fewer circles by hand are what the sheet says now
      assert.equal(fromSheet(off({ ...written, values: { ...drawn, "ability.taunt": 2 } })).hero.ranks.taunt.rating, 2);
    }
  }
});
