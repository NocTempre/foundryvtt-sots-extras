/**
 * Gear that runs out: a rune, a token, a charm, a power that has to be
 * recharged. How often it can be used is the item's own (worn.mjs); what has
 * been used is kept on it as flags. A use comes back by hand, when a new
 * scene begins, when the adventure does, or for Refresh tokens.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { addTokens, partyPools } from "../sheet/pools.mjs";
import { onRelay, relay } from "../relay.mjs";
import { hasTag } from "./fight-math.mjs";
import { usesOf } from "./worn.mjs";

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Uses.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));
const int = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);

/**
 * Takes uses off an item.
 * @param {any} item
 * @param {number} [n]
 */
export async function useUp(item, n = 1) {
  const u = usesOf(item);
  await item.update({ [`flags.${MODULE_ID}`]: { ...(u ? { used: Math.min(u.most, u.used + n) } : {}), usedScene: true, usedNow: true } });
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
 */
export async function sayUse(item, on = "") {
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({
    speaker: foundry.documents.ChatMessage.getSpeaker({ actor: item.parent }),
    content: `<div class="sots-extras sots-special-card"><p>${esc(t(on ? "UsedOn" : "Used", { name: item.parent.name, item: item.name, on, n: usesOf(item)?.left ?? 0 }))}</p><p>@UUID[${item.uuid}]{${esc(item.name)}}</p></div>`,
  }));
}

/**
 * Refresh tokens from the party's pool recharge an item: all its price at once, or a use each.
 * @param {any} item
 */
export async function recharge(item) {
  const u = usesOf(item);
  if (!u || !u.used) return;
  const pool = partyPools().find((p) => p.value >= Math.max(1, u.price));
  if (!pool) return void ui.notifications?.info(t("NoTokens", { n: Math.max(1, u.price) }));
  const most = Math.min(u.used, pool.value);
  const n = u.price || int(await foundry.applications.api.DialogV2.prompt(/** @type {any} */ ({
    window: { title: t("Recharge", { name: item.name }) },
    classes: ["sots-extras", "sots-roll-dialog"],
    content: `<div class="form-group"><label>${esc(t("Tokens", { pool: pool.name }))}</label><input type="number" name="n" min="1" max="${most}" step="1" value="${most}"></div>`,
    ok: { label: t("Recharge", { name: item.name }), callback: (/** @type {any} */ _e, /** @type {any} */ button) => button.form.elements.n.value },
    rejectClose: false,
  })));
  if (n > 0) await relay("recharge", { item: item.uuid, pool: pool.id, n });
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
    await giveBack(item, u.price ? u.used : n);
    await foundry.documents.ChatMessage.create(/** @type {any} */ ({ speaker: foundry.documents.ChatMessage.getSpeaker({ actor: item.parent }), content: `<div class="sots-extras sots-refresh-card"><p>${esc(t("Recharged", { name: item.parent.name, item: item.name, n, pool: pool.name }))}</p></div>` }));
  });
}
