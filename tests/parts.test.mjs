import assert from "node:assert/strict";
import { test } from "node:test";
import { awayFrom, beatAsksFrom, gridFrom, rewardsFrom, tablesFrom, unreadRewards, withRooms } from "../scripts/importer/parts.mjs";

/** An op that stands for what it reads; one that names no page reads its row's. */
const at = (/** @type {any} */ said, page = 0) => /** @type {any} */ ({ op: "text", said, ...(page ? { page } : {}) });
const read = (/** @type {any} */ op) => (op.said === "page" ? op.page : op.said);

void test("a table to roll on keeps each number's span, and its words are plain", () => {
  const [table] = tablesFrom([{ key: "table1", page: 7, name: at("Weather"), rows: [{ from: 1, text: at("Rain\n& hail") }, { from: 2, to: 6, text: at("page") }] }], read);
  assert.deepEqual(table, { key: "table1", name: "Weather", rows: [{ key: "r1", from: 1, html: "<p>Rain &#38; hail</p>" }, { key: "r2", from: 2, to: 6, html: "<p>7</p>" }] });
});

void test("a foe another book prints says which book and page", () => {
  assert.deepEqual(awayFrom([{ key: "standin1", page: 9, of: "bakers.foe4", name: at("page"), at: at(31) }], read, (id) => id.toUpperCase()), [{ key: "standin1", of: "bakers.foe4", name: "9", page: "BAKERS p. 31" }]);
});

void test("a reward keeps what it is for, and one with no condition goes to everyone", () => {
  assert.deepEqual(rewardsFrom([{ kind: "favor", n: at(1), name: at("Bakers"), when: at("If the oven\nis lit") }, { kind: "advance", n: at(null) }], read), [
    { kind: "favor", all: true, n: 1, name: "Bakers", when: "If the oven is lit" },
    { kind: "advance", all: true, n: 0, when: "" },
  ]);
});

void test("rewards an import read as nothing are read again, and what the GM left stays", () => {
  assert.deepEqual([undefined, [{ n: 0 }, { n: 0 }], [{ n: 0 }, { n: 2 }], []].map(unreadRewards), [true, true, false, false]);
});

void test("a reward the heroes share goes to nobody until the GM says who holds it", { tags: ["@antagonist.adv-lf-core.4", "@antagonist.adv-lf-core.17"] }, () => {
  assert.deepEqual(rewardsFrom([/** @type {any} */ ({ kind: "wealth", n: at(6), one: true })], read), [{ kind: "wealth", all: false, who: [], n: 6, when: "" }]);
});

void test("a map's room joins the beat that tells of it, and one no beat tells of comes after them", () => {
  const map = { art: "art1", scenes: ["scene1"], rooms: [{ key: "room1", name: at("Oven"), n: at("1."), x: 150, y: 100, beat: "beat2" }, { key: "room2", name: at("Cellar"), x: 200, y: 300, beat: null }], ways: [{ a: "room1", b: "room2", needs: ["clue1"] }] };
  const beats = [{ id: "beat1", title: "Opening", clues: [] }, { id: "beat2", title: "The oven", clues: ["clue1"] }, { id: "beat3", title: "Fire", clues: [] }, { id: "beat4", title: "Smoke", clues: [], either: true }];
  const cut = { x0: 100, y0: 100, x1: 200, y1: 300 };
  const { sections, ways } = withRooms(beats, map, cut, read, "beat1");
  assert.deepEqual(sections.map(({ id, title, clues, n, place, spot }) => [id, title, clues.length, n, place, spot]), [
    ["beat1", "Opening", 0, undefined, undefined, undefined],
    ["beat2", "The oven", 1, "1", true, { x: 50, y: 0 }],
    ["room2", "Cellar", 0, "", true, { x: 100, y: 100 }],
    ["beat3", "Fire", 0, undefined, undefined, undefined],
    ["beat4", "Smoke", 0, undefined, undefined, undefined],
  ]);
  assert.deepEqual(ways, [{ a: "beat2", b: "room2", note: "", needs: ["clue1"] }]);
  // a scene whose text has none of the beats takes every room, after its opening
  assert.deepEqual(withRooms([beats[0], beats[2]], map, cut, read, "beat1").sections.map((x) => x.id), ["beat1", "room1", "room2", "beat3"]);
});

void test("a printed table is a line a row in a note, and a table on its page", () => {
  assert.deepEqual(gridFrom([[at("Name"), at("Trait")], [at("Ada"), at("")]], read), {
    note: "Name \u00b7 Trait\n\nAda",
    html: "<table><tr><th>Name</th><th>Trait</th></tr><tr><td>Ada</td><td></td></tr></table>",
  });
});

void test("a chase keeps its page's numbers, one entry for each of several, and what the page leaves out unsaid", () => {
  const [{ chase }] = beatAsksFrom([{ kind: "chase", keys: [], chase: {
    rules: [{ rule: "back", on: "a", n: at(10), tests: at(7), times: 1 }, { rule: "key", on: "b", key: at("malus") }, { rule: "diff", on: "all" }],
    people: [{ who: "foe1", side: "b", many: at(2) }, { who: "party", side: "a", bolt: true }],
  } }], read);
  assert.deepEqual(chase?.rules.map((x) => [x.rule, x.on, x.n, x.tests, x.times, x.key]), [["back", "a", 10, 7, 1, ""], ["key", "b", null, null, null, "malus"], ["diff", "all", null, null, null, ""]]);
  assert.deepEqual(chase.people.map((p) => [p.id, p.who, p.side, p.bolt]), [["foe1", "foe1", "b", false], ["foe1.2", "foe1", "b", false], ["party", "party", "a", true]]);
});

void test("what a beat asks keeps its page's numbers, and a bare modifier is a die's", () => {
  const asks = beatAsksFrom([{ kind: "each", name: at("Hot\noven"), keys: [at("athletics")], difficulty: at(5), damage: at("+2"), track: "morale", ends: { key: at("morale"), n: at(3) } }], read);
  assert.deepEqual(asks.map((a) => [a.id, a.name, a.keys, a.difficulty, a.damage, a.track, a.endsKey, a.endsAt]), [["ask1", "Hot oven", ["athletics"], 5, "d+2", "morale", "morale", 3]]);
});
