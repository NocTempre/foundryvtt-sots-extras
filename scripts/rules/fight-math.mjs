/**
 * Where a fight's numbers come from besides the sheets: how far apart the two
 * are, the cover each has, and what a weapon's tags do to a hit. Bands are
 * counted from 1, the nearest, in the order of the ranges table. Pure, so the
 * unit tests check it without Foundry.
 */

const int = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);

/** The last of the bands a blow struck by hand still reaches. */
const ARMS_LENGTH = 2;

/**
 * What the distance does to an attack: how much it raises the target's
 * Threshold, and whether it reaches at all. Nothing while either is unset.
 * @param {number[]} reach the bands the attack is made for
 * @param {number} at the band the target is in, 0 for unset
 * @param {number} raise the rules' rise for a shot out of its band
 * @returns {{raise: number, out: boolean}}
 */
export function shotAt(reach, at, raise) {
  if (!reach.length || !at) return { raise: 0, out: false };
  const byHand = reach.includes(1);
  const far = Math.max(...reach, byHand ? ARMS_LENGTH : 0);
  if (at <= far) return { raise: 0, out: false };
  // one band past what it is made for is a hard shot; a blow struck by hand has no such shot
  const thrown = !byHand || Math.max(...reach) > ARMS_LENGTH;
  return thrown && at === far + 1 ? { raise, out: false } : { raise: 0, out: true };
}

/**
 * Whether an attack is made too near for it: a weapon that only shoots, at a foe within reach.
 * @param {number[]} reach
 * @param {number} at
 */
export const tooNear = (reach, at) => at === 1 && reach.length > 0 && !reach.includes(1);

/**
 * Whether help given in one round still counts in another: until the next round ends.
 * @param {number} given
 * @param {number} now
 */
export const aidLasts = (given, now) => now >= given && now <= given + 1;

/** The key two combatants' distance is kept under, whichever is asked first. */
export const pairKey = (/** @type {string} */ a, /** @type {string} */ b) => [a, b].sort().join("-");

/**
 * The band between two combatants, 0 where nobody set it.
 * @param {Record<string, number>|undefined} ranges
 * @param {string} a
 * @param {string} b
 */
export const bandBetween = (ranges, a, b) => int(ranges?.[pairKey(a, b)]);

/**
 * What a combatant's own cover takes off the attacks it makes: cover from
 * blows hinders every attack, cover from words only words.
 * @param {{health?: number, morale?: number}|undefined} cover
 * @param {("health"|"morale")[]} tracks what the attack hurts
 */
export const coverPenalty = (cover, tracks) => Math.max(0, int(cover?.health), tracks.includes("health") ? 0 : int(cover?.morale));

/**
 * The number after a tag's word, as a weapon's tags give it ("Armor-piercing 1"), 0 without the tag.
 * @param {string[]} tags
 * @param {string} word
 */
export const tagNumber = (tags, word) => Math.max(0, ...tags.map((tag) => (tag.toLowerCase().startsWith(word) ? int(tag.match(/\d+/)?.[0]) : 0)));

/** Whether a weapon has a tag. */
export const hasTag = (/** @type {string[]} */ tags, /** @type {string} */ word) => tags.some((tag) => tag.toLowerCase().startsWith(word));
