/**
 * Lays a scan or a photo of an official sheet straight, so it can be read by
 * place like any other. Its paper is made even, then each layout's printed
 * circles are laid over it, turned, sized and tilted until they sit on the
 * ones in the picture. Pure. Handwriting is not read: only what stands in and
 * round the circles is.
 */

/** @typedef {import("./register.mjs").Picture} Picture */
/** @typedef {import("./sheet-places.mjs").Layout} Layout */
/** @typedef {number[]} Laid how a place on the sheet comes to one in the picture, in points: across by x, y and 1, down by the same, and the tilt by x and y */
/** @typedef {{x: number, y: number, r: number}} Circle */

/** A sheet's width, in points, that a picture is first taken to be. */
const PAGE = 612;
/** Pixels a point that circles are looked for in. */
const FINE = 2;
/** Side of the squares the paper's own brightness is taken in, in those pixels; and the part of a square's pixels that are darker than its paper. */
const TILE = 48;
const PAPER = 0.8;
/** How much darker than the paper ink is, at least: pencil too. */
const DARK = 0.2;
/** A pixel's numbers, and how bright the eye finds its red, green and blue. */
const RGBA = 4;
const RED = 0.3;
const GREEN = 0.59;
const BLUE = 0.11;
const WHITE = 255;
/** Pixels a point of the picture that is read. */
const OUT = 2;
/** Points kept below the last field. */
const BELOW = 24;

/** Points looked at round a circle's line, and how far outside it the paper must be clear. */
const WAYS = 12;
const CLEAR = 2.4;
/** How well one ring must stand out to be taken for a circle, how many points of its line may be missing, and the most that are kept. */
const STANDS = 0.5;
const MISSED = 4;
const MOST = 700;
/** The search: sizes and turns (in radians) tried, and the side of the squares the moves are counted in, in points. */
const SMALLEST = 0.7;
const LARGER = 0.04;
const SIZES = Array.from({ length: 10 }, (_, i) => SMALLEST + i * LARGER);
const MOST_TURN = 0.12;
const TURNS = Array.from({ length: 25 }, (_, i) => i / 100 - MOST_TURN);
const SQUARE = 5;
/** The farthest a sheet is moved, in points; and how near the most votes a move must come. */
const FARTHEST = 300;
const CLOSE = 0.6;
/** One printed circle in so many has a vote. */
const PART = 3;
/** Moves kept of each turn, and how many in all are made exact. */
const EACH = 3;
const TRIES = 40;
/** How near, in points, a found circle must be to a printed one to be it: and in how many tries; flat: the sheet is taken to lie flat, with no tilt. */
const NEAR = [{ times: 5, near: 4, flat: true }, { times: 2, near: 5 }, { times: 2, near: 4 }, { times: 1, near: 3 }, { times: 1, near: 2.5 }, { times: 1, near: 2 }].flatMap(({ times, ...one }) => Array.from({ length: times }, () => one));
const SIX = 6;
/** Numbers in a laying; and the fewest circles one is made from. */
const EIGHT = 8;
const FEWEST = 12;
/** How well the circles must sit for the picture to be this sheet. */
const SITS = 0.45;

/**
 * How dark each point of a picture is beside its paper, from 0 to 1, a value a point.
 * @param {Picture} picture
 */
function darkness({ width, height, data }) {
  const per = width / (PAGE * FINE);
  const [w, h] = [PAGE * FINE, Math.floor(height / per)];
  const bright = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let [sum, n] = [0, 0];
      for (let py = Math.floor(y * per); py < Math.max((y + 1) * per, Math.floor(y * per) + 1) && py < height; py++) {
        for (let px = Math.floor(x * per); px < Math.max((x + 1) * per, Math.floor(x * per) + 1) && px < width; px++) {
          const i = (py * width + px) * RGBA;
          sum += RED * data[i] + GREEN * data[i + 1] + BLUE * data[i + 2];
          n++;
        }
      }
      bright[y * w + x] = n ? sum / n : WHITE;
    }
  }
  const [tw, th] = [Math.ceil(w / TILE), Math.ceil(h / TILE)];
  const paper = Float32Array.from({ length: tw * th }, (_, t) => {
    const inside = [];
    for (let y = Math.floor(t / tw) * TILE; y < Math.min(h, (Math.floor(t / tw) + 1) * TILE); y++) for (let x = (t % tw) * TILE; x < Math.min(w, (t % tw + 1) * TILE); x++) inside.push(bright[y * w + x]);
    return inside.sort((a, b) => a - b)[Math.floor(inside.length * PAPER)] || 1;
  });
  /** The paper's brightness at a point, evened out between the squares round it. */
  const paperAt = (/** @type {number} */ x, /** @type {number} */ y) => {
    const [gx, gy] = [Math.max(0, Math.min(tw - 1, x / TILE - 1 / 2)), Math.max(0, Math.min(th - 1, y / TILE - 1 / 2))];
    const [x0, y0] = [Math.floor(gx), Math.floor(gy)];
    const [x1, y1] = [Math.min(tw - 1, x0 + 1), Math.min(th - 1, y0 + 1)];
    const [fx, fy] = [gx - x0, gy - y0];
    return (paper[y0 * tw + x0] * (1 - fx) + paper[y0 * tw + x1] * fx) * (1 - fy) + (paper[y1 * tw + x0] * (1 - fx) + paper[y1 * tw + x1] * fx) * fy;
  };
  const dark = bright.map((b, i) => Math.max(0, 1 - b / paperAt(i % w, Math.floor(i / w))));
  return { w, h, per, dark, paperAt };
}

/** @typedef {ReturnType<typeof darkness>} Dark */

/** Where a place on the sheet is in the picture, in points. */
const laidAt = (/** @type {Laid} */ [a, b, c, d, e, f, g, h], /** @type {number} */ x, /** @type {number} */ y) => {
  const w = g * x + h * y + 1;
  return [(a * x + b * y + c) / w, (d * x + e * y + f) / w];
};

const TURN = Array.from({ length: WAYS }, (_, i) => [Math.cos((i / WAYS) * 2 * Math.PI), Math.sin((i / WAYS) * 2 * Math.PI)]);

/**
 * Looks at how well a circle of one size stands out at a point of the picture:
 * dark on its line, clear past it. 1 at best, 0 at once where its line is not there.
 * @param {Dark} of
 * @param {number} r in points
 */
function looker({ w, h, dark }, r) {
  const steps = TURN.map(([cos, sin]) => [r, r + CLEAR].map((far) => Math.round(far * sin * FINE) * w + Math.round(far * cos * FINE)));
  const edge = Math.ceil((r + CLEAR) * FINE) + 1;
  return (/** @type {number} */ px, /** @type {number} */ py) => {
    if (px < edge || py < edge || px >= w - edge || py >= h - edge) return 0;
    const at = py * w + px;
    let [sum, missed] = [0, 0];
    for (const [on, past] of steps) {
      const ink = Math.min(1, dark[at + on] / DARK);
      if (ink < 1 / 2 && ++missed > MISSED) return 0;
      sum += ink - Math.min(1, dark[at + past] / DARK);
    }
    return sum / WAYS;
  };
}

/**
 * The middles of what looks like circles of about this size.
 * @param {Dark} of
 * @param {number} r
 */
function circlesIn(of, r) {
  /** @type {{x: number, y: number, score: number}[]} */
  const found = [];
  const stands = looker(of, r);
  for (let y = 0; y < of.h; y++) {
    for (let x = 0; x < of.w; x++) {
      const score = stands(x, y);
      if (score > STANDS) found.push({ x: (x + 1 / 2) / FINE, y: (y + 1 / 2) / FINE, score });
    }
  }
  /** @type {Map<string, boolean>} */
  const taken = new Map();
  /** @type {{x: number, y: number}[]} */
  const kept = [];
  for (const at of found.sort((a, b) => b.score - a.score)) {
    const [cx, cy] = [Math.floor(at.x / r), Math.floor(at.y / r)];
    if (kept.length === MOST) break;
    if ([-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => taken.has(`${cx + dx},${cy + dy}`)))) continue;
    taken.set(`${cx},${cy}`, true);
    kept.push(at);
  }
  return kept;
}

/** The circles a layout prints. */
const circlesOf = (/** @type {Layout} */ { fields }) => Object.values(fields).flatMap(({ dots }) => (dots ? dots.at.map(([x, y]) => ({ x, y, r: dots.r })) : []));

/**
 * The turns and moves that bring the most printed circles of a size onto found ones, a few of each turn.
 * @param {Circle[]} printed
 * @param {{x: number, y: number}[]} found
 * @param {number} size
 */
function roughly(printed, found, size) {
  const wide = Math.ceil((FARTHEST * 2) / SQUARE);
  const votes = new Uint16Array(wide * wide);
  return TURNS.flatMap((turn) => {
    const [cos, sin] = [size * Math.cos(turn), size * Math.sin(turn)];
    votes.fill(0);
    for (const p of printed) {
      const [px, py] = [cos * p.x - sin * p.y - FARTHEST, sin * p.x + cos * p.y - FARTHEST];
      for (const f of found) {
        const [across, down] = [Math.round((f.x - px) / SQUARE), Math.round((f.y - py) / SQUARE)];
        if (across >= 0 && down >= 0 && across < wide && down < wide) votes[down * wide + across]++;
      }
    }
    const most = votes.reduce((best, n) => Math.max(best, n), 0);
    /** @type {{size: number, votes: number, laid: Laid}[]} */
    const best = [];
    for (const [key, n] of votes.entries()) if (n && n > most * CLOSE) best.push({ size, votes: n, laid: [cos, -sin, (key % wide) * SQUARE - FARTHEST, sin, cos, Math.floor(key / wide) * SQUARE - FARTHEST, 0, 0] });
    return best.sort((x, y) => y.votes - x.votes).slice(0, EACH);
  });
}

/**
 * The laying that brings each pair together best, by least squares.
 * @param {number[][]} pairs printed x and y, found x and y
 * @param {number} n six numbers for a sheet that lies flat, eight for one with a tilt
 * @returns {Laid|null}
 */
function through(pairs, n) {
  /** @type {number[][]} */
  const m = Array.from({ length: n }, () => Array.from({ length: n + 1 }, () => 0));
  for (const [x, y, u, v] of pairs) {
    for (const row of [[x, y, 1, 0, 0, 0, -u * x, -u * y].slice(0, n).concat(u), [0, 0, 0, x, y, 1, -v * x, -v * y].slice(0, n).concat(v)]) for (let i = 0; i < n; i++) for (let j = 0; j <= n; j++) m[i][j] += row[i] * row[j];
  }
  for (let i = 0; i < n; i++) {
    let top = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(m[k][i]) > Math.abs(m[top][i])) top = k;
    [m[i], m[top]] = [m[top], m[i]];
    if (!m[i][i]) return null;
    for (let k = 0; k < n; k++) {
      const part = k === i ? 0 : m[k][i] / m[i][i];
      if (part) for (let j = i; j <= n; j++) m[k][j] -= part * m[i][j];
    }
  }
  return [...m.map((row, i) => row[n] / row[i]), 0, 0].slice(0, EIGHT);
}

/**
 * A rough laying made exact: each printed circle goes to the found one nearest
 * it, closer each time.
 * @param {Circle[]} printed
 * @param {{x: number, y: number}[]} found
 * @param {Laid} rough
 */
function exactly(printed, found, rough) {
  return NEAR.reduce((laid, { near, flat }) => {
    const pairs = printed.flatMap((p) => {
      const [x, y] = laidAt(laid, p.x, p.y);
      let close = null;
      let far = near ** 2;
      for (const f of found) {
        const away = (f.x - x) ** 2 + (f.y - y) ** 2;
        if (away < far) {
          close = f;
          far = away;
        }
      }
      return close ? [[p.x, p.y, close.x, close.y]] : [];
    });
    return (pairs.length >= FEWEST ? through(pairs, flat ? SIX : EIGHT) : null) ?? laid;
  }, rough);
}

/**
 * The best way to lay a layout's circles over a picture's, and how well they sit: 1 at best.
 * @param {Dark} of
 * @param {Layout} layout
 * @param {(r: number) => {x: number, y: number}[]} foundAt
 */
function lay(of, layout, foundAt) {
  const printed = circlesOf(layout);
  const { r } = printed[0];
  const some = printed.filter((_, i) => i % PART === 0);
  const tries = SIZES.flatMap((size) => roughly(some, foundAt(r * size), size)).sort((a, b) => b.votes - a.votes).slice(0, TRIES);
  return tries.map(({ size, laid: rough }) => {
    const laid = exactly(printed, foundAt(r * size), rough);
    const stands = looker(of, r * size);
    const score = printed.reduce((sum, p) => {
      const [x, y] = laidAt(laid, p.x, p.y);
      return sum + stands(Math.floor(x * FINE), Math.floor(y * FINE));
    }, 0) / printed.length;
    return { laid, score };
  }).reduce((best, one) => (one.score > best.score ? one : best), { laid: /** @type {Laid} */ ([]), score: 0 });
}

/**
 * A picture of a sheet laid straight: in black on white to read, and as it is to show.
 * @param {Layout[]} layouts
 * @param {Picture} picture
 * @returns {{layout: Layout, picture: Picture, shown: Uint8ClampedArray<ArrayBuffer>}|null} null when no layout's circles are on it
 */
export function straighten(layouts, picture) {
  const of = darkness(picture);
  /** @type {Map<number, {x: number, y: number}[]>} */
  const kept = new Map();
  /** Circles of a size, looked for once: sizes this near find the same ones. */
  const foundAt = (/** @type {number} */ r) => {
    const near = Math.round(r * FINE) / FINE;
    if (!kept.has(near)) kept.set(near, circlesIn(of, near));
    return kept.get(near) ?? [];
  };
  const [found] = layouts.map((layout) => ({ layout, ...lay(of, layout, foundAt) })).sort((a, b) => b.score - a.score);
  if (found.score < SITS) return null;
  const tall = Math.max(...circlesOf(found.layout).map((c) => c.y), ...Object.values(found.layout.fields).map((f) => f.box?.[3] ?? 0)) + BELOW;
  const [width, height] = [PAGE * OUT, Math.ceil(tall * OUT)];
  const data = new Uint8ClampedArray(width * height * RGBA).fill(WHITE);
  const shown = new Uint8ClampedArray(data);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [px, py] = laidAt(found.laid, (x + 1 / 2) / OUT, (y + 1 / 2) / OUT);
      const [ix, iy] = [Math.floor(px * FINE * of.per), Math.floor(py * FINE * of.per)];
      if (ix < 0 || iy < 0 || ix >= picture.width || iy >= picture.height) continue;
      const i = (iy * picture.width + ix) * RGBA;
      const to = (y * width + x) * RGBA;
      shown.set(picture.data.subarray(i, i + RGBA), to);
      const bright = RED * picture.data[i] + GREEN * picture.data[i + 1] + BLUE * picture.data[i + 2];
      if (1 - bright / of.paperAt(px * FINE, py * FINE) > DARK) data.fill(0, to, to + RGBA - 1);
    }
  }
  return { layout: found.layout, picture: { width, height, data, scale: OUT }, shown };
}
