import assert from "node:assert/strict";
import { test } from "node:test";
import { articleAt, shapeOf } from "../scripts/importer/article.mjs";
import { extraValues, pageOf, typedExtra, typedNumbers } from "../scripts/importer/extras.mjs";

// a made-up article: what a real one says is never kept here
const blocks = [
  { kind: "h1", text: "Trades" },
  { kind: "p", text: "Baker: Dough, Ovens. Rises early." },
  { kind: "li", text: "Give 3 loaves" },
  { kind: "li", text: "and salt" },
  { kind: "p", text: "Done" },
];
/** @type {Parameters<typeof articleAt>[0]} */
const article = {
  shape: shapeOf(blocks),
  extras: [{ key: "profession1", kind: "profession", block: 1, name: { op: "name", word: 0 }, text: [{ op: "text", word: [3, -1] }], abilities: ["charm"] }],
  rules: { foeMook: { op: "number", block: 2, word: 1 } },
};

void test("an article's numbers and Professions are read at their places", () => {
  const read = articleAt(article, blocks);
  assert.ok(read);
  assert.deepEqual(read.rules, { foeMook: 3 });
  assert.deepEqual(read.extras, [{ key: "profession1", kind: "profession", name: "Baker", text: "Rises early.", abilities: ["charm"], own: [], social: [], pieces: [], does: [], misses: [] }]);
});

void test("a table goes by its article's title", () => {
  const rows = [2, 3].map((block) => ({ op: /** @type {const} */ ("text"), block }));
  const [table] = articleAt({ shape: article.shape, extras: [{ key: "table1", kind: "table", block: 2, text: rows }] }, blocks, "Trades")?.extras ?? [];
  assert.deepEqual([table.name, table.text, table.misses], ["Trades", "Give 3 loaves\n\nand salt", []]);
});

void test("what the GM types over them stands, and mends a miss", () => {
  const read = { key: "talent1", kind: /** @type {const} */ ("talent"), name: "", text: "One", abilities: [], own: [], social: [], pieces: [], does: [], misses: ["name"] };
  const typed = typedExtra(read, { name: "Mine" });
  assert.deepEqual(extraValues(typed), { name: "Mine", text: "One" });
  assert.deepEqual(typed.misses, []);
  assert.deepEqual(typedNumbers({ a: 1, b: null, c: 2 }, { a: "4" }), { a: 4, c: 2 });
});

void test("an article's page keeps its headings, lists and paragraphs", () => {
  assert.equal(pageOf(blocks, (x) => x), "<h2>Trades</h2><p>Baker: Dough, Ovens. Rises early.</p><ul><li>Give 3 loaves</li><li>and salt</li></ul><p>Done</p>");
});
