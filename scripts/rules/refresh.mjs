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
  const n = num(foe.refresh);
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
 * Takes up to `n` tokens from a pool into a hero's General ability, no
 * further than its rating; runs on the GM's client.
 * @param {{pool: string, item: string, n: number}} claim the pool's id, the ability's uuid, how many
 */
async function claim({ pool, item, n }) {
  const ability = /** @type {any} */ (foundry.utils.fromUuidSync(String(item)));
  const from = partyPools().find((p) => p.id === pool);
  if (!ability || ability.type !== "generalAbility" || !from) return;
  // each token restores the rules' points; a token is spent whole
  const rate = rulesValues().refreshRate;
  if (typeof rate !== "number" || rate < 1) return;
  const room = Math.max(0, num(ability.system.rating) - num(ability.system.pool));
  const take = Math.min(num(n), from.value, Math.ceil(room / rate));
  if (!take) return;
  await addTokens(from.id, -take);
  const was = num(ability.system.pool);
  await ability.update({ "system.pool": Math.min(num(ability.system.rating), was + take * rate) });
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({
    speaker: foundry.documents.ChatMessage.getSpeaker({ actor: ability.parent }),
    content: `<div class="sots-extras sots-refresh-card"><p>${esc(t("Claimed", { name: ability.parent?.name ?? "", n: take, pool: from.name || t("Pool"), ability: ability.name, points: num(ability.system.pool) - was }))}</p></div>`,
  }));
}

/**
 * Asks which General ability to refill, and by how much, from a party pool.
 * @param {any} actor the hero
 * @param {string} poolId
 */
export async function claimRefresh(actor, poolId) {
  if (typeof rulesValues().refreshRate !== "number") {
    ui.notifications?.info(t("NoRate"));
    return;
  }
  if (chasing()) return void ui.notifications?.info(t("Held"));
  const pool = partyPools().find((p) => p.id === poolId);
  const abilities = (actor?.items ?? []).filter((/** @type {any} */ i) => i.type === "generalAbility" && !i.system.linkToResource && num(i.system.pool) < num(i.system.rating));
  if (!pool?.value || !abilities.length) {
    ui.notifications?.info(t("Nothing"));
    return;
  }
  const got = /** @type {any} */ (await DialogV2.prompt(/** @type {any} */ ({
    window: { title: t("ClaimTitle", { pool: pool.name || t("Pool") }) },
    classes: ["sots-extras", "sots-roll-dialog"],
    content: `<div class="form-group"><label>${esc(t("Ability"))}</label><select name="item">${abilities.map((/** @type {any} */ i) => `<option value="${esc(i.uuid)}">${esc(i.name)} (${num(i.system.pool)}/${num(i.system.rating)})</option>`).join("")}</select></div>
<div class="form-group"><label>${esc(t("Tokens"))}</label><input name="n" type="number" min="1" max="${pool.value}" step="1" value="1"></div>`,
    ok: { label: t("Claim"), callback: (/** @type {any} */ _e, /** @type {any} */ button) => Object.fromEntries(new FormData(button.form).entries()) },
    rejectClose: false,
  })));
  if (!got) return;
  await relay("claim", { pool: pool.id, item: String(got.item), n: num(got.n) });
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
