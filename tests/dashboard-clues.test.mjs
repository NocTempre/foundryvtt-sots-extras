import { test } from "node:test";
import assert from "node:assert/strict";
import { coreOwed, finders, foundBy, freeLeads, gapsOf, heroOffers, answerAfter, keptBack, linkNames, lookWith, reachable, settled, tries, visibleClues } from "../scripts/dashboard/clue-state.mjs";
import { playersLines, writtenLeads } from "../scripts/dashboard/clue-flow.mjs";

/** @param {Partial<import("../scripts/importer/clues.mjs").Clue & {unlinked: string[]}>} c */
const clue = (c) => ({ id: "x", abilities: [], allegiances: [], general: false, core: false, together: false, text: "", ...c });
/** @type {import("../scripts/dashboard/clue-state.mjs").Hero[]} */
const HEROES = [
  { id: "a", name: "Ada", ratings: { charm: 2, luck: 1 }, allies: ["bakers"] },
  { id: "b", name: "Bo", ratings: { taunt: 1, charm: 0 }, allies: [] },
];
/** @type {Record<string, string>} */
const NAMES = { charm: "Charm", taunt: "Taunt", luck: "Luck" };

void test("a clue's own answer goes from the table's, through the other and the same one for good, back to the table's", { tags: ["@antagonist.kept-clues.21"] }, () => {
  for (const table of [true, false]) {
    const first = answerAfter(null, table);
    const second = answerAfter(first, table);
    assert.deepEqual([first, second, answerAfter(second, table)], [!table, table, null]);
  }
});

void test("a clue kept back stays so once the last hero who held it is gone", { tags: ["@antagonist.kept-clues.22"] }, () => {
  assert.equal(keptBack([], [], { kept: true }), true);
  assert.equal(keptBack([], [], {}), false);
  assert.equal(keptBack([], ["a"], {}), true);
  assert.deepEqual([[true, true], [true, false]].map((copies) => keptBack(copies, ["a"], { kept: true })), [true, false]);
});

void test("a follow-up shows once its clue is found", () => {
  const section = { title: "", clues: [clue({ id: "1" }), clue({ id: "2", after: "1" })] };
  assert.deepEqual(visibleClues(section, {}).map((c) => c.id), ["1"]);
  assert.deepEqual(visibleClues(section, { 1: {} }).map((c) => c.id), ["1", "2"]);
});

void test("finders are the heroes with a rating or the Allegiance", () => {
  assert.deepEqual(finders(clue({ abilities: ["charm"], allegiances: ["bakers"] }), HEROES, NAMES), [{ id: "a", name: "Ada", ways: [{ key: "charm", name: "Charm", rank: 2, general: false }, { key: "bakers", name: "bakers", rank: 1, general: false }] }]);
  assert.deepEqual(finders(clue({ abilities: ["charm"] }), HEROES, NAMES).map((f) => f.id), ["a"]);
  assert.equal(finders(clue({ general: true }), HEROES, NAMES).length, 2);
});

void test("a General ability finds nothing below the rating the rules ask for, whatever the clue asks", () => {
  const sneak = (/** @type {number} */ rating) => [{ id: "a", name: "Ada", ratings: { sneak: rating }, least: { sneak: 4 }, allies: [] }];
  const by = (/** @type {number} */ rating, rank = 1) => finders(clue({ abilities: ["sneak"], rank }), sneak(rating), {}).length;
  assert.deepEqual([by(3), by(4), by(4, 5), by(5, 5)], [0, 1, 0, 1]);
  const core = [{ title: "", clues: [clue({ id: "1", core: true })] }];
  assert.deepEqual([3, 4].map((n) => coreOwed(core, {}, sneak(n), ["sneak"], {})?.wild.length), [0, 1]);
});

void test("finders come highest rank first, a General ability after every rank, and the table's order where they are level", () => {
  /** @type {(id: string, points: Record<string, number>, general?: string[]) => import("../scripts/dashboard/clue-state.mjs").Hero} */
  const hero = (id, points, general = []) => ({ id, name: id, ratings: points, least: Object.fromEntries(general.map((k) => [k, 4])), allies: "bakers" in points ? ["bakers"] : [], allyRanks: points });
  const table = [hero("low", { charm: 1 }), hero("sneak", { stealth: 8 }, ["stealth"]), hero("high", { charm: 1, bakers: 3 }), hero("level", { charm: 1 })];
  const who = finders(clue({ abilities: ["charm", "stealth"], allegiances: ["bakers"] }), table, NAMES);
  assert.deepEqual(who.map((h) => h.id), ["high", "low", "level", "sneak"]);
  assert.deepEqual(who[0].ways.map((w) => w.key), ["bakers", "charm"]);
});

void test("each hero's finds are counted among the adventure's own clues", () => {
  assert.deepEqual(foundBy([clue({ id: "1" }), clue({ id: "2" }), clue({ id: "3" })], ({ id }) => /** @type {Record<string, string[]>} */ ({ 1: ["a"], 2: ["a", "b"], 3: [] })[id]), { a: 2, b: 1 });
});

void test("abilities used together need each at the table", () => {
  assert.equal(reachable(clue({ abilities: ["charm", "taunt"], together: true }), HEROES), true);
  assert.equal(reachable(clue({ abilities: ["charm", "sneak"], together: true }), HEROES), false);
  assert.equal(reachable(clue({ abilities: ["sneak"], allegiances: ["bakers"] }), HEROES), true);
});

void test("a scene owes its visible core clues, and the wild cards say who can give one", () => {
  const sections = [{ title: "", clues: [clue({ id: "1", core: true }), clue({ id: "2", core: true, after: "9" }), clue({ id: "3" })] }];
  const owed = coreOwed(sections, {}, HEROES, ["luck"], NAMES);
  assert.deepEqual(owed?.missing.map((c) => c.id), ["1"]);
  assert.deepEqual(owed.wild, [{ name: "Ada", via: "Luck" }]);
  assert.equal(coreOwed(sections, { 1: {} }, HEROES, ["luck"], NAMES), null);
});

void test("players may try the abilities someone holds of clues still unfound, and each hero's first one is their hint", () => {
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

void test("a hero's offers are the clues each of their abilities and Allegiances reaches, then the General leads", () => {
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

void test("a beat note links the people it names, longest name first, whole words only", () => {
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

void test("a follow-up of a clue that is gone, or that leads round to itself, waits on nothing", () => {
  const scenes = [{ sections: [{ clues: [clue({ id: "1" }), clue({ id: "2", after: "1" }), clue({ id: "3", after: "x" }), clue({ id: "4", after: "5" }), clue({ id: "5", after: "4" })] }] }];
  assert.deepEqual(settled(scenes)[0].sections[0].clues.map((/** @type {any} */ c) => [c.after, c.broken]), [[undefined, undefined], ["1", undefined], ["", "gone"], ["", "loop"], ["", "loop"]]);
});

void test("a clue says what it lacks", () => {
  const at = { all: new Map(), names: NAMES, placed: true, heroes: HEROES };
  assert.deepEqual(gapsOf(clue({ text: "a", abilities: ["charm"] }), at), []);
  assert.deepEqual(gapsOf(clue({}), { ...at, placed: false }), ["noText", "noFinder", "noBeat"]);
  assert.deepEqual(gapsOf(clue({ text: "a", abilities: ["odd"], after: "9", unlinked: ["Bakers"] }), at), ["unlinked", "unknown", "gone"]);
  assert.deepEqual(gapsOf(clue({ text: "a", abilities: ["luck", "taunt"], core: true }), { ...at, heroes: [{ ...HEROES[1], ratings: {} }] }), ["noOne"]);
});

void test("a free lead is there to give until it is found, and never with a condition or nothing to say", () => {
  const clues = [clue({ id: "1", general: true, text: "a" }), clue({ id: "2", general: true, text: "a", note: "after dark" }), clue({ id: "3", general: true }), clue({ id: "4", text: "a" }), clue({ id: "5", general: true, text: "a" })];
  assert.deepEqual(freeLeads(clues, {}).map((c) => c.id), ["1", "5"]);
  assert.deepEqual(freeLeads(clues, { 1: {} }).map((c) => c.id), ["5"]);
});

void test("a look gives what the hero reaches alone, and leaves the rest to the GM", () => {
  const clues = [clue({ id: "1", abilities: ["charm"], text: "a" }), clue({ id: "2", abilities: ["charm", "taunt"], together: true, text: "a" }), clue({ id: "3", abilities: ["charm"], note: "after dark", text: "a" }), clue({ id: "4", general: true, text: "a" })];
  const got = lookWith(HEROES[0], "charm", clues, {});
  assert.deepEqual([got.gives.map((c) => c.id), got.asks.map((c) => c.id)], [["1"], ["2", "3"]]);
  assert.deepEqual(lookWith(HEROES[1], "charm", clues, {}), { gives: [], asks: [] });
  assert.deepEqual(lookWith(HEROES[0], "general", clues, {}).gives, []);
});

void test("a look with a wild card leaves the scene's core clues to the GM, unless it finds one itself", () => {
  const core = clue({ id: "1", abilities: ["lore"], core: true, text: "a" });
  const own = clue({ id: "2", abilities: ["luck"], core: true, text: "a" });
  assert.deepEqual(lookWith(HEROES[0], "luck", [core], {}, [core]), { gives: [], asks: [core] });
  assert.deepEqual(lookWith(HEROES[0], "luck", [core, own], {}, [core, own]), { gives: [own], asks: [] });
  assert.deepEqual(lookWith(HEROES[0], "luck", [core], {}, [{ ...core, meant: ["b"] }]).asks, []);
  assert.deepEqual(lookWith(HEROES[1], "luck", [core], {}, [core]).asks, []);
});

void test("a clue meant for one hero is theirs alone to find, and stays off what the table shares", () => {
  const own = clue({ id: "1", abilities: ["charm", "taunt"], text: "seen", lead: "a hint", meant: ["b"] });
  assert.deepEqual(finders(own, HEROES, NAMES).map((f) => f.id), ["b"]);
  assert.deepEqual(finders({ ...own, general: true }, HEROES, NAMES).map((f) => f.id), ["b"]);
  assert.deepEqual(HEROES.map((h) => heroOffers(h, [own], {}, NAMES).length), [0, 1]);
  assert.equal(reachable({ ...own, meant: ["a"], abilities: ["taunt"] }, HEROES), false);
  assert.equal(reachable({ ...own, meant: ["b"], abilities: [], allegiances: ["bakers"] }, HEROES), false);
  assert.deepEqual(tries([{ title: "", clues: [own] }], {}, HEROES, NAMES).tries.map((x) => x.who), ["Bo"]);
  assert.deepEqual(freeLeads([clue({ id: "2", general: true, text: "x", meant: ["b"] })], {}), []);
  assert.deepEqual(writtenLeads([own], {}, {}), []);
  assert.deepEqual(playersLines([{ title: "", clues: [own] }], {}, {}, () => ""), []);
  // once it has been shown to everyone, it is theirs as any other
  assert.equal(playersLines([{ title: "", clues: [own] }], { 1: {} }, {}, () => "").length, 1);
});
