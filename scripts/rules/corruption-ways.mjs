/** The ways to address Corruption, as fields of a board. */
import { waysOf } from "./corruption-cost.mjs";
import { esc, words } from "../text.mjs";
import { int, whole } from "../numbers.mjs";

/** @typedef {import("./corruption.mjs").Ways} Ways */

const t = words("Corruption");

const WAYS = /** @type {const} */ (["inward", "outward", "loss"]);

/**
 * Both ways on the board that spends the points, each number to type over.
 * @param {number} n
 */
export function corruptionWays(n) {
  const ways = waysOf(n);
  if (!ways) return "";
  const field = (/** @type {keyof Ways} */ k) => `<div class="form-group"><label>${esc(t(`Way.${k}`))}</label><input name="way.${k}" type="number" min="0" step="1" value="${ways[k]}"></div>`;
  return `<fieldset class="sots-ways"><legend>${esc(t("Address"))}</legend><div><b>${esc(t("Way.In"))}</b>${field("inward")}</div><div><b>${esc(t("Way.Out"))}</b>${field("outward")}${field("loss")}</div></fieldset>`;
}

/**
 * The numbers go with the points until they are typed over.
 * @param {HTMLFormElement} form
 */
export function followWays(form) {
  const input = (/** @type {string} */ name) => /** @type {HTMLInputElement|null} */ (form.elements.namedItem(name));
  const look = () => {
    const ways = waysOf(Math.max(1, int(input("spend")?.value) + int(input("sanctum")?.value)));
    for (const k of WAYS) {
      const el = input(`way.${k}`);
      if (ways && el && !el.dataset.typed) el.value = String(ways[k]);
    }
  };
  for (const kind of ["input", "change"]) {
    form.addEventListener(kind, (event) => {
      const el = /** @type {HTMLInputElement} */ (event.target);
      if (el.name.startsWith("way.")) el.dataset.typed = "1";
      else look();
    });
  }
  look();
}

/**
 * The numbers as the board left them.
 * @param {Record<string, any>} got
 * @returns {Partial<Ways>}
 */
export const typedWays = (got) => Object.fromEntries(WAYS.filter((k) => got[`way.${k}`] !== undefined && got[`way.${k}`] !== "").map((k) => [k, whole(got[`way.${k}`])]));
