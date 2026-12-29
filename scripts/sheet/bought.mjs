/** What was bought with points, as a card says it. */
import { esc, words } from "../text.mjs";

/** @typedef {import("./buy.mjs").Bought} Bought */

const t = words("Buy");

/** A colour as a style of its own, where there is one. */
export const coin = (/** @type {string} */ name, /** @type {string} */ color) => (/^#[\da-f]{6}$/iu.test(color) ? `style="--sots-extras-${name}: ${color}"` : "");

/**
 * What was bought, as a line of the card.
 * @param {Bought} bought
 */
export const boughtHtml = ({ name, img, color, on, ends }) => `<p class="sots-bought"><i class="sots-coin" ${coin("coin", color)}><img src="${esc(img)}" alt=""></i><span><b>${esc(name)}</b>${on ? ` ${esc(t("On", { name: on }))}` : ""}${ends ? `<small>${esc(game.i18n?.localize(`SOTS-EXTRAS.Effects.Until.${ends}`) ?? ends)}</small>` : ""}</span></p>`;
