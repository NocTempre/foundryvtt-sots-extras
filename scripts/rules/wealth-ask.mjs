/** A hero's Wealth, asked of the table, and what paying takes off a Grudge. */
import { wealthOf } from "../sheet/homes.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { postCard } from "../chat.mjs";
import { gmHere, relay } from "../relay.mjs";
import { read, update } from "../sheet/lists.mjs";
import { change } from "./undo.mjs";

/** @typedef {import("./spending.mjs").Charge} Charge */

/** The Wealth a hero has. */
export const wealthLeft = (/** @type {any} */ actor) => wealthOf(actor?.getFlag(MODULE_ID, "sheet")?.wealth);

export const say = (/** @type {any} */ actor, /** @type {string} */ content, flags = {}) =>
  postCard(actor ?? undefined, content, { kind: "corruption", flags });

/**
 * Asks the table for Wealth, from anyone: the hero who asks may put some down at once.
 * @param {{actor: any, what: string, need: number, then?: Charge["then"], n?: number}} ask need: 0 leaves the price to the GM
 */
export async function askWealth({ actor, what, need, then, n = 0 }) {
  if (n && !gmHere()) {
    void ui.notifications?.warn(game.i18n?.localize("SOTS-EXTRAS.Relay.NoGM") ?? "", { console: false });
    return;
  }
  const message = /** @type {any} */ (await say(actor, "<p></p>", { charge: { ability: "", wealth: true, need, unpriced: !need, what, ...(then ? { then } : {}), paid: {} } }));
  if (n) await relay("charge", { message: message?.id, item: actor.uuid, n });
}

/**
 * Takes a point off a Grudge that has been paid for.
 * @param {any} what the hero, by uuid, and the Allegiance's id
 */
export async function payGrudge({ actor: uuid, entry }) {
  const actor = /** @type {any} */ (foundry.utils.fromUuidSync(uuid, { strict: false }));
  const list = actor?.getFlag(MODULE_ID, "sheet")?.allegiances;
  const row = read("allegiances", list).find((a) => a.id === entry);
  if (!row?.unranked) return null;
  const changes = await change(actor, { [`flags.${MODULE_ID}.sheet.allegiances`]: update("allegiances", list, entry, { unranked: row.unranked - 1 }) });
  return { changes, says: game.i18n?.format("SOTS-EXTRAS.Life.PaidOff", { name: actor.name, faction: row.name }) ?? "" };
}
