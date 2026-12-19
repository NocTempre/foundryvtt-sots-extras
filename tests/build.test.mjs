import { test } from "node:test";
import assert from "node:assert/strict";
import { pointsFor, tally } from "../scripts/sheet/build.mjs";

const ranks = { general: [4, 6], tracks: [7, 2], investigative: [{ group: "Social", rating: 2 }, { group: "Thief", rating: 3 }, { group: "Warrior", rating: 0 }], allies: [1], enemies: [] };

test("the points follow the number of players, the last row standing for more", () => {
  const rows = [{ players: "2", points: 9 }, { players: "3", points: 8 }, { players: "4+", points: 7 }, { players: "", points: null }];
  assert.deepEqual([1, 2, 3, 4, 9].map((n) => pointsFor(rows, n)), [9, 9, 8, 7, 7]);
  assert.equal(pointsFor([], 3), null);
});

test("a tally sets each part's ranks beside its points, and leaves out what the rules do not say", () => {
  const rules = { buildGeneral: 11, buildTracks: 10, buildTrackMin: 3, buildAllies: 1, buildBonus: 1 };
  assert.deepEqual(tally(ranks, rules, 5, undefined), [
    { key: "investigative", have: 5, of: 6, least: 0 },
    { key: "general", have: 10, of: 11, least: 0 },
    { key: "tracks", have: 9, of: 10, least: 3 },
    { key: "allies", have: 1, of: 1, least: 0 },
  ]);
  assert.deepEqual(tally(ranks, {}, null, undefined), []);
});

test("abilities of two Professions earn no bonus, and a tier changes the points", () => {
  const two = { ...ranks, investigative: [...ranks.investigative, { group: "Warrior", rating: 1 }] };
  assert.equal(tally(two, { buildBonus: 1 }, 5, undefined)[0].of, 5);
  const lines = tally(two, { buildGeneral: 11, buildEnemies: 1, buildTrackMin: 3 }, 5, { name: "Old", general: 14, tracks: 12, trackMin: 2, more: 2 });
  assert.deepEqual(lines.map((l) => [l.key, l.of, l.least]), [["investigative", 7, 0], ["general", 14, 0], ["tracks", 12, 0]]);
});
