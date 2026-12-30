/** What heat, cold and a blow to the head add to a hero's Difficulties. */
import { int } from "../numbers.mjs";
import { nowOf } from "./effects.mjs";
import { words } from "../text.mjs";

const t = words("Hazard");

/** What heat or cold adds to someone's tests until it is taken off, spared it for now or not. */
export const climateOn = (/** @type {any} */ actor) => int(nowOf(actor).climate);

/**
 * What heat or cold, and a first failure without air, add to a hero's tests.
 * @param {any} actor
 * @returns {{climate: {n: number, why: string}|null, dazed: {n: number, why: string}|null}}
 */
export function exposureOf(actor) {
  const [climate, dazed] = [climateOn(actor), int(nowOf(actor).dazed)].map((n, i) => (i || !nowOf(actor).spared ? n : 0));
  return { climate: climate ? { n: climate, why: t("ClimateWhy", { n: climate }) } : null, dazed: dazed ? { n: dazed, why: t("DazedWhy", { n: dazed }) } : null };
}
