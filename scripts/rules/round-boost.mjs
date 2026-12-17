/**
 * An Investigative point spent to stand firmer for a round: Armor or Grit of
 * at least the rules' value, or a Threshold raised by the rules' value. Kept
 * on the hero with the combat and round it was spent in, so it ends when the
 * round does. Only in combat: outside one there is no round to last.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { rulesValues } from "./rules.mjs";

/** The stats a spend can raise, and the rules value each takes. */
export const BOOSTS = /** @type {const} */ ({ armor: "spendSoak", grit: "spendSoak", hitThreshold: "spendThreshold", moraleThreshold: "spendThreshold" });

/** @typedef {keyof typeof BOOSTS} Boost */

const num = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);

/**
 * The boosts a spend can buy now: those whose rules value is set, in combat.
 * @returns {Boost[]}
 */
export function boostsOffered() {
  const rules = rulesValues();
  if (!game.combat?.started) return [];
  return /** @type {Boost[]} */ (Object.keys(BOOSTS)).filter((k) => typeof rules[BOOSTS[k]] === "number");
}

/**
 * Raises a stat for the rest of this round.
 * @param {any} actor
 * @param {Boost} key
 */
export async function boostForRound(actor, key) {
  const combat = game.combat;
  if (!combat?.started || !(key in BOOSTS)) return;
  const kept = actor.getFlag(MODULE_ID, "boost") ?? {};
  const fresh = kept.combat === combat.id && kept.round === combat.round ? kept.stats ?? {} : {};
  await actor.setFlag(MODULE_ID, "boost", { combat: combat.id, round: combat.round, stats: { ...fresh, [key]: true } });
}

/**
 * A stat as it stands this round: the sheet's value, raised by any boost
 * bought this round.
 * @param {any} actor
 * @param {string} key a stats key: hitThreshold, moraleThreshold, armor or grit
 * @returns {number}
 */
export function statNow(actor, key) {
  const base = num(actor?.system?.stats?.[key]);
  const kept = actor?.getFlag?.(MODULE_ID, "boost");
  const combat = game.combat;
  if (!kept?.stats?.[key] || !combat || kept.combat !== combat.id || kept.round !== combat.round) return base;
  const by = rulesValues()[BOOSTS[/** @type {Boost} */ (key)]];
  if (typeof by !== "number") return base;
  return key === "armor" || key === "grit" ? Math.max(base, by) : base + by;
}
