import { test } from "node:test";
import assert from "node:assert/strict";
import { pairKey } from "../scripts/rules/fight-math.mjs";
import { apart, back, fieldOf, fits, groupOf, isLocked, level, maybe, meet, metresOf, move, odd, standWith, sumBand, takeAlong, toggleLink, within } from "../scripts/rules/range-math.mjs";

/** @typedef {import("../scripts/rules/range-math.mjs").Around} Around */
/** @typedef {import("../scripts/rules/range-math.mjs").Field} Field */

const METRES = metresOf([null, 8, 30, 90, 400]);
const around = (/** @type {number} */ heroes, /** @type {number} */ foes, /** @type {Partial<Around>} */ over = {}) => /** @type {Around} */ ({
  people: [...Array.from({ length: heroes }, (_, i) => ({ id: `h${i}`, side: "hero" })), { id: "a", side: "ally" }, ...Array.from({ length: foes }, (_, i) => ({ id: `f${i}`, side: "foe" }))],
  up: "h0", at: "1.0", placing: false, bands: 5, metres: METRES, far: 2, ...over,
});
const at = (/** @type {Field} */ f, /** @type {string} */ x, /** @type {string} */ y) => f.ranges[pairKey(x, y)] ?? 0;
/** The foes at one band, the heroes and their ally said to be in the second from each other. */
function start(/** @type {Around} */ w, n = 3) {
  const own = w.people.filter((p) => p.side !== "foe").map((p) => p.id);
  const ranges = Object.fromEntries(own.flatMap((a, i) => own.slice(i + 1).map((b) => [pairKey(a, b), 2])));
  return apart(fieldOf({ ranges }), w, n);
}

void test("two are never farther apart than the way round by a third, and may be nearer", () => {
  assert.equal(sumBand(METRES, 1, 1), 2);
  assert.equal(sumBand(METRES, 2, 1), 3);
  assert.equal(sumBand(METRES, 3, 1), 3);
  assert.equal(sumBand(METRES, 5, 5), 5);
  assert.ok(fits(METRES, 1, 3, 3) && fits(METRES, 2, 3, 3) && !fits(METRES, 1, 1, 4) && fits(METRES, 1, 0, 4));
  // with a band's end unsaid nothing is worked out, and every range stands as set
  assert.deepEqual([metresOf([null, null, 30, 90, 400]), metresOf([])], [[], []]);
  assert.deepEqual(metresOf([null, 8, 30, 90, null]), [1, 8, 30, 90, Infinity]);
  assert.ok(fits([], 1, 1, 5));
});

void test("foes start at one range from everyone, and a move takes along only whom it must", () => {
  const w = around(2, 2);
  const f = start(w);
  assert.equal(level(f, w), 3);
  assert.deepEqual([at(f, "h0", "h1"), at(f, "h0", "a"), at(f, "h1", "f1")], [2, 2, 3]);
  // one band nearer still adds up for everyone
  const step = move(f, w, { map: "h0", tok: "f0", n: 2 });
  assert.deepEqual([at(step, "h0", "f0"), step.moved?.also, step.used?.n], [2, [], 1]);
  // at arm's reach of a foe that is far from h1, h0 is as far from h1 as the foe is
  const far = start(w, 4);
  const near = move(far, w, { map: "h0", tok: "f0", n: 1 });
  assert.deepEqual([at(near, "h0", "f0"), at(near, "h1", "f0")], [1, 4]);
  assert.deepEqual(near.moved?.also.map((o) => [o.id, o.was, o.now, o.via]), [["h1", 2, 4, "f0"], ["a", 2, 3, "h1"]]);
  assert.equal(near.used?.n, 3);
  assert.equal(odd(near, w), null);
  assert.deepEqual(back(near).ranges, far.ranges);
});

void test("a range between heroes that nobody has said stays unsaid", () => {
  const w = around(2, 1);
  const f = apart(fieldOf(undefined), w, 3);
  assert.deepEqual([at(f, "h0", "h1"), at(f, "h0", "a"), at(f, "h1", "f0")], [0, 0, 3]);
  assert.equal(odd(f, w), null);
  // a hero moves all the same, and nobody is taken along by a range that is not there
  const near = move(f, w, { map: "h0", tok: "f0", n: 1 });
  assert.deepEqual([at(near, "h0", "f0"), at(near, "h0", "h1"), near.moved?.also], [1, 0, []]);
});

void test("for one who is not up a drag corrects that range alone", () => {
  const w = around(2, 1);
  const f = move(start(w), w, { map: "h1", tok: "f0", n: 1 });
  assert.deepEqual([f.moved?.only, f.used, at(f, "h1", "f0"), at(f, "h0", "f0")], [true, null, 1, 3]);
  // before the first turn whoever is dragged is placed, and it costs nothing
  const p = move(start(w), { ...w, placing: true, up: "" }, { map: "h1", tok: "f0", n: 1 });
  assert.deepEqual([p.moved?.only, p.moved?.placed, p.moved?.me, p.used], [false, true, "f0", null]);
  assert.equal(odd(p, w), null);
});

void test("crossing to the farthest band costs what the rules say", () => {
  const w = around(1, 1);
  const f = move(start(w, 4), w, { map: "h0", tok: "f0", n: 5 });
  assert.equal(f.used?.n, 2);
  assert.equal(move(start(w, 4), { ...w, far: 0 }, { map: "h0", tok: "f0", n: 5 }).used?.n, 1);
});

void test("linked foes stand together until the link is opened", () => {
  const w = around(3, 3, { up: "f0" });
  const f = meet(move(start(w), { ...w, placing: true }, { map: "h2", tok: "f1", n: 2 }), w, { map: "h0", tok: "f0", onto: "f1" });
  const same = (/** @type {Field} */ x) => ["h0", "h1", "h2"].every((h) => at(x, h, "f0") === at(x, h, "f1"));
  assert.deepEqual(groupOf(f, "f0"), ["f1", "f0"]);
  assert.ok(same(f) && isLocked(f, "f0"));
  const on = move(f, w, { map: "h0", tok: "f1", n: 1 });
  assert.ok(same(on));
  assert.equal(at(on, "h0", "f0"), 1);
  const off = move(toggleLink(on, "f0"), w, { map: "h0", tok: "f0", n: 2 });
  assert.deepEqual([groupOf(off, "f0"), at(off, "h0", "f0"), at(off, "h0", "f1")], [["f0"], 2, 1]);
  // out of an open group one joins others alone
  const other = meet(toggleLink(on, "f0"), w, { map: "h0", tok: "f0", onto: "f2" });
  assert.deepEqual([groupOf(other, "f0"), groupOf(other, "f1"), at(other, "h0", "f1")], [["f2", "f0"], ["f1"], 1]);
  // a hero and a foe never link
  assert.equal(meet(f, w, { map: "h0", tok: "f0", onto: "a" }), f);
});

void test("the same move may bring others nearer, by hand, while it all adds up", () => {
  const w = around(1, 3);
  const f = move(start(w, 4), w, { map: "h0", tok: "f0", n: 3 });
  assert.deepEqual(maybe(f, w).map((o) => [o.ids, o.was, o.now]), [[["f1"], 4, 3], [["f2"], 4, 3]]);
  const g = takeAlong(f, w, "f1");
  assert.deepEqual([at(g, "h0", "f1"), at(g, "h0", "f2"), g.moved?.picked.length], [3, 4, 1]);
});

void test("a copy stands where its source does, and one nobody placed is at no range", () => {
  const w = around(2, 2);
  const f = standWith(start(w), w, "f9", "f0");
  assert.deepEqual([at(f, "h0", "f9"), at(f, "h1", "f9"), at(f, "h0", "f8")], [3, 3, 0]);
});

void test("many moves among many never tear a group or leave three that do not add up", () => {
  let seed = 7;
  const pick = (/** @type {number} */ n) => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed % n;
  };
  const w = around(5, 30);
  const placing = { ...w, placing: true };
  let f = start(w);
  for (const onto of ["f1", "f2"]) f = meet(f, placing, { map: "h0", tok: "f0", onto });
  let failed = 0;
  for (let i = 0; i < 300; i++) {
    const foe = pick(2) === 1;
    const [h, x] = [`h${pick(5)}`, `f${pick(30)}`];
    const turn = { ...w, up: foe ? x : h, at: String(i) };
    const before = odd(f, w);
    f = move(f, turn, { map: h, tok: x, n: 1 + pick(5) });
    if (odd(f, w) && !before) failed++;
    const now = f;
    for (const k of ["h0", "h1", "h2", "h3", "h4"]) assert.equal(new Set(["f0", "f1", "f2"].map((id) => at(now, k, id))).size, 1);
    if (odd(f, w)) f = back(f);
  }
  // a few drags have no answer: the screen names the three then
  assert.ok(failed < 10, String(failed));
});

void test("how near two foes stand is known when they are linked, and ruled out by any hero's ranges to them", () => {
  const w = around(2, 3);
  const f = start(w);
  assert.equal(within(f, w, "f0", "f1", 2), "maybe");
  // near one hero and far from the other two bands on
  const one = { ...f, ranges: { ...f.ranges, [pairKey("h1", "f1")]: 5 } };
  assert.equal(within(one, w, "f0", "f1", 2), "no");
  assert.equal(within({ ...one, groups: [["f0", "f1"]] }, w, "f0", "f1", 2), "near");
  // a range with a hero at one end is kept, and says it
  assert.deepEqual([within(f, w, "h0", "h1", 2), within(f, w, "h0", "f0", 2)], ["near", "no"]);
  // with the bands' ends unsaid nothing is ruled out
  assert.equal(within(one, { ...w, metres: [] }, "f0", "f1", 2), "maybe");
});
