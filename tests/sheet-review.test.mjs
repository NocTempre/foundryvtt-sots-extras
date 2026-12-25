import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { toSheet } from "../scripts/importer/sheet-hero.mjs";
import { review } from "../scripts/importer/sheet-review.mjs";

/** @type {{layouts: import("../scripts/importer/sheet-places.mjs").Layout[]}} */
const { layouts } = JSON.parse(fs.readFileSync("sheets/places.json", "utf8"));
const [layout] = layouts;
const sheet = { layout, drawn: false, isLevel: () => true };

const HERO = /** @type {import("../scripts/importer/sheet-hero.mjs").SheetHero} */ ({
  said: { name: "A Hero", profession: "Cook", wealth: 2, lifestyle: "Middling", ap: 3, trueName: false, spheresHealth: false, spheresMorale: false, frailtyHealth: false, frailtyMorale: false },
  ranks: { charm: { rating: 2, pool: 1 }, health: { rating: 8, pool: 8 }, morale: { rating: 9, pool: 9 } },
  others: [],
  best: ["One", "Two", "Three", "Four"],
  allegiances: [1, 2, 3, 4, 5, 6].map((n) => ({ name: `Faction ${n}`, side: "for", rating: 1 })),
  owed: [],
  gear: ["A pot"],
  spheres: [],
  languages: ["Some tongue"],
  changes: [],
});
const { values } = toSheet(HERO, layout);
const keys = (/** @type {import("../scripts/importer/sheet-review.mjs").Review} */ { rows }) => rows.map((r) => r.key);

void test("the sheet alone takes nothing off the hero that it has no room for", () => {
  const got = review(HERO, { values, unsure: {} }, sheet);
  assert.deepEqual(keys(got), []);
  assert.deepEqual(got.absent, ["ap", "languages"]);
});

void test("a line written over another is one change, and a line only the hero has is not ticked", () => {
  const { rows } = review(HERO, { values: { ...values, best2: "Other", gear: null }, unsure: {} }, sheet);
  assert.deepEqual(rows.map(({ key, was, now, on }) => ({ key, was, now, on })), [{ key: "best", was: "Two", now: "Other", on: true }, { key: "gear", was: "A pot", now: undefined, on: false }]);
});

void test("two ringed numbers are asked about, also when the first is the hero's", () => {
  const { rows } = review(HERO, { values, unsure: { health: [8, 9] } }, sheet);
  assert.deepEqual(rows, [{ key: "ranks.health", was: 8, now: 8, on: true, doubt: true, choices: [8, 9], place: "health" }]);
});

void test("a picture gives its circles alone, and its rings only as guesses", () => {
  const { rows } = review(HERO, { values: { "ability.charm": 3, "health": 12, "trueName": true }, unsure: {} }, { ...sheet, drawn: true });
  assert.deepEqual(rows.map(({ key, on, doubt }) => ({ key, on, doubt })), [{ key: "said.trueName", on: false, doubt: true }, { key: "ranks.health", on: false, doubt: true }, { key: "ranks.charm", on: true, doubt: false }]);
  const unclear = review(HERO, { values: { "ability.charm": 3 }, unsure: { "ability.charm": [3, 4] } }, { ...sheet, drawn: true }).rows;
  assert.deepEqual(unclear.map(({ key, on, choices }) => ({ key, on, choices })), [{ key: "ranks.charm", on: false, choices: [3, 4] }]);
});

void test("a Lifestyle the rules have no level for is left on the sheet", () => {
  const got = review(HERO, { values: { ...values, lifestyle: "Odd" }, unsure: {} }, { ...sheet, isLevel: () => false });
  assert.deepEqual(keys(got), []);
  assert.ok(got.absent.includes("lifestyle"));
});

void test("an empty row of circles or an empty mark is shown and not ticked, and the other half of a pair is", () => {
  const has = { ...HERO, said: { ...HERO.said, trueName: true, spheresHealth: true, frailtyHealth: true } };
  const ticks = (/** @type {boolean} */ drawn, /** @type {Record<string, any>} */ more = {}) => Object.fromEntries(review(has, { values: { "ability.charm": 0, "ability.command": 1, "trueName": false, "spheresHealth": false, "spheresMorale": true, "frailtyHealth": false, "frailtyMorale": false, ...more }, unsure: {} }, { ...sheet, drawn }).rows.map((r) => [r.key, r.on]));
  assert.deepEqual(ticks(true), { "said.trueName": false, "said.spheresHealth": false, "said.spheresMorale": false, "said.frailtyHealth": false, "ranks.charm": false, "ranks.command": true });
  const typed = ticks(false);
  assert.deepEqual(Object.keys(typed).filter((k) => typed[k]), ["said.spheresHealth", "said.spheresMorale", "ranks.command"]);
  // the points left go with their rank
  const now = ticks(false, { "kept.points": "now" });
  assert.equal(now["pools.charm"], false);
});

void test("a full row says nothing against a hero with more ranks than it has circles", () => {
  const has = { ...HERO, ranks: { ...HERO.ranks, charm: { rating: 6, pool: 3 } }, allegiances: [{ name: "Faction 1", side: /** @type {const} */ ("for"), rating: 7 }] };
  for (const now of [false, true]) {
    const { values: written, kept } = toSheet(has, layout, now);
    // the extra page was left off
    const drawn = { ...written, "ability.charm": 5, "allegiance1Rating": "5", ...Object.fromEntries(Object.entries(kept).map(([k, v]) => [`kept.${k}`, v])) };
    assert.deepEqual(keys(review(has, { values: drawn, unsure: {} }, sheet)), [], String(now));
  }
});
