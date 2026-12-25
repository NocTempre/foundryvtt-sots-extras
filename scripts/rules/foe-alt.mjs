/**
 * A foe's other number: the Threshold, Armor or Grit it has only at times,
 * beside the one it has otherwise, with the words that say when. Kept on the
 * foe (`flags.sots-extras.foe.alt`, by stat). Pure, so the unit tests check it
 * without Foundry.
 */
import { textOf } from "../text.mjs";

/** @typedef {{n?: number|null, when?: string, on?: boolean, hits?: number|null}} Alt on: the GM says it holds now; hits: what it adds to the foe's own attacks meanwhile, such as −3 from behind a shield */

/** The stats that may have one, in the sheet's order. */
export const ALT_STATS = /** @type {const} */ (["hitThreshold", "armor", "moraleThreshold", "grit"]);

const words = (/** @type {unknown} */ s) => ` ${textOf(s).toLowerCase().replaceAll(/[^a-z0-9]+/gu, " ").trim()} `;

/**
 * Whether the words name the attack, so that nobody has to say it holds: its
 * ability, or one of its weapon's tags. Words that make an exception name
 * what it is not, and are left to the GM.
 * @param {string|undefined} when
 * @param {{ability?: string, tags?: string[]}} attack
 */
export function namesAttack(when, { ability = "", tags = [] }) {
  const said = words(when);
  if (/ (?:not|no|except|unless|but|without) /u.test(said)) return false;
  return [ability, ...tags].some((w) => words(w).trim() && said.includes(words(w)));
}

/**
 * The other number where it holds against an attack, else null.
 * @param {Alt|undefined} alt
 * @param {{ability?: string, tags?: string[]}} [attack]
 * @returns {number|null}
 */
export const altNow = (alt, attack = {}) => (typeof alt?.n === "number" && (alt.on === true || namesAttack(alt.when, attack)) ? alt.n : null);

/**
 * What the numbers a foe has only at times add to its own attacks, while the GM says they hold.
 * @param {Partial<Record<string, Alt>>|undefined} alts by stat
 * @returns {{n: number, when: string}}
 */
export function altHits(alts) {
  const held = Object.values(alts ?? {}).flatMap((a) => (a?.on === true && a.hits ? [{ n: a.hits, when: (a.when ?? "").trim() }] : []));
  return { n: held.reduce((sum, a) => sum + a.n, 0), when: held.map((a) => a.when).filter(Boolean).join(", ") };
}
