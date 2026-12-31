/**
 * The world's style as plain values: what the GM may change besides the
 * colours that mark something (those are rows of the rules' tables), what each
 * starts as, the custom properties they become, and when a colour is too
 * close to another or hard to read. Knows nothing of Foundry.
 */
import { APART, difference } from "./color-math.mjs";

/** The page's colours, by the name styles/values.css has them under, in the groups the Style window shows. */
export const PAGE = /** @type {Record<string, Record<string, string>>} */ ({
  pages: { "paper": "#ede6da", "paper-deep": "#e2d8c7", "field": "#f8f1e4" },
  words: { text: "#2b1a14", quiet: "#5b5348", cream: "#f8f1e4" },
  screen: { "night": "#262c33", "night-soft": "#3a444e", "on-night": "#f3ece0" },
  windows: { "on-bar": "#f8f1e4", "focus": "#b0650a" },
  wordmark: { title: "#d8532c" },
});

/** The shapes that are one of a few. */
export const PICKS = /** @type {const} */ ({
  box: ["cut", "round", "square"],
  banner: ["notched", "pointed", "straight"],
  // "tokens" goes further: only pips, coins and tracks have the colour of what they mark
  tint: ["subject", "neutral", "tokens"],
  titles: ["display", "text", "foundry"],
  frame: ["double", "single", "none"],
  handle: ["lines", "dots"],
  journals: ["every", "module", "none"],
  window: ["round", "cut", "square"],
  // the world's pictures under a sheet's paper and behind GUMSHOE's sheets
  pictures: ["shown", "plain"],
  // what a card on the Adventure board is told by
  cardClue: ["oneRound", "oneSquare", "twoRound", "twoSquare", "foot"],
  cardQuestion: ["twoSquare", "twoRound", "oneSquare", "oneRound", "foot"],
  cardReward: ["foot", "oneSquare", "oneRound", "twoSquare", "twoRound"],
});

/** The shapes that are a number of pixels, at Foundry's usual font size. */
export const SIZES = /** @type {const} */ ({
  cut: { start: 14, min: 0, max: 24, step: 1 },
  // as round as Foundry's buttons and fields, and its windows below
  corner: { start: 4, min: 0, max: 12, step: 1 },
  line: { start: 1.2, min: 1, max: 3, step: 0.1 },
  edge: { start: 2, min: 1, max: 4, step: 1 },
  bend: { start: 6, min: 0, max: 12, step: 1 },
  inside: { start: 8, min: 4, max: 20, step: 1 },
  pip: { start: 14, min: 10, max: 20, step: 1 },
  gap: { start: 8, min: 4, max: 12, step: 1 },
});

/** The kinds of window that may start in a lettering of their own; `all` is everywhere else. */
export const FONT_KINDS = /** @type {const} */ (["all", "hero", "foe", "scene", "clues", "rolls", "cards", "references"]);

/** The letterings there are. */
export const FACE_IDS = /** @type {const} */ (["book", "foundry"]);

/** The spaces that grow and shrink with the space between things; the hairs below them stay. */
export const SPACES = "4 5 6 7 8 9 10 12 14 16 18 20 22 24 25".split(" ").map(Number);

/** @typedef {Record<string, string|number>} Style every value, by its key */

const PAGE_COLORS = Object.assign({}, ...Object.values(PAGE));

/** What every value starts as. */
export const START = /** @type {Style} */ ({
  ...PAGE_COLORS,
  ...Object.fromEntries(Object.entries(PICKS).map(([key, [first]]) => [key, first])),
  ...Object.fromEntries(Object.entries(SIZES).map(([key, { start }]) => [key, start])),
  ...Object.fromEntries(FONT_KINDS.map((kind) => [`font-${kind}`, kind === "all" ? "book" : ""])),
});

/**
 * The plain look, beside other systems: the colours a window of Foundry's own
 * has in a new world, read from Foundry 14.371 with no module on. Its light
 * words on near-black, its letters, its slight round corners, no frame in the colour of
 * what a window is about. Only tokens keep the colour of what
 * they mark, lighter where it could not be seen on the dark.
 */
export const FOUNDRY = /** @type {Style} */ ({
  // a window, the line round it, a field
  "paper": "#0b0a13", "paper-deep": "#302831", "field": "#302831",
  // its words, a hint, a heading
  "text": "#efe6d8", "quiet": "#9f8475", "cream": "#f7f3e8",
  "night": "#0b0a13", "night-soft": "#302831", "on-night": "#efe6d8",
  // a title bar's words, the ring round a field, a link
  "on-bar": "#f7f3e8", "focus": "#c9593f", "title": "#ee9b3a",
  // headings in the colour of the words, the title bar, and Foundry's yellow of links and ticks (--color-warm-1) for links and whose turn it is
  "ink": "#efe6d8", "bar": "#060509", "link": "#ee9b3a", "turn": "#ee9b3a",
  "health": "#da594f", "health1": "#c2433d", "health2": "#955547", "health3": "#815248",
  "morale": "#4d7fc6", "morale1": "#456dbf", "morale2": "#536497", "morale3": "#4b5c8f",
  "ally": "#2c7f67", "enemy": "#8f496d", "corruption": "#774a9e", "talent": "#3f57be", "foe": "#bf5f91", "good": "#67865c", "hero": "#596a26", "defense": "#858aa6", "offense": "#a67478", "cover": "#a6a085", "core": "#f9ca94", "reward": "#80b5ff",
  "group-warrior": "#635e5e", "group-general": "#8c5004",
  "box": "round", "cut": 8, "banner": "straight", "tint": "tokens", "titles": "foundry", "frame": "single", "journals": "none", "window": "round", "pictures": "plain",
  "line": 1, "edge": 1,
  "font-all": "foundry",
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
/** What a line grows by from the one the GM sets to the strong one beside it. */
const NEXT = { strong: 1.25 };

/** The shape that takes its size from another value, by that value. */
const SIZED = /** @type {Record<string, string>} */ ({ cut: "box", bend: "window" });

/** Foundry's own lettering, as its windows have it: how big, in pixels, what we have in another size is there. */
const LETTERS = Object.entries({ 15: 14, 16: 14, 17: 14, 18: 17.5, 19: 17.5, 20: 21, 21: 21, 22: 21, 24: 28, 26: 28, 30: 28, 32: 28 });
/** A window's title, ours and Foundry's. */
const TITLE = { ours: 18, foundry: 13 };
/** What lettering a style has, by size, weight and case: ours, or Foundry's, which has no capitals of ours and nothing bold. */
const lettersOf = (/** @type {boolean} */ isFoundry) => ({
  "shape-caps": isFoundry ? "normal" : "small-caps",
  "shape-upper": isFoundry ? "none" : "uppercase",
  "shape-spread": isFoundry ? "0" : "1",
  "weight-half": isFoundry ? "400" : "600",
  "weight-bold": isFoundry ? "400" : "700",
  "text-title": rem(isFoundry ? TITLE.foundry : TITLE.ours),
  ...Object.fromEntries(LETTERS.map(([ours, theirs]) => [`text-${ours}`, rem(isFoundry ? theirs : Number(ours))])),
});

/** A frame on the Adventure board by its name: how round it is, whether it has two lines, how thick its foot is. */
const CARD_FRAMES = /** @type {Record<string, [string, boolean, string]>} */ ({
  oneRound: ["0.75rem", false, "2px"],
  oneSquare: ["0", false, "2px"],
  twoRound: ["0.75rem", true, "2px"],
  twoSquare: ["0", true, "2px"],
  foot: ["0", false, "0.5rem"],
});
/** What a card's frame becomes; gap: the line, of two the inner one, of what the table does not have yet; wide: whether a strip reaches the frame, which two lines leave no room for. */
const cardFrame = (/** @type {string} */ kind, /** @type {string|number} */ picked) => {
  const [bend, two, foot] = CARD_FRAMES[picked] ?? ["0", false, "2px"];
  return { [`shape-${kind}-bend`]: bend, [`shape-${kind}-inner`]: two ? "1px" : "0", [`shape-${kind}-foot`]: foot, [`shape-${kind}-gap`]: two ? "solid" : "dashed", [`shape-${kind}-wide`]: two ? "0" : "1" };
};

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
  corner: ({ corner }) => ({ "corner-4": `${corner}px` }),
  banner: ({ banner }) => ({ "shape-banner": BANNERS[banner] ?? "none" }),
  line: ({ line }) => ({ "size-line-thin": `${neat(Number(line) / SIZES.line.start)}px`, "size-line": `${line}px`, "size-line-strong": `${neat(Number(line) * NEXT.strong)}px` }),
  frame: ({ frame }) => ({ "shape-frame": FRAMES[frame] ?? "0 none" }),
  tint: ({ tint }) => ({ "shape-tint": tint === "subject" ? "100%" : "0%", "shape-said": tint === "tokens" ? "0%" : "100%", "shape-hue": tint === "tokens" ? "0" : "1" }),
  // empty lets the letters of the text through, `initial` makes the title fall back to the display face (styles/frame.css)
  titles: ({ titles }) => ({ "shape-title": titles === "display" ? "initial" : " ", ...lettersOf(titles === "foundry") }),
  handle: ({ handle }) => ({ "shape-handle": HANDLES[handle] ?? "none" }),
  cardClue: (s) => cardFrame("clue", s.cardClue),
  cardQuestion: (s) => cardFrame("question", s.cardQuestion),
  cardReward: (s) => cardFrame("reward", s.cardReward),
  edge: ({ edge }) => ({ "size-edge": `${edge}px` }),
  window: (s) => {
    const isCut = s.window === "cut";
    const [near, far] = [`${s.bend}px`, `calc(100% - ${s.bend}px)`];
    return {
      "size-bend": s.window === "square" ? "0" : near,
      "size-nook": isCut ? `${Number(s.bend) / 2}px` : "0",
      "shape-window": isCut ? "bevel" : "round",
      "shape-window-clip": isCut ? `polygon(${near} 0, ${far} 0, 100% ${near}, 100% ${far}, ${far} 100%, ${near} 100%, 0 ${far}, 0 ${near})` : "none",
    };
  },
  inside: ({ inside }) => ({ "size-inside": rem(Number(inside)) }),
  pip: ({ pip }) => ({ "size-pip": rem(Number(pip)) }),
  gap: ({ gap }) => Object.fromEntries(SPACES.map((n) => [`space-${n}`, rem((n * Number(gap)) / SIZES.gap.start)])),
});

/** The marks a page is made of, whatever carries colour: headings, links, the bar, and whose turn it is. */
const MAKES = new Set(["ink", "link", "bar", "turn"]);

/** The contrast an icon, a point or a control's line needs with what is behind it (WCAG 2.2, AA). */
export const OUTLINED = 3;
/** A warning, a missed target and a harder range, and the mark each goes with. */
const DEEPENED = [["c-warn", "health"], ["c-miss", "health"], ["c-hard", "turn"]].map(([name = "", mark = ""]) => [name, `var(--sots-extras-c-${mark})`]);
/** How finely the brightness that needs a dark line is told; rounded down, so the line comes a little early. */
const PALE_STEPS = 10_000;

/**
 * The custom properties a style sets, each with its full name.
 * @param {Style} style a whole style
 * @param {string[]} [keys] only those of these values
 */
export function styleVars(style, keys = Object.keys(START)) {
  const asked = new Set(keys.map((key) => SIZED[key] ?? key));
  const colors = Object.keys(PAGE_COLORS).filter((key) => asked.has(key)).map((key) => [`c-${key}`, String(style[key])]);
  const shapes = Object.entries(SHAPED).filter(([key]) => asked.has(key)).flatMap(([, make]) => Object.entries(make(style)));
  const isDark = darkOf(style) === "paper";
  // on dark paper no colour is too pale
  const most = isDark ? 1 : Math.floor(((brightness(String(style.paper)) + GLARE) / OUTLINED - GLARE) * PALE_STEPS) / PALE_STEPS;
  const pale = asked.has("paper") ? [["size-pale", String(most)]] : [];
  // words styles/values.css makes darker than their mark to read on light paper are the mark itself on dark
  const scheme = asked.has("paper") ? [["shape-scheme", isDark ? "dark" : "light"], ...(isDark ? DEEPENED : [])] : [];
  return Object.fromEntries([...colors, ...shapes, ...pale, ...scheme].map(([name, value]) => [`--sots-extras-${name}`, value]));
}

/**
 * The lettering a kind of window has: the user's own choice for it, theirs for
 * everywhere, then the world's start for each.
 * @param {string} kind
 * @param {Partial<Record<string, string>>} own the user's choices, by kind
 * @param {Style} style the world's
 */
export function faceFor(kind, own, style) {
  const picks = [own[kind], own.all, style[`font-${kind}`], style["font-all"]];
  return String(picks.find((id) => /** @type {readonly unknown[]} */ (FACE_IDS).includes(id)) ?? FACE_IDS[0]);
}

/** How a channel of sRGB becomes light (IEC 61966-2-1). */
const LIGHT = { most: 255, straight: 0.040_45, slope: 12.92, shift: 0.055, power: 2.4 };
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

/** Which of a style's colours is its dark one: the words on light paper, or dark paper itself. */
export const darkOf = (/** @type {Style} */ style) => (brightness(String(style.paper)) < brightness(String(style.text)) ? "paper" : "text");

/** The contrast small words need (WCAG 2.2, AA). */
export const READABLE = 4.5;
/** A little over what is needed, for what rounding to a code takes. */
const ROUNDING = 1.02;

/**
 * What stands out more on a colour, the light or the dark: a frame's title, an icon on its disc.
 * @param {string} color
 * @param {string} light
 * @param {string} dark
 */
export const standsOn = (color, light, dark) => (contrast(color, light) >= contrast(color, dark) ? light : dark);

/**
 * A window's frame in a colour, and its title on it: the light words or the
 * dark ones, whichever reads better. Where neither can be read, the frame
 * grows lighter just until the dark words can.
 * @param {string} color
 * @param {string} light
 * @param {string} dark
 * @returns {{frame: string, title: string}}
 */
export function framed(color, light, dark) {
  const title = standsOn(color, light, dark);
  if (contrast(color, title) >= READABLE) return { frame: color, title };
  const is = brightness(color);
  const bright = Math.min(1, (brightness(dark) + GLARE) * READABLE * ROUNDING - GLARE);
  const lights = Object.values(channels(color));
  return { frame: `#${lights.map((v) => codeOf(v + ((1 - v) * (bright - is)) / (1 - is))).join("")}`, title: dark };
}

/**
 * The frame and the title each colour that marks something gives a window, and what words take on the colour itself, as custom properties.
 * @param {Record<string, string>} marks the colours, by key
 * @param {Style} style a whole style
 */
export const frameVars = (marks, style) => Object.fromEntries(Object.entries(marks).filter(([, color]) => isColor(color)).flatMap(([key, color]) => {
  const dark = String(style[darkOf(style)]);
  const { frame, title } = framed(color, String(style["on-bar"]), dark);
  return [[`--sots-extras-frame-${key}`, frame], [`--sots-extras-title-${key}`, title], [`--sots-extras-on-${key}`, standsOn(color, String(style.cream), dark)]];
}));

/**
 * A mark's colour on what is no token: the words' own where only tokens carry colour.
 * @param {Style} style
 * @param {string} key
 * @param {string} color
 */
export const saidIn = (style, key, color) => (style.tint === "tokens" && !MAKES.has(key) ? String(style.text) : color);

/**
 * The marks as custom properties: each on a pip, elsewhere, and what words take on it.
 * @param {Record<string, string>} marks the colours, by key
 * @param {Style} style a whole style
 */
export function markVars(marks, style) {
  const real = Object.entries(marks).filter(([, color]) => isColor(color));
  const said = Object.fromEntries(real.map(([key, color]) => [key, saidIn(style, key, color)]));
  return {
    ...Object.fromEntries(real.flatMap(([key, color]) => [[`--sots-extras-c-${key}`, said[key] ?? color], [`--sots-extras-pip-${key}`, color]])),
    ...frameVars(said, style),
  };
}

/** Words, and what they stand on. */
const ON = /** @type {Record<string, string>} */ ({ "text": "paper", "quiet": "paper", "on-night": "night", "on-bar": "bar" });

/**
 * How different two colours look, as marks and as window frames, whichever is less.
 * @param {string} a
 * @param {string} b
 * @param {Style} style
 */
export function apart(a, b, style) {
  const frameOf = (/** @type {string} */ color) => channels(framed(color, String(style.cream), String(style[darkOf(style)])).frame);
  const [mark, frame] = [difference(channels(a), channels(b)), difference(frameOf(a), frameOf(b))];
  return { all: Math.min(mark.all, frame.all), blind: Math.min(mark.blind, frame.blind) };
}

/**
 * The mark that looks like a colour, the nearest where there are more.
 * @param {string} key
 * @param {Record<string, string>} marks the colours that must stand clear of each other, by key
 * @param {Style} style
 */
function alike(key, marks, style) {
  // where only tokens have colours the page's own marks nothing; nor does one in the colour of the words, or the bar's while every frame has it
  const isMark = (/** @type {string} */ one) => !(MAKES.has(one) && (style.tint === "tokens" || marks[one] === style.text || (one === "bar" && style.tint === "neutral")));
  if (!isMark(key)) return undefined;
  const others = Object.entries(marks).filter(([other, color]) => other !== key && isMark(other) && isColor(color)).map(([other, color]) => ({ other, ...apart(marks[key] ?? "", color, style) }));
  return others.filter(({ all, blind }) => all < APART.all || blind < APART.blind).toSorted((a, b) => a.all - b.all)[0]?.other;
}

/**
 * The mark that has the same icon as another, or none.
 * @param {string} key the mark whose icon it is; its own does not count
 * @param {string} icon
 * @param {Record<string, string>} icons the icons, by key
 */
export const twinOf = (key, icon, icons) => (icon ? Object.keys(icons).find((other) => other !== key && icons[other] === icon) : undefined);

/** Whether neither the light words nor the dark ones can be read on a colour. */
const isBlank = (/** @type {string|undefined} */ color, /** @type {Style} */ style) => color !== undefined && contrast(color, standsOn(color, String(style.cream), String(style[darkOf(style)]))) < READABLE;

/**
 * What is wrong with the colours changed from the start: a mark that looks
 * like another to any reader, or words hard to read.
 * @param {Record<string, string>} marks the colours that mark something, by key
 * @param {Record<string, string>} started what those started as
 * @param {Style} style
 * @returns {Record<string, {near: string}|{read: true}>} by the key of the colour
 */
export function styleWarnings(marks, started, style) {
  const colors = /** @type {Record<string, string>} */ ({ ...style, ...marks });
  const hard = (/** @type {string} */ words) => contrast(colors[words] ?? "", colors[ON[words] ?? ""] ?? "") < READABLE;
  /** @type {Record<string, {near: string}|{read: true}>} */
  const out = {};
  for (const [key, color] of Object.entries(marks)) {
    const near = isColor(color) && color !== started[key] ? alike(key, marks, style) : undefined;
    if (near) out[key] = { near };
  }
  if (style.cream !== START.cream && isBlank(marks.ink, style)) out.cream = { read: true };
  for (const words of Object.keys(ON)) if (style[words] !== START[words] && hard(words)) out[words] = { read: true };
  // headings and page links are words in the colour of their mark
  for (const words of ["ink", "link", "core", "reward"]) if (words in marks && marks[words] !== started[words] && contrast(marks[words] ?? "", colors.paper) < READABLE) out[words] = { read: true };
  for (const [under, words] of [["paper", "text"], ["night", "on-night"]]) if (style[under] !== START[under] && hard(words)) out[under] = { read: true };
  if (marks.bar !== started.bar && hard("on-bar")) out.bar = { read: true };
  return out;
}
