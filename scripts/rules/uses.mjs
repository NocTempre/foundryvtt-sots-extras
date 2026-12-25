/**
 * Gear that runs out: a rune, a token, a charm, a power that has to be
 * recharged. How often it can be used is the item's own (worn.mjs); what has
 * been used is kept on it as flags. A use comes back by hand, when a new
 * scene begins, when the adventure does, or for Refresh tokens.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { addTokens, partyPools, refreshPool } from "../sheet/pools.mjs";
import { onRelay, relay } from "../relay.mjs";
import { hasTag } from "./fight-math.mjs";
import { change, noted, tell } from "./undo.mjs";
import { rollsOf, usesOf } from "./worn.mjs";
import { limitNote } from "../sheet/told.mjs";
import { boardHead, pointsRow } from "../sheet/board-parts.mjs";
import { paletteColor, paletteIcon } from "./table-store.mjs";
import { wealthOf } from "../sheet/homes.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { postCard } from "../chat.mjs";

const t = words("Uses");

/**
 * Takes uses off an item.
 * @param {any} item
 * @param {number} [n]
 * @returns {Promise<import("./undo.mjs").Change[]>} for an Undo
 */
export function useUp(item, n = 1) {
  const u = usesOf(item);
  return noted(item, ["used", "usedScene", "usedNow"].map((k) => `flags.${MODULE_ID}.${k}`), () => item.update({ [`flags.${MODULE_ID}`]: { ...(u ? { used: Math.min(u.most, u.used + n) } : {}), usedScene: true, usedNow: true } }));
}

/**
 * Gives uses back, and clears what else was kept about them.
 * @param {any} item
 * @param {number} [n]
 */
export const giveBack = (item, n = 1) => item.update({ [`flags.${MODULE_ID}`]: { used: Math.max(0, int(item.getFlag(MODULE_ID, "used")) - n), usedScene: false, usedNow: false } });

/**
 * Says a hero used an item, with the item's own text a click away.
 * @param {any} item
 * @param {string} [on] whom it was used on
 * @param {import("./undo.mjs").Change[]} [changes] what the use changed on it, for the line's Undo
 */
export async function sayUse(item, on = "", changes = []) {
  const [u, rolls, favor] = [usesOf(item), rollsOf(item), int(item.system?.fields?.favor) > 0];
  const roll = rolls && (await new foundry.dice.Roll(rolls.formula).evaluate());
  const usedWord = () => {
    if (u) return on ? "UsedOn" : "Used";
    return "UsedPlain";
  };
  return postCard(item.parent, `<p>${esc(t(usedWord(), { name: item.parent.name, item: item.name, on, n: u?.left ?? 0 }))}</p>${roll ? `<p><b>${roll.total} ${esc(rolls.what)}</b></p>` : ""}${favor ? limitNote("Badge") : ""}<p>@UUID[${item.uuid}]{${esc(item.name)}}</p>`, { kind: "special", ...(roll ? { rolls: [roll] } : {}), flags: { ...(favor ? { told: { blank: true } } : {}), ...(changes.length ? { undo: { changes, made: [], tokens: null } } : {}) } });
}

/**
 * Refresh tokens from the party's pool recharge an item: all its price at once, or a use each. One recharged by giving Wealth away takes the hero's own.
 * @param {any} item
 */
export async function recharge(item) {
  const u = usesOf(item);
  if (!u?.used) return;
  if (u.wealth) {
    await rechargeByWealth(item, u.wealth);
    return;
  }
  const pool = refreshPool();
  if (!pool || pool.value < Math.max(1, u.price)) {
    void ui.notifications?.info(t("NoTokens", { n: Math.max(1, u.price) }));
    return;
  }
  const most = Math.min(u.used, pool.value);
  const n = u.price || int(await foundry.applications.api.DialogV2.prompt(/** @type {any} */ ({
    window: { title: t("Recharge", { name: item.name }) },
    classes: ["sots-extras", "sots-roll-dialog", "sots-board"],
    content: `${boardHead({ name: item.name, who: item.parent?.name ?? "", color: paletteColor("wealth"), icon: paletteIcon("wealth") })}${pointsRow({ name: "n", label: t("Tokens", { pool: pool.name }), value: most, min: 1, max: most, color: paletteColor("refresh") })}`,
    ok: { label: t("Recharge", { name: item.name }), callback: (/** @type {any} */ _e, /** @type {any} */ button) => button.form.elements.n.value },
    rejectClose: false,
  })));
  if (n > 0) await relay("recharge", { item: item.uuid, pool: pool.id, n });
}

/**
 * @param {any} item
 * @param {number} n the Wealth it takes
 */
async function rechargeByWealth(item, n) {
  const actor = item.parent;
  const has = wealthOf(actor?.getFlag(MODULE_ID, "sheet")?.wealth);
  if (has < n) {
    void ui.notifications?.info(t("NoWealth", { name: actor?.name, n }));
    return;
  }
  const at = `flags.${MODULE_ID}`;
  const changes = [...(await change(actor, { [`${at}.sheet.wealth`]: has - n })), ...(await change(item, { [`${at}.used`]: 0, [`${at}.usedScene`]: false, [`${at}.usedNow`]: false }))];
  await tell(actor, `<p>${esc(t("RechargedWealth", { name: actor.name, item: item.name, n }))}</p>`, { changes });
}

/** A new scene: what works once a scene works again, and what comes back by the scene gains one. */
async function newScene() {
  for (const actor of /** @type {any[]} */ (game.actors?.contents ?? [])) {
    if (actor.type !== "pc") continue;
    const changes = actor.items
      .filter((/** @type {any} */ i) => usesOf(i) && (i.getFlag(MODULE_ID, "usedScene") || int(i.getFlag(MODULE_ID, "used"))))
      .map((/** @type {any} */ i) => ({ _id: i.id, [`flags.${MODULE_ID}`]: { usedScene: false, ...(hasTag([...(i.system.tags ?? [])], "shatters") ? { used: Math.max(0, int(i.getFlag(MODULE_ID, "used")) - 1) } : {}) } }));
    if (changes.length) await actor.updateEmbeddedDocuments("Item", changes);
  }
}

export function registerUses() {
  Hooks.on("updateScene", (/** @type {any} */ _scene, /** @type {any} */ changes) => {
    if (changes.active === true && game.users?.activeGM?.isSelf) void newScene();
  });
  onRelay("recharge", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const item = /** @type {any} */ (foundry.utils.fromUuidSync(String(data?.item)));
    const user = game.users?.get(userId);
    const pool = partyPools().find((p) => p.id === data?.pool);
    const u = usesOf(item);
    if (!u || !user || !pool || !item.parent?.testUserPermission(user, "OWNER")) return;
    const n = u.price || Math.min(u.used, Math.max(0, int(data.n)));
    if (!n || !u.used || pool.value < n) return;
    await addTokens(pool.id, -n);
    const at = `flags.${MODULE_ID}`;
    const changes = await change(item, { [`${at}.used`]: Math.max(0, u.used - (u.price ? u.used : n)), [`${at}.usedScene`]: false, [`${at}.usedNow`]: false });
    await tell(item.parent, `<p>${esc(t("Recharged", { name: item.parent.name, item: item.name, n, pool: pool.name }))}</p>`, { changes, tokens: { pool: pool.id, n: -n } });
  });
}
