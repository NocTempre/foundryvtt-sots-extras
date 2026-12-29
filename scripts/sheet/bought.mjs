/** What was bought with points, as a card says it. */
import { esc, words } from "../text.mjs";
import { nameOf } from "../rules/ranks.mjs";

/** @typedef {import("../rules/ranks.mjs").Way} Way */

/** @typedef {import("./buy.mjs").Bought} Bought */

const t = words("Buy");

/** A colour as a style of its own, where there is one. */
export const coin = (/** @type {string} */ name, /** @type {string} */ color) => (/^#[\da-f]{6}$/iu.test(color) ? `style="--sots-extras-${name}: ${color}"` : "");

/**
 * What was bought, as a line of the card.
 * @param {Bought} bought
 */
export const boughtHtml = ({ name, img, color, on, ends }) => `<p class="sots-bought"><i class="sots-coin" ${coin("coin", color)}><img src="${esc(img)}" alt=""></i><span><b>${esc(name)}</b>${on ? ` ${esc(t("On", { name: on }))}` : ""}${ends ? `<small>${esc(game.i18n?.localize(`SOTS-EXTRAS.Effects.Until.${ends}`) ?? ends)}</small>` : ""}</span></p>`;

/**
 * Who spent what, in words.
 * @param {any} item
 * @param {number} n
 * @param {Way} [way] what they are spent as, where an item lets them be another's
 * @param {{n: number, name: string}|null} [hall] how many of them are the sanctum's
 */
export const spentHtml = (item, n, way, hall = null) =>
  `<p>${t(`${n === 1 ? "SpentOne" : "Spent"}${way?.by ? "As" : ""}`, { who: `<b>${esc(item.parent?.name)}</b>`, n, ability: `<b>${esc(item.name)}</b>`, ...(way?.by ? { as: `<b>${esc(nameOf(item.parent, way.key))}</b>`, item: esc(way.by) } : {}) })}${hall ? ` ${esc(game.i18n?.format("SOTS-EXTRAS.Sanctum.From", hall))}` : ""}</p>`;
