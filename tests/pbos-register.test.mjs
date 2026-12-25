/**
 * What the antagonist found in the adventures of Pillars Built on Sand, by the
 * places their registers name: each paragraph is read as numbered words, so no
 * word of the book is needed to see what a player would read of it.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { typedScenes } from "../scripts/importer/clues.mjs";
import { runOp } from "../scripts/importer/register.mjs";

const { entries } = JSON.parse(fs.readFileSync("register/pbos.json", "utf8"));
const WORDS = 200;
/** A paragraph as its words' places. */
const NUMBERED = Array.from({ length: WORDS }, (_, i) => `w${i}`).join(" ");

/**
 * An adventure's scenes, each row at a paragraph of numbered words.
 * @param {string} key its entry's
 */
const read = (key) => typedScenes(
  entries[key].rows.map((/** @type {any} */ r) => ({ level: r.is === "clue" ? 0 : 2, text: NUMBERED, page: r.page, x: r.x, y: r.y })),
  // each beat by its key, so that its fight is known by it
  entries[key].rows.map((/** @type {any} */ r) => (r.is === "beat" ? { ...r, name: { op: "text", word: 0, own: r.key }, asks: undefined, grid: undefined } : r)),
  (_row, own) => (op) => /** @type {any} */ (op).own ?? (op.box || op.boxes ? "4" : runOp(op, [], undefined, own)),
  [],
);

/**
 * That a clue's words for the GM, and the marks that say it is core, are not in what players read.
 * @param {string} key the adventure's entry
 * @param {Record<string, [from: number, to: number][]>} kept each clue's words that are not the players'
 */
function keepsFromPlayers(key, kept) {
  const clues = new Map(read(key).flatMap((s) => s.sections.flatMap((x) => x.clues)).map((c) => [c.id, c.text.split(" ")]));
  const shown = Object.entries(kept).filter(([id, spans]) => {
    const words = clues.get(entries[key].rows.find((/** @type {any} */ r) => r.key === id).id ?? id) ?? ["w0"];
    return !words.length || spans.some(([from, to]) => words.some((w) => Number(w.slice(1)) >= from && Number(w.slice(1)) <= to));
  });
  assert.deepEqual(shown.map(([id]) => id), []);
}

/**
 * The fights of a scene: each one's foes, by the beat or the scene it is named after.
 * @param {string} key the adventure's entry
 * @param {string} scene its row's key
 * @returns {Record<string, string[]>}
 */
const fightsAt = (key, scene) => Object.fromEntries((read(key).find((s) => s.n === entries[key].rows.find((/** @type {any} */ r) => r.key === scene).n)?.fights ?? []).map((f) => [f.title === NUMBERED ? scene : f.title, f.foes]));

const LAST = WORDS - 1;

void test("a clue's notes for the GM stay with the GM in the first three adventures", { tags: ["@antagonist.adv-pbos-a.2"] }, () => {
  keepsFromPlayers("adventure1", { clue10: [[18, LAST]], clue20: [[1, 2], [25, LAST]], clue21: [[0, 1], [33, LAST]], clue25: [[109, LAST]] });
  keepsFromPlayers("adventure2", {
    clue39: [[0, 1], [12, LAST]], clue40: [[59, LAST]], clue41: [[0, 1]], clue42: [[0, 1], [14, LAST]], clue43: [[24, 28], [93, LAST]],
    clue50: [[14, 20]], clue52: [[0, 1]], clue55: [[55, LAST]], clue58: [[43, LAST]], clue59: [[18, 23]], clue60: [[42, LAST]],
    clue62: [[1, 2], [17, LAST]], clue64: [[38, LAST]], clue69: [[0, 1], [37, LAST]], clue73: [[0, 1]], clue78: [[0, 1]], clue79: [[0, 1]],
    clue88: [[70, LAST]], clue89: [[13, 15]],
  });
  keepsFromPlayers("adventure3", { clue113: [[17, LAST]], clue114: [[21, LAST]], clue119: [[15, LAST]], clue122: [[8, LAST]] });
});

void test("the attack on the camp brings its attackers, and who it is about flees in a fight apart", { tags: ["@antagonist.adv-pbos-a.3"] }, () => {
  assert.deepEqual(fightsAt("adventure3", "scene27"), { beat120: ["foe17", "foe19"], beat121: ["standin5"], beat124: ["foe14"] });
  assert.deepEqual(fightsAt("adventure3", "scene26"), { beat117: ["standin4"], scene26: ["foe14", "foe15"] });
});

void test("the dark ending has both who throws and whom it is thrown at", { tags: ["@antagonist.adv-pbos-a.4"] }, () => {
  assert.deepEqual(fightsAt("adventure2", "scene20"), { scene20: ["foe10", "foe7"] });
});

void test("two Advancement where one is the rule adds one, and is not three", { tags: ["@antagonist.adv-pbos-a.14"] }, () => {
  const [one, more] = entries.adventure1.rewards.rows.filter((/** @type {any} */ r) => r.kind === "advance");
  assert.deepEqual([one.when, more.n], [undefined, one.n]);
});

void test("what comes at different times of the river journey fights apart, in its own numbers", { tags: ["@antagonist.adv-pbos-a.16"] }, () => {
  assert.deepEqual(fightsAt("adventure3", "scene24"), { beat95: ["standin4"], beat98: ["foe16"], beat99: ["foe19", "standin5", "foe17"] });
  const [swamp, , rescue] = read("adventure3").find((s) => s.n === 3)?.fights ?? [];
  assert.deepEqual([swamp.many?.standin4.perHero, rescue.many?.foe19.perHero], [true, true]);
});

void test("the way to the ship asks for a test by day, by night, past the watchers and up the side", { tags: ["@antagonist.adv-pbos-a.18"] }, () => {
  const { asks = [] } = entries.adventure1.rows.find((/** @type {any} */ r) => r.key === "beat14");
  assert.deepEqual(asks.map((/** @type {any} */ a) => [a.kind, a.keys[0].key, Boolean(a.name && a.difficulty)]), Array.from({ length: 4 }, () => ["each", "stealth", true]));
});

void test("the vampire waits in his box, in a fight apart from the raid on the warehouse", { tags: ["@antagonist.adv-pbos-a.19"] }, () => {
  assert.deepEqual(fightsAt("adventure1", "scene6"), { beat27: ["foe1"], scene6: ["foe5", "foe6", "standin1"] });
});

void test("a clue's notes for the GM stay with the GM in the last two adventures", { tags: ["@antagonist.adv-pbos-b.3"], todo: "the fix" }, () => {
  keepsFromPlayers("adventure4", {
    clue127: [[0, 1], [42, LAST]], clue128: [[2, 3]], clue130: [[2, 11], [56, LAST]], clue133: [[18, LAST]], clue138: [[7, 8]], clue140: [[2, 3], [14, LAST]],
    clue141: [[40, LAST]], clue142: [[29, LAST]], clue144: [[6, 7]], clue145: [[28, 31], [39, 40]], clue155: [[0, 17]],
  });
  keepsFromPlayers("adventure5", {
    clue159: [[0, 7]], clue163: [[33, 48]], clue166: [[22, 27]], clue168: [[36, LAST]], clue172: [[7, 9]], clue181: [[17, 18], [80, LAST]],
    clue182: [[17, 20], [25, LAST]], clue185: [[1, 3], [45, LAST]], clue187: [[14, LAST]], clue189: [[8, 9]], clue192: [[8, 9], [22, LAST]], clue193: [[29, 30]],
  });
});

void test("a core clue printed in the running text is a clue, and says where it leads", { tags: ["@antagonist.adv-pbos-b.1"], todo: "the fix" }, () => {
  const leads = (/** @type {string} */ key, /** @type {string} */ beat) => read(key).flatMap((s) => s.sections).find((x) => x.title === beat)?.clues.filter((c) => c.core && c.text && (c.scenes ?? c.beats)).length;
  assert.deepEqual([["adventure2", "beat38"], ["adventure2", "beat44"], ["adventure4", "beat141"], ["adventure4", "beat145"], ["adventure4", "beat151"], ["adventure4", "beat187"], ["adventure5", "beat285"]].filter(([key, beat]) => !leads(key, beat)), []);
  // and the vision that a point buys is one as well
  assert.equal(read("adventure5").flatMap((s) => s.sections).find((x) => x.title === "beat276")?.clues.length, 1);
});

void test("the battle at sea has its warlord, his stand-in and each foe of its table in a fight of their own", { tags: ["@antagonist.adv-pbos-b.7", "@antagonist.adv-pbos-b.13"], todo: "the fix" }, () => {
  assert.deepEqual(fightsAt("adventure5", "scene41"), { beat278: ["foe54", "foe55", "foe56", "standin11"], beat283: ["foe46"], beat284: ["foe1", "foe35"] });
  assert.deepEqual(read("adventure5").find((s) => s.n === 6)?.fights.map((f) => Boolean(/** @type {any} */ (f).apart)), [true, false, true]);
});

void test("the last fight has the leaders and their guards, and the demon waits apart", { tags: ["@antagonist.adv-pbos-b.8"], todo: "the fix" }, () => {
  assert.deepEqual(fightsAt("adventure4", "scene34"), { beat191: ["foe31"], beat202: ["foe30"], scene34: ["foe20", "foe21", "standin6"] });
});

void test("Armor that lasts one round is the foe's other Armor, for the GM to tick", { tags: ["@antagonist.adv-pbos-b.14"], todo: "the fix" }, () => {
  const foe = Object.values(entries).filter((e) => e.kind === "foes").flatMap((e) => e.rows).find((r) => r.key === "foe21");
  assert.deepEqual([Boolean(foe.fields.armor), Boolean(foe.alt?.armor?.n && foe.alt.armor.when)], [false, true]);
});

void test("the larger Advancement of the fourth adventure adds one as well", { tags: ["@antagonist.adv-pbos-b.18"], todo: "the fix" }, () => {
  const [one, more] = entries.adventure4.rewards.rows.filter((/** @type {any} */ r) => r.kind === "advance");
  assert.deepEqual([one.when, more.n], [undefined, one.n]);
});
