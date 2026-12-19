/**
 * Refresh tokens. A foe carries the tokens its stat block gives; when the GM
 * marks it defeated in the combat tracker (or from its sheet), they go into
 * the party's first pool, once per foe. A hero claims tokens from a party
 * pool to refill General pools one for one; a player's claim goes through
 * the GM's client, which keeps the world's pools (relay.mjs).
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { add } from "../sheet/lists.mjs";
import { addTokens, changePartyPools, partyPools } from "../sheet/pools.mjs";
import { onRelay, relay } from "../relay.mjs";
import { chasing } from "./contest.mjs";
import { rulesValues } from "./rules.mjs";

const { DialogV2 } = foundry.applications.api;
const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Refresh.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));
const num = (/** @type {unknown} */ v) => Math.max(0, Math.trunc(Number(v) || 0));

/**
 * Puts a defeated foe's tokens into the party's first pool, once.
 * @param {any} actor the foe (a token's own actor for an unlinked token)
 */
export async function awardRefresh(actor) {
  const foe = actor?.getFlag?.(MODULE_ID, "foe") ?? {};
  // a weapon may make a kill worth more (powers.mjs)
  const n = num(foe.refresh) * Math.max(1, num(foe.reward));
  if (!game.user?.isGM || !n || foe.refreshed) return;
  // a party whose last pool was removed gets one again, so no token is lost
  if (!partyPools().length) await changePartyPools((pools) => (pools.length ? pools : add("pools", pools, "party", {})));
  const pool = partyPools()[0];
  // what went where, so a reset can take it back
  await actor.setFlag(MODULE_ID, "foe", { refreshed: true, given: { pool: pool.id, n } });
  await addTokens(pool.id, n);
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({
    speaker: foundry.documents.ChatMessage.getSpeaker({ actor }),
    content: `<div class="sots-extras sots-refresh-card"><p>${esc(t("Awarded", { name: actor.name, n, pool: pool.name || t("Pool") }))}</p></div>`,
  }));
}

/**
 * Undoes a foe's award: its tokens leave the pool they went to (as many as
 * are still there), and the foe may be defeated again.
 * @param {any} actor the foe
 */
export async function takeBackRefresh(actor) {
  const foe = actor?.getFlag?.(MODULE_ID, "foe") ?? {};
  if (!game.user?.isGM || !foe.refreshed) return;
  const pool = partyPools().find((p) => p.id === foe.given?.pool);
  const n = pool ? Math.min(pool.value, num(foe.given?.n)) : 0;
  if (n && pool) await addTokens(pool.id, -n);
  await actor.setFlag(MODULE_ID, "foe", { refreshed: false, given: null });
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({
    speaker: foundry.documents.ChatMessage.getSpeaker({ actor }),
    content: `<div class="sots-extras sots-refresh-card"><p>${esc(t("TakenBack", { name: actor.name, n, pool: pool?.name || t("Pool") }))}</p></div>`,
  }));
}

/**
 * Refills a General ability with up to `n` tokens, no further than its
 * rating: each restores the rules' points, and is spent whole.
 * @param {any} ability
 * @param {number} n
 * @returns {Promise<{take: number, points: number}>} the tokens it took, and what they gave
 */
export async function refill(ability, n) {
  const rate = rulesValues().refreshRate;
  const was = num(ability.system.pool);
  const take = typeof rate === "number" && rate >= 1 ? Math.min(num(n), Math.ceil(Math.max(0, num(ability.system.rating) - was) / rate)) : 0;
  if (!take) return { take: 0, points: 0 };
  const now = Math.min(num(ability.system.rating), was + take * Number(rate));
  await ability.update({ "system.pool": now });
  return { take, points: now - was };
}

/**
 * Takes up to `n` tokens from a pool into a hero's General ability, no
 * further than its rating; runs on the GM's client.
 * @param {{pool: string, item: string, n: number}} claim the pool's id, the ability's uuid, how many
 */
async function claim({ pool, item, n }) {
  const ability = /** @type {any} */ (foundry.utils.fromUuidSync(String(item)));
  const from = partyPools().find((p) => p.id === pool);
  if (!ability || ability.type !== "generalAbility" || !from) return;
  const { take, points } = await refill(ability, Math.min(num(n), from.value));
  if (!take) return;
  await addTokens(from.id, -take);
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({
    speaker: foundry.documents.ChatMessage.getSpeaker({ actor: ability.parent }),
    content: `<div class="sots-extras sots-refresh-card"><p>${esc(t("Claimed", { name: ability.parent?.name ?? "", n: take, pool: from.name || t("Pool"), ability: ability.name, points }))}</p></div>`,
  }));
}

/**
 * Asks which General ability to refill from a party pool, and by how much.
 * @param {any} actor the hero
 * @param {string} poolId
 */
export async function claimRefresh(actor, poolId) {
  const pool = partyPools().find((p) => p.id === poolId);
  const got = await askClaim(actor, pool?.name || t("Pool"), pool?.value ?? 0);
  if (pool && got) await relay("claim", { pool: pool.id, ...got });
}

/**
 * The claim itself: which ability, and how many of the tokens there are.
 * @param {any} actor
 * @param {string} name the pool's
 * @param {number} most
 * @returns {Promise<{item: string, n: number}|null>}
 */
export async function askClaim(actor, name, most) {
  if (typeof rulesValues().refreshRate !== "number") {
    ui.notifications?.info(t("NoRate"));
    return null;
  }
  if (chasing()) {
    ui.notifications?.info(t("Held"));
    return null;
  }
  const abilities = (actor?.items ?? []).filter((/** @type {any} */ i) => i.type === "generalAbility" && !i.system.linkToResource && num(i.system.pool) < num(i.system.rating));
  if (!most || !abilities.length) {
    ui.notifications?.info(t("Nothing"));
    return null;
  }
  const got = /** @type {any} */ (await DialogV2.prompt(/** @type {any} */ ({
    window: { title: t("ClaimTitle", { pool: name }) },
    classes: ["sots-extras", "sots-roll-dialog"],
    content: `<div class="form-group"><label>${esc(t("Ability"))}</label><select name="item">${abilities.map((/** @type {any} */ i) => `<option value="${esc(i.uuid)}">${esc(i.name)} (${num(i.system.pool)}/${num(i.system.rating)})</option>`).join("")}</select></div>
<div class="form-group"><label>${esc(t("Tokens"))}</label><input name="n" type="number" min="1" max="${most}" step="1" value="1"></div>`,
    ok: { label: t("Claim"), callback: (/** @type {any} */ _e, /** @type {any} */ button) => Object.fromEntries(new FormData(button.form).entries()) },
    rejectClose: false,
  })));
  return got ? { item: String(got.item), n: num(got.n) } : null;
}

export function registerRefresh() {
  onRelay("claim", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const user = game.users?.get(userId);
    const ability = /** @type {any} */ (foundry.utils.fromUuidSync(String(data?.item)));
    if (!user || !ability?.parent?.testUserPermission(user, "OWNER")) return;
    return claim(data);
  });
  // the GM marks a combatant defeated: its tokens go to the party
  Hooks.on("updateCombatant", (/** @type {any} */ combatant, /** @type {any} */ changes, /** @type {any} */ _options, /** @type {string} */ userId) => {
    if (changes?.defeated === true && userId === game.user?.id && combatant.actor?.type === "npc") void awardRefresh(combatant.actor);
  });
}
