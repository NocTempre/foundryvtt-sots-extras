/** Core's own Font Size, in px. */
const DEFAULT = 16;

/** Core Font Size as a factor of the default. */
export const fontScale = () => (Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || DEFAULT) / DEFAULT;

/** A px length grown with core Font Size. */
export const scaled = (px) => Math.round(px * fontScale());

/** The width each window was last given here, so a width the user dragged is kept. */
const given = new WeakMap();

/**
 * Size a window for the current Font Size as it opens, unless the user resized it since.
 * Width alone tells: core trims a tall window's height to the screen, rarely its width.
 * Call from _preFirstRender: the size takes effect on the render's own setPosition.
 * @param {{position: any}} app  The window.
 * @param {object} options  The render options.
 * @param {number} width    Width at the default Font Size, in px.
 * @param {number} height   Height at the default Font Size, in px.
 * @param {{width: unknown}} [now]  The window's full size, when it is shrunk for now:
 *   the caller then keeps the size returned and gives it back itself.
 * @returns {{width: number, height: number}|null}  The size given, or null when the user's size is kept.
 */
export function sizeForFont(app, options, width, height, now = app.position) {
  const last = given.get(app);
  if (last !== undefined && Math.abs(Number(now.width) - last) > 1) return null;
  const size = { width: scaled(width), height: scaled(height) };
  given.set(app, size.width);
  if (now === app.position) options.position = { ...options.position, ...size };
  return size;
}
