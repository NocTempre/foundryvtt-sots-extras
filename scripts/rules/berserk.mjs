/** Whether a hero is berserk, and what sets them off. */
import { tagNumber } from "./fight-math.mjs";
import { nowOf, kindOf, putOn } from "./effects.mjs";
import { esc, words } from "../text.mjs";
import { optionOn } from "./option-on.mjs";
import { postCard } from "../chat.mjs";
import { fight } from "./field.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { int } from "../numbers.mjs";

/** @typedef {import("./frenzy.mjs").Asks} Asks */

const t = words("Frenzy");

export const FLAG = "frenzy";

export const moraleOf = (/** @type {any} */ actor) => actor?.items?.find((/** @type {any} */ i) => i.system?.linkToResource && i.system?.resourceId === "morale");

/** The weapon that would drive a hero berserk. */
export const rageOf = (/** @type {any} */ actor) => actor?.items?.find((/** @type {any} */ i) => tagNumber([...(i.system?.tags ?? [])], "berserk") > 0) ?? null;

/** Whether a hero is berserk. */
export const isBerserk = (/** @type {any} */ actor) => nowOf(actor).berserk === true;

/**
 * A card about a hero, with the way out its item gives.
 * @param {any} actor
 * @param {string} line
 * @param {Asks|null} [asks]
 */
export async function say(actor, line, asks = null) {
  /** @type {string[]} */
  const buttons = [];
  const add = (/** @type {string} */ what, /** @type {string} */ label) => buttons.push(`<button type="button" data-sots-frenzy="${what}"${what === "test" ? " data-board" : ""}>${esc(label)}</button>`);
  // a Maneuver is resisted with a test only where the table plays it so
  if (asks?.n && moraleOf(actor) && (asks.what !== "possess" || optionOn("maneuverTest"))) add("test", t(`Test.${asks.what}`, { n: asks.n }));
  if (asks?.what === "possess" && asks.loss) add("take", t("Take", { n: asks.loss }));
  if (asks?.what === "calm") add("yield", t("Rage"));
  if (asks?.what === "possess") add("yield", t("Yield"));
  await postCard(actor, `<p>${esc(line)}</p>${buttons.join("")}`, { flags: asks ? { [FLAG]: { actor: actor.uuid, ...asks } } : {} });
}

/**
 * @param {any} actor
 * @param {string} id
 * @param {import("./effects.mjs").Paid} [by]
 */
export async function put(actor, id, by) {
  const kind = kindOf(id);
  if (kind) await putOn(actor, by?.item ? { ...kind, name: `${kind.name}: ${by.item}` } : kind, by);
}

/**
 * Drives a hero berserk until the fight ends or they calm down.
 * @param {any} actor
 */
export async function goBerserk(actor) {
  if (!fight() || isBerserk(actor)) return;
  const weapon = rageOf(actor);
  await put(actor, "berserk");
  const n = tagNumber([...(weapon?.system.tags ?? [])], "calms");
  await say(actor, t("Berserk", { name: actor.name }), n ? { what: "leave", item: String(weapon.name), n } : null);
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
