/**
 * Paths for the threads of a clue board: square-cornered, round the cards and
 * round each other. Two threads share no stretch; where no way round is left
 * they cross once, square on, and the level one takes a bump over the other.
 * Pure, so every seat and the unit tests draw the same.
 */
const CELL = 12;
/** What a turn, a crossing and a stretch shared cost, against one for each step. */
const TURN = 3;
const CROSS = 80;
const SHARE = 400;
/** The steps looked at before the threads stay as they lie: counted, not timed, so every seat stops at the same drawing. */
const WORK = 300_000;
const STEP = [[1, 0], [0, 1], [-1, 0], [0, -1]];
/** The ways out of a cell, and the one straight back. */
const WAYS = STEP.length;
const BACK = 2;
/** How a thread runs through a cell. */
const LEVEL = 1;
const UPRIGHT = 2;
const CORNER = 3;
/** The room kept free round a card: beside and under it, and over it, where its pin is. */
const FREE = 9;
const FREE_OVER = 3;
/** What a thread that finds no way counts as. */
const LOST = 9999;
/** How often the threads are lifted and laid again. */
const ROUNDS = 3;
/** Two sums of fractions this close are the same. */
const SLIP = 1e-9;
/** How round a corner is, and a bump. */
const ROUND = 5;
const BUMP = 6;

/** How a cell is run through once one more thread does. */
const joined = (/** @type {number} */ had, /** @type {number} */ axis) => (had && had !== axis ? CORNER : axis);
const half = (/** @type {number} */ n) => Math.floor(n / 2);

/** A queue that gives the lowest first. */
function heapOf() {
  /** @type {[number, number][]} */
  const heap = [];
  const push = (/** @type {number} */ f, /** @type {number} */ s) => {
    let i = heap.push([f, s]) - 1;
    for (let up = half(i - 1); i && heap[up][0] > f; up = half(i - 1)) {
      heap[i] = heap[up];
      i = up;
    }
    heap[i] = [f, s];
  };
  const pop = () => {
    const top = heap[0];
    const end = /** @type {[number, number]} */ (heap.pop());
    if (!heap.length) return top;
    let i = 0;
    for (let c = 1; c < heap.length; c = 2 * i + 1) {
      if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
      if (heap[c][0] >= end[0]) break;
      heap[i] = heap[c];
      i = c;
    }
    heap[i] = end;
    return top;
  };
  return { push, pop, some: () => heap.length > 0 };
}

/** @typedef {[number, number]} Cell */
/** @typedef {{cells: Cell[], cost: number}|null} Laid */
/** @typedef {{at: number[], tip: number[]}} Pin at: the free spot a thread leaves from; tip: where it is drawn to */

/**
 * @param {{w: number, h: number, top: number}} board its size, and how far down the first row starts
 * @param {{x: number, y: number, w: number, h: number}[]} cards each pinned at the middle of its top edge
 * @param {[number, number][]} pairs the pins each thread ties
 * @param {{pins?: Pin[], kin?: (a: number, b: number) => boolean, work?: number, cross?: number}} [how] other pins than the cards' own; which threads, by their places in `pairs`, may run together; how many steps to look at for fewer crossings, and what one costs
 * @returns {{d: string, bumps: number, at: number[]}[]} each thread's SVG path, how often it is bumped over another, and its middle
 */
export function route(board, cards, pairs, how = {}) {
  const ends = how.pins ?? cards.map((c) => ({ at: [c.x + c.w / 2, c.y - CELL / 2], tip: [c.x + c.w / 2, c.y] }));
  const kin = how.kin ?? (() => false);
  const most = how.work ?? WORK;
  const cross = how.cross ?? CROSS;
  const W = Math.floor(board.w / CELL);
  const H = Math.floor(board.h / CELL);
  const at = (/** @type {number} */ cx, /** @type {number} */ cy) => cy * W + cx;
  const shut = new Uint8Array(W * H);
  for (let cell = 0; cell < W * H; cell++) {
    const cx = cell % W;
    const cy = (cell - cx) / W;
    const x = cx * CELL + CELL / 2;
    const y = cy * CELL + CELL / 2;
    if (y < board.top || cx === 0 || cx === W - 1 || cy === H - 1 || cards.some((c) => x > c.x - FREE && x < c.x + c.w + FREE && y > c.y - FREE_OVER && y < c.y + c.h + FREE)) shut[cell] = 1;
  }
  const pins = ends.map(({ at: [x, y] }) => /** @type {Cell} */ ([Math.floor(x / CELL), Math.floor(y / CELL)]));
  const near = (/** @type {number} */ cx, /** @type {number} */ cy, /** @type {Cell} */ [px, py]) => Math.abs(cx - px) + Math.abs(cy - py) <= 2;

  const tally = { work: 0 };
  /** The cheapest way for one thread past the ones laid. */
  /** @type {(own: number, laid: Laid[]) => Laid} */
  const lay = (own, laid) => {
    const pair = pairs[own];
    const [from, to] = [pins[pair[0]], pins[pair[1]]];
    // how other threads run through each cell
    /** @type {Map<number, number>} */
    const used = new Map();
    laid.forEach((p, i) => p?.cells.forEach(([cx, cy], k) => {
      if (kin(own, i) || pairs[i].some((c) => pair.includes(c) && near(cx, cy, pins[c]))) return;
      const a = k ? p.cells[k - 1] : null;
      const b = p.cells.at(k + 1);
      const whichAxis = () => {
        if (!a || !b) return CORNER;
        if (a[1] === b[1]) return LEVEL;
        return a[0] === b[0] ? UPRIGHT : CORNER;
      };
      used.set(at(cx, cy), joined(used.get(at(cx, cy)) ?? 0, whichAxis()));
    }));
    // where each end is its own thread's, the others keep off it
    if (how.pins) {
      pairs.forEach((p, i) => {
        if (i !== own && !kin(own, i)) p.forEach((c) => used.set(at(...pins[c]), CORNER));
      });
    }
    const best = new Float64Array(W * H * WAYS).fill(Infinity);
    const back = new Int32Array(W * H * WAYS).fill(-1);
    const { push, pop, some } = heapOf();
    const guess = (/** @type {number} */ cx, /** @type {number} */ cy) => Math.abs(cx - to[0]) + Math.abs(cy - to[1]);
    for (let d = 0; d < WAYS; d++) {
      best[at(...from) * WAYS + d] = 0;
      push(guess(...from), at(...from) * WAYS + d);
    }
    while (some()) {
      tally.work++;
      const [f, s] = pop();
      const d = s % WAYS;
      const cell = Math.floor(s / WAYS);
      const cx = cell % W;
      const cy = (cell - cx) / W;
      if (f > best[s] + guess(cx, cy) + SLIP) continue;
      if (cx === to[0] && cy === to[1]) {
        /** @type {Cell[]} */
        const cells = [];
        for (let k = s; k >= 0; k = back[k]) cells.unshift([Math.floor(k / WAYS) % W, Math.floor(k / WAYS / W)]);
        return { cells, cost: best[s] };
      }
      const here = used.get(cell) ?? 0;
      for (let e = 0; e < WAYS; e++) {
        if (e === (d + BACK) % WAYS) continue;
        const nx = cx + STEP[e][0];
        const ny = cy + STEP[e][1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const n = at(nx, ny);
        if (shut[n] && !(nx === to[0] && ny === to[1])) continue;
        const axis = e % 2 ? UPRIGHT : LEVEL;
        const there = used.get(n) ?? 0;
        let cost = best[s] + 1 + (e === d ? 0 : TURN);
        if (here && e !== d) cost += SHARE; // no corner on another thread
        if (there) cost += there === axis || there === CORNER ? SHARE : cross;
        const t = n * WAYS + e;
        if (cost >= best[t]) continue;
        best[t] = cost;
        back[t] = s;
        push(cost + guess(nx, ny), t);
      }
    }
    return null;
  };

  const settle = (/** @type {number[]} */ order) => {
    /** @type {Laid[]} */
    const laid = pairs.map(() => null);
    for (const i of order) laid[i] = lay(i, laid);
    // each thread in turn is lifted and laid again, while that saves a crossing
    for (let round = 0; round < ROUNDS && tally.work < most; round++) {
      let better = false;
      for (const i of order) {
        const was = laid[i]?.cost ?? 0;
        if (was < cross || tally.work > most) continue;
        const rest = laid.map((p, k) => (k === i ? null : p));
        const next = lay(i, rest);
        if (!next || next.cost >= was - SLIP) continue;
        laid[i] = next;
        better = true;
      }
      if (!better) break;
    }
    return { laid, cost: laid.reduce((sum, p) => sum + (p?.cost ?? LOST), 0) };
  };
  const far = (/** @type {[number, number]} */ [a, b]) => Math.abs(pins[a][0] - pins[b][0]) + Math.abs(pins[a][1] - pins[b][1]);
  const short = pairs.map((_, i) => i).sort((a, b) => far(pairs[a]) - far(pairs[b]));
  let best = settle(short);
  // a thread that had to cross may not if it is laid first
  for (let i = 0; i < short.length && best.cost >= cross && tally.work < most; i++) {
    const next = settle([short[i], ...short.filter((k) => k !== short[i])]);
    if (next.cost < best.cost) best = next;
  }

  /** @type {Map<number, number[]>} the threads that run upright through each cell */
  const upright = new Map();
  best.laid.forEach((p, i) => p?.cells.forEach(([cx, cy], k) => {
    if (k === 0 || k === p.cells.length - 1) return;
    const a = p.cells[k - 1];
    const b = p.cells[k + 1];
    if (a[0] === b[0]) upright.set(at(cx, cy), [...(upright.get(at(cx, cy)) ?? []), i]);
  }));
  const mid = (/** @type {Cell} */ [cx, cy]) => [cx * CELL + CELL / 2, cy * CELL + CELL / 2];
  return best.laid.map((p, i) => {
    if (!p) return { d: "", bumps: 0, at: [0, 0] };
    // from the pin itself, not the middle of its cell
    const [from, to] = pairs[i].map((c) => ends[c].tip.join(" "));
    let d = `M${from}L${mid(p.cells[0]).join(" ")}`;
    let bumps = 0;
    for (let k = 1; k < p.cells.length; k++) {
      const [x, y] = mid(p.cells[k]);
      const a = p.cells[k - 1];
      const b = p.cells.at(k + 1);
      if (!b) {
        d += `L${x} ${y}L${to}`;
        continue;
      }
      const [dx, dy] = [p.cells[k][0] - a[0], p.cells[k][1] - a[1]];
      const [ex, ey] = [b[0] - p.cells[k][0], b[1] - p.cells[k][1]];
      if (dx !== ex || dy !== ey) d += `L${x - dx * ROUND} ${y - dy * ROUND}Q${x} ${y} ${x + ex * ROUND} ${y + ey * ROUND}`;
      else if (dy === 0 && upright.get(at(...p.cells[k]))?.some((o) => o !== i && !kin(i, o))) {
        bumps++;
        d += `L${x - dx * BUMP} ${y}A${BUMP} ${BUMP} 0 0 ${dx > 0 ? 1 : 0} ${x + dx * BUMP} ${y}`;
      }
    }
    return { d, bumps, at: mid(p.cells[half(p.cells.length)]) };
  });
}
