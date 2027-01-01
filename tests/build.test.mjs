import { test } from "node:test";
import assert from "node:assert/strict";
import { pointsFor, ruledOut, tally } from "../scripts/sheet/build.mjs";

const ranks = { general: [4, 6], tracks: [7, 2], investigative: [{ group: "Social", rating: 2 }, { group: "Thief", rating: 3 }, { group: "Warrior", rating: 0 }], allies: [1], enemies: [] };

void test("the points follow the number of players, the last row standing for more", () => {
  const rows = [{ players: "2", points: 9 }, { players: "3", points: 8 }, { players: "4+", points: 7 }, { players: "", points: null }];
  assert.deepEqual([1, 2, 3, 4, 9].map((n) => pointsFor(rows, n)), [9, 9, 8, 7, 7]);
  assert.equal(pointsFor([], 3), null);
});

void test("a tally sets each part's ranks beside its points, and leaves out what the rules do not say", () => {
  const rules = { buildGeneral: 11, buildTracks: 10, buildTrackMin: 3, buildAllies: 1, buildBonus: 1 };
  assert.deepEqual(tally(ranks, rules, 5, undefined), [
    { key: "investigative", have: 5, of: 6, least: 0, top: 0, both: false },
    { key: "general", have: 10, of: 11, least: 0, top: 0, both: false },
    { key: "tracks", have: 9, of: 10, least: 3, top: 0, both: false },
    { key: "allies", have: 1, of: 1, least: 0, top: 0, both: false },
  ]);
  assert.deepEqual(tally(ranks, {}, null, undefined), []);
});

void test("a ready-made hero has its own ranks, and one more for each player fewer than it is made for", () => {
  const of = (/** @type {number} */ players, rules = { readyPlayers: 4, buildBonus: 1 }) => tally(ranks, rules, 9, undefined, { players, printed: 5 })[0].of;
  assert.deepEqual([1, 2, 4, 6].map((n) => of(n)), [8, 7, 5, 5]);
  assert.equal(of(1, /** @type {any} */ ({})), 5);
  // the GM's own number for a lone player
  assert.deepEqual([1, 2].map((n) => of(n, /** @type {any} */ ({ readyPlayers: 4, readySolo: 1 }))), [6, 7]);
});

void test("what an origin grants earns the bonus, whichever Professions print it", () => {
  const of = (/** @type {boolean[]} */ granted, ancestry = true) => tally({ ...ranks, ancestry, investigative: [{ group: "Social", rating: 1 }, ...granted.map((g, i) => ({ group: ["Thief", "Warrior"][i], rating: 1, granted: g }))] }, { buildBonus: 1 }, 5, undefined)[0].of;
  assert.deepEqual([of([true, true]), of([true, false]), of([false]), of([false], false)], [6, 5, 5, 6]);
});

void test("abilities of two Professions earn no bonus, and a tier changes the points", () => {
  const two = { ...ranks, investigative: [...ranks.investigative, { group: "Warrior", rating: 1 }] };
  assert.equal(tally(two, { buildBonus: 1 }, 5, undefined)[0].of, 5);
  // no Profession at all earns it too
  assert.equal(tally({ ...ranks, investigative: [{ group: "Social", rating: 2 }] }, { buildBonus: 1 }, 5, undefined)[0].of, 6);
  const lines = tally(two, { buildGeneral: 11, buildEnemies: 1, buildTrackMin: 3 }, 5, { name: "Old", general: 14, tracks: 12, trackMin: 2, more: 2 });
  assert.deepEqual(lines.map((l) => [l.key, l.of, l.least]), [["investigative", 7, 0], ["general", 14, 0], ["tracks", 12, 0], ["enemies", 1, 0]]);
});

void test("a hero alone has more Allies, added abilities bring points, and more Allies than that are Investigative points spent", () => {
  const rules = { buildGeneral: 11, buildAllies: 1, buildEnemies: 1, buildSolo: 2, addedEvery: 3, addedInvestigative: 2, addedGeneral: 5 };
  const of = (/** @type {any[]} */ ...args) => Object.fromEntries(tally(ranks, rules, 5, args[0], args[1]).map((l) => [l.key, l.of]));
  assert.deepEqual(of(undefined, { players: 1, added: { investigative: 7, general: 2 } }), { investigative: 9, general: 11, allies: 3, enemies: 1 });
  const old = { name: "Old", more: 2, enemies: 1, newEnemies: 2 };
  assert.deepEqual(of(old), { investigative: 7, general: 11, allies: 1, enemies: 4 });
  const allies = tally({ ...ranks, allies: [1, 1] }, rules, 5, old).filter((l) => ["investigative", "allies"].includes(l.key));
  assert.deepEqual(allies.map((l) => l.of), [6, 2]);
});

void test("the highest General ability keeps to so many times the next, once there is a next or no point left", () => {
  const top = (/** @type {number[]} */ general, rules = { buildGeneral: 20, buildTopTimes: 2 }) => tally({ ...ranks, general }, rules, null, undefined)[0].top;
  assert.deepEqual([[8, 4, 1], [9, 4, 1], [9, 0], [20, 0]].map((g) => top(g)), [0, 8, 0, 1]);
  assert.equal(top([9, 1], /** @type {any} */ ({ buildGeneral: 20 })), 0);
});

void test("the best things in life, the iconic gear and the Grit are counted beside what the rules say", () => {
  const lines = tally({ ...ranks, drives: 2, gear: 6, grit: 1 }, { buildDrives: 3, buildGear: 5, buildGrit: 1 }, null, undefined);
  assert.deepEqual(lines.map((l) => [l.key, l.have, l.of]), [["drives", 2, 3], ["gear", 6, 5], ["grit", 1, 1]]);
});

/** An ability that gives Sorcery, as the tally takes it. */
const gives = (/** @type {number} */ rank, role = {}) => ({ rank, corruption: false, wracks: false, ...role });
const corruption = (/** @type {number} */ rank) => gives(rank, { corruption: true });
const wracks = (/** @type {number} */ rank) => gives(rank, { wracks: true });

void test("Spheres are counted beside the ranks that give them", () => {
  const line = (/** @type {number} */ spheres, /** @type {import("../scripts/sheet/build.mjs").Gives[]} */ opens) => tally({ ...ranks, spheres, opens }, { buildSpheres: 1 }, null, undefined).map((l) => [l.have, l.of, l.both])[0];
  assert.deepEqual(line(1, [corruption(2), gives(0)]), [1, 2, false]);
  assert.deepEqual(line(2, [corruption(1), gives(1)]), [2, 2, true]);
  assert.deepEqual(line(2, [corruption(1), wracks(1)]), [2, 2, false]);
  assert.deepEqual(line(1, []), [1, 0, false]);
  assert.equal(line(0, [corruption(0)]), undefined);
});

void test("Corruption and what stands in its place rule each other out; an ability with a price of its own goes with either", () => {
  assert.equal(ruledOut([corruption(1), gives(1)]), true);
  assert.equal(ruledOut([corruption(1), gives(1), wracks(1)]), true);
  assert.equal(ruledOut([corruption(1), wracks(1)]), false);
  assert.equal(ruledOut([gives(1), wracks(1)]), false);
  assert.equal(ruledOut([corruption(1), gives(0)]), false);
  assert.equal(ruledOut([corruption(0), gives(1)]), false);
  assert.equal(ruledOut([]), false);
});
