/** What was bought with points, as a card says it. */
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";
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

/** Who spent how many points of which ability, in words; as and by: what they were spent as, and the item that lets them. */
const spentLine = (/** @type {{who: string, n: number, ability: string, as?: string, by?: string}} */ { who, n, ability, as = "", by = "" }) =>
  t(`${n === 1 ? "SpentOne" : "Spent"}${by ? "As" : ""}`, { who: `<b>${esc(who)}</b>`, n, ability: `<b>${esc(ability)}</b>`, ...(by ? { as: `<b>${esc(as)}</b>`, item: esc(by) } : {}) });

/**
 * The system's own card for a spend says it as every other of ours does: who, how many points, and of what.
 * It is done as the card is drawn, so one from the system's sheet, a macro or an earlier version says it too.
 * @param {any} message
 * @param {HTMLElement} html
 */
export function drawSpend(message, html) {
  const card = /** @type {HTMLElement|null} */ (html.querySelector('.investigator-ability-test[data-mode="spend"]'));
  if (!card) return;
  const says = document.createElement("div");
  says.className = "sots-extras sots-band-card";
  says.innerHTML = `<p>${spentLine({ who: String(message.speaker?.alias ?? ""), n: int(message.rolls?.[0]?.total), ability: String(card.dataset.name) })}</p>`;
  card.replaceWith(says);
}

/**
 * Who spent what, in words.
 * @param {any} item
 * @param {number} n
 * @param {Way} [way] what they are spent as, where an item lets them be another's
 * @param {{n: number, name: string}|null} [hall] how many of them are the sanctum's
 */
export const spentHtml = (item, n, way, hall = null) =>
  `<p>${spentLine({ who: String(item.parent?.name), n, ability: String(item.name), ...(way?.by ? { as: nameOf(item.parent, way.key), by: way.by } : {}) })}${hall ? ` ${esc(game.i18n?.format("SOTS-EXTRAS.Sanctum.From", hall))}` : ""}</p>`;
