import { test } from "node:test";
import assert from "node:assert/strict";
import { typedScenes } from "../scripts/importer/clues.mjs";
import { runOp } from "../scripts/importer/register.mjs";

const ABILITIES = [
  { key: "charm", name: "Charm", group: "Social" },
  { key: "taunt", name: "Taunt", group: "Social" },
  { key: "citys-secrets", name: "City\u2019s Secrets", group: "Thief" },
  { key: "laws", name: "Laws & Traditions", group: "Sentinel" },
  { key: "know", name: "Know Monstrosities", group: "Warrior" },
];
/** @typedef {import("../scripts/importer/clues.mjs").Row} Row */
/** @typedef {[level: number, text: string, row?: Partial<Row>, bullet?: boolean]} Line */

/**
 * The scenes of a made-up adventure, a line each, with the row that stands at it.
 * @param {Line[]} lines
 */
const read = (lines) =>
  typedScenes(
    lines.map(([level, text, , bullet], i) => ({ level, text, page: 1, x: 50, y: i * 20, ...(bullet ? { bullet: "\u2022" } : {}) })),
    lines.flatMap(([, , row], i) => (row ? [/** @type {Row} */ ({ key: `row${i}`, page: 1, x: 50, y: i * 20, ...row })] : [])),
    (_row, own) => (op) => runOp(op, [], undefined, own),
    ABILITIES,
  );
/** @type {(op: "text"|"name"|"flag"|"pick", word?: import("../scripts/importer/register.mjs").Words, key?: string) => import("../scripts/importer/register.mjs").Op} */
const at = (op, word, key) => ({ op, ...(word === undefined ? {} : { word }), ...(key ? { key } : {}) });
/** @type {Line} */
const SCENE = [1, "Part 1: The Bakery", { is: "scene", n: 1 }];
const clueOf = (/** @type {string} */ text, /** @type {Partial<Row>} */ row) => read([SCENE, [0, text, { is: "clue", ...row }, true]])[0].sections[0].clues[0];

void test("who finds a clue is matched whole with an ability, a group or else an Allegiance", () => {
  const found = clueOf("Charm or Ally: Bakers' Guild, and City Secrets [core]: Warm bread.", { finders: [at("name", 0), at("name", [3, 4]), at("name", [6, 7])], core: at("flag", 8), text: at("text", [9, -1]) });
  assert.deepEqual([found.abilities, found.allegiances, found.core, found.text], [["charm", "citys-secrets"], ["Bakers' Guild"], true, "Warm bread."]);
  assert.deepEqual(clueOf("Any Social ability: Gossip.", { finders: [at("name", 1)], text: at("text", 3) }).abilities, ["charm", "taunt"]);
  assert.deepEqual(clueOf("Laws and Traditions: Owls.", { finders: [at("name", [0, 2])], text: at("text", 3) }).abilities, ["laws"]);
  // a name the sheet has another word for is picked by the sheet's key, and only where something is printed
  assert.deepEqual(clueOf("Old Tales: Owls.", { finders: [at("pick", [0, 1], "know"), at("pick", 30, "charm")], text: at("text", 2) }).abilities, ["know"]);
  assert.equal(clueOf("Know: Owls.", { finders: [at("name", 0)], text: at("text", 1) }).abilities.length, 0);
});

void test("a note loses its brackets, and one left out of the text leaves the comma after it", () => {
  const clue = clueOf("Taunt (only if asked): He blinks [he lies], twice [see p. 3].", { finders: [at("name", 0)], note: at("text", [1, 3]), text: at("text", [[4, 5], [8, 8]]), gm: [at("text", [6, 7]), at("text", [9, 11])] });
  assert.deepEqual([clue.note, clue.text, clue.gm], ["only if asked", "He blinks, twice", "he lies; see p. 3"]);
});

void test("a scene has the beats that say something, with their clues, notes and rooms", () => {
  const clue = (/** @type {Partial<Row>} */ more = {}) => /** @type {Partial<Row>} */ ({ is: "clue", finders: [at("name", 0)], text: at("text", [1, -1]), ...more });
  const [bakery, mill] = read([
    [1, "Before"], [0, "Not in a scene."],
    [1, "Part 1: The Bakery", { is: "scene", n: 1, key: "s1", outs: ["s2"] }],
    [2, "1.1 Clues", { is: "beat", key: "b1" }], [0, "Some prose."], [0, "Charm: The baker lies.", clue({ key: "c1", id: "old-1", to: ["s2", "b4"] }), true],
    [3, "A sidebar", { is: "skip" }], [0, "Not the beat's."], [0, "Taunt: He shouts.", clue({ key: "c2", after: "c1" }), true],
    [2, "Empty", { is: "beat" }],
    [0, "Loft: Dusty.", { is: "beat", place: true, name: at("name", 0), note: at("text", [1, -1]) }], [0, "And hot."],
    [2, "Reveals?", { is: "beat" }], [0, "The bread is stale.", { is: "reveal" }],
    [2, "By cart", { is: "beat", key: "b4", montage: true }], [0, "Bumpy."],
    [1, "Part 2: The Mill", { is: "scene", n: 2, key: "s2", kind: at("text", [2, -1]) }], [0, "Flour."],
    [1, "Afterword", { is: "end" }], [0, "Nobody's note."],
  ]);
  assert.deepEqual(bakery.sections.map(({ clues, ...x }) => ({ ...x, clues: clues.length })), [
    { title: "1.1 Clues", note: "Some prose.", clues: 2 },
    { title: "Loft", place: true, note: "Dusty.\n\nAnd hot.", clues: 0 },
    { title: "By cart", montage: true, note: "Bumpy.", clues: 0 },
  ]);
  const [lies, shouts] = bakery.sections[0].clues;
  // an older release's id is kept; a new clue goes by its row's key
  assert.deepEqual([lies.id, shouts.id, shouts.after], ["old-1", "c2", "old-1"]);
  assert.deepEqual([lies.scenes, lies.beats, shouts.scenes], [[2], ["b3"], undefined]);
  assert.deepEqual([bakery.revelation, bakery.ins, bakery.outs, bakery.leads], ["The bread is stale.", [], [2], true]);
  assert.deepEqual([mill.leads, mill.kind, mill.sections.map((x) => x.note)], [false, "The Mill", ["Flour."]]);
});

void test("the foes a beat prints fight together, and a scene's others in a fight of its own", () => {
  const [scene] = read([[1, "Part 1", { is: "scene", n: 1, foes: ["foe9"] }], [2, "Hall", { is: "beat" }], [2, "Ogre", { is: "foe", foe: "foe1" }], [0, "Not the beat's."], [2, "Rats", { is: "foe", foe: "foe2" }]]);
  assert.deepEqual(scene.fights, [{ title: "Hall", foes: ["foe1", "foe2"] }, { title: "Part 1", foes: ["foe9"] }]);
});

void test("a clue keeps whom it is for and what finding it does, and a name loses the dash before it", () => {
  const clue = clueOf("Enemies -Bakers' Guild: Warm bread costs 1 d6.", { finders: [at("name", [1, 2])], text: at("text", [3, -1]), meant: ["hero2"], costs: { morale: at("name", [6, 7]) } });
  assert.deepEqual([clue.allegiances, clue.meant, clue.costs], [["Bakers' Guild"], ["hero2"], { health: "", morale: "1d6" }]);
});
