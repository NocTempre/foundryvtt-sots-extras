import assert from "node:assert/strict";
import { test } from "node:test";
import { MOST, changed, keepsFound, layout, standing, threadKey, threadsOf } from "../scripts/dashboard/board-math.mjs";
import { boardOf } from "../scripts/dashboard/clue-flow.mjs";
import { route } from "../scripts/dashboard/route-math.mjs";

/** @param {Partial<import("../scripts/importer/clues.mjs").Clue>} c */
const clue = (c) => ({ id: "x", abilities: [], allegiances: [], general: false, core: false, together: false, text: "", ...c });
const say = { core: false, from: (/** @type {any} */ _c, /** @type {string} */ title) => `More from ${title}`, who: (/** @type {string} */ id) => ({ a: "Ada" })[id] ?? "" };
const as = { id: "new", by: "Ada" };

void test("the board holds what is found, and says nothing of what is not", () => {
  const scenes = [
    { n: 1, sections: [{ title: "The body", clues: [clue({ id: "one", text: "Learned" }), clue({ id: "two", text: "SECRET", gm: "SECRET" }), clue({ id: "three", text: "SECRET" }), clue({ id: "four", text: "SECRET", after: "one" })] }] },
    { n: 2, sections: [{ title: "The boat", clues: [clue({ id: "five", text: "Also learned", also: ["one", "four"] })] }] },
  ];
  const got = boardOf(scenes, { one: { by: "a" }, five: {} }, { two: true, three: true }, say);
  assert.deepEqual(got.cards, [
    { id: "one", scene: 1, text: "Learned", by: "Ada", known: true },
    { id: "two", scene: 1, text: "More from The body", by: "", known: false },
    { id: "five", scene: 2, text: "Also learned", by: "", known: true },
  ]);
  assert.deepEqual(got.links, [["one", "five"]]);
  assert.doesNotMatch(JSON.stringify(got), /SECRET|three|four/u);
});

void test("a card keeps its id from lead to clue, so a thread on it stays", () => {
  const scenes = [{ n: 1, sections: [{ title: "x", clues: [clue({ id: "one", lead: "A scent", text: "Whose" })] }] }];
  assert.equal(boardOf(scenes, {}, { one: true }, say).cards[0].id, boardOf(scenes, { one: {} }, {}, say).cards[0].id);
});

void test("the board tells of a core clue only where the players may know, and the GM of each", () => {
  const scenes = [{ n: 1, sections: [{ title: "x", clues: [clue({ id: "one", text: "A", core: true }), clue({ id: "two", text: "B", core: true, showCore: true }), clue({ id: "three", text: "C" })] }] }];
  const coresOf = (/** @type {boolean} */ core) => boardOf(scenes, { one: {}, two: {}, three: {} }, {}, { ...say, core });
  assert.deepEqual(coresOf(false).cards.map((c) => c.core ?? false), [false, true, false]);
  assert.deepEqual(coresOf(true).cards.map((c) => c.core ?? false), [true, true, false]);
  assert.deepEqual(coresOf(false).cores, ["one", "two"]);
});

void test("the rewards stand last, tied to nothing, and one that waits for much is tall enough to say it", () => {
  const reward = { id: "r", scene: 1, text: "Wealth: 3", foot: "", open: true, shown: false, secret: false };
  const cards = standing({ cards: [card("a")] }, [], [], [reward, { ...reward, id: "s", foot: "x".repeat(100), secret: true }]);
  assert.deepEqual(cards.map((c) => [c.id, c.kind, Boolean(c.loose)]), [["a", "clue", false], ["r", "reward", true], ["s", "reward", true]]);
  const [, short, long] = layout(cards).boxes;
  assert.ok(long.h > short.h + 80);
});

const card = (/** @type {string} */ id, scene = 1) => ({ id, scene, text: id, by: "", known: true });

void test("players tie, note and cut threads, whichever end comes first", () => {
  const board = { cards: [card("a"), card("b")] };
  const tied = changed(board, { do: "tie", a: "b", b: "a" }, as);
  assert.deepEqual(threadsOf(tied ?? {}).map((x) => x.ends), [["a", "b"]]);
  assert.equal(changed(tied ?? {}, { do: "tie", a: "a", b: "b" }, as), null);
  const noted = changed(tied ?? {}, { do: "say", a: "a", b: "b", text: "x".repeat(500) }, as);
  assert.equal(threadsOf(noted ?? {})[0].note.length, MOST.thread);
  assert.deepEqual(changed(noted ?? {}, { do: "cut", a: "a", b: "b" }, as)?.threads, {});
});

void test("what a seat sends about nothing there changes nothing", () => {
  const board = { cards: [card("a")] };
  for (const change of [null, {}, { do: "tie", a: "a", b: "a" }, { do: "tie", a: "a", b: "gone" }, { do: "cut", a: "a", b: "b" }, { do: "edit", id: "a", text: "no" }, { do: "edit", id: "toString", text: "no" }, { do: "erase", id: "a" }, { do: "write", scene: "1", text: "x" }]) assert.equal(changed(board, change, as), null);
});

void test("a written card goes with its threads; clues taken off the board come back with theirs", () => {
  const written = changed({ cards: [card("a"), card("b")] }, { do: "write", scene: 1, text: " Who gains? " }, as) ?? {};
  assert.deepEqual(written.notes, { new: { scene: 1, text: "Who gains?", by: "Ada" } });
  const both = changed(changed(written, { do: "tie", a: "a", b: "new" }, as) ?? {}, { do: "tie", a: "a", b: "b" }, as) ?? {};
  assert.deepEqual(standing({ ...both, give: false }).map((c) => c.id), ["new"]);
  assert.deepEqual(threadsOf({ ...both, give: false }), []);
  assert.equal(threadsOf(both).length, 2);
  assert.deepEqual(Object.keys(changed(both, { do: "erase", id: "new" }, as)?.threads ?? {}), [threadKey("a", "b")]);
});

void test("a clue kept back takes its lead's place on the seats that see it, or stands loose and last in its scene", () => {
  const board = { cards: [{ ...card("a"), known: false }, card("b")], notes: { n: { scene: 1, text: "n", by: "Ada" } }, threads: { [threadKey("a", "b")]: { note: "" } } };
  const kept = [{ id: "a", scene: 1, text: "answer", by: "Ada" }, { id: "k", scene: 1, text: "other", by: "Ada, Bo" }];
  const seen = standing(board, kept);
  assert.deepEqual(seen.map((c) => [c.id, c.kind, Boolean(c.loose)]), [["a", "kept", false], ["b", "clue", false], ["n", "note", false], ["k", "kept", true]]);
  assert.deepEqual(standing(board).map((c) => c.text), ["a", "b", "n"]);
  assert.deepEqual(standing({ ...board, give: false }, kept).map((c) => c.id), ["n"]);
  assert.deepEqual(standing({ cards: [card("a")] }, kept.slice(0, 1)).map((c) => c.kind), ["clue"]);
  assert.equal(changed(board, { do: "tie", a: "k", b: "b" }, as), null);
  const [own, shared] = [layout(seen), layout(standing(board))];
  assert.ok(own.boxes[0].h > shared.boxes[0].h);
});

void test("finders keep new clues while the switch is on and found clues go on the board", () => {
  assert.deepEqual([{}, { keep: true }, { keep: true, give: false }].map(keepsFound), [false, true, false]);
});

void test("the GM's links show only while they are switched on, and not over a player's own", () => {
  const board = { cards: [card("a"), card("b"), card("c")], links: /** @type {[string, string][]} */ ([["a", "b"], ["b", "c"]]), threads: { [threadKey("a", "b")]: { note: "" } } };
  assert.deepEqual(threadsOf(board).map((x) => x.mine), [true]);
  assert.deepEqual(threadsOf({ ...board, auto: true }).map((x) => x.mine), [true, false]);
});

/** Every point of a path, a cell apart, with the way it runs there. */
function stretches(/** @type {string} */ d) {
  const nums = [...d.matchAll(/[MLQ](?<line>[\d. -]+)|A6 6 0 0 \d (?<arc>[\d. -]+)/gu)].map((m) => (m.groups?.line ?? m.groups?.arc ?? "").trim().split(/ /u).map(Number).slice(-2));
  return nums.slice(1).map((p, i) => [nums[i], p]);
}
const full = (/** @type {number} */ n, /** @type {number} */ scenes) => layout(Array.from({ length: n }, (_, i) => ({ id: String(i), scene: 1 + (i % scenes) })));

void test("no thread runs through a card, and each ends at its pins", () => {
  const { w, h, boxes } = full(12, 3);
  const pairs = /** @type {[number, number][]} */ ([[0, 4], [1, 11], [2, 6], [3, 8], [5, 9], [0, 7]]);
  const paths = route({ w, h, top: 36 }, boxes, pairs);
  paths.forEach((p, i) => {
    assert.ok(p.d, `thread ${i} has a way`);
    for (const [[ax, ay], [bx, by]] of stretches(p.d)) for (const c of boxes) assert.ok(Math.max(ax, bx) <= c.x || Math.min(ax, bx) >= c.x + c.w || Math.max(ay, by) <= c.y || Math.min(ay, by) >= c.y + c.h, `thread ${i} is clear of the cards`);
    const [first, last] = [stretches(p.d)[0][0], stretches(p.d).at(-1)?.[1] ?? [0, 0]];
    for (const [[x, y], c] of /** @type {const} */ ([[first, boxes[pairs[i][0]]], [last, boxes[pairs[i][1]]]])) assert.ok(Math.abs(x - (c.x + c.w / 2)) <= 12 && Math.abs(y - c.y) <= 12);
  });
});

void test("threads go round one another, and bump only where there is no way round", () => {
  const at = (/** @type {number} */ x, /** @type {number} */ y) => ({ x, y, w: 48, h: 48 });
  const open = route({ w: 480, h: 480, top: 0 }, [at(48, 216), at(384, 216), at(216, 48), at(216, 384)], [[0, 1], [2, 3]]);
  assert.equal(open.reduce((n, p) => n + p.bumps, 0), 0);
  // a wall of cards leaves one lane each way
  const wall = [at(24, 60), at(156, 60), at(24, 156), at(156, 156)];
  const crossed = route({ w: 228, h: 228, top: 36 }, wall, [[0, 3], [1, 2]]);
  assert.ok(crossed.every((p) => p.d));
  assert.ok(crossed.reduce((n, p) => n + p.bumps, 0) <= 1);
});

void test("a full board is drawn the same each time, every thread with a way", () => {
  const { w, h, boxes } = full(33, 6);
  const pairs = Array.from({ length: 20 }, (_, i) => /** @type {[number, number]} */ ([i, (i * 7 + 13) % 33])).filter(([a, b]) => a !== b);
  const paths = route({ w, h, top: 36 }, boxes, pairs);
  assert.ok(paths.every((p) => p.d));
  assert.deepEqual(route({ w, h, top: 36 }, boxes, pairs), paths);
});
