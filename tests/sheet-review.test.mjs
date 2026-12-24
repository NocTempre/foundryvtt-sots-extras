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
});

void test("a Lifestyle the rules have no level for is left on the sheet", () => {
  const got = review(HERO, { values: { ...values, lifestyle: "Odd" }, unsure: {} }, { ...sheet, isLevel: () => false });
  assert.deepEqual(keys(got), []);
  assert.ok(got.absent.includes("lifestyle"));
});
