/**
 * A foe with more than one form: what carries over from the form it leaves to
 * the one it takes. What it has lost and paid stays lost and paid, against the
 * other form's most. Pure functions.
 */

/** @typedef {{value: number, max: number, min?: number}} Track */

/**
 * What it has lost of a track or a pool. One at its lowest may have lost more
 * than its form can hold: as much as the other had lost when it left it.
 * @param {Track} was in the form it leaves
 * @param {Track} next in the form it takes
 */
const lost = (was, next) => (was.value > (was.min ?? 0) ? was.max - was.value : Math.max(was.max - was.value, next.max - next.value));

/**
 * A track of the form it takes, with the damage it has taken.
 * @param {Track|undefined} was the same track in the form it leaves
 * @param {Track} next
 * @returns {Track}
 */
export const carried = (was, next) => ({ ...next, value: was ? Math.max(next.min ?? 0, next.max - lost(was, next)) : next.value });

/**
 * Whether a foe has died in the form it leaves: out of Health, and not brought down by its Morale. What rises then starts whole.
 * @param {Partial<Record<string, Track>>} was its tracks
 */
export function died({ health, morale }) {
  const out = (/** @type {Track|undefined} */ r) => Boolean(r && r.max > 0 && r.value <= Math.min(0, r.min ?? 0));
  return out(health) && !out(morale);
}

/**
 * The pools of the form it takes, each with what the same pool of the other has paid.
 * @template {{id: string, value: number, max: number}} P
 * @param {P[]} was
 * @param {P[]} next
 * @returns {P[]}
 */
export const paidOn = (was, next) => next.map((p) => {
  const old = was.find((x) => x.id === p.id);
  if (!old) return p;
  // a pool with no most has only what it holds
  return { ...p, value: Math.max(0, p.max && old.max ? p.max - lost(old, p) : old.value) };
});
