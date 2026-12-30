/** What the roll window says of a failed test about to be tried again, until its card is made (retry.mjs). */

/** @typedef {{typed: number|null, least: number}} Retry typed: the Difficulty as set, before bonuses and bands; null where the GM sets it. least: what this try had to spend */

/** @type {Map<string, Retry>} the tests that may be tried again, by ability, until their cards are made */
const pending = new Map();

/**
 * Says that the test about to be rolled may be tried again.
 * @param {string} uuid the ability
 * @param {Retry|null} retry null for one that may not
 */
export function pendRetry(uuid, retry) {
  if (retry) pending.set(uuid, retry);
  else pending.delete(uuid);
}

/** Takes what was said of an ability's test, once; null for nothing. */
export function takeRetry(/** @type {string} */ uuid) {
  const retry = pending.get(uuid) ?? null;
  pending.delete(uuid);
  return retry;
}
