/**
 * The clue manager's chains, drawn: every clue of the adventure as a card in
 * its scene's band, set right of the clues that open it, and a line from each
 * clue to what it opens. Pure, so the unit tests check it without Foundry.
 */
import { gate, openers } from "./clue-state.mjs";
import { route } from "./route-math.mjs";

/** @typedef {import("../importer/clues.mjs").Clue} Clue */
/** @typedef {{x: number, y: number, w: number, h: number}} Box */
/** @typedef {{from: string, to: string, must: boolean}} Link from a clue to a clue it helps open, or to a scene it leads to */

/** A card's size, a scene's height, the room left of a card, and the steps to the next column and row. */
const SIZE = { w: 204, h: 72, head: 36, left: 36, top: 84, dx: 276, dy: 108, rows: 5 };

/** The steps the lines may take to cross less: a big adventure crosses anyway, and each link made draws them again. */
const WORK = 30_000;
/** A crossing is worth going this many steps round to avoid, and no further: a bump reads better than a long way round. */
const CROSS = 14;

/** How far down its side a card is met, a scene's name, and a card with both kinds of link. */
const MEETS = { card: 30, scene: 18, must: 18, may: 54 };
/** How far beside a card a line may first turn, and how long its arrowhead is. */
const CLEAR = 18;
const HEAD = 9;

/** How far down its side a card is met: on the router's own lines, so none has a jog in it. */
const side = (/** @type {Box} */ b) => (b.h > SIZE.head ? MEETS.card : MEETS.scene);

/** A scene's own name among the cards. */
export const sceneId = (/** @type {number} */ n) => `scene:${n}`;

/**
 * Where every card stands.
 * @param {{n: number|null, clues: Clue[]}[]} scenes n is null for the clues in no scene
 * @returns {{w: number, h: number, bands: {n: number|null, x: number, w: number}[], boxes: Map<string, Box>}}
 */
export function chart(scenes) {
  const { w, h, head, left, top, dx, dy, rows } = SIZE;
  /** @type {Map<string, Box>} */
  const boxes = new Map();
  const bands = [];
  let x = 0;
  let most = 1;
  for (const { n, clues } of scenes) {
    const here = new Map(clues.map((c) => [c.id, c]));
    /** @type {Map<string, number>} */
    const steps = new Map();
    /** @type {(c: Clue, seen: string[]) => number} how many clues of the scene come before it, at the longest */
    const depth = (c, seen) => {
      const known = steps.get(c.id);
      if (known !== undefined) return known;
      const before = openers(c).filter((id) => here.has(id) && !seen.includes(id) && id !== c.id);
      const d = before.length ? 1 + Math.max(...before.map((id) => depth(/** @type {Clue} */ (here.get(id)), [...seen, c.id]))) : 0;
      steps.set(c.id, d);
      return d;
    };
    for (const c of clues) depth(c, []);
    const from = x;
    for (let d = 0; d <= Math.max(0, ...steps.values()); d++) {
      const column = clues.filter((c) => steps.get(c.id) === d);
      const edge = x + left;
      column.forEach((c, i) => boxes.set(c.id, { x: edge + Math.floor(i / rows) * dx, y: top + (i % rows) * dy, w, h }));
      most = Math.max(most, Math.min(rows, column.length));
      x += Math.max(1, Math.ceil(column.length / rows)) * dx;
    }
    if (n !== null) boxes.set(sceneId(n), { x: from + left, y: 12, w: x - from - dx + w, h: head });
    bands.push({ n, x: from, w: x - from });
  }
  return { w: x, h: top + most * dy, bands, boxes };
}

/**
 * Every link between cards on the chart.
 * @param {Clue[]} clues
 * @param {Map<string, Box>} boxes
 * @returns {Link[]}
 */
export const linksOf = (clues, boxes) =>
  clues.flatMap((c) => {
    const { must } = gate(c);
    return [...openers(c).map((id) => ({ from: id, to: c.id, must: must.includes(id) })), ...(c.scenes ?? []).map((n) => ({ from: c.id, to: sceneId(n), must: false }))];
  }).filter((l) => l.from !== l.to && boxes.has(l.from) && boxes.has(l.to));

/**
 * Each link's line: out of a card's right side and into the next one's left,
 * mandatory links above optional ones where a card has both. Links out of one
 * card may run together, and so may those of one kind into one.
 * @param {{w: number, h: number, boxes: Map<string, Box>}} chart
 * @param {Link[]} links
 * @returns {{d: string, tip: string}[]} an SVG path for each, and one for its arrowhead
 */
export function linesOf({ w, h, boxes }, links) {
  if (!links.length) return [];
  const pins = links.flatMap((l) => {
    const a = /** @type {Box} */ (boxes.get(l.from));
    const b = /** @type {Box} */ (boxes.get(l.to));
    const into = links.filter((o) => o.to === l.to);
    const dropOf = () => {
      if (into.some((o) => o.must !== l.must)) return l.must ? MEETS.must : MEETS.may;
      return side(b);
    };
    const y = b.y + dropOf();
    const out = a.y + side(a);
    return [{ at: [a.x + a.w + CLEAR, out], tip: [a.x + a.w, out] }, { at: [b.x - CLEAR, y], tip: [b.x - HEAD, y] }];
  });
  return route({ w, h, top: 0 }, [...boxes.values()], links.map((_, i) => /** @type {[number, number]} */ ([2 * i, 2 * i + 1])), { pins, work: WORK, cross: CROSS, kin: (i, k) => links[i].from === links[k].from || (links[i].to === links[k].to && links[i].must === links[k].must) }).map((p, i) => {
    const [x, y] = pins[2 * i + 1].tip;
    return { d: p.d, tip: `M${x + HEAD} ${y}l-10 -6v12z` };
  });
}

/**
 * The cards on a card's chain: all that leads to it, and all it leads to.
 * @param {string} id
 * @param {Link[]} links
 */
export function chainOf(id, links) {
  const walk = (/** @type {"from"|"to"} */ back, /** @type {"from"|"to"} */ on) => {
    const got = new Set([id]);
    for (const at of got) for (const l of links) if (l[back] === at) got.add(l[on]);
    return got;
  };
  const after = walk("from", "to");
  return { before: walk("to", "from"), after };
}
