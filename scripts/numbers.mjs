/**
 * Whatever was typed or stored, as a number the rules can count with.
 */

/** The faces of the die every test and every hit rolls. */
export const FACES = 6;

/**
 * A whole number, below 0 too; nothing or no number gives 0.
 * @param {unknown} value
 */
export const int = (value) => Math.trunc(Number(value) || 0);

/**
 * A whole number that is never below 0.
 * @param {unknown} value
 */
export const whole = (value) => Math.max(0, int(value));

/**
 * Whether a number field was filled in: a 0 is, an empty box is not.
 * @param {unknown} value
 */
export const isTyped = (value) => value !== null && value !== undefined && value !== "";
