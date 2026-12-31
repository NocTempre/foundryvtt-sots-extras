/**
 * What makes someone's numbers other than the sheet's right now: the temporary
 * effects on them (effects.mjs), the wards over them (wards.mjs), and what a kill of them is worth. Each is read where it is kept, with its number to type over
 * and a way to end it, so nothing changes a roll unseen.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { bareName, fixedId } from "./effect-math.mjs";
import { addEffect } from "./effect-form.mjs";
import { changeEffect, shownOn } from "./effects.mjs";
import { change as changeWard } from "./weave.mjs";
import { coverPips } from "./field.mjs";
import { wardsOf } from "./wards.mjs";
import { wornSays } from "./ranks.mjs";
import { words } from "../text.mjs";
import { int } from "../numbers.mjs";

/** @typedef {{key: string, label: string, n: number|null, min: number|null, max: number|null, img?: string, color?: string, ends?: string, fixed?: boolean, pips?: string}} Effect fixed: it ends with something else, such as an item taken off; n: its number, where it has one to change; img, color, ends: a Foundry effect's icon, the colour of what paid for it, and how long it lasts */

/** The effects that are cover, which show its tokens. */
const COVER = new Set(["cover", "coverMorale"].map(fixedId));

const t = words("InEffect");
const ward = words("Ward");

/**
 * What is in effect on an actor now.
 * @param {any} actor
 * @returns {Effect[]}
 */
export function inEffect(actor) {
  /** @type {Effect[]} */
  const out = [];
  const add = (/** @type {string} */ key, /** @type {string} */ label, /** @type {number|null} */ n = null, min = 0, /** @type {number|null} */ max = null) => out.push({ key, label, n, min, max });
  for (const { id, name, n, ...e } of shownOn(actor)) out.push({ ...(COVER.has(id) ? { pips: coverPips(int(n)) } : {}), key: `effect.${id}`, label: n === null ? name : bareName({ name }), n, min: null, max: null, ...e });
  for (const item of actor.items) {
    const says = wornSays(item);
    if (says) out.push({ key: `worn.${item.id}`, label: `${item.name}: ${says}`, n: null, min: null, max: null, ends: t("Worn"), fixed: true });
  }
  // the uses a ward has left are the GM's to set; a player reads them
  for (const { id, by, left } of wardsOf(actor)) {
    if (game.user?.isGM) add(`ward.${id}`, ward("Left", { name: by }), left);
    else out.push({ key: `ward.${id}`, label: ward("Over", { name: by, n: left }), n: null, min: null, max: null, fixed: true });
  }
  const reward = int(actor.getFlag(MODULE_ID, "foe")?.reward);
  if (reward > 1) add("reward", t("Reward"), reward, 1);
  return out;
}

/**
 * Changes the number of something in effect, or ends it.
 * @param {any} actor
 * @param {string} key
 * @param {number} n 0 ends it
 */
export async function setEffect(actor, key, n) {
  const [what, part] = key.split(".", 2);
  if (what === "effect") {
    await changeEffect(actor, part, n);
    return;
  }
  if (what === "ward") await changeWard({ kind: "left", id: part, n });
  if (what === "reward") await actor.update({ [`flags.${MODULE_ID}.foe.reward`]: n });
}

/**
 * A sheet's fields for what is in effect: a number typed over, or one picked from the +.
 * @param {{document: any, isEditable: boolean}} sheet
 * @param {any} el the field that changed
 * @returns {Promise<void>|null} null for any other field
 */
export function effectField({ document: actor, isEditable }, el) {
  const { effect, addEffect: adds } = el?.dataset ?? {};
  if (effect === undefined && adds === undefined) return null;
  if (!isEditable || (adds !== undefined && !el.value)) return Promise.resolve();
  if (effect !== undefined) return setEffect(actor, el.closest("[data-entry]")?.getAttribute("data-entry") ?? "", int(el.value));
  const pick = el.value;
  el.value = "";
  return addEffect(actor, pick);
}
