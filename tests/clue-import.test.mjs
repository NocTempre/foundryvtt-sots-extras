import { test } from "node:test";
import assert from "node:assert/strict";
import { clueHead, foesByScene, typedScenes } from "../scripts/importer/clues.mjs";

const ABILITIES = [
  { key: "charm", name: "Charm", group: "Social" },
  { key: "taunt", name: "Taunt", group: "Social" },
  { key: "citys-secrets", name: "City’s Secrets", group: "Thief" },
  { key: "laws", name: "Laws & Traditions", group: "Sentinel" },
  { key: "know", name: "Know Monstrosities", group: "Warrior" },
  { key: "know-x", name: "Know", group: "Warrior" },
];
const PATTERNS = { scene: "^Scene (\\d+)", general: "General Lead(?: \\([^)]*\\))?", core: "\\[core\\]", ally: "Ally", follow: "»", any: "Any (\\w+) ability" };

test("a clue's head names who finds it", () => {
  assert.deepEqual(clueHead("Charm or Ally: Bakers [core]: The bread is warm.", ABILITIES, PATTERNS), { abilities: ["charm"], allegiances: ["Bakers"], general: false, core: true, together: false, text: "The bread is warm." });
  // the longest name wins, a dropped possessive and "and" still match
  assert.deepEqual(clueHead("Know Monstrosities, City Secrets, or Laws and Traditions: Owls.", ABILITIES, PATTERNS)?.abilities, ["know", "citys-secrets", "laws"]);
  assert.deepEqual(clueHead("Any Social ability: Gossip.", ABILITIES, PATTERNS)?.abilities, ["charm", "taunt"]);
  assert.equal(clueHead("Taunt (only if asked): A name.", ABILITIES, PATTERNS)?.note, "only if asked");
  assert.deepEqual(clueHead("General Lead (anyone) [core]: Mud on the stairs.", ABILITIES, PATTERNS), { abilities: [], allegiances: [], general: true, core: true, together: false, text: "Mud on the stairs." });
  // the book's notes for the GM come apart from what players may see
  assert.deepEqual(clueHead("Taunt: He blinks [he lies]. Twice [see p. 3].", ABILITIES, PATTERNS), { abilities: ["taunt"], allegiances: [], general: false, core: false, together: false, text: "He blinks. Twice.", gm: "he lies; see p. 3" });
  assert.equal(clueHead("Charm and Taunt [core]: Both at once.", ABILITIES, PATTERNS)?.together, true);
  assert.equal(clueHead("Charming people always smile.", ABILITIES, PATTERNS), null);
  assert.equal(clueHead("Flight: the beast flies.", ABILITIES, PATTERNS), null);
});

test("scenes gather clues by section, follow-ups under their clue", () => {
  const scenes = typedScenes(
    [
      { level: 1, text: "Before" },
      { level: 0, text: "Charm: not in a scene.", bullet: "•" },
      { level: 1, text: "Scene 1: The Bakery" },
      { level: 2, text: "Clues" },
      { level: 0, text: "Some prose." },
      { level: 0, text: "Charm [core]: The baker lies.", bullet: "•" },
      { level: 3, text: "A sidebar" },
      { level: 2, text: "Ogre, a Brute" },
      { level: 0, text: "Taunt: He shouts.", bullet: "»" },
      { level: 2, text: "Empty" },
      { level: 1, text: "Scene 2: The Mill" },
      { level: 0, text: "General Lead: Flour.", bullet: "•" },
      { level: 1, text: "Afterword" },
      { level: 0, text: "Charm: after the scenes.", bullet: "•" },
    ],
    ABILITIES,
    PATTERNS,
    ["Ogre"],
  );
  assert.deepEqual(scenes.map((s) => [s.n, s.sections.map((x) => x.title)]), [[1, ["Clues"]], [2, ["Scene 2: The Mill"]]]);
  const [lies, shouts] = scenes[0].sections[0].clues;
  assert.equal(lies.core, true);
  assert.equal(shouts.after, lies.id);
  assert.equal(scenes[1].sections[0].clues[0].general, true);
  // a book with one bullet for every clue has no follow-ups
  const plain = { ...PATTERNS, follow: undefined };
  const even = typedScenes([{ level: 1, text: "Scene 1: X" }, { level: 0, text: "Charm [core]: One.", bullet: "•" }, { level: 0, text: "Taunt: Two.", bullet: "•" }], ABILITIES, plain);
  assert.deepEqual(even[0].sections[0].clues.map((c) => c.after), [undefined, undefined]);
  // an id comes from the clue itself, so text read better elsewhere does not move it
  assert.match(lies.id, /^s1-[0-9a-z]+$/);
  const again = typedScenes([{ level: 1, text: "Scene 1: X" }, { level: 0, text: "Prose that the reader now catches." }, { level: 0, text: "Charm [core]: The baker lies.", bullet: "\u2022" }], ABILITIES, PATTERNS);
  assert.equal(again[0].sections[0].clues[0].id, lies.id);
});

test("a scene brings the foes printed within its pages", () => {
  const scenes = [
    { n: 1, title: "", from: 5, sections: [] },
    { n: 2, title: "", from: 8, sections: [] },
  ];
  const foes = [
    { id: "early", page: 3, name: "Hag" },
    { id: "ogre", page: 6, name: "Ogre" },
    { id: "troll", page: 9, name: "Troll" },
    { id: "last", page: 12, name: "Imp" },
  ];
  // the hag's statblock is printed before the scenes, and Scene 2 keeps naming her
  const hag = "The Hag waits. The Hag smiles. The Hag sings. The Hag laughs. The Hag leaves.";
  const blocks = [
    { level: 1, text: "Scene 1: A" },
    { level: 0, text: "The Hag is gone [the Hag, the Hag, the Hag, the Hag]." },
    // clues that speak of her do not bring her
    { level: 0, text: `Charm: ${hag}`, bullet: "\u2022" },
    { level: 1, text: "Scene 2: B" },
    { level: 0, text: hag },
  ];
  assert.deepEqual(foesByScene(scenes, foes, 12, blocks, /^Scene (\d+)/), { 1: ["ogre"], 2: ["early", "troll", "last"] });
});

test("a scene's revelation is the first paragraph under the heading the book gives it", () => {
  const scenes = typedScenes(
    [
      { level: 1, text: "Scene 1: The Bakery" },
      { level: 2, text: "Reveals?" },
      { level: 0, text: "The bread is stale." },
      { level: 0, text: "A second paragraph." },
      { level: 0, text: "Charm: The baker lies.", bullet: "\u2022" },
      { level: 1, text: "Scene 2: The Mill" },
      { level: 0, text: "Charm: Flour.", bullet: "\u2022" },
    ],
    ABILITIES,
    { ...PATTERNS, revelation: "Reveals\\?" },
  );
  assert.equal(scenes[0].revelation, "The bread is stale.");
  assert.equal(scenes[1].revelation, undefined);
});

test("a core tag in brackets is not read as a condition", () => {
  const patterns = { ...PATTERNS, core: "\\(core lead(?:,\\s*([^)]*))?\\)" };
  const read = (line) => { const c = clueHead(line, ABILITIES, patterns); return [c?.core, c?.note]; };
  assert.deepEqual(read("Charm (core lead): Bread."), [true, undefined]);
  assert.deepEqual(read("Charm (core lead, at night): Bread."), [true, "at night"]);
  assert.deepEqual(read("Charm (at night): Bread."), [false, "at night"]);
  assert.deepEqual(clueHead("Charm or Ally: Bakers (core lead): Bread.", ABILITIES, patterns)?.allegiances, ["Bakers"]);
});

test("the rooms a scene goes round are places, past a map's headings and up to a statblock", () => {
  const scenes = typedScenes(
    [
      { level: 1, text: "Scene 1: The Mill" },
      { level: 2, text: "1.2 Look Round" },
      { level: 0, text: "Top down." },
      { level: 0, text: "Loft: Dusty." },
      { level: 0, text: "Charm: Flour.", bullet: "\u2022" },
      { level: 2, text: "A Map" },
      { level: 0, text: "KEY 1. Sack" },
      { level: 0, text: "Charm: More flour.", bullet: "\u2022" },
      { level: 0, text: "Grinding Room: Loud." },
      { level: 0, text: "And hot." },
      { level: 2, text: "1.3 Leave by Montage" },
      { level: 0, text: "Yard: Not a room." },
    ],
    ABILITIES,
    { ...PATTERNS, places: { within: "^1\\.2 ", next: "^\\d+\\.\\d", name: "^(\\p{Lu}[\\p{L}-]+(?: \\p{Lu}\\p{L}+)?): " } },
  );
  assert.deepEqual(scenes[0].sections.map((x) => [x.title, x.place ?? false, x.note, x.clues.length]), [
    ["1.2 Look Round", false, "Top down.", 0],
    ["Loft", true, "Dusty.", 2],
    ["Grinding Room", true, "Loud.\n\nAnd hot.", 0],
    ["1.3 Leave by Montage", false, "Yard: Not a room.", 0],
  ]);
  assert.deepEqual(scenes[0].sections.map((x) => x.montage ?? false), [false, false, false, true]);
});

test("a clue leads where its GM note says: another scene, or a beat of its own", () => {
  const read = (/** @type {string|undefined} */ path) =>
    typedScenes(
      [
        { level: 1, text: "Scene 1: The Bakery" },
        { level: 2, text: "1.1 The Oven" },
        { level: 0, text: "Charm: Flour. [This is a path to Scene 2, p. 4; see p. 9]", bullet: "•" },
        { level: 0, text: "Taunt: Ash. [Another path to Scene 1.3, p. 2]", bullet: "•" },
        { level: 0, text: "Charm: Crumbs. [Remember this in Scene 2]", bullet: "•" },
        { level: 0, text: "Charm: Salt. [This is a path to Scene 9]", bullet: "•" },
        { level: 2, text: "1.3 The Cellar" },
        { level: 0, text: "Dark." },
        { level: 1, text: "Scene 2: The Mill" },
        { level: 0, text: "Charm: Grain.", bullet: "•" },
      ],
      ABILITIES,
      { ...PATTERNS, path },
    )[0].sections[0].clues.map((c) => [c.scenes, c.beats]);
  // a scene only mentioned, or one the book does not have, is no link
  assert.deepEqual(read("path to Scene (\\d+)(?:\\.(\\d+))?"), [[[2], undefined], [undefined, ["b2"]], [undefined, undefined], [undefined, undefined]]);
  assert.deepEqual(read(undefined), Array(4).fill([undefined, undefined]));
});
