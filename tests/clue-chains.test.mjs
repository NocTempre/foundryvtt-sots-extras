import assert from "node:assert/strict";
import { test } from "node:test";
import { chainOf, chart, linesOf, linksOf, sceneId } from "../scripts/dashboard/chain-math.mjs";
import { canGet } from "../scripts/dashboard/clue-flow.mjs";
import { gate, isOpen, openersFrom, settled, stuck } from "../scripts/dashboard/clue-state.mjs";

/** @param {Partial<import("../scripts/importer/clues.mjs").Clue>} c */
const clue = (c) => ({ id: "x", abilities: ["charm"], allegiances: [], general: false, core: false, together: false, text: "", ...c });
const found = (/** @type {string[]} */ ...ids) => Object.fromEntries(ids.map((id) => [id, {}]));
const mapOf = (/** @type {any[]} */ list) => new Map(list.map((c) => [c.id, c]));

void test("any one opener is enough until the GM says otherwise", () => {
  const c = clue({ after: "a", also: ["b", "c"] });
  assert.equal(isOpen(c, {}), false);
  assert.equal(isOpen(c, found("c")), true);
  assert.equal(isOpen(clue({}), {}), true);
});

void test("a clue opens on every mandatory opener and as many optional ones as it needs", () => {
  const c = clue({ after: "a", also: ["b", "c"], must: ["a"] });
  assert.equal(isOpen(c, found("a")), false);
  assert.equal(isOpen(c, found("b", "c")), false);
  assert.equal(isOpen(c, found("a", "c")), true);
  assert.equal(isOpen({ ...c, need: 2 }, found("a", "c")), false);
  assert.equal(isOpen({ ...c, need: 2 }, found("a", "b", "c")), true);
  assert.equal(isOpen({ ...c, need: 0 }, found("a")), true);
});

void test("the number needed stays within the optional openers there are", () => {
  assert.equal(gate(clue({ after: "a", need: 5 })).need, 1);
  assert.equal(gate(clue({ after: "a", need: 0 })).need, 1);
  assert.equal(gate(clue({ after: "a", must: ["a", "gone"], need: 3 })).need, 0);
  assert.deepEqual(gate(clue({ must: ["gone"] })), { must: [], any: [], least: 1, need: 0 });
});

void test("an opener no longer picked is no longer mandatory", () => {
  assert.deepEqual(openersFrom(["b"], { after: "a", must: ["a", "b"] }), { after: "b", also: [], must: ["b"] });
});

void test("a clue is stuck when what it needs waits on it, and one gone for good is not waited for", () => {
  const all = mapOf([clue({ id: "1" }), clue({ id: "2", after: "3" }), clue({ id: "3", after: "2", also: ["1"] })]);
  assert.equal(stuck(clue({ id: "4", after: "1", also: ["lost"], must: ["lost"] }), all), undefined);
  assert.equal(stuck(clue({ id: "4", after: "1", also: ["lost"] }), all), undefined);
  assert.equal(stuck(clue({ id: "2", after: "3", also: ["1"], must: ["3"] }), all), undefined);
  assert.equal(stuck(clue({ id: "2", after: "3", also: ["1"], must: ["3"] }), new Map([...all, ["3", clue({ id: "3", after: "2" })]])), "loop");
});

void test("losing a mandatory opener leaves a clue waiting on the rest", () => {
  const [{ sections }] = settled([{ sections: [{ clues: [clue({ id: "1" }), clue({ id: "2", after: "lost", also: ["1"], must: ["lost"] })] }] }]);
  assert.equal(isOpen(sections[0].clues[1], {}), false);
  assert.equal(isOpen(sections[0].clues[1], found("1")), true);
});

void test("the party gets a clue only through what it needs", () => {
  const heroes = [{ id: "a", name: "Ada", ratings: { charm: 1 }, allies: [] }];
  const all = mapOf([clue({ id: "1" }), clue({ id: "2", abilities: ["law"] }), clue({ id: "3", after: "1", also: ["2"] }), clue({ id: "4", after: "1", also: ["2"], must: ["2"] })]);
  assert.equal(canGet(all.get("3"), all, heroes, {}), true);
  assert.equal(canGet(all.get("4"), all, heroes, {}), false);
  assert.equal(canGet(all.get("4"), all, heroes, found("2")), true);
});

const SCENES = [
  { n: 1, clues: [clue({ id: "a" }), clue({ id: "b", after: "a" }), ...Array.from({ length: 7 }, (_, i) => clue({ id: `p${i}` }))] },
  { n: 2, clues: [clue({ id: "c", after: "b", also: ["a"], must: ["b"], scenes: [1] })] },
  { n: null, clues: [clue({ id: "loose", after: "gone" })] },
];
const CLUES = SCENES.flatMap((s) => s.clues);

void test("a clue stands right of what opens it, in its scene's band, and no two cards meet", () => {
  const { boxes, bands, w } = chart(SCENES);
  const x = (/** @type {string} */ id) => /** @type {any} */ (boxes.get(id)).x;
  assert.ok(x("b") > x("a") && x("c") > x("b"));
  assert.equal(boxes.size, CLUES.length + 2);
  assert.equal(bands.at(-1) && bands[2].x + bands[2].w, w);
  const list = [...boxes.values()];
  assert.ok(list.every((p, i) => list.every((q, k) => i === k || p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y)));
});

void test("each link is a line that ends at its card, mandatory above optional", () => {
  const at = chart(SCENES);
  const links = linksOf(CLUES, at.boxes);
  assert.deepEqual(links.map((l) => [l.from, l.to, l.must]), [["a", "b", false], ["b", "c", true], ["a", "c", false], ["c", sceneId(1), false]]);
  const ends = linesOf(at, links).map(({ d }) => d.slice(d.lastIndexOf("L") + 1).split(" ").map(Number));
  const c = /** @type {any} */ (at.boxes.get("c"));
  assert.deepEqual(ends[1], [c.x - 9, c.y + 18]);
  assert.deepEqual(ends[2], [c.x - 9, c.y + 54]);
  const slants = linesOf(at, links).filter(({ d }) => d.split(/[MLQ]/u).slice(1).some((p, i, all) => {
    const [x, y] = p.split(" ").slice(-2).map(Number);
    const [u, v] = (all[i - 1] ?? p).split(" ").slice(-2).map(Number);
    return Math.abs(x - u) > 5 && Math.abs(y - v) > 5;
  }));
  assert.deepEqual(slants, []);
});

void test("links that share no clue never share a stretch", () => {
  const scenes = [{ n: 1, clues: [clue({ id: "a" }), clue({ id: "b" }), clue({ id: "c" }), clue({ id: "x", after: "b" }), clue({ id: "y", after: "a" }), clue({ id: "z", after: "c", also: ["a"], must: ["c"] })] }];
  const at = chart(scenes);
  const links = linksOf(scenes[0].clues, at.boxes);
  const spots = linesOf(at, links).map(({ d }) => {
    const points = d.split(/[MLQA]/u).slice(1).map((p) => p.split(" ").slice(-2).map(Number));
    return new Set(points.slice(1).flatMap(([x, y], i) => {
      const [u, v] = points[i];
      const n = Math.floor(Math.hypot(x - u, y - v));
      return Array.from({ length: n }, (_, k) => `${Math.round(u + ((x - u) * k) / n)} ${Math.round(v + ((y - v) * k) / n)}`);
    }));
  });
  links.forEach((l, i) => {
    links.forEach((m, k) => {
      if (k <= i || l.from === m.from || l.to === m.to) return;
      assert.ok([...spots[i]].filter((s) => spots[k].has(s)).length <= 2, `${l.from}-${l.to} over ${m.from}-${m.to}`);
    });
  });
});

void test("a chain runs back to its start and on to its end", () => {
  const links = linksOf(CLUES, chart(SCENES).boxes);
  const { before, after } = chainOf("b", links);
  assert.deepEqual([...before], ["b", "a"]);
  assert.deepEqual([...after], ["b", "c", sceneId(1)]);
});
