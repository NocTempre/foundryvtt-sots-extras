/**
 * Health and Morale bands, as pure math over the rules values (rules.mjs):
 * which band a track's value sits in, the bands a fall enters, and how much
 * the bands raise a hero's General test Difficulties. Band 0 is unharmed,
 * 1 and 2 call for a test on entry, 3 is out of the scene.
 */

/** @typedef {"health"|"morale"} Track */

/**
 * The band edges for a track, or null while any is unset.
 * @param {Record<string, number>} rules
 * @param {Track} track
 */
export function edgesOf(rules, track) {
  const hurt = rules[`${track}Hurt`];
  const wounded = rules[`${track}Wounded`];
  const out = rules[`${track}Out`];
  return [hurt, wounded, out].every((n) => typeof n === "number") ? { hurt, wounded, out } : null;
}

/**
 * The band a value sits in: 0 at or above the first band's start, then 1, 2,
 * and 3 below the last edge.
 * @param {number} value
 * @param {{hurt: number, wounded: number, out: number}} edges magnitudes below 0
 */
export function bandOf(value, { hurt, wounded, out }) {
  if (value > -hurt) return 0;
  if (value > -wounded) return 1;
  if (value >= -out) return 2;
  return 3;
}

/**
 * The bands a change newly enters, in order; none when the value rises.
 * @param {number} from
 * @param {number} to
 * @param {{hurt: number, wounded: number, out: number}} edges
 */
export function bandsEntered(from, to, edges) {
  const a = bandOf(from, edges);
  const b = bandOf(to, edges);
  /** @type {number[]} */
  const out = [];
  for (let n = a + 1; n <= b; n++) out.push(n);
  return out;
}

/**
 * How much a band raises General test Difficulties.
 * @param {number} band
 * @param {Record<string, number>} rules
 * @param {Track} track
 */
export function bandPenalty(band, rules, track) {
  if (band === 1) return rules[`${track}Penalty1`] ?? 0;
  if (band === 2) return rules[`${track}Penalty2`] ?? 0;
  return 0;
}
