/**
 * The world's style as plain values: what the GM may change besides the
 * colours that mark something (those are rows of the rules' tables), what each
 * starts as, the custom properties they become, and when a colour is too
 * close to another or hard to read. Knows nothing of Foundry.
 */

/** The page's colours, by the name styles/values.css has them under, in the groups the Style window shows. */
export const PAGE = /** @type {Record<string, Record<string, string>>} */ ({
  pages: { "paper": "#ede6da", "paper-deep": "#e2d8c7", "field": "#f8f1e4" },
  words: { text: "#2b1a14", quiet: "#5b5348", cream: "#f8f1e4" },
  screen: { "night": "#262c33", "night-soft": "#3a444e", "on-night": "#f3ece0" },
  windows: { "bar": "#1d252c", "on-bar": "#f8f1e4", "focus": "#b0650a" },
  wordmark: { title: "#d8532c" },
});

/** The shapes that are one of a few. */
export const PICKS = /** @type {const} */ ({
  box: ["cut", "round", "square"],
  banner: ["notched", "pointed", "straight"],
  tint: ["subject", "neutral"],
  titles: ["display", "text"],
  frame: ["double", "single", "none"],
  handle: ["lines", "dots"],
  journals: ["every", "module", "none"],
});

/** The shapes that are a number of pixels, at Foundry's usual font size. */
export const SIZES = /** @type {const} */ ({
  cut: { start: 14, min: 0, max: 24, step: 1 },
  corner: { start: 2, min: 0, max: 12, step: 1 },
  line: { start: 1.2, min: 1, max: 3, step: 0.1 },
  edge: { start: 2, min: 1, max: 4, step: 1 },
  bend: { start: 4, min: 0, max: 12, step: 1 },
  inside: { start: 8, min: 4, max: 20, step: 1 },
  pip: { start: 14, min: 10, max: 20, step: 1 },
  gap: { start: 8, min: 4, max: 12, step: 1 },
});

/** The kinds of window that may start in a lettering of their own; `all` is everywhere else. */
export const FONT_KINDS = /** @type {const} */ (["all", "hero", "foe", "scene", "clues", "rolls", "cards", "references"]);

/** The letterings there are. */
export const FACE_IDS = /** @type {const} */ (["book", "foundry"]);

/** The spaces that grow and shrink with the space between things; the hairs below them stay. */
export const SPACES = "4 5 6 7 8 9 10 12 14 15 16 18 20 22 24 25".split(" ").map(Number);

/** @typedef {Record<string, string|number>} Style every value, by its key */

const PAGE_COLORS = Object.assign({}, ...Object.values(PAGE));

/** What every value starts as. */
export const START = /** @type {Style} */ ({
  ...PAGE_COLORS,
  ...Object.fromEntries(Object.entries(PICKS).map(([key, [first]]) => [key, first])),
  ...Object.fromEntries(Object.entries(SIZES).map(([key, { start }]) => [key, start])),
  ...Object.fromEntries(FONT_KINDS.map((kind) => [`font-${kind}`, kind === "all" ? "book" : ""])),
});

/** Whether a text is a colour as the tables keep it. */
export const isColor = (/** @type {unknown} */ v) => typeof v === "string" && /^#[0-9a-f]{6}$/iu.test(v);

/** Whether a value is one its key may have. */
export function fitsStyle(/** @type {string} */ key, /** @type {unknown} */ value) {
  if (key in PAGE_COLORS) return isColor(value);
  if (key in PICKS) return /** @type {readonly unknown[]} */ (PICKS[/** @type {keyof typeof PICKS} */ (key)]).includes(value);
  if (key in SIZES) {
    const { min, max } = SIZES[/** @type {keyof typeof SIZES} */ (key)];
    return typeof value === "number" && value >= min && value <= max;
  }
  return key in START && (/** @type {readonly unknown[]} */ (FACE_IDS).includes(value) || (value === "" && key !== "font-all"));
}

/** The values kept of a style: those that fit and differ from the start. */
export const changedStyle = (/** @type {Record<string, unknown>} */ values) => /** @type {Style} */ (Object.fromEntries(Object.entries(values).filter(([key, value]) => fitsStyle(key, value) && value !== START[key])));

/** A style made whole: the start, with what was kept over it. */
export const wholeStyle = (/** @type {Record<string, unknown>} */ kept) => ({ ...START, ...changedStyle(kept) });

const NOTCH = "0.5rem";
const BANNERS = /** @type {Record<string, string>} */ ({
  notched: `polygon(0 0, 100% 0, calc(100% - ${NOTCH}) 50%, 100% 100%, 0 100%, ${NOTCH} 50%)`,
  pointed: `polygon(${NOTCH} 0, calc(100% - ${NOTCH}) 0, 100% 50%, calc(100% - ${NOTCH}) 100%, ${NOTCH} 100%, 0 50%)`,
  straight: "none",
});
const FRAMES = /** @type {Record<string, string>} */ ({ double: "3px double", single: "2px solid", none: "0 none" });

/** The corner that sizes a window, drawn at the bottom right of its handle in the frame's colour. */
const HANDLES = /** @type {Record<string, string>} */ ({
  lines: "linear-gradient(135deg, transparent 52%, currentcolor 52% 60%, transparent 60% 70%, currentcolor 70% 78%, transparent 78% 88%, currentcolor 88% 96%, transparent 96%) right 3px bottom 3px / 0.75rem 0.75rem no-repeat",
  dots: ["3px bottom 3px", "9px bottom 3px", "3px bottom 9px"].map((at) => `radial-gradient(circle, currentcolor 1.5px, transparent 2px) right ${at} / 5px 5px no-repeat`).join(", "),
});

/** How many pixels a rem is at Foundry's usual font size. */
const REM = 16;
/** A number without the tail that dividing leaves. */
const neat = (/** @type {number} */ n) => String(Number(n.toPrecision(REM / 2)));
const rem = (/** @type {number} */ px) => `${neat(px / REM)}rem`;
/** What a corner or a line grows by from the one the GM sets to the others beside it. */
const NEXT = { corner: 1.5, strong: 1.25 };

/** What each shape becomes: the custom properties, by the name styles/values.css has them under. */
const SHAPED = /** @type {Record<string, (style: Style) => Record<string, string>>} */ ({
  box: (s) => {
    const cut = rem(Number(s.cut));
    const isCut = s.box === "cut";
    return {
      "size-cut": cut,
      "shape-box": isCut ? `polygon(0 0, 100% 0, 100% calc(100% - ${cut}), calc(100% - ${cut}) 100%, 0 100%)` : "none",
      "shape-round": s.box === "round" ? cut : "0",
      "shape-mark": isCut ? "block" : "none",
    };
  },
  corner: ({ corner }) => ({ "corner-2": `${corner}px`, "corner-3": `${neat(Number(corner) * NEXT.corner)}px`, "corner-4": rem(Number(corner) * 2) }),
  banner: ({ banner }) => ({ "shape-banner": BANNERS[banner] ?? "none" }),
  line: ({ line }) => ({ "size-line-thin": `${neat(Number(line) / SIZES.line.start)}px`, "size-line": `${line}px`, "size-line-strong": `${neat(Number(line) * NEXT.strong)}px` }),
  frame: ({ frame }) => ({ "shape-frame": FRAMES[frame] ?? "0 none" }),
  tint: ({ tint }) => ({ "shape-tint": tint === "neutral" ? "0%" : "100%" }),
  // empty lets the letters of the text through, `initial` makes the title fall back to the display face (styles/frame.css)
  titles: ({ titles }) => ({ "shape-title": titles === "text" ? " " : "initial" }),
  handle: ({ handle }) => ({ "shape-handle": HANDLES[handle] ?? "none" }),
  edge: ({ edge }) => ({ "size-edge": `${edge}px` }),
  bend: ({ bend }) => ({ "size-bend": `${bend}px` }),
  inside: ({ inside }) => ({ "size-inside": rem(Number(inside)) }),
  pip: ({ pip }) => ({ "size-pip": rem(Number(pip)) }),
  gap: ({ gap }) => Object.fromEntries(SPACES.map((n) => [`space-${n}`, rem((n * Number(gap)) / SIZES.gap.start)])),
});

/**
 * The custom properties a style sets, each with its full name.
 * @param {Style} style a whole style
 * @param {string[]} [keys] only those of these values
 */
export function styleVars(style, keys = Object.keys(START)) {
  const asked = new Set(keys.map((key) => (key === "cut" ? "box" : key)));
  const colors = Object.keys(PAGE_COLORS).filter((key) => asked.has(key)).map((key) => [`c-${key}`, String(style[key])]);
  const shapes = Object.entries(SHAPED).filter(([key]) => asked.has(key)).flatMap(([, make]) => Object.entries(make(style)));
  return Object.fromEntries([...colors, ...shapes].map(([name, value]) => [`--sots-extras-${name}`, value]));
}

/**
 * The lettering a kind of window has: the user's own choice for it, theirs for
 * everywhere, then the world's start for each.
 * @param {string} kind
 * @param {Record<string, string>} own the user's choices, by kind
 * @param {Style} style the world's
 */
export function faceFor(kind, own, style) {
  const picks = [own[kind], own.all, style[`font-${kind}`], style["font-all"]];
  return String(picks.find((id) => /** @type {readonly unknown[]} */ (FACE_IDS).includes(id)) ?? FACE_IDS[0]);
}

/** How a channel of sRGB becomes light (IEC 61966-2-1). */
const LIGHT = { most: 255, straight: 0.040_45, slope: 12.92, shift: 0.055, power: 2.4 };
/** From light to OKLab: the cones' share of each channel, then the axes' of each cone (Ottosson, 2020). */
const CONES = {
  l: { r: 0.412_221_470_8, g: 0.536_332_536_3, b: 0.051_445_992_9 },
  m: { r: 0.211_903_498_2, g: 0.680_699_545_1, b: 0.107_396_956_6 },
  s: { r: 0.088_302_461_9, g: 0.281_718_837_6, b: 0.629_978_700_5 },
};
const AXES = {
  light: { l: 0.210_454_255_3, m: 0.793_617_785, s: -0.004_072_046_8 },
  green: { l: 1.977_998_495_1, m: -2.428_592_205, s: 0.450_593_709_9 },
  blue: { l: 0.025_904_037_1, m: 0.782_771_766_2, s: -0.808_675_766 },
};
/** How a colour's code counts. */
const HEX = 16;
/** One channel's light, as its two letters in a colour's code. */
const codeOf = (/** @type {number} */ v) => {
  const value = v * LIGHT.slope <= LIGHT.straight ? v * LIGHT.slope : (1 + LIGHT.shift) * v ** (1 / LIGHT.power) - LIGHT.shift;
  return Math.round(LIGHT.most * value).toString(HEX).padStart(2, "0");
};
/** Each channel's share of how bright a colour is, and the glare WCAG adds. */
const BRIGHT = { r: 0.2126, g: 0.7152, b: 0.0722 };
const GLARE = 0.05;

/** A colour's channels as light, 0 to 1. */
function channels(/** @type {string} */ hex) {
  const [r = 0, g = 0, b = 0] = [...hex.matchAll(/[0-9a-f]{2}/giu)].map(([pair]) => {
    const v = Number(`0x${pair}`) / LIGHT.most;
    return v <= LIGHT.straight ? v / LIGHT.slope : ((v + LIGHT.shift) / (1 + LIGHT.shift)) ** LIGHT.power;
  });
  return { r, g, b };
}

/** A colour in OKLab, where equal steps look equally far apart. */
function oklab(/** @type {string} */ hex) {
  const { r, g, b } = channels(hex);
  const cone = (/** @type {keyof typeof CONES} */ name) => Math.cbrt(CONES[name].r * r + CONES[name].g * g + CONES[name].b * b);
  const [l, m, s] = [cone("l"), cone("m"), cone("s")];
  return Object.values(AXES).map((axis) => axis.l * l + axis.m * m + axis.s * s);
}

/** How far apart two colours look. */
export function apart(/** @type {string} */ a, /** @type {string} */ b) {
  const other = oklab(b);
  return Math.hypot(...oklab(a).map((v, i) => v - (other[i] ?? 0)));
}

/** How bright a colour is, 0 to 1. */
function brightness(/** @type {string} */ hex) {
  const { r, g, b } = channels(hex);
  return BRIGHT.r * r + BRIGHT.g * g + BRIGHT.b * b;
}

/** The contrast of two colours, 1 to 21 (WCAG). */
export function contrast(/** @type {string} */ a, /** @type {string} */ b) {
  const [x, y] = [brightness(a), brightness(b)];
  return (Math.max(x, y) + GLARE) / (Math.min(x, y) + GLARE);
}

/** The contrast small words need, and how much nearer than at the start two marks may come. */
const READABLE = 4.5;
const SLACK = 0.97;
/** A little over what is needed, for what rounding to a code takes. */
const ROUNDING = 1.02;

/**
 * A window's frame in a colour, and its title on it: the light words or the
 * dark ones, whichever can be read. Where neither can, the colour is brought
 * just far enough, dark or light, whichever is nearer.
 * @param {string} color
 * @param {string} light
 * @param {string} dark
 * @returns {{frame: string, title: string}}
 */
export function framed(color, light, dark) {
  const title = [light, dark].toSorted((a, b) => contrast(color, b) - contrast(color, a))[0] ?? light;
  if (contrast(color, title) >= READABLE) return { frame: color, title };
  const is = brightness(color);
  const need = READABLE * ROUNDING;
  const [low, high] = [(brightness(light) + GLARE) / need - GLARE, (brightness(dark) + GLARE) * need - GLARE];
  const lights = Object.values(channels(color));
  // darker keeps the shares of the channels; lighter goes toward white
  if (high > 1 || (low > 0 && Math.cbrt(is) - Math.cbrt(low) <= Math.cbrt(high) - Math.cbrt(is))) return { frame: `#${lights.map((v) => codeOf((v * Math.max(low, 0)) / is)).join("")}`, title: light };
  return { frame: `#${lights.map((v) => codeOf(v + ((1 - v) * (high - is)) / (1 - is))).join("")}`, title: dark };
}

/**
 * The frame and the title each colour that marks something gives a window, as custom properties.
 * @param {Record<string, string>} marks the colours, by key
 * @param {Style} style a whole style
 */
export const frameVars = (marks, style) => Object.fromEntries(Object.entries(marks).filter(([, color]) => isColor(color)).flatMap(([key, color]) => {
  const { frame, title } = framed(color, String(style["on-bar"]), String(style.text));
  return [[`--sots-extras-frame-${key}`, frame], [`--sots-extras-title-${key}`, title]];
}));

/** Words, and what they stand on. */
const ON = /** @type {Record<string, string>} */ ({ "text": "paper", "quiet": "paper", "cream": "ink", "on-night": "night", "on-bar": "bar" });

/**
 * The mark a colour is nearest to.
 * @param {string} key
 * @param {Record<string, string>} marks the colours that mark something, by key
 */
function nearest(key, marks) {
  let found = { key: "", gap: Infinity };
  for (const [other, color] of Object.entries(marks)) {
    if (other === key || !isColor(color)) continue;
    const gap = apart(marks[key] ?? "", color);
    if (gap < found.gap) found = { key: other, gap };
  }
  return found;
}

/**
 * What is wrong with the colours changed from the start: a mark nearer to
 * another than any two are at the start, or words hard to read.
 * @param {Record<string, string>} marks the colours that mark something, by key
 * @param {Record<string, string>} started what those started as
 * @param {Style} style
 * @returns {Record<string, {near: string}|{read: true}>} by the key of the colour
 */
export function styleWarnings(marks, started, style) {
  const least = Math.min(...Object.keys(started).map((key) => nearest(key, started).gap)) * SLACK;
  const colors = /** @type {Record<string, string>} */ ({ ...style, ...marks });
  const hard = (/** @type {string} */ words) => contrast(colors[words] ?? "", colors[ON[words] ?? ""] ?? "") < READABLE;
  /** @type {Record<string, {near: string}|{read: true}>} */
  const out = {};
  for (const [key, color] of Object.entries(marks)) {
    if (!isColor(color) || color === started[key]) continue;
    const near = nearest(key, marks);
    if (near.gap < least) out[key] = { near: near.key };
  }
  for (const words of Object.keys(ON)) if (style[words] !== START[words] && hard(words)) out[words] = { read: true };
  if (style.paper !== START.paper && hard("text")) out.paper = { read: true };
  if (style.night !== START.night && hard("on-night")) out.night = { read: true };
  if (style.bar !== START.bar && hard("on-bar")) out.bar = { read: true };
  return out;
}
