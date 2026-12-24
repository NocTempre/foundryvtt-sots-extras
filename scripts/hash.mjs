/**
 * Short, stable marks of a text (FNV-1a). What they give is stored in worlds and in the registers, so it may never change.
 */

/** Where a mark starts, and what each step multiplies it by. */
export const START = 0x81_1C_9D_C5;
export const PRIME = 0x01_00_01_93;
/** How many numbers 32 bits hold. */
const RANGE = 0x1_00_00_00_00;
/** The base a mark is written in: figures and small letters. */
export const LETTERS = 36;

/**
 * One step: a number mixed into a mark, which stays a whole number of 32 bits.
 * @param {number} mark
 * @param {number} n
 * @param {number} [by]
 */
export function mix(mark, n, by = PRIME) {
  const next = Math.imul(mark ^ n, by);
  return next < 0 ? next + RANGE : next;
}

/**
 * A text's mark, in base 36.
 * @param {string} text
 */
export function hash(text) {
  let mark = START;
  for (let i = 0; i < text.length; i++) mark = mix(mark, text.charCodeAt(i));
  return mark.toString(LETTERS);
}
