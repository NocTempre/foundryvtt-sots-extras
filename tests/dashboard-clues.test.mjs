import { test } from "node:test";
import assert from "node:assert/strict";
import { coreOwed, finders, heroOffers, linkNames, reachable, tries, visibleClues } from "../scripts/dashboard/clue-state.mjs";

/** @param {Partial<import("../scripts/importer/clues.mjs").Clue>} c */
const clue = (c) => ({ id: "x", abilities: [], allegiances: [], general: false, core: false, together: false, text: "", ...c });
/** @type {import("../scripts/dashboard/clue-state.mjs").Hero[]} */
const HEROES = [
  { id: "a", name: "Ada", ratings: { charm: 2, luck: 1 }, allies: ["bakers"] },
  { id: "b", name: "Bo", ratings: { taunt: 1, charm: 0 }, allies: [] },
];
/** @type {Record<string, string>} */
const NAMES = { charm: "Charm", taunt: "Taunt", luck: "Luck" };

test("a follow-up shows once its clue is found", () => {
  const section = { title: "", clues: [clue({ id: "1" }), clue({ id: "2", after: "1" })] };
  assert.deepEqual(visibleClues(section, {}).map((c) => c.id), ["1"]);
  assert.deepEqual(visibleClues(section, { 1: {} }).map((c) => c.id), ["1", "2"]);
});

test("finders are the heroes with a rating or the Allegiance", () => {
  assert.deepEqual(finders(clue({ abilities: ["charm"], allegiances: ["bakers"] }), HEROES, NAMES), [{ id: "a", name: "Ada", via: ["Charm", "bakers"] }]);
  assert.deepEqual(finders(clue({ abilities: ["charm"] }), HEROES, NAMES).map((f) => f.id), ["a"]);
  assert.equal(finders(clue({ general: true }), HEROES, NAMES).length, 2);
});

test("abilities used together need each at the table", () => {
  assert.equal(reachable(clue({ abilities: ["charm", "taunt"], together: true }), HEROES), true);
  assert.equal(reachable(clue({ abilities: ["charm", "sneak"], together: true }), HEROES), false);
  assert.equal(reachable(clue({ abilities: ["sneak"], allegiances: ["bakers"] }), HEROES), true);
});

test("a scene owes its visible core clues, and the wild cards say who can give one", () => {
  const sections = [{ title: "", clues: [clue({ id: "1", core: true }), clue({ id: "2", core: true, after: "9" }), clue({ id: "3" })] }];
  const owed = coreOwed(sections, {}, HEROES, ["luck"], NAMES);
  assert.deepEqual(owed?.missing.map((c) => c.id), ["1"]);
  assert.deepEqual(owed?.wild, [{ name: "Ada", via: "Luck" }]);
  assert.equal(coreOwed(sections, { 1: {} }, HEROES, ["luck"], NAMES), null);
});

test("players may try the abilities someone holds of clues still unfound, and each hero's first one is their hint", () => {
  const sections = [{ title: "S", clues: [
    clue({ id: "a", abilities: ["charm"], core: true }),
    clue({ id: "b", abilities: ["vigilance", "charm"] }),
    clue({ id: "c", abilities: ["lore"], after: "a" }),
    clue({ id: "e", abilities: ["nobody"] }),
    clue({ id: "d", general: true }),
  ] }];
  /** @type {import("../scripts/dashboard/clue-state.mjs").Hero[]} */
  const heroes = [{ id: "h1", name: "One", ratings: { vigilance: 1 }, allies: [] }, { id: "h2", name: "Two", ratings: { charm: 2, vigilance: 1 }, allies: [] }];
  const got = tries(/** @type {any} */ (sections), { b: {} }, heroes, { charm: "Charm" });
  assert.deepEqual(got.tries, [{ key: "charm", name: "Charm", who: "Two" }]);
  assert.deepEqual(got.hints, { h2: "Charm" });
});

test("a hero's offers are the clues each of their abilities and Allegiances reaches, then the General leads", () => {
  const clues = [
    clue({ id: "1", abilities: ["charm"] }),
    clue({ id: "2", abilities: ["charm", "taunt"], together: true }),
    clue({ id: "3", allegiances: ["bakers"] }),
    clue({ id: "4", abilities: ["taunt"] }),
    clue({ id: "5", general: true }),
    clue({ id: "6", abilities: ["charm"] }),
  ];
  const offers = heroOffers(HEROES[0], clues, { 6: {} }, NAMES);
  assert.deepEqual(offers.map((o) => [o.key, o.rating, o.clues.map((x) => x.clue.id)]), [["charm", 2, ["1", "2"]], ["ally:bakers", null, ["3"]], ["general", null, ["5"]]]);
  assert.deepEqual(offers[0].clues[1].needs, ["Taunt"]);
  assert.deepEqual(heroOffers(HEROES[1], clues, {}, NAMES).map((o) => o.key), ["taunt", "general"]);
});

test("a beat note links the people it names, longest name first, whole words only", () => {
  const people = [
    { uuid: "Actor.a", name: "Mara Venn" },
    { uuid: "Actor.b", name: "Captain Mara Venn" },
    { uuid: "Actor.c", name: "Ox" },
    { uuid: "Actor.d", name: "Tobin" },
  ];
  const html = linkNames("Captain Mara Venn hails Tobin.\nTobinson <waits>.\n\nMara Venn & Ox", people);
  assert.equal(html, "<p>@UUID[Actor.b]{Captain Mara Venn} hails @UUID[Actor.d]{Tobin}.<br>Tobinson &#60;waits&#62;.</p><p>@UUID[Actor.a]{Mara Venn} &#38; Ox</p>");
  assert.equal(linkNames("Plain.", []), "<p>Plain.</p>");
});
