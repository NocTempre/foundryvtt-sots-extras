/** What spending Corruption asks of the sorcerer, by the rules values. */
import { rulesValues } from "./rules.mjs";
import { roleOf } from "../sheet/abilities.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { int } from "../numbers.mjs";
import { postCard } from "../chat.mjs";
import { esc, words } from "../text.mjs";

/** @typedef {import("./corruption.mjs").Ways} Ways */

const t = words("Corruption");

/** The values addressing Corruption reads; null while any is unset. */
function values() {
  const r = rulesValues();
  const keys = ["internalBase", "internalStep", "externalBase", "externalStep", "externalLoss"];
  return keys.every((k) => k in r) ? r : null;
}

/** @param {any} item */
export const isCorruption = (item) => roleOf(item, MODULE_ID).corruption;

/**
 * What addressing so many points asks for, by the rules; null while they are unset.
 * @param {number} n
 * @returns {Ways|null}
 */
export function waysOf(n) {
  const r = values();
  return r ? { inward: int(r.internalBase) + int(r.internalStep) * n, outward: int(r.externalBase) + int(r.externalStep) * n, loss: int(r.externalLoss) } : null;
}

/**
 * Posts the choice that spending Corruption calls for.
 * @param {any} actor the sorcerer
 * @param {number} n points spent
 * @param {Partial<Ways>} [typed] numbers set by hand on the board
 * @param {string} [id] the card's, where something has to know it beforehand
 * @returns {Promise<string>} the card's uuid; empty where the rules ask nothing
 */
export async function addressCorruption(actor, n, typed = {}, id = foundry.utils.randomID()) {
  const r = values();
  const ruled = waysOf(n);
  if (!r || !ruled || n < 1) return "";
  const { inward, outward, loss } = { ...ruled, ...typed };
  const own = [
    ...(inward === ruled.inward ? [] : [t("TypedIn", { n: inward, was: ruled.inward })]),
    ...(outward === ruled.outward ? [] : [t("TypedOut", { n: outward, was: ruled.outward })]),
    ...(loss === ruled.loss ? [] : [t("TypedLoss", { n: loss, was: ruled.loss })]),
  ];
  await postCard(actor, `<p>${esc(t("Spent", { name: actor.name, n }))}</p><p>${esc(t("Works", { n, base: r.internalBase, step: r.internalStep, inward: ruled.inward, out: r.externalBase, outStep: r.externalStep, outward: ruled.outward }))}</p>${own.length ? `<p>${esc(own.join(" "))}</p>` : ""}
<button type="button" data-sots-corruption="inward" data-board data-difficulty="${inward}">${esc(t("Inward", { n: inward }))}</button>
<button type="button" data-sots-corruption="outward" data-difficulty="${outward}" data-loss="${loss}">${esc(t("Outward", { n: outward, loss }))}</button>`, { kind: "corruption", _id: id, flags: { corruption: { actor: actor.uuid, n } } });
  return `ChatMessage.${id}`;
}
