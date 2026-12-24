/**
 * How a picture the module makes is saved.
 */

/** A picture's kind, and how much of it is kept, from 0 to 1. */
const KIND = "image/webp";
const KEPT = 0.9;

/**
 * A canvas as a file.
 * @param {HTMLCanvasElement} canvas
 * @param {number} [kept]
 * @returns {Promise<Blob|null>}
 */
export const blobOf = (canvas, kept = KEPT) => new Promise((done) => {
  canvas.toBlob(done, KIND, kept);
});

/**
 * A canvas as an address that holds the picture itself.
 * @param {HTMLCanvasElement} canvas
 */
export const urlOf = (canvas) => canvas.toDataURL(KIND, KEPT);
