import assert from "node:assert/strict";
import { test } from "node:test";
import { ancestryAt, typedAncestry } from "../scripts/importer/ancestry.mjs";
import { heroValues, typedHero } from "../scripts/importer/hero.mjs";
import { articleAt, blocksOf, reachOf, readerOf, shapeOf } from "../scripts/importer/article.mjs";

// made-up text, in the shapes the articles take
const text = (nodeValue) => ({ nodeType: 3, nodeName: "#text", nodeValue, childNodes: [] });
const el = (nodeName, ...children) => ({ nodeType: 1, nodeName: nodeName.toUpperCase(), nodeValue: null, childNodes: children.map((c) => (typeof c === "string" ? text(c) : c)) });
const PAGE = el("body",
  el("h2", "The Example"),
  el("p", el("strong", "Guard:"), " Mark\u00a04, Pad 1", el("br"), el("strong", "Mind:"), " Mark 3"),
  "\n",
  el("ul", el("li", "one ", el("em", "thing")), el("li", el("p", "another"))),
  el("script", "not text"),
  el("p", " "),
  "loose words",
);
const BLOCKS = blocksOf(PAGE);

void test("an article is cut into blocks in reading order, a line break starting one", () => {
  assert.deepEqual(BLOCKS, [
    { kind: "h2", text: "The Example" },
    { kind: "p", text: "Guard: Mark 4, Pad 1" },
    { kind: "p", text: "Mind: Mark 3" },
    { kind: "li", text: "one thing" },
    { kind: "p", text: "another" },
    { kind: "", text: "loose words" },
  ]);
});

void test("a shape changes with a block's kind or length, not with its words", () => {
  const with2 = (block) => shapeOf(BLOCKS.with(1, block));
  assert.match(shapeOf(BLOCKS), /^[\da-z]+$/u);
  assert.equal(with2({ kind: "p", text: "Other words, as many here" }), shapeOf(BLOCKS));
  assert.notEqual(with2({ kind: "p", text: "Fewer words" }), shapeOf(BLOCKS));
  assert.notEqual(with2({ kind: "h3", text: "Guard: Mark 4, Pad 1" }), shapeOf(BLOCKS));
});

void test("an op reads its own block, or its row's, and a place that is gone is a miss", () => {
  const read = readerOf(BLOCKS, { block: 1 });
  assert.equal(read({ op: "number", word: 2 }), 4);
  assert.equal(read({ op: "number", block: 2, word: 2 }), 3);
  assert.equal(read({ op: "name", block: 0, word: 1 }), "Example");
  assert.equal(read({ op: "number", block: 99 }), null);
});

void test("an article gives its heroes and foes, and nothing once it has changed", () => {
  const op = (kind, block, word, more = {}) => ({ op: kind, block, word, ...more });
  const article = {
    shape: shapeOf(BLOCKS),
    foes: [{ key: "foe1", block: 0, fields: { name: { op: "name" }, hitThreshold: op("number", 1, 2), armor: op("number", 1, 4) }, none: ["morale"] }],
    heroes: [{
      key: "hero1", block: 0,
      fields: { name: { op: "name", word: 1 }, health: op("number", 1, 2), grit: op("number", 1, 4), morale: op("number", 99) },
      ratings: { charm: op("number", 2, 2) },
      ancestry: { name: op("name", 3, 1), n: op("number", 1, 4) },
      allegiances: [{ side: "against", name: op("name", 4, 0), n: op("number", 1, 4) }],
      best: [op("text", 5)], gear: [op("name", 3, [0, 1]), op("name", 4, 0)],
      affects: ["morale"], weapons: [{ ability: "sway", modifier: op("number", 2, 2, { signed: true }) }],
    }],
  };
  const got = articleAt(article, BLOCKS);
  assert.partialDeepStrictEqual(got?.foes[0], { key: "foe1", name: "The Example", health: { threshold: 4, soak: 1 }, morale: { none: true } });
  assert.deepEqual(got?.heroes[0], {
    key: "hero1", update: { "name": "Example", "system.stats.grit": 1 }, profession: "", ratings: { charm: 3 }, tracks: { health: 4 },
    best: [{ text: "loose words" }], allegiances: [{ name: "another", side: "against", rating: 1 }], gear: ["one thing", "another"], spheres: [],
    weapons: [{ ability: "sway", name: "", modifier: 3 }], affects: { health: false, morale: true }, ancestry: { name: "thing", rating: 1 }, misses: ["morale"],
  });
  assert.equal(articleAt(article, BLOCKS.slice(1)), null);
});

void test("a row reaches from its first place to its last, however deep", () => {
  assert.deepEqual(reachOf({ block: 4, fields: { name: { op: "name" }, armor: { op: "number", block: 6 } }, notes: [[{ op: "text", block: 3 }]] }), { from: 3, to: 6 });
});

void test("what the GM types over a hero is written in place of the article's, and mends a miss", () => {
  const plan = { update: { "name": "One", "system.stats.grit": 1 }, profession: "Thief", ratings: { charm: 2 }, tracks: { health: 8 }, best: [], allegiances: [], gear: [], spheres: [], weapons: [], affects: { health: false, morale: false }, misses: ["morale", "gear"] };
  assert.deepEqual(heroValues(plan), { "name": "One", "profession": "Thief", "grit": 1, "health": 8, "ability.charm": 2 });
  const typed = { "name": "Two", "profession": "Warrior", "grit": 2, "health": 9, "morale": 7, "ability.charm": 3 };
  const said = typedHero(plan, typed);
  assert.deepEqual(heroValues(said), typed);
  assert.deepEqual(said.misses, ["gear"]);
  assert.equal(plan.update.name, "One");
});

void test("an Ancestry gives its name, its own ability and what is said, and what the GM types stands", () => {
  /** @type {import("../scripts/importer/ancestry.mjs").AncestryRow} */
  const row = { key: "ancestry1", block: 0, abilities: ["charm"], own: { name: { op: "name", block: 3, word: 1 }, text: [{ op: "text", block: 1 }] }, note: [{ op: "text", block: 2 }, { op: "text", block: 5 }], faction: [{ op: "text", block: 99 }], stands: [{ op: "text", block: 5 }], pieces: [{ is: "spend", text: { op: "text", block: 5, word: 1 } }, { is: "spend", text: { op: "text", block: 5, word: 0 }, cost: { op: "number", block: 1, word: 2 } }, { is: "gear", text: { op: "text", block: 99 } }] };
  const got = ancestryAt(row, readerOf(BLOCKS, row));
  assert.deepEqual(got, { key: "ancestry1", name: "The Example", ability: "thing", abilities: ["charm"], forbidden: [], text: ["Guard: Mark 4, Pad 1"], stands: ["loose words"], pieces: [{ is: "spend", text: "words", cost: null, abilities: [] }, { is: "spend", text: "loose", cost: 4, abilities: [] }], note: "Mind: Mark 3\n\nloose words", faction: [], misses: ["faction"] });
  assert.partialDeepStrictEqual(typedAncestry(got, { name: "Reedfolk" }), { name: "Reedfolk", ability: "thing", misses: ["faction"] });
});
