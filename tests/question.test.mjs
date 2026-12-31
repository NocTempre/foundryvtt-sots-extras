/** Open questions: who sees and answers them, when a blank one is due, and how an adventure's are read off its rows. */
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { answerFrom, changedRows, isDue, isOut, isOwed, isSeen, mayAnswer, movedRow, pickedOf, returnsTo } from "../scripts/adventure/question-math.mjs";
import { asked, listedAt, questionAt, targetOf } from "../scripts/importer/question-rows.mjs";

/** @typedef {import("../scripts/adventure/question-math.mjs").Question} Question */

/** @returns {Question} */
const question = (/** @type {Partial<Question>} */ own = {}) => ({ uuid: "Item.q", id: "q", name: "Who?", book: "one", asked: "", who: "gm", critical: false, seen: null, answer: "", about: "", options: [], returns: [], ref: "", ...own });

void test("players see what the table answers, unless the GM says otherwise, and type only there", () => {
  const cases = /** @type {[Partial<Question>, boolean, boolean][]} */ ([
    [{ who: "gm" }, false, false],
    [{ who: "table" }, true, true],
    [{ who: "table", seen: false }, false, false],
    [{ who: "heroes" }, false, false],
    [{ who: "heroes", seen: true }, true, false],
    [{ who: "gm", seen: true }, true, false],
  ]);
  for (const [own, seen, may] of cases) assert.deepEqual([isSeen(question(own)), mayAnswer(question(own))], [seen, may], JSON.stringify(own));
});

void test("the board keeps a scene's question from the players until the table is there, or the GM shows it", () => {
  const table = question({ who: "table" });
  assert.deepEqual([isOut(table, false), isOut(table, true), isOut({ ...table, seen: true }, false), isOut({ ...table, seen: false }, true), isOut(question({ seen: true }), false), isOut(question(), true)], [false, true, true, false, true, false]);
});

void test("only a critical blank is owed, and what this adventure's heroes will do is not due before they do it", () => {
  assert.deepEqual([question({ critical: true }), question({ critical: true, answer: " " }), question({ critical: true, answer: "Her" }), question()].map(isOwed), [true, true, false, false]);
  const heroes = question({ critical: true, who: "heroes" });
  assert.deepEqual([isDue(heroes, "one"), isDue(heroes, "two"), isDue(question({ critical: true }), "one")], [false, true, true]);
});

void test("an answer is one that was offered, or the table's own words; nothing takes it back", () => {
  const q = question({ options: [{ name: "The mayor", uuid: "Actor.a" }, { name: "A cook", uuid: "" }] });
  assert.deepEqual([{ pick: { name: "The mayor", uuid: "Actor.a" } }, { pick: { name: "A cook", uuid: "" } }, { text: "  A goat " }, {}, { text: "" }].map((said) => answerFrom(q, said)), [
    { answer: "The mayor", about: "Actor.a" }, { answer: "A cook", about: "" }, { answer: "A goat", about: "" }, { answer: "", about: "" }, { answer: "", about: "" },
  ]);
  assert.deepEqual([{ pick: { name: "A baker", uuid: "" } }, { pick: { name: "The mayor", uuid: "" } }, { pick: { name: "", uuid: "" } }].map((said) => answerFrom(q, said)), [null, null, null]);
  assert.deepEqual([pickedOf({ ...q, answer: "The mayor", about: "Actor.a" }), pickedOf({ ...q, answer: "A goat" })], [0, -1]);
});

void test("an answer returns to its scene, and to the scene its clue is found in", () => {
  const q = question({ returns: [{ uuid: "Scene.a", beat: "" }, { uuid: "Item.c", beat: "" }] });
  assert.deepEqual([returnsTo(q, "Scene.a", new Set()), returnsTo(q, "Scene.b", new Set(["Item.c"])), returnsTo(q, "Scene.b", new Set())], [true, true, false]);
});

void test("a row moves onto another's place, and nowhere past an end", () => {
  assert.deepEqual([[0, 2], [2, 0], [0, 3], [3, 0]].map(([from, to]) => movedRow(["a", "b", "c"], from, to).join("")), ["bca", "cab", "abc", "abc"]);
});

void test("a change to a list finds the row it was meant for, wherever another GM has put it, and touches no other", () => {
  const rows = ["a", "b", "c"].map((name) => ({ name, uuid: "" }));
  const [a, b, c] = rows;
  const seen = { at: 0, row: b };
  const says = (/** @type {import("../scripts/adventure/question-math.mjs").RowChange} */ change) => changedRows(rows, change).map((r) => r.name).join("");
  assert.deepEqual([says({ does: "set", ...seen, to: { name: "x" } }), says({ does: "remove", ...seen }), says({ does: "move", ...seen, onto: { at: 1, row: c } }), says({ does: "add", row: a })], ["axc", "ac", "acb", "abca"]);
  const gone = { at: 1, row: { name: "gone", uuid: "" } };
  assert.deepEqual([says({ does: "set", ...gone, to: { name: "x" } }), says({ does: "remove", ...gone }), says({ does: "move", ...gone, onto: { at: 0, row: a } }), says({ does: "move", at: 0, row: a, onto: gone })], ["abc", "abc", "abc", "abc"]);
  const back = [{ uuid: "Scene.a", beat: "one" }];
  assert.equal(changedRows(back, { does: "add", row: { uuid: "Scene.a", beat: "" } }).length, 1);
});

void test("a phrase out of a sentence is a question's name without the sentence's marks", () => {
  assert.deepEqual(["who paid the\ncook.", "“what is it like?”", "The Cook,", ""].map(asked), ["Who paid the cook", "What is it like?", "The Cook", ""]);
});

void test("a row is read into a question, filed after what a list asks", () => {
  const read = (/** @type {any} */ op) => op.says;
  const row = questionAt({ key: "question1", name: { says: "who paid?" }, options: [{ says: "A cook." }, { says: "" }], returns: ["scene2"], critical: true }, read, 0, "X p. 3");
  assert.deepEqual({ ...row, sort: 0 }, { key: "question1", name: "Who paid?", options: ["A cook"], who: "gm", asked: "", returns: ["scene2"], critical: true, ref: "X p. 3", sort: 0 });
  const list = listedAt("start1", ["Season?", "Weather?"], { needed: [{ nth: 2, returns: ["scene3"] }], ref: "X p. 2" });
  assert.deepEqual(list.map((q) => [q.key, q.who, q.returns, q.critical]), [["start1.1", "table", [], false], ["start1.2", "table", ["scene3"], false]]);
  assert.ok(list.every((q) => q.sort < row.sort));
});

void test("a row's key leads to its scene or its clue, in whichever adventure it stands", () => {
  const told = [{ book: "x", rows: [{ key: "scene1", is: "scene", n: 1 }] }, { book: "x2", rows: [{ key: "scene2", is: "scene", n: 1 }, { key: "clue9", is: "clue", id: "s1-abc" }] }];
  assert.deepEqual([targetOf(told, "scene2"), targetOf(told, "clue9")?.clue, targetOf(told, "scene3")], [{ book: "x2", clue: "", n: 1 }, "s1-abc", null]);
});

void test("every adventure of the registers has open questions of its own", () => {
  const read = (/** @type {string} */ file) => JSON.parse(fs.readFileSync(new URL(`../register/${file}.json`, import.meta.url), "utf8"));
  for (const book of ["lf", "core", "btl", "pbos"]) {
    const entries = Object.entries(read(book).entries);
    for (const [key] of entries.filter(([, e]) => e.kind === "adventure")) assert.ok(entries.some(([, e]) => e.kind === "questions" && e.adventure === key && e.rows.length), `${book} ${key}`);
  }
  for (const article of Object.values(read("web/pelgrane").articles).filter((a) => a.adventure)) assert.ok(article.adventure.questions?.length, article.adventure.key);
});
