/**
 * When a hero is not their own master. A weapon with a Berserk tag drives a
 * wounded hero berserk for the fight unless they keep their calm: every die of
 * damage then counts as a 6, and the difference is lost from Morale. A book
 * that possesses tries it the first time it is used in an adventure: the hero
 * loses Morale or is possessed, and may throw it off when they are hurt. The
 * Difficulties are the item's own.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { gmHere, onRelay, relay } from "../relay.mjs";
import { tagNumber } from "./fight-math.mjs";
import { fight } from "./field.mjs";
import { followTest } from "./follow.mjs";
import { optionOn } from "./options.mjs";

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Frenzy.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));
const int = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);
const FLAG = "frenzy";

/** @typedef {{what: "calm"|"leave"|"possess"|"free", item: string, n: number, loss?: number}} Asks what a card asks of a hero: the item's name, the Difficulty, and the Morale that buys it off */

const moraleOf = (/** @type {any} */ actor) => actor?.items?.find((/** @type {any} */ i) => i.system?.linkToResource && i.system?.resourceId === "morale");
const stateOf = (/** @type {any} */ actor) => actor?.getFlag?.(MODULE_ID, FLAG) ?? {};

/** The weapon that would drive a hero berserk. */
export const rageOf = (/** @type {any} */ actor) => actor?.items?.find((/** @type {any} */ i) => tagNumber([...(i.system?.tags ?? [])], "berserk") > 0) ?? null;

/** Whether a hero is berserk in the fight under way. */
export const isBerserk = (/** @type {any} */ actor) => Boolean(fight()) && stateOf(actor).berserk === fight().id;

/** What has possessed a hero, or null. */
export const possessedBy = (/** @type {any} */ actor) => stateOf(actor).possessed ?? null;

/**
 * A card about a hero, with the way out its item gives.
 * @param {any} actor
 * @param {string} line
 * @param {Asks|null} [asks]
 */
async function say(actor, line, asks = null) {
  /** @type {string[]} */
  const buttons = [];
  const add = (/** @type {string} */ what, /** @type {string} */ label) => buttons.push(`<button type="button" data-sots-frenzy="${what}">${esc(label)}</button>`);
  // a Maneuver is resisted with a test only where the table plays it so
  if (asks && moraleOf(actor) && (asks.what !== "possess" || optionOn("maneuverTest"))) add("test", t(`Test.${asks.what}`, { n: asks.n }));
  if (asks?.what === "possess" && asks.loss) add("take", t("Take", { n: asks.loss }));
  if (asks?.what === "calm") add("yield", t("Rage"));
  if (asks?.what === "possess") add("yield", t("Yield"));
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({
    speaker: foundry.documents.ChatMessage.getSpeaker({ actor }),
    content: `<div class="sots-extras sots-band-card"><p>${esc(line)}</p>${buttons.join("")}</div>`,
    ...(asks ? { flags: { [MODULE_ID]: { [FLAG]: { actor: actor.uuid, ...asks } } } } : {}),
  }));
}

/**
 * Drives a hero berserk until the fight ends or they calm down.
 * @param {any} actor
 */
export async function goBerserk(actor) {
  if (!fight() || isBerserk(actor)) return;
  const weapon = rageOf(actor);
  await actor.setFlag(MODULE_ID, FLAG, { berserk: fight().id });
  const n = tagNumber([...(weapon?.system.tags ?? [])], "calms");
  await say(actor, t("Berserk", { name: actor.name }), n ? { what: "leave", item: String(weapon.name), n } : null);
}

/**
 * A hero was hurt: the weapon calls, and whoever is possessed may throw it off.
 * @param {any} actor
 */
export async function injured(actor) {
  if (actor?.type !== "pc") return;
  const weapon = rageOf(actor);
  if (weapon && fight() && !isBerserk(actor)) await say(actor, t("Calls", { name: actor.name, item: weapon.name }), { what: "calm", item: String(weapon.name), n: tagNumber([...weapon.system.tags], "berserk") });
  const held = possessedBy(actor);
  if (held) await say(actor, t("Held", { name: actor.name, item: held.item }), { what: "free", item: String(held.item), n: int(held.n) });
}

/**
 * A book used for the first time this adventure tries to possess its reader.
 * @param {any} item
 */
export async function opened(item) {
  if (item?.type !== "equipment" || item.getFlag(MODULE_ID, "usedNow")) return;
  await item.setFlag(MODULE_ID, "usedNow", true);
  const { possession, possessionLoss } = item.system.fields ?? {};
  const n = int(possession);
  if (n > 0) await say(item.parent, t("Reaches", { name: item.parent.name, item: item.name, n }), { what: "possess", item: String(item.name), n, loss: int(possessionLoss) });
}

/**
 * A new adventure finds no one berserk or possessed.
 * @param {any} actor
 */
export const ownMaster = async (actor) => {
  if (actor.getFlag(MODULE_ID, FLAG)) await actor.setFlag(MODULE_ID, FLAG, { berserk: "", possessed: null });
};

/**
 * What came of a card, on its hero.
 * @param {any} actor
 * @param {Asks} asks
 * @param {boolean} held whether the hero stayed, or got back, their own master
 */
async function settle(actor, asks, held) {
  if (asks.what === "calm" && !held) return goBerserk(actor);
  if (asks.what === "leave" && held) {
    await actor.setFlag(MODULE_ID, FLAG, { berserk: "" });
    return say(actor, t("Calm", { name: actor.name }));
  }
  if (asks.what === "possess" && !held) {
    await actor.setFlag(MODULE_ID, FLAG, { possessed: { item: asks.item, n: asks.n } });
    return say(actor, t("Possessed", { name: actor.name, item: asks.item }));
  }
  if (asks.what === "free" && held) {
    await actor.setFlag(MODULE_ID, FLAG, { possessed: null });
    return say(actor, t("Free", { name: actor.name, item: asks.item }));
  }
}

/** @param {MouseEvent} event */
async function onClick(event) {
  const button = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-sots-frenzy]");
  if (!(button instanceof HTMLButtonElement) || button.disabled) return;
  const message = /** @type {any} */ (game.messages?.get(String(button.closest("[data-message-id]")?.getAttribute("data-message-id"))));
  const asks = message?.getFlag(MODULE_ID, FLAG);
  const actor = /** @type {any} */ (asks ? foundry.utils.fromUuidSync(asks.actor) : null);
  if (!actor?.isOwner || asks.done) return;
  const close = async () => {
    if (message.isOwner) await message.setFlag(MODULE_ID, FLAG, { done: true });
    else if (gmHere()) await relay("frenzy", { message: message.id });
  };
  const morale = moraleOf(actor);
  if (button.dataset.sotsFrenzy === "test") {
    return followTest(morale, asks.n, async ({ passed }) => {
      // the rage may be left by a later test; every other card asks once
      if (asks.what !== "leave" || passed) await close();
      await settle(actor, asks, passed);
    });
  }
  await close();
  if (button.dataset.sotsFrenzy === "take") await morale?.update({ "system.pool": int(morale.system.pool) - int(asks.loss) });
  else await settle(actor, asks, false);
}

export function registerFrenzy() {
  Hooks.once("ready", () => document.body.addEventListener("click", (event) => void onClick(event)));
  Hooks.on("renderChatMessageHTML", (/** @type {any} */ message, /** @type {HTMLElement} */ html) => {
    const asks = message.getFlag(MODULE_ID, FLAG);
    if (!asks) return;
    const actor = /** @type {any} */ (foundry.utils.fromUuidSync(asks.actor));
    for (const b of /** @type {NodeListOf<HTMLButtonElement>} */ (html.querySelectorAll("[data-sots-frenzy]"))) b.disabled = Boolean(asks.done) || !actor?.isOwner;
  });
  onRelay("frenzy", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    const actor = /** @type {any} */ (foundry.utils.fromUuidSync(String(message?.getFlag(MODULE_ID, FLAG)?.actor ?? "")));
    const user = game.users?.get(userId);
    if (user && actor?.testUserPermission(user, "OWNER")) await message.setFlag(MODULE_ID, FLAG, { done: true });
  });
}
