import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { storyAt } from "../scripts/importer/story.mjs";

// a made-up adventure: what a real one says is never kept here
const blocks = [
  { kind: "p", text: "An article" },
  { kind: "h3", text: "The Mill" },
  { kind: "p", text: "Leads to the barn" },
  { kind: "p", text: "Flour is everywhere." },
  { kind: "li", text: "Sacks lie about." },
  { kind: "h4", text: "What is found" },
  { kind: "li", text: "Vigilance: a torn sack" },
  { kind: "h3", text: "The Barn" },
  { kind: "p", text: "Ada the miller sleeps here." },
];
const abilities = [{ key: "vigilance", name: "Vigilance", kind: "investigative", group: "sentinel" }];
/** @type {import("../scripts/importer/story.mjs").Adventure} */
const adventure = {
  key: "adventure1",
  text: [1, 8],
  omit: [2],
  rows: [
    { key: "scene1", is: "scene", block: 1, n: 1, outs: ["scene2"] },
    { key: "beat1", is: "beat", block: 5 },
    { key: "clue1", is: "clue", block: 6, finders: [{ op: "name", word: 0 }], text: { op: "text", word: [1, -1] }, to: ["scene2"] },
    { key: "scene2", is: "scene", block: 7, n: 2, ins: ["scene1"] },
  ],
  people: [{ key: "person1", scene: 2, block: 8, fields: { name: { op: "name", word: 0 }, biography: [{ op: "text" }] } }],
};

void test("an article's scenes, beats, clues and people are read at their blocks", () => {
  const { scenes, people, unread, blocks: told } = storyAt(adventure, blocks, abilities);
  assert.deepEqual(scenes.map((s) => [s.n, s.title, s.from, s.ins, s.outs]), [[1, "The Mill", 0, [], [2]], [2, "The Barn", 0, [1], []]]);
  // the line that only says where it leads stays in the text and out of the beat
  assert.equal(scenes[0].sections[0].note, "Flour is everywhere.\n\nSacks lie about.");
  assert.ok(told.some((b) => b.text === "Leads to the barn"));
  const [clue] = scenes[0].sections[1].clues;
  assert.deepEqual([clue.id, clue.abilities, clue.text, clue.scenes], ["clue1", ["vigilance"], "a torn sack", [2]]);
  assert.deepEqual(people, [{ key: "person1", scene: 2, name: "Ada", biography: "Ada the miller sleeps here." }]);
  assert.deepEqual(unread, []);
  // its highest heading is a chapter's, whatever level the site gives it
  assert.deepEqual(told.filter((b) => b.level).map((b) => b.level), [1, 2, 1]);
});

void test("a row outside the text, or a person nobody is named at, is told", () => {
  assert.deepEqual(storyAt({ ...adventure, text: [1, 7], people: [{ key: "person2", scene: 1, block: 8, fields: { name: { op: "name", word: 40 }, biography: [{ op: "text" }] } }] }, blocks, abilities).unread, ["person2"]);
});

void test("an adventure's foes from a book, its own foes and its rewards are read at their blocks", { tags: ["@antagonist.adv-web.10", "@antagonist.adv-web.18"] }, () => {
  const all = [
    { kind: "h3", text: "The Mill" },
    { kind: "p", text: "Use the Tall Miller stats for 3 hands." },
    { kind: "p", text: "Ada" },
    { kind: "p", text: "If she falls, Enemies: Millers 1." },
  ];
  /** @type {import("../scripts/importer/story.mjs").Adventure} */
  const told = {
    key: "adventure1",
    text: [0, 3],
    rows: [
      { key: "scene1", is: "scene", block: 0, n: 1, foes: ["standin1"], many: { standin1: { n: /** @type {any} */ ({ op: "number", block: 1, word: 6 }) } } },
      { key: "row1", is: "foe", block: 2, foe: "foe1", takes: 1 },
    ],
    away: [{ key: "standin1", block: 1, of: "book.foes1.a", name: { op: "name", word: [2, 3] } }, { key: "standin2", block: 1, of: "book.foes1.b", name: { op: "name", word: 40 } }],
    rewards: [{ kind: "enemy", block: 3, n: { op: "number", word: 5 }, name: { op: "name", word: 4 }, when: { op: "text", word: [0, 2] } }],
  };
  const { scenes, away, rewards, unread } = storyAt(told, all, []);
  // one fight of the scene, not two that go by one name
  assert.deepEqual(scenes[0].fights, [{ title: "The Mill", foes: ["foe1", "standin1"], many: { standin1: { n: 3, perHero: false } } }]);
  assert.deepEqual(away[0], { key: "standin1", of: "book.foes1.a", name: "Tall Miller" });
  assert.deepEqual(rewards, [{ kind: "enemy", all: true, n: 1, name: "Millers", when: "If she falls" }]);
  assert.deepEqual(unread, ["standin2"]);
});

const site = JSON.parse(readFileSync(new URL("../register/web/pelgrane.json", import.meta.url), "utf8"));
/** An article's adventure as the register has it. */
const storyOf = (/** @type {string} */ article) => site.articles[article].adventure;
const rowOf = (/** @type {string} */ article, /** @type {string} */ key) => storyOf(article).rows.find((/** @type {any} */ r) => r.key === key);

void test("the articles' adventures hold the answers, steps and foes that only stand in their text", { tags: ["@antagonist.adv-web.1", "@antagonist.adv-web.4", "@antagonist.adv-web.5", "@antagonist.adv-web.6", "@antagonist.adv-web.12", "@antagonist.adv-web.13"] }, () => {
  const { finders, core, to } = rowOf("article7", "clue29");
  assert.deepEqual([finders.length, Boolean(core), to], [2, true, ["scene8"]]);
  assert.deepEqual([rowOf("article7", "scene6").foes, rowOf("article7", "scene6").many.standin2.perHero], [["standin6", "standin2"], undefined]);
  assert.equal(site.articles.article42.extras[0].kind, "gear");
  assert.ok(storyOf("article41").rows.every((/** @type {any} */ r) => r.is !== "end"));
  for (const n of [1, 2, 3, 4, 5, 11]) assert.ok(rowOf("article41", `clue${n}`).gm?.length, `what a point buys at clue${n} is the GM's to tell`);
  assert.deepEqual([1, 2, 3].map((n) => Boolean(rowOf("article41", `beat${n}`).either)), [false, true, true]);
});
