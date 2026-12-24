/**
 * A weapon that reloads: each action spent on it takes one off what the last
 * shot left to do, and at none it can be used again.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { hasTag, tagNumber } from "./fight-math.mjs";
import { whole } from "../numbers.mjs";

const LEFT = "unloaded";

/**
 * How many actions a weapon still needs before it can be used.
 * @param {any} weapon
 * @returns {number}
 */
export const toLoad = (weapon) => whole(weapon?.getFlag(MODULE_ID, LEFT));

/**
 * A weapon is used: one that reloads needs what its tag says, one action where it says no number.
 * @param {any} weapon
 */
export async function shoot(weapon) {
  const tags = [...weapon.system.tags];
  if (hasTag(tags, "reload")) await weapon.setFlag(MODULE_ID, LEFT, Math.max(1, tagNumber(tags, "reload")));
}

/**
 * An action goes into loading a weapon.
 * @param {any} weapon
 */
export async function reload(weapon) {
  const left = toLoad(weapon) - 1;
  if (left > 0) await weapon.setFlag(MODULE_ID, LEFT, left);
  else await weapon.unsetFlag(MODULE_ID, LEFT);
  ui.notifications?.info(game.i18n?.format(`SOTS-EXTRAS.Card.${left > 0 ? "StillLoading" : "Reloaded"}`, { name: weapon.name, n: left }) ?? "", { console: false });
}
