import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { runOp } from "../scripts/importer/register.mjs";

const { entries } = JSON.parse(fs.readFileSync("register/btl.json", "utf8"));
const clues = new Map(Object.values(entries).flatMap((e) => e.rows ?? []).filter((r) => r.is === "clue").map((r) => [r.key, r]));
// a paragraph in the length of the book's, its words made up: w0 w1 w2 …
const PARAGRAPH = Array.from({ length: 105 }, (_, i) => `w${i}`).join(" ");
const read = (/** @type {any} */ op) => String(runOp(op, [], undefined, PARAGRAPH) ?? "").split(" ");

/** Words of a clue that are a note to the GM, by its key: the first and the last of each stretch. */
const NOTES = {
  clue19: [[25, 31]], clue45: [[8, 13]], clue46: [[3, 23]], clue47: [[41, 49]], clue50: [[3, 22], [35, 65]], clue84: [[24, 46], [49, 61]],
  clue95: [[8, 50]], clue97: [[19, 57]], clue99: [[14, 17], [67, 88]], clue106: [[28, 30]], clue118: [[25, 27]], clue122: [[50, 83]],
  clue128: [[16, 38]], clue134: [[50, 62]], clue136: [[43, 54]],
};

void test("a note to the GM inside a clue of Brought to Light is the GM's, and never in what the players read", { tags: ["@antagonist.adv-btl.1", "@antagonist.adv-btl.7", "@antagonist.adv-btl.13"] }, () => {
  for (const [key, notes] of Object.entries(NOTES)) {
    const { text, gm = [] } = clues.get(key);
    const [told, kept] = [read(text), gm.flatMap(read)];
    const words = notes.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => `w${a + i}`));
    assert.deepEqual([key, words.filter((w) => told.includes(w)), words.filter((w) => !kept.includes(w))], [key, [], []]);
  }
});

void test("no word of a clue of Brought to Light is both the players' and the GM's", () => {
  const twice = [...clues.values()].filter((r) => r.gm && !r.text.box && !r.text.boxes).filter((r) => {
    const told = read(r.text);
    return r.gm.some((/** @type {any} */ op) => !op.box && !op.boxes && read(op).some((w) => told.includes(w)));
  });
  assert.deepEqual(twice.map((r) => r.key), []);
});

void test("a clue whose condition is written before it asks for it", { tags: ["@antagonist.adv-btl.13"] }, () => {
  const { note, text } = clues.get("clue101");
  assert.deepEqual([read(note).at(0), read(note).at(-1), read(text).at(0)], ["w2", "w7", "w8"]);
});

void test("a clue of Brought to Light leads to no scene that comes before its own", { tags: ["@antagonist.adv-btl.16"] }, () => {
  for (const { rows } of Object.values(entries).filter((e) => e.rows?.some((/** @type {any} */ r) => r.is === "scene"))) {
    const scenes = rows.filter((/** @type {any} */ r) => r.is === "scene");
    const at = (/** @type {string} */ key) => rows.findIndex((/** @type {any} */ r) => r.key === key);
    const back = rows.flatMap((/** @type {any} */ r, /** @type {number} */ i) => (r.to ?? []).filter((/** @type {string} */ to) => at(to) < i && scenes.includes(rows[at(to)])));
    assert.deepEqual(back, []);
  }
});

void test("the first hero's name is read off their sheet, and foes who come together come in their number", { tags: ["@antagonist.adv-btl.2", "@antagonist.adv-btl.3", "@antagonist.adv-btl.11"] }, () => {
  const foes = new Map(Object.values(entries).flatMap((e) => (e.kind === "foes" ? e.rows : [])).map((/** @type {any} */ r) => [r.key, r]));
  assert.ok(entries.hero1.fields.name);
  assert.deepEqual([Boolean(foes.get("foe1").many), Boolean(foes.get("foe2").many)], [true, true]);
});

void test("the test hidden in a greeting is a clue, found by the ability its GM's note names", { tags: ["@antagonist.adv-btl.12"] }, () => {
  const { page, text, note } = clues.get("clue146") ?? {};
  assert.deepEqual([page, read(text)[0], read(note)[0]], [38, "w67", "w86"]);
});
