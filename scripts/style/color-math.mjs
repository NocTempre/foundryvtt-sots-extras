/**
 * How different two colours look, to every reader, by CIEDE2000. Knows
 * nothing of Foundry.
 */

/**
 * The least difference between two colours that mean different things, by
 * CIEDE2000, and the least in each colour-blind view: the one place the check
 * and the Style window take them from. For comparison, FAA-HF-STD-010A (2020),
 * 5.8, asks at least 9.9 of colours side by side by the older CIELAB formula
 * of 1976; it is no source for the colour-blind number, which is our own.
 */
export const APART = { all: 10, blind: 5 };

/** @typedef {[number, number, number]} Triple */
/** @typedef {Record<"x"|"y"|"z", number>} Share how much of each of three a sum takes */
/** @typedef {Record<"x"|"y"|"z", Share>} Matrix */

/** From light to CIE XYZ, and the white of D65 there. */
const XYZ = { x: { x: 0.412_456_4, y: 0.357_576_1, z: 0.180_437_5 }, y: { x: 0.212_672_9, y: 0.715_152_2, z: 0.072_175 }, z: { x: 0.019_333_9, y: 0.119_192, z: 0.950_304_1 } };
const WHITE = { x: 0.950_47, y: 1, z: 1.088_83 };

/** Light as readers see it: all, then those who miss red, green or blue (Machado and others, 2009, at full strength). */
const VIEWS = {
  all: { x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 }, z: { x: 0, y: 0, z: 1 } },
  red: { x: { x: 0.152_286, y: 1.052_583, z: -0.204_868 }, y: { x: 0.114_503, y: 0.786_281, z: 0.099_216 }, z: { x: -0.003_882, y: -0.048_116, z: 1.051_998 } },
  green: { x: { x: 0.367_322, y: 0.860_646, z: -0.227_968 }, y: { x: 0.280_085, y: 0.672_501, z: 0.047_413 }, z: { x: -0.011_82, y: 0.042_94, z: 0.968_881 } },
  blue: { x: { x: 1.255_528, y: -0.076_749, z: -0.178_779 }, y: { x: -0.078_411, y: 0.930_809, z: 0.147_602 }, z: { x: 0.004_733, y: 0.691_367, z: 0.303_9 } },
};

const within = (/** @type {number} */ v) => Math.min(1, Math.max(0, v));
const mixed = (/** @type {Share} */ { x, y, z }, /** @type {Triple} */ [a, b, c]) => x * a + y * b + z * c;
const times = (/** @type {Matrix} */ m, /** @type {Triple} */ v) => /** @type {Triple} */ ([mixed(m.x, v), mixed(m.y, v), mixed(m.z, v)]);
const each = (/** @type {Triple} */ [a, b, c], /** @type {(v: number) => number} */ make) => /** @type {Triple} */ ([make(a), make(b), make(c)]);

/** CIELAB's own numbers (CIE 15): where its curve turns from a line to a root, and the reach of each axis. */
const LAB = { turn: 0.008_856, slope: 903.3, foot: 16, tall: 116, green: 500, blue: 200 };

/** Light in CIELAB: lightness, then green to red and blue to yellow. */
function labOf(/** @type {Triple} */ light) {
  const curve = (/** @type {number} */ v) => (v > LAB.turn ? Math.cbrt(v) : (LAB.slope * v + LAB.foot) / LAB.tall);
  const [x, y, z] = times(XYZ, light);
  const [fx, fy, fz] = [curve(x / WHITE.x), curve(y), curve(z / WHITE.z)];
  return /** @type {Triple} */ ([LAB.tall * fy - LAB.foot, LAB.green * (fx - fy), LAB.blue * (fy - fz)]);
}

/** CIEDE2000's own numbers: the waves of the hue's weight, the weights of lightness and chroma, and the turn it gives blues. */
const WAVES = Object.values({ one: { size: -0.17, times: 1, shift: -30 }, two: { size: 0.24, times: 2, shift: 0 }, three: { size: 0.32, times: 3, shift: 6 }, four: { size: -0.2, times: 4, shift: -63 } });
const WEIGHT = { middle: 50, light: 0.015, soft: 20, chroma: 0.045, hue: 0.015 };
const BLUES = { at: 275, wide: 25, most: 60 };
const GREYS = { power: 7, at: 25 };
const ROUND = 360;
const HALF = ROUND / 2;

const rad = (/** @type {number} */ degrees) => (degrees * Math.PI) / HALF;
const strong = (/** @type {number} */ chroma) => Math.sqrt(chroma ** GREYS.power / (chroma ** GREYS.power + GREYS.at ** GREYS.power));
/** A colour's chroma and hue, its green to red stretched by a factor. */
const polar = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ stretch) => ({ c: Math.hypot(a * stretch, b), h: (Math.atan2(b, a * stretch) * HALF) / Math.PI });

/**
 * The difference of two colours in CIELAB by CIEDE2000 (ISO/CIE 11664-6);
 * about 1 is the least an eye sees.
 * @param {Triple} one
 * @param {Triple} two
 */
export function ciede2000([l1, a1, b1], [l2, a2, b2]) {
  const stretch = 1 + (1 - strong((Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2)) / 2;
  const [p, q] = [polar(a1, b1, stretch), polar(a2, b2, stretch)];
  const isGrey = p.c * q.c === 0;
  const turn = isGrey ? 0 : ((((q.h - p.h + HALF) % ROUND) + ROUND) % ROUND) - HALF;
  const [l, c, h] = [(l1 + l2) / 2 - WEIGHT.middle, (p.c + q.c) / 2, isGrey ? p.h + q.h : p.h + turn / 2];
  const wave = WAVES.reduce((sum, w) => sum + w.size * Math.cos(rad(w.times * h + w.shift)), 1);
  const dl = (l2 - l1) / (1 + (WEIGHT.light * l ** 2) / Math.sqrt(WEIGHT.soft + l ** 2));
  const dc = (q.c - p.c) / (1 + WEIGHT.chroma * c);
  const dh = (2 * Math.sqrt(p.c * q.c) * Math.sin(rad(turn / 2))) / (1 + WEIGHT.hue * c * wave);
  const blue = Math.exp(-((((((h % ROUND) + ROUND) % ROUND) - BLUES.at) / BLUES.wide) ** 2));
  return Math.sqrt(dl ** 2 + dc ** 2 + dh ** 2 - 2 * strong(c) * Math.sin(rad(BLUES.most * blue)) * dc * dh);
}

/** A difference as the rule counts it. */
const tenth = (/** @type {number} */ v) => Math.round(v * 10) / 10;

/** @typedef {{r: number, g: number, b: number}} Light a colour's channels as light, 0 to 1 */

/**
 * How different two colours look: to all readers, and at the least to those
 * who miss red, green or blue.
 * @param {Light} a
 * @param {Light} b
 */
export function difference(a, b) {
  const seen = (/** @type {Matrix} */ view, /** @type {Light} */ light) => labOf(each(times(view, [light.r, light.g, light.b]), (v) => within(v)));
  const by = (/** @type {Matrix} */ view) => tenth(ciede2000(seen(view, a), seen(view, b)));
  const { all, ...others } = VIEWS;
  return { all: by(all), blind: Math.min(...Object.values(others).map((view) => by(view))) };
}
