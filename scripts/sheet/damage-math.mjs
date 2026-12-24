/**
 * Damage as the core rules give it (p. 75): Armor reduces damage to Health,
 * Grit damage to Morale, never below 0. Which tracks an attack hurts is its
 * ability's role (layout.mjs). An attack hits when it reaches the
 * target's Threshold for the track it hurts. Pure math, so it is unit tested.
 */

/** @typedef {"health"|"morale"} Track */

/** The stat that reduces damage to each track, and the Threshold an attack on it must reach. */
export const SOAK = /** @type {Record<Track, string>} */ ({ health: "armor", morale: "grit" });
export const THRESHOLD = /** @type {Record<Track, string>} */ ({ health: "hitThreshold", morale: "moraleThreshold" });

/**
 * @param {number} total the damage rolled
 * @param {number} soak the target's Armor or Grit
 */
export const damageTaken = (total, soak) => Math.max(0, Math.trunc(total) - Math.max(0, Math.trunc(soak) || 0));

/**
 * @param {number} total the attack roll
 * @param {number} threshold the target's Threshold
 */
export const hits = (total, threshold) => total >= threshold;

/**
 * What an attack did to one target, beyond hitting: a critical when it beat
 * the Threshold by the rules' margin (a die, and one more for every step
 * beyond it), and the extra foes nearby it may also hit when the attacker's
 * rating is high enough. A rule left unset adds
 * nothing.
 * @param {number} total the attack roll, with any bonus
 * @param {number} threshold the target's Threshold
 * @param {number} rating the attacker's rating in the attack ability
 * @param {{critMargin?: number, critStep?: number, cleaveRank?: number, cleaveStep?: number}} rules
 */
export function attackOutcome(total, threshold, rating, rules) {
  const margin = total - threshold;
  const hit = margin >= 0;
  const over = rules.critMargin === undefined ? -1 : margin - rules.critMargin;
  const crit = !hit || over < 0 ? 0 : 1 + (rules.critStep ? Math.floor(over / rules.critStep) : 0);
  const extra = hit && rules.cleaveRank !== undefined && rules.cleaveStep && rating >= rules.cleaveRank ? Math.floor(margin / rules.cleaveStep) : 0;
  return { hit, crit, extra };
}

/**
 * A hit's damage roll: one die whose lowest result is the points spent on the
 * attack (at most the die's size), a critical's extra dice, and the dice
 * Investigative spends add, then the modifier.
 * @param {{spent: number, crit: number, extraDice: number, modifier: number, base?: string}} parts base: other dice than the ordinary one; the first of them takes the floor
 */
export function damageFormula({ spent, crit, extraDice, modifier, base = "1d6" }) {
  const [, count, size, rest] = /^(?<count>\d*)d(?<size>\d+)(?<rest>.*)$/u.exec(base.trim()) ?? [];
  const floor = Math.min(Number(size) || 0, Math.max(0, Math.trunc(spent)));
  const more = Math.max(0, crit) + Math.max(0, Math.trunc(extraDice));
  const others = Number(count || 1) - 1;
  const terms = [floor > 1 ? `1d${size}min${floor}${others > 0 ? ` + ${others}d${size}` : ""}${rest}` : base.trim()];
  if (more) terms.push(`${more}d6`);
  const mod = Math.trunc(modifier);
  const modWords = () => {
    if (mod > 0) return ` + ${mod}`;
    return mod < 0 ? ` - ${-mod}` : "";
  };
  return terms.join(" + ") + modWords();
}

/**
 * By how much points spent raise the lowest die of a damage roll, whichever
 * it is (an online article's rule): to the points, or the die's highest side.
 * @param {{shows: number, faces: number}[]} dice
 * @param {number} spent
 */
export function liftOf(dice, spent) {
  const low = dice.reduce((/** @type {typeof dice[number]|null} */ least, d) => (!least || d.shows < least.shows ? d : least), null);
  return low ? Math.max(0, Math.min(low.faces, Math.trunc(spent)) - low.shows) : 0;
}

/**
 * A damage formula as a card says it: a die's floor in words.
 * @param {string} formula
 * @param {(n: string) => string} floor says "at least n"
 */
export const saidFormula = (formula, floor) => formula.replaceAll(/(?<dice>\d*d\d+)min(?<least>\d+)/gu, (_, die, n) => `${die} ${floor(n)}`);

/**
 * The pools a hit's damage empties first, in the route's order, and what is
 * left for the track. `highest-general` is the fullest General pool not yet
 * drained (the first of equals); any other word is an ability's key.
 * @param {number} taken the damage after Armor or Grit
 * @param {string[]} drain
 * @param {{id: string, key: string, pool: number, general: boolean}[]} pools the target's rated pools, tracks left out
 * @returns {{steps: {id: string, n: number}[], rest: number}}
 */
export function drainSteps(taken, drain, pools) {
  let rest = Math.max(0, Math.trunc(taken));
  const used = new Set();
  /** @type {{id: string, n: number}[]} */
  const steps = [];
  for (const word of drain) {
    if (!rest) break;
    const left = pools.filter((p) => !used.has(p.id) && p.pool > 0);
    const pool = word === "highest-general" ? left.filter((p) => p.general).reduce((/** @type {typeof left[number]|null} */ best, p) => (!best || p.pool > best.pool ? p : best), null) : left.find((p) => p.key === word);
    if (!pool) continue;
    used.add(pool.id);
    const n = Math.min(rest, pool.pool);
    steps.push({ id: pool.id, n });
    rest -= n;
  }
  return { steps, rest };
}
