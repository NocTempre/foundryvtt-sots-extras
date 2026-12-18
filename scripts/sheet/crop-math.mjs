/**
 * The square a portrait is cut from, in the picture's own pixels. Pure math:
 * the art picker draws it and moves it, this keeps it inside the picture.
 */

/** @typedef {{x: number, y: number, size: number}} Crop the square's top left and side */

/** The smallest side a crop may have, in pixels. */
export const MIN_SIDE = 32;

/**
 * The crop kept whole inside a picture: no larger than its short side, no
 * smaller than the least side, and moved back in where it runs over an edge.
 * @param {Crop} crop
 * @param {number} width the picture's width
 * @param {number} height the picture's height
 * @returns {Crop}
 */
export function fitCrop(crop, width, height) {
  const most = Math.min(width, height);
  const size = Math.round(Math.max(Math.min(crop.size, most), Math.min(MIN_SIDE, most)));
  const x = Math.round(Math.min(Math.max(crop.x, 0), width - size));
  const y = Math.round(Math.min(Math.max(crop.y, 0), height - size));
  return { x, y, size };
}

/**
 * The first crop on a picture: the largest square, centred across, at the top,
 * where a figure's face usually is.
 * @param {number} width
 * @param {number} height
 * @returns {Crop}
 */
export function firstCrop(width, height) {
  const size = Math.min(width, height);
  return { x: Math.round((width - size) / 2), y: 0, size };
}

/**
 * The crop at a new side, kept on the same centre as far as the picture allows.
 * @param {Crop} crop
 * @param {number} size the new side
 * @param {number} width
 * @param {number} height
 * @returns {Crop}
 */
export function resizeCrop(crop, size, width, height) {
  const cx = crop.x + crop.size / 2;
  const cy = crop.y + crop.size / 2;
  return fitCrop({ x: cx - size / 2, y: cy - size / 2, size }, width, height);
}
