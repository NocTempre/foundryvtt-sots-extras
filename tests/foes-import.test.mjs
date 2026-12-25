import { test } from "node:test";
import assert from "node:assert/strict";
import { foeAt } from "../scripts/importer/foes.mjs";
import { runOp } from "../scripts/importer/register.mjs";
import { foeFields } from "../scripts/importer/foe.mjs";

const PAGE = ["Mill Owl (six)", "a bird of the night", "hit on 4 (5 with a hat) pad 1 body 8 a head", "no mood", "claws +2 for +1 at dusk", "Reserve 9", "dives for 2 at night, gives back 3 once a day", "it hoots", "and hoots"];
const runs = PAGE.map((str, i) => ({ str, x: 0, y: 10 * i, w: str.length * 5, h: 10 }));
/** @returns {import("../scripts/importer/register.mjs").Op} */
const on = (/** @type {any} */ op, /** @type {number} */ line, /** @type {any} */ word = null) => ({ op, box: { x0: 0, y0: 10 * line - 2, x1: 99, y1: 10 * line + 2 }, ...(word === null ? {} : { word }) });
const read = (/** @type {any} */ op) => runOp(op, runs);

const ROW = {
  page: 1,
  boxes: [],
  fields: { name: on("text", 0), called: on("name", 0, [0, 1]), tagline: on("text", 1), hitThreshold: on("number", 2, 2), armor: on("number", 2, 8), health: on("number", 2, 10), healthPerHero: on("flag", 2, [11, 12]) },
  none: ["morale"],
  many: { n: on("number", 0, 2) },
  alt: { hitThreshold: { n: on("number", 2, 3), when: on("name", 2, 6) } },
  attacks: [{ ability: "warfare", bonus: on("number", 4, 1), modifier: on("number", 4, 3), tracks: ["health"], note: [on("text", 4, [4, 5])] }],
  pools: [{ name: on("text", 5, 0), n: on("number", 5, 1) }],
  specials: [
    { special: "special4", cost: on("number", 6, 2), note: [on("text", 6, [3, 4])], does: [{ stat: "healHealth", n: on("number", 6, 7) }], uses: { most: on("number", 6, 8), back: "scene" } },
    { name: on("name", 7, 1), besides: true, does: [{ stat: "healHealth", n: "health" }] },
  ],
  notes: [[on("text", 7), on("text", 8)]],
};

void test("a stat block is read by its places", () => {
  const foe = foeAt(ROW, read, (key) => (key === "special4" ? "Dive" : ""));
  assert.deepEqual([foe.name, foe.called, foe.tagline, foe.many, foe.misses], ["Mill Owl (six)", "Mill Owl", "a bird of the night", { n: 6 }, []]);
  assert.deepEqual(foe.health, { none: false, threshold: 4, soak: 1, max: 8, perHero: true, alt: { threshold: { n: 5, when: "hat" }, soak: undefined } });
  assert.deepEqual([foe.morale.none, foe.morale.max], [true, null]);
  assert.deepEqual(foe.attacks, [{ ability: "warfare", bonus: 2, modifier: 1, fixed: 0, tracks: ["health"], note: "at dusk" }]);
  assert.deepEqual(foe.specials, [
    { name: "Dive", cost: 2, note: "at night", does: [{ stat: "healHealth", n: 3 }], uses: { most: 1, back: "scene" } },
    // one the block only tells of costs nothing, and may go by the foe's own number
    { name: "Hoots", cost: 0, note: "", does: [{ stat: "healHealth", n: 8 }], besides: true },
  ]);
  assert.deepEqual([foe.pools, foe.notes], [[{ name: "Reserve", n: 9 }], ["it hoots and hoots"]]);
});

void test("a foe in disguise has its token go by the name it borrows", () => {
  const { update } = foeFields(foeAt({ ...ROW, fields: { ...ROW.fields, guise: on("name", 1, [3, 4]) } }, read));
  assert.deepEqual([update.name, update["prototypeToken.name"]], ["Mill Owl (six)", "the night"]);
  assert.ok(!("prototypeToken.name" in foeFields(foeAt(ROW, read)).update));
});

void test("a place with nothing on it is a miss, and is left unwritten", () => {
  const { update, misses } = foeFields(foeAt({ ...ROW, fields: { ...ROW.fields, health: on("number", 40), refresh: on("number", 41) } }, read));
  assert.deepEqual(misses, ["health", "refresh"]);
  assert.ok(!("system.resources.health.max" in update));
  assert.equal(update["flags.sots-extras.foe.none.morale"], true);
});

void test("a block that prints no Refresh tokens misses none", () => {
  const fields = Object.fromEntries(Object.entries(ROW.fields).filter(([key]) => key !== "refresh"));
  const { update, misses } = foeFields(foeAt({ ...ROW, fields }, read));
  assert.ok(!misses.includes("refresh"));
  assert.ok(!("flags.sots-extras.foe.refresh" in update));
});
