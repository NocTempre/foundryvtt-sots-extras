import { test } from "node:test";
import assert from "node:assert/strict";
import { canGrow, grown, linesOf } from "../scripts/importer/lines.mjs";

void test("each line that says something is one, a row of a table too", () => {
  assert.deepEqual(linesOf(" One \r\n\n\t\nA role\tA player\tA mask\nTwo"), ["One", "A role: A player, A mask", "Two"]);
});

void test("lines go on at the end of a plain list, and nowhere else", () => {
  const had = [{ range: /** @type {[number, number]} */ ([1, 2]) }, { range: /** @type {[number, number]} */ ([3, 3]) }];
  assert.deepEqual([canGrow("1d3", had), canGrow("1D 3", had), canGrow("2d6", had), canGrow("1d6", had), canGrow("", [])], [true, true, false, false, true]);
  const { formula, results } = grown(["a", "b"], had);
  assert.equal(formula, "1d5");
  assert.deepEqual(results.map((r) => r.range), [[4, 4], [5, 5]]);
  assert.equal(grown(["a"], []).formula, "1d1");
});

void test("a card of the deck is one entry, from its title to its last line, and what is round the cards stays lines", { tags: ["@antagonist.web-tools.1"] }, () => {
  const deck = "Deal\tHelp\r\n\r\nA card\r\nIts other name\r\n\r\nIt rules a spoon.\r\n\r\nIt sleeps.\r\n\r\nCooks\t41 f\r\n\r\nAnother\r\n\r\nIt wakes.\r\n\r\nMaids\t?? m\r\n\r\nCooks\t-1\tMaids\t2\r\nWhat follows";
  assert.deepEqual(linesOf(deck), ["Deal: Help", "A card\nIts other name\nIt rules a spoon.\nIt sleeps.\nCooks: 41 f", "Another\nIt wakes.\nMaids: ?? m", "Cooks: -1, Maids, 2", "What follows"]);
  assert.deepEqual(linesOf("One hook\n\nTwo\n\nThree"), ["One hook", "Two", "Three"]);
});
