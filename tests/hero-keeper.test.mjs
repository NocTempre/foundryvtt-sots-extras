import { test } from "node:test";
import assert from "node:assert/strict";
import { cellsOf, readKeeper } from "../scripts/importer/hero-keeper.mjs";
import { fromSheet } from "../scripts/importer/sheet-hero.mjs";
import { keeperTab, keeperText } from "../tools/e2e/made-keeper.mjs";

const TAB = keeperTab({
  B1: "A Hero", B2: "Cook, by \"day\"", B3: "Loud, kind", B5: "FALSE", C5: "One", B6: "TRUE", C6: "Two", B7: "FALSE",
  B9: "Threshold", D9: "Armor", B10: "3", D10: "1", F10: "Leather", B11: "4", D11: "2", B17: "n/a", C19: "5",
  B21: "A pot", B22: "A pan\nand its lid", B29: "Smoke, rope", B30: "vs. Morale",
  A34: "Guild A", B34: "2", C34: "1", D34: "Owes me", A40: "Guild C", B40: "1",
  J2: "8", K2: "6", J3: "10", K3: "10", J7: "2", J43: "8", K43: "3", J36: "10",
});

void test("a tab copied or saved gives every value to its own place, with the points as they stand", () => {
  for (const by of ["\t", ","]) {
    const { hero, now } = fromSheet(readKeeper(cellsOf(keeperText(TAB, by))) ?? {});
    assert.equal(now, true);
    assert.deepEqual(hero.said, { name: "A Hero", profession: "Cook, by \"day\"", adjectives: "Loud, kind", ap: 5, hitThreshold: 3, armor: 1, moraleThreshold: 4, grit: 2, spheresHealth: false, spheresMorale: true });
    assert.deepEqual([hero.best, hero.gear, hero.spheres], [["One", "Two"], ["A pot", "A pan and its lid"], ["Smoke", "rope"]]);
    assert.deepEqual(hero.allegiances, [{ name: "Guild A", side: "for", rating: 2 }, { name: "Guild C", side: "against", rating: 1 }]);
    assert.deepEqual(Object.fromEntries(Object.entries(hero.ranks).filter(([, p]) => p.rating)), { health: { rating: 8, pool: 6 }, morale: { rating: 10, pool: 10 }, charm: { rating: 2, pool: 2 }, sorcery: { rating: 8, pool: 3 } });
  }
});

void test("another sheet, a tab copied in part or one with a row put in gives nothing", () => {
  for (const rows of [cellsOf(""), cellsOf("Name:,A Hero"), TAB.slice(0, -2), TAB.slice(1), TAB.toSpliced(21, 0, [])]) assert.equal(readKeeper(rows), null);
});

void test("a copied cell keeps the quotes that are its own, and one with a line break loses those put round it", { tags: ["@antagonist.web-tools.15"] }, () => {
  assert.deepEqual(cellsOf("\"Red\" Ann\tCook\n\"The Spoon\"\tone, two\n\"a pan\nand \"\"lid\"\"\"\tlast"), [["\"Red\" Ann", "Cook"], ["\"The Spoon\"", "one, two"], ["a pan\nand \"lid\"", "last"]]);
});
