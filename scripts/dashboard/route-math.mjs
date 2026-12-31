/**
 * Paths for the threads of an Adventure board: square-cornered, round the cards and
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

/** @typedef {{w: number, h: number, top: number}} Board its size, and how far down the first row starts */
/** @typedef {{x: number, y: number, w: number, h: number}} Card */
/** @typedef {{W: number, H: number, shut: Uint8Array}} Grid the board in cells, and those a card or the edge takes */
/** @typedef {{grid: Grid, pins: Cell[], pairs: [number, number][], kin: (a: number, b: number) => boolean, own: boolean, cross: number, most: number, tally: {work: number}}} Job own: whether each thread's ends are its own, so the others keep off them */

const cellAt = (/** @type {Grid} */ grid, /** @type {number} */ cx, /** @type {number} */ cy) => cy * grid.W + cx;
const steps = (/** @type {number} */ cx, /** @type {number} */ cy, /** @type {Cell} */ [px, py]) => Math.abs(cx - px) + Math.abs(cy - py);
const midOf = (/** @type {Cell} */ [cx, cy]) => [cx * CELL + CELL / 2, cy * CELL + CELL / 2];

/** Whether a card stands on a spot, with the room kept free round it. */
const covers = (/** @type {Card} */ c, /** @type {number} */ x, /** @type {number} */ y) => x > c.x - FREE && x < c.x + c.w + FREE && y > c.y - FREE_OVER && y < c.y + c.h + FREE;

/**
 * @param {Board} board
 * @param {Card[]} cards
 * @returns {Grid}
 */
function gridOf(board, cards) {
  const W = Math.floor(board.w / CELL);
  const H = Math.floor(board.h / CELL);
  const shut = new Uint8Array(W * H);
  for (let cell = 0; cell < W * H; cell++) {
    const cx = cell % W;
    const cy = (cell - cx) / W;
    const [x, y] = midOf([cx, cy]);
    if (y < board.top || cx === 0 || cx === W - 1 || cy === H - 1 || cards.some((c) => covers(c, x, y))) shut[cell] = 1;
  }
  return { W, H, shut };
}

/** Which way a thread runs through a cell, from the one before it to the one after. */
function axisOf(/** @type {Cell|null|undefined} */ a, /** @type {Cell|undefined} */ b) {
  if (!a || !b) return CORNER;
  if (a[1] === b[1]) return LEVEL;
  return a[0] === b[0] ? UPRIGHT : CORNER;
}

/**
 * How the other threads run through each cell, for one thread to keep off.
 * @param {Job} job
 * @param {number} own the thread's place in the pairs
 * @param {Laid[]} laid
 * @returns {Map<number, number>}
 */
function usedBy({ grid, pins, pairs, kin, own: ends }, own, laid) {
  /** @type {Map<number, number>} */
  const used = new Map();
  const pair = pairs[own];
  laid.forEach((p, i) => p?.cells.forEach(([cx, cy], k) => {
    if (kin(own, i) || pairs[i].some((c) => pair.includes(c) && steps(cx, cy, pins[c]) <= 2)) return;
    const cell = cellAt(grid, cx, cy);
    used.set(cell, joined(used.get(cell) ?? 0, axisOf(k ? p.cells[k - 1] : null, p.cells.at(k + 1))));
  }));
  // where each end is its own thread's, the others keep off it
  if (ends) {
    pairs.forEach((p, i) => {
      if (i !== own && !kin(own, i)) p.forEach((c) => used.set(cellAt(grid, ...pins[c]), CORNER));
    });
  }
  return used;
}

/** What a step costs: into a cell another thread runs through, and out of one. */
function stepCost(/** @type {number} */ here, /** @type {number} */ there, /** @type {boolean} */ turned, /** @type {number} */ axis, /** @type {number} */ cross) {
  let cost = 1 + (turned ? TURN : 0);
  if (here && turned) cost += SHARE; // no corner on another thread
  if (there) cost += there === axis || there === CORNER ? SHARE : cross;
  return cost;
}

/** The cells of a way, read back from its last one. */
function cellsBack(/** @type {Int32Array} */ back, /** @type {number} */ last, /** @type {number} */ W) {
  /** @type {Cell[]} */
  const cells = [];
  for (let k = last; k >= 0; k = back[k]) cells.unshift([Math.floor(k / WAYS) % W, Math.floor(k / WAYS / W)]);
  return cells;
}

/**
 * The cheapest way for one thread past the ones laid.
 * @param {Job} job
 * @param {number} own the thread's place in the pairs
 * @param {Laid[]} laid
 * @returns {Laid}
 */
function lay(job, own, laid) {
  const { grid, pins, pairs, cross, tally } = job;
  const { W, H, shut } = grid;
  const [from, to] = pairs[own].map((c) => pins[c]);
  const used = usedBy(job, own, laid);
  const best = new Float64Array(W * H * WAYS).fill(Infinity);
  const back = new Int32Array(W * H * WAYS).fill(-1);
  const { push, pop, some } = heapOf();
  const goal = cellAt(grid, ...to);
  /** Steps out of a state every way but straight back. */
  const spread = (/** @type {number} */ s, /** @type {number} */ cell) => {
    const d = s % WAYS;
    const cx = cell % W;
    const cy = (cell - cx) / W;
    for (let e = 0; e < WAYS; e++) {
      const nx = cx + STEP[e][0];
      const ny = cy + STEP[e][1];
      if (e === (d + BACK) % WAYS || nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const n = cellAt(grid, nx, ny);
      if (shut[n] && n !== goal) continue;
      const cost = best[s] + stepCost(used.get(cell) ?? 0, used.get(n) ?? 0, e !== d, e % 2 ? UPRIGHT : LEVEL, cross);
      const t = n * WAYS + e;
      if (cost >= best[t]) continue;
      best[t] = cost;
      back[t] = s;
      push(cost + steps(nx, ny, to), t);
    }
  };
  for (let d = 0; d < WAYS; d++) {
    best[cellAt(grid, ...from) * WAYS + d] = 0;
    push(steps(...from, to), cellAt(grid, ...from) * WAYS + d);
  }
  while (some()) {
    tally.work++;
    const [f, s] = pop();
    const cell = Math.floor(s / WAYS);
    if (f > best[s] + steps(cell % W, Math.floor(cell / W), to) + SLIP) continue;
    if (cell === goal) return { cells: cellsBack(back, s, W), cost: best[s] };
    spread(s, cell);
  }
  return null;
}

/**
 * Lays every thread in an order, then lifts each in turn and lays it again, while that saves a crossing.
 * @param {Job} job
 * @param {number[]} order
 */
function settle(job, order) {
  const { pairs, cross, most, tally } = job;
  /** @type {Laid[]} */
  const laid = pairs.map(() => null);
  for (const i of order) laid[i] = lay(job, i, laid);
  for (let round = 0; round < ROUNDS && tally.work < most; round++) {
    let better = false;
    for (const i of order) {
      const was = laid[i]?.cost ?? 0;
      if (was < cross || tally.work > most) continue;
      const rest = laid.map((p, k) => (k === i ? null : p));
      const next = lay(job, i, rest);
      if (!next || next.cost >= was - SLIP) continue;
      laid[i] = next;
      better = true;
    }
    if (!better) break;
  }
  return { laid, cost: laid.reduce((sum, p) => sum + (p?.cost ?? LOST), 0) };
}

/** The best of the orders tried: the shortest threads first, then each in turn before them, since a thread that had to cross may not if it is laid first. */
function bestOf(/** @type {Job} */ job) {
  const { pairs, pins, cross, most, tally } = job;
  const far = (/** @type {[number, number]} */ [a, b]) => steps(...pins[a], pins[b]);
  const short = pairs.map((_, i) => i).sort((a, b) => far(pairs[a]) - far(pairs[b]));
  let best = settle(job, short);
  for (let i = 0; i < short.length && best.cost >= cross && tally.work < most; i++) {
    const next = settle(job, [short[i], ...short.filter((k) => k !== short[i])]);
    if (next.cost < best.cost) best = next;
  }
  return best.laid;
}

/** The threads that run upright through each cell. */
function uprights(/** @type {Grid} */ grid, /** @type {Laid[]} */ laid) {
  /** @type {Map<number, number[]>} */
  const upright = new Map();
  laid.forEach((p, i) => p?.cells.forEach((cell, k) => {
    if (k === 0 || k === p.cells.length - 1) return;
    const at = cellAt(grid, ...cell);
    if (p.cells[k - 1][0] === p.cells[k + 1][0]) upright.set(at, [...(upright.get(at) ?? []), i]);
  }));
  return upright;
}

/**
 * One thread's line: rounded at its corners, with a bump where it goes over another.
 * @param {Cell[]} cells
 * @param {string[]} tips where it is drawn from and to: the pins themselves, not the middles of their cells
 * @param {(cell: Cell) => boolean} over whether another thread runs upright there
 */
function drawnAs(cells, [from, to], over) {
  let d = `M${from}L${midOf(cells[0]).join(" ")}`;
  let bumps = 0;
  for (let k = 1; k < cells.length; k++) {
    const [x, y] = midOf(cells[k]);
    const a = cells[k - 1];
    const b = cells.at(k + 1);
    if (!b) {
      d += `L${x} ${y}L${to}`;
      continue;
    }
    const [dx, dy] = [cells[k][0] - a[0], cells[k][1] - a[1]];
    const [ex, ey] = [b[0] - cells[k][0], b[1] - cells[k][1]];
    if (dx !== ex || dy !== ey) d += `L${x - dx * ROUND} ${y - dy * ROUND}Q${x} ${y} ${x + ex * ROUND} ${y + ey * ROUND}`;
    else if (dy === 0 && over(cells[k])) {
      bumps++;
      d += `L${x - dx * BUMP} ${y}A${BUMP} ${BUMP} 0 0 ${dx > 0 ? 1 : 0} ${x + dx * BUMP} ${y}`;
    }
  }
  return { d, bumps, at: midOf(cells[half(cells.length)]) };
}

/**
 * @param {Board} board
 * @param {Card[]} cards each pinned at the middle of its top edge
 * @param {[number, number][]} pairs the pins each thread ties
 * @param {{pins?: Pin[], kin?: (a: number, b: number) => boolean, work?: number, cross?: number}} [how] other pins than the cards' own; which threads, by their places in `pairs`, may run together; how many steps to look at for fewer crossings, and what one costs
 * @returns {{d: string, bumps: number, at: number[]}[]} each thread's SVG path, how often it is bumped over another, and its middle
 */
export function route(board, cards, pairs, how = {}) {
  const { kin = () => false, work = WORK, cross = CROSS } = how;
  const ends = how.pins ?? cards.map((c) => ({ at: [c.x + c.w / 2, c.y - CELL / 2], tip: [c.x + c.w / 2, c.y] }));
  const grid = gridOf(board, cards);
  const pins = ends.map(({ at: [x, y] }) => /** @type {Cell} */ ([Math.floor(x / CELL), Math.floor(y / CELL)]));
  const laid = bestOf({ grid, pins, pairs, kin, own: Boolean(how.pins), cross, most: work, tally: { work: 0 } });
  const upright = uprights(grid, laid);
  return laid.map((p, i) => {
    if (!p) return { d: "", bumps: 0, at: [0, 0] };
    const over = (/** @type {Cell} */ cell) => Boolean(upright.get(cellAt(grid, ...cell))?.some((o) => o !== i && !kin(i, o)));
    return drawnAs(p.cells, pairs[i].map((c) => ends[c].tip.join(" ")), over);
  });
}
