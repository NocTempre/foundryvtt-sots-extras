import assert from "node:assert/strict";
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
