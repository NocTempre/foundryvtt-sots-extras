/**
 * The one place that says how large the module's windows open. A window names
 * a width, and a height only where it does not grow with what is in it; both
 * grow with core's Font Size, as rem contents do, and none opens larger than
 * the most. What a user drags it to is theirs, and is kept.
 */

/** The widths a window may open at, in pixels at the default Font Size. */
export const WIDTHS = Object.freeze({ slim: 440, note: 540, form: 640, page: 760, wide: 900, broad: 1180 });

/** The heights of a window whose middle scrolls. */
export const HEIGHTS = Object.freeze({ low: 520, tall: 706, full: 1000 });

/** A drawer beside the stage of the scene screen: the width it opens at, and how far its edge can be dragged. It may use all the height there is. */
export const DRAWER = Object.freeze({ opens: 272, least: 200, most: 640 });

/**
 * How narrow a user may make a window, the first that fits it; one not named
 * here, slim. Its page stands whole there too, so how short follows from what
 * the page holds (`holdPage` in scripts/frame.mjs).
 * @type {readonly {of: string, width: number}[]}
 */
export const LEAST = Object.freeze([
  { of: ".is-mini", width: WIDTHS.note },
  { of: ".sots-importer", width: WIDTHS.form },
  { of: ".sots-foe", width: WIDTHS.page },
  { of: ".sots-hero, .sots-options, .sots-clue-manager, .sots-pursuit", width: WIDTHS.wide },
  { of: ".sots-style, .sots-design, .sots-rules", width: WIDTHS.broad },
  { of: ".sots-roll-dialog", width: 416 },
]);

/** The most a window opens at: the widest above, and its share of the screen's height, so that Foundry's smallest screen still shows what is round it. */
export const MOST = 0.92;
export const TALLEST = `${MOST * 100}vh`;

/** @typedef {keyof typeof WIDTHS} Width */
/** @typedef {keyof typeof HEIGHTS} Height */

/**
 * The size a window opens at, for its options.
 * @param {Width} width
 * @param {Height} [height] none for a window as tall as what is in it
 * @returns {{width: number, height: number|"auto"}}
 */
export const opensAt = (width, height) => ({ width: WIDTHS[width], height: height ? HEIGHTS[height] : "auto" });

/** What core's default Font Size makes of a rem. */
const REM = 16;

/** A length grown with core's Font Size. */
export const scaled = (/** @type {number} */ px) => Math.round((px * (Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || REM)) / REM);

/** The width each window was last given here, so a width the user dragged is kept. */
const given = new WeakMap();

/**
 * Sizes a window for the current Font Size as it opens, unless its user sized
 * it since. The width alone tells: core trims a tall window's height to the
 * screen, rarely its width.
 * @param {{position: any}} app
 * @param {any} options the render's
 * @param {{width: number, height: number|"auto"}} size at the default Font Size
 * @param {{width: unknown}} [now] the window's full size, when it is shrunk for now: the caller then keeps the size returned and gives it back itself
 * @returns {{width: number, height: number|"auto"}|null} the size given, or null when the user's is kept
 */
export function sizeForFont(app, options, size, now = app.position) {
  const last = given.get(app);
  if (last !== undefined && Math.abs(Number(now.width) - last) > 1) return null;
  const width = Math.min(scaled(size.width), scaled(WIDTHS.broad), window.innerWidth);
  const height = size.height === "auto" ? size.height : Math.min(scaled(size.height), Math.floor(window.innerHeight * MOST));
  given.set(app, width);
  if (now === app.position) options.position = { ...options.position, width, height };
  return { width, height };
}

/** Brings a window that is not the module's own down to the most, once: after that its size is its user's. */
export function openWithin(/** @type {any} */ app) {
  if (given.has(app)) return;
  const height = Math.floor(window.innerHeight * MOST);
  given.set(app, app.position.width);
  if (app.position.height > height) app.setPosition({ height });
}

/** Whether a window was given its size here. */
export const isSized = (/** @type {object} */ app) => given.has(app);
