import { test } from "node:test";
import assert from "node:assert/strict";
import { fightsOf, overrun, typedScenes } from "../scripts/importer/clues.mjs";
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
    [2, "By cart", { is: "beat", key: "b4", montage: "montage1" }], [0, "Bumpy."],
    [1, "Part 2: The Mill", { is: "scene", n: 2, key: "s2", kind: at("text", [2, -1]) }], [0, "Flour."],
    [1, "Afterword", { is: "end" }], [0, "Nobody's note."],
  ]);
  assert.deepEqual(bakery.sections.map(({ clues, ...x }) => ({ ...x, clues: clues.length })), [
    { id: "b1", title: "1.1 Clues", note: "Some prose.", clues: 2 },
    { id: "row10", title: "Loft", place: true, note: "Dusty.\n\nAnd hot.", clues: 0 },
    { id: "b4", title: "By cart", montage: "montage1", note: "Bumpy.", clues: 0 },
  ]);
  const [lies, shouts] = bakery.sections[0].clues;
  // an older release's id is kept; a new clue goes by its row's key
  assert.deepEqual([lies.id, shouts.id, shouts.after], ["old-1", "c2", "old-1"]);
  assert.deepEqual([lies.scenes, lies.beats, shouts.scenes], [[2], ["b4"], undefined]);
  assert.deepEqual([bakery.revelation, bakery.ins, bakery.outs, bakery.leads], ["The bread is stale.", [], [2], true]);
  assert.deepEqual([mill.leads, mill.kind, mill.sections.map((x) => x.note)], [false, "The Mill", ["Flour."]]);
});

void test("the foes a beat prints fight together, and a scene's others in a fight of its own", () => {
  const [scene] = read([[1, "Part 1", { is: "scene", n: 1, foes: ["foe9"] }], [2, "Hall", { is: "beat" }], [2, "Ogre", { is: "foe", foe: "foe1" }], [0, "Not the beat's."], [2, "Rats", { is: "foe", foe: "foe2" }]]);
  assert.deepEqual(scene.fights, [{ title: "Hall", foes: ["foe1", "foe2"] }, { title: "Part 1", foes: ["foe9"] }]);
  // one who comes into it later says so
  const [deck] = read([[1, "Part 1", { is: "scene", n: 1 }], [2, "Deck", { is: "beat" }], [2, "Ogre", { is: "foe", foe: "foe1" }], [2, "Rats", { is: "foe", foe: "foe2", waits: true }]]);
  assert.deepEqual(deck.fights, [{ title: "Deck", foes: ["foe1", "foe2"], waits: ["foe2"] }]);
  assert.deepEqual(fightsOf(deck, new Map(["foe1", "foe2"].map((k) => [k, { uuid: k, name: k, many: null }])))[0].foes.map((f) => Boolean(f.waits)), [false, true]);
  // a beat's own from elsewhere stand with those it prints, as many as it says
  const [raid] = read([[1, "Part 1", { is: "scene", n: 1 }], [2, "Gate", { is: "beat", foes: ["foe3", "foe4"], many: { foe3: { n: { op: "number" }, perHero: true } } }], [2, "Ogre", { is: "foe", foe: "foe1" }]]);
  assert.deepEqual(raid.fights, [{ title: "Gate", foes: ["foe3", "foe4", "foe1"], many: { foe3: { n: 1, perHero: true } } }]);
});

void test("a clue keeps whom it is for and what finding it does, and a name loses the dash before it", () => {
  const clue = clueOf("Enemies -Bakers' Guild: Warm bread costs 1 d6.", { finders: [at("name", [1, 2])], text: at("text", [3, -1]), meant: ["hero2"], costs: { morale: at("name", [6, 7]) } });
  assert.deepEqual([clue.allegiances, clue.meant, clue.costs], [["Bakers' Guild"], ["hero2"], { health: "", morale: "1d6" }]);
});

void test("a list in a beat that is no clue is the beat's note, and a beat of nothing else is kept", { tags: ["@antagonist.adv-lf-core.3", "@antagonist.adv-lf-core.9", "@antagonist.adv-lf-core.14"] }, () => {
  const [scene] = read([
    SCENE,
    [2, "Prizes", { is: "beat" }], [0, "Two warm loaves.", undefined, true], [0, "One cold loaf.", undefined, true],
    [2, "Oven", { is: "beat" }], [0, "It is hot."], [0, "Charm: He blinks.", { is: "clue", finders: [at("name", 0)], text: at("text", [1, -1]) }, true], [0, "He may run.", undefined, true],
    [3, "A sidebar", { is: "skip" }], [0, "Not the beat's.", undefined, true],
  ]);
  assert.deepEqual(scene.sections.map(({ title, note, clues }) => [title, note, clues.length]), [
    ["Prizes", "\u2022 Two warm loaves.\n\n\u2022 One cold loaf.", 0],
    ["Oven", "It is hot.\n\n\u2022 He may run.", 1],
  ]);
});

void test("a clue may be named by its beat and its place in that beat's list", { tags: ["@antagonist.adv-lf-core.1"] }, () => {
  const rows = /** @type {Row[]} */ ([
    { key: "s1", is: "scene", page: 1, x: 50, y: 0, n: 1 },
    { key: "b1", is: "beat", page: 1, x: 50, y: 20 },
    { key: "c1", is: "clue", page: 1, under: "b1", nth: 2, finders: [at("name", 0)], text: at("text", [2, -1]) },
    { key: "c2", is: "clue", page: 1, under: "b1", nth: 9, finders: [at("name", 0)], text: at("text", [2, -1]) },
  ]);
  const blocks = [[1, "Part 1"], [2, "Oven"], [0, "One."], [0, "Two."], [0, "It runs on."], [0, "Charm says he means it."]].map(([level, text], i) => ({ level: Number(level), text: String(text), page: 1, x: 50, y: i * 20, ...([3, 5].includes(i) ? { bullet: "\u2022" } : {}) }));
  const [scene] = typedScenes(blocks, rows, (_row, own) => (op) => runOp(op, [], undefined, own), ABILITIES);
  assert.deepEqual(scene.sections.map((x) => [x.note, x.clues.map((c) => [c.id, c.abilities, c.text])]), [["One.\n\n\u2022 Two.\n\nIt runs on.", [["c1", ["charm"], "he means it."]]]]);
});

void test("a foe printed under a later beat fights where its row says, and the prose stays with the later beat", () => {
  const [scene] = read([
    SCENE,
    [2, "Oven", { is: "beat", key: "b1" }], [0, "It is hot."],
    [2, "Another way", { is: "beat", key: "b2" }], [0, "It is cold."], [3, "Ogre", { is: "foe", key: "f1", foe: "foe1", back: "b1", takes: 0 }], [0, "He sleeps.", { is: "text", key: "t1" }],
  ]);
  assert.deepEqual(scene.fights, [{ title: "Oven", foes: ["foe1"] }]);
  assert.equal(scene.sections[1].note, "It is cold.\n\nHe sleeps.");
});

void test("a beat's prose goes on after a sidebar, a stat block or a clue, and one that takes too much is named", () => {
  /** @type {Line[]} */
  const lines = [
    SCENE,
    [2, "Oven", { is: "beat", key: "b1" }], [0, "It is hot."],
    [3, "A sidebar", { is: "skip", key: "k1", takes: 1 }], [0, "The sidebar's."], [0, "He may run.", { is: "text", key: "t1" }],
    [3, "Ogre", { is: "foe", key: "f1", foe: "foe1", takes: 0 }], [0, "Charm: He blinks.", { is: "clue", key: "c1", finders: [at("name", 0)], text: at("text", [1, -1]) }, true], [0, "Then he sleeps."],
    [3, "The party", { is: "beat", key: "b2" }], [0, "All dance."], [0, "He wakes.", { is: "text", key: "t2", back: "b1" }, true], [0, "He yawns."],
    [2, "Yard", { is: "beat", key: "b3" }], [0, "It rains."],
  ];
  assert.deepEqual(read(lines)[0].sections.map(({ id, note, clues }) => [id, note, clues.length]), [
    ["b1", "It is hot.\n\nHe may run.\n\nThen he sleeps.\n\n\u2022 He wakes.\n\nHe yawns.", 1],
    ["b2", "All dance.", 0],
    ["b3", "It rains.", 0],
  ]);
  const over = (/** @type {Line[]} */ some) => overrun(some.map(([level, text], i) => ({ level, text, page: 1, x: 50, y: i * 20 })), some.flatMap(([, , row], i) => (row ? [/** @type {Row} */ ({ key: `row${i}`, page: 1, x: 50, y: i * 20, ...row })] : [])));
  assert.deepEqual(over(lines), []);
  // without the row that says where the prose goes on, the sidebar takes it too
  assert.deepEqual(over(lines.map((line) => (line[2]?.key === "t1" ? [line[0], line[1]] : line))), ["k1"]);
});
