import { test } from "node:test";
import assert from "node:assert/strict";
import { attacksOf, foeBlocks, foeOf, lossIn, modifiersOf, oneNameEach, poolsOf, specialsIn, trackOf } from "../scripts/importer/foes.mjs";

const AT = { pages: /** @type {[number, number][]} */ ([[1, 1]]), split: 300, top: 60, bottom: 770, left: 30, right: 580, heading: 12.5 };
const run = (/** @type {string} */ str, /** @type {number} */ x, /** @type {number} */ y, h = 10) => ({ str, x, y, w: str.length * 5, h });
/** A column of lines, names written with a leading "#". */
const column = (/** @type {string[]} */ lines, /** @type {number} */ x) => lines.map((l, i) => (l.startsWith("#") ? run(l.slice(1), x, 100 + i * 13, 14) : run(l, x, 100 + i * 13)));

test("a run of pages is read as many foes, whatever the column breaks", () => {
  const pages = { 1: [
    ...column(["#Mill", "#Owl", "A bird of", "the night", "Defense –", "Health: Health Threshold 3, Health 4", "Abilities: Reserve 6", "Special", "Abilities: Flight, Dive (cost 2)", "Refresh Tokens: 1 It hoots"], 60),
    ...column(["at dusk.", "#Baker", "Defense – Health: Health Threshold 4, Armor 1, Health 8"], 320),
  ] };
  const blocks = foeBlocks(pages, AT);
  assert.deepEqual(blocks.map((b) => [b.name, b.tagline, b.lines.length]), [["Mill Owl", "A bird of the night", 4], ["Baker", "", 1]]);
  const owl = foeOf(blocks[0]);
  assert.deepEqual([owl.refresh, owl.notes, owl.specials.map((s) => s.name)], [1, ["It hoots at dusk."], ["Flight", "Dive"]]);
  // the parts of the page under its name, a box a column, for the adventure's text to leave out
  assert.deepEqual(blocks[0].boxes.map((b) => [b.page, b.x0, b.y0, b.y1]), [[1, 30, 124, 219], [1, 300, 98, 102]]);
});

test("a bulleted list after a stat block is the page's text, not the foe's", () => {
  const lines = ["#Owl", "Defense – Health: Health Threshold 3, Health 4", "Misc: hoots"];
  const pages = { 1: [...column(lines, 60), run("\u2022", 60, 139), run("A clue.", 70, 139), run("More of it.", 70, 152)] };
  const [owl] = foeBlocks(pages, AT);
  assert.deepEqual([owl.lines.at(-1)?.[1], owl.boxes.map((b) => b.y1)], ["hoots", [128]]);
});

test("a track: sizes, a conditional number left in words, and no track at all", () => {
  assert.deepEqual(trackOf("Health Threshold 4, Armor 1, Health 8 per Hero", "health"), { none: false, threshold: 4, soak: 1, max: 8, perHero: true, left: "" });
  const shield = trackOf("Health Threshold 4 (5 with a shield), Health 6", "health");
  assert.deepEqual([shield.threshold, shield.max, Boolean(shield.left), shield.alt], [4, 6, true, { threshold: { n: 5, when: "shield" } }]);
  // both ways a book may put it, and words in brackets that give no other number
  assert.deepEqual(trackOf("Health Threshold 3 or 6 (lid up), Armor 7 (Armor 0 vs. Song), Health 6", "health").alt, { threshold: { n: 6, when: "lid up" }, soak: { n: 0, when: "Song" } });
  assert.equal(trackOf("Morale Threshold 5, Grit 4 (wears a colander), Morale 9", "morale").alt, undefined);
  assert.deepEqual([trackOf("Morale Threshold nil", "morale").none, trackOf("Morale Threshold nil", "morale").max], [true, null]);
  // an unread number is a miss, never 0
  assert.equal(trackOf("Health Threshold 3", "health").max, null);
});

test("an offense line is one attack for each damage", () => {
  assert.deepEqual(attacksOf("Offense – Warfare", "+2; Damage Modifier +1 (beak) or Damage Modifier –1 (claw)").map((a) => [a.bonus, a.modifier, a.note]), [[2, 1, "beak"], [2, -1, "claw"]]);
  assert.deepEqual(attacksOf("Offense – Sorcery (song)", "+1; Fixed Damage 3, Morale")[0], { ability: "sorcery", bonus: 1, modifier: 0, fixed: 3, tracks: ["morale"], note: "song; Morale" });
  assert.deepEqual(attacksOf("Offense – Sway", "see below"), []);
});

test("pools, specials and modifiers keep what no field holds", () => {
  assert.deepEqual(poolsOf("Reserve 9, Stealth 4").pools, [{ name: "Reserve", n: 9 }, { name: "Stealth", n: 4 }]);
  assert.deepEqual(specialsIn("Flight, Dive (cost 2 — at night), Roost (cost varies), possibly Song (cost 1)").specials, [
    { name: "Flight", cost: null, note: "" },
    { name: "Dive", cost: 2, note: "at night" },
    { name: "Roost", cost: null, note: "cost varies" },
    { name: "Song", cost: 1, note: "possibly" },
  ]);
  assert.deepEqual(modifiersOf("Alertness Modifier +1, Stealth Modifier –2"), { alertness: 1, stealth: -2, left: "" });
  assert.equal(modifiersOf("Alertness Modifier +1, sees in the dark").left, "Alertness Modifier +1, sees in the dark");
});

test("a special goes by one name, and what it changes between is the foe's own note", () => {
  assert.deepEqual(specialsIn("Moult between owl and baker").specials, [{ name: "Moult", cost: null, note: "between owl and baker" }]);
  const foe = (/** @type {string} */ line) => foeOf({ page: 1, name: "", tagline: "", boxes: [], lines: [["Special Abilities", line]] });
  assert.deepEqual(oneNameEach([foe("Hoot, Dive"), foe("Hooting"), foe("Hooting (cost 2)")]).map((f) => f.specials.map((s) => s.name)), [["Hooting", "Dive"], ["Hooting"], ["Hooting"]]);
});

test("a set number a foe's own special takes is read from its notes, and nobody else's is", () => {
  assert.deepEqual(lossIn(["When the owl uses its special Hoot ability, all who hear it take 2 points of Morale damage or leave."]), { damage: { modifier: 0, fixed: 2 }, tracks: ["morale"] });
  assert.equal(lossIn(["If the baker falls, the owls take 1 point of Morale damage."]), null);
  assert.equal(lossIn(["It has a special ability. A fall is 4 points of Health damage."]), null);
});

test("a trap is a foe with no tracks, read from the parts of the page it stands in", () => {
  const pages = { 1: [
    ...column(["#Rules of traps", "Offense – Warfare: not this one"], 60),
    ...column(["#Falling", "#Bucket", "A pail on a door", "Hidden Mechanical Trap", "Trigger: The door opens", "Deactivation: A peg", "Offense – Warfare: Damage Modifier +2; Difficulty 5", "Athletics test avoids it", "Offense – Sway: Fixed Morale damage 1 to the target", "Misc: Stealth Modifier –2", "Refresh Tokens: 3", "Description: It is wet."], 320),
  ] };
  const blocks = foeBlocks(pages, { ...AT, areas: [[1, 300, 580, 60, 770]], traps: true });
  assert.equal(blocks.length, 1);
  const trap = foeOf(blocks[0]);
  assert.deepEqual([trap.name, trap.tagline, trap.health.none, trap.morale.none, trap.stealth, trap.refresh], ["Falling Bucket", "Hidden Mechanical Trap", true, true, -2, 3]);
  assert.deepEqual(trap.attacks.map((a) => [a.ability, a.bonus, a.modifier, a.fixed, a.note]), [["warfare", 0, 2, 0, "Difficulty 5 Athletics test avoids it"], ["sway", 0, 0, 1, "to the target"]]);
  assert.deepEqual(trap.notes, ["A pail on a door", "It is wet.", "Trigger: The door opens", "Deactivation: A peg"]);
});
