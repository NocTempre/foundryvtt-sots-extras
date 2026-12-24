/**
 * The points a foe's roll may be paid from: its own pools, a bonded animal's, or a boost.
 */
import { MODULE_ID } from "./pack.mjs";
import { groupColor, itemColor, placeOf } from "./ability-groups.mjs";
import { pointsRow } from "./board-parts.mjs";
import { read, update } from "./lists.mjs";
import { inTurn } from "./writes.mjs";
import { bondOf } from "../rules/bond.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { paletteColor } from "../rules/table-store.mjs";
import { comesTo, eachMakes, usedOf } from "../rules/malus-math.mjs";
import { change, rowChange } from "../rules/undo.mjs";
import { boostChange, boostsOn } from "../rules/boost.mjs";
import { changeEffect } from "../rules/effects.mjs";
import { esc, words } from "../text.mjs";

const t = words("Roll");

/** The hero's Warfare a bonded animal attacks with (core p. 32), as one more pool, where whoever rolls may spend it. */
const bondPool = (/** @type {any} */ actor) => {
  const { hero, warfare } = bondOf(actor) ?? {};
  const value = Number(warfare?.system.pool) || 0;
  return value > 0 && warfare.isOwner ? [{ id: "bond", name: game.i18n?.format("SOTS-EXTRAS.Bond.Pool", { name: hero.name, ability: warfare.name }) ?? "", value, key: "warfare", item: warfare }] : [];
};

/** The pools a foe's roll may be paid from; a boost only on a test of the ability it is for. */
export const payable = (/** @type {any} */ actor, /** @type {"attack"|"general"} */ kind, ability = "") => /** @type {{id: string, name: string, value: number, key: string, item?: any, boost?: boolean}[]} */ ([...(kind === "attack" ? bondPool(actor) : []), ...poolsOf(actor), ...(kind === "general" ? boostsOn(actor).filter((b) => b.key === ability).map((b) => ({ id: b.id, name: b.name, value: b.n, key: b.key, boost: true })) : [])]);

/** The colour of a pool's points: its ability's, or a foe's own. */
const poolColor = (/** @type {{item?: any, boost?: boolean, key?: string}} */ { item, boost, key }) => {
  if (item) return itemColor(item);
  return boost ? groupColor(placeOf(key ?? "")?.group ?? "General") : paletteColor("foe");
};

/** The ring of points bought with Malus, or none. */
const poolRing = (/** @type {{boost?: boolean}} */ { boost }) => (boost ? paletteColor("foe") : "");

/** A foe's pools with something left in them. */
const poolsOf = (/** @type {any} */ actor) => read("pools", actor.getFlag(MODULE_ID, "foe")?.pools).filter((p) => p.value > 0);

/**
 * The fields that spend one of a foe's pools on a roll.
 * The first is on the pile's colour and count; another is picked over it.
 * @param {any} actor
 * @param {"attack"|"general"} kind what the points go on
 */
export const poolFields = (actor, kind, ability = "") => {
  const pools = payable(actor, kind, ability);
  if (!pools.length) return "";
  const worth = (/** @type {typeof pools[number]} */ p) => poolWorth(p, kind);
  const which = pools.length > 1
    ? `<div class="form-group"><label>${esc(t("FromPool"))}</label><select name="pool">${pools.map((p) => `<option value="${esc(p.id)}" data-max="${p.value}" data-each="${worth(p)}" data-dot="${esc(poolColor(p))}" data-ring="${esc(poolRing(p))}">${esc(p.name)} (${p.value})</option>`).join("")}</select></div>`
    : `<input type="hidden" name="pool" value="${esc(pools[0].id)}">`;
  return which + pointsRow({ name: "spend", label: pools.length > 1 ? "" : pools[0].name, value: 0, min: 0, max: pools[0].value, color: poolColor(pools[0]), ring: poolRing(pools[0]), each: worth(pools[0]) });
};

/**
 * How much one point of a pool adds to a roll: a point for a point, or for its own points what the rules say.
 * @param {{key: string}} pool
 * @param {"attack"|"general"} kind
 */
const poolWorth = (pool, kind) => (pool.key ? 1 : eachMakes(kind, rulesValues()));

/**
 * Takes what those fields said out of the pool.
 * @param {any} actor
 * @param {Partial<Record<string, string>>} got
 * @param {"attack"|"general"} kind
 * @returns {Promise<{spent: number, paid: import("../rules/undo.mjs").Change[]}>} spent: what the points add
 */
export async function payPool(actor, got, kind, ability = "") {
  const pool = payable(actor, kind, ability).find((p) => p.id === got.pool);
  // what buys nothing stays in the pool
  const spent = pool ? usedOf(Math.min(pool.value, Number(got.spend) || 0), poolWorth(pool, kind)) : 0;
  if (!pool || !spent) return { spent: 0, paid: [] };
  if (pool.item) {
    const paid = await inTurn(pool.item, () => change(pool.item, { "system.pool": Math.max(0, Number(pool.item.system.pool) - spent) }));
    return { spent: comesTo(spent, 1), paid };
  }
  if (pool.boost) {
    await changeEffect(actor, pool.id, pool.value - spent);
    return { spent: comesTo(spent, 1), paid: [boostChange(actor, pool.key, { was: pool.value, now: pool.value - spent })] };
  }
  await inTurn(actor, () => {
    const now = actor.getFlag(MODULE_ID, "foe")?.pools;
    return actor.setFlag(MODULE_ID, "foe", { pools: update("pools", now, pool.id, { value: (read("pools", now).find((p) => p.id === pool.id)?.value ?? 0) - spent }) });
  });
  return { spent: comesTo(spent, poolWorth(pool, kind)), paid: [rowChange(actor, `flags.${MODULE_ID}.foe.pools`, pool.id, "value", { was: pool.value, now: pool.value - spent })] };
}
