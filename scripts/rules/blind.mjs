/**
 * Not seeing: whoever has Foundry's own blind status is asked, on each test
 * and attack, how much sight matters to it, and the rules' figure for that
 * goes on the Difficulty. What nobody set a figure for is not offered.
 */
import { rulesValues } from "./rules.mjs";

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Blind.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));

/** The rules values, the least blinding first. */
const KEYS = /** @type {const} */ (["blindNear", "blindTouch", "blindLost"]);

/** The status that says it, by Foundry's own name for it. */
export const blindStatus = () => String(/** @type {any} */ (CONFIG).specialStatusEffects?.BLIND ?? "blind");

/** The figures the world has: which, and how much. */
const figures = () => KEYS.map((key) => ({ key, n: Math.trunc(Number(rulesValues()[key]) || 0) })).filter((x) => x.n > 0);

/** Whether being blinded does anything in this world. */
export const blindOffered = () => figures().length > 0;

export const isBlind = (/** @type {any} */ actor) => actor?.statuses?.has(blindStatus()) === true;

/**
 * The question, as a roll's dialog asks it; nothing for one who sees.
 * @param {any} actor who rolls
 */
export function blindField(actor) {
  const list = isBlind(actor) ? figures() : [];
  return list.length ? `<div class="form-group"><label>${esc(t("Ask"))}</label><select name="blind"><option value="">${esc(t("No"))}</option>${list.map(({ key, n }) => `<option value="${key}">${esc(t(key, { n }))}</option>`).join("")}</select></div>` : "";
}

/**
 * What the answer adds to the Difficulty, and why; null for nothing.
 * @param {any} actor
 * @param {Record<string, any>} got the dialog's answers
 * @returns {{n: number, why: string}|null}
 */
export function blindPick(actor, got) {
  const pick = isBlind(actor) ? figures().find((x) => x.key === got.blind) : null;
  return pick ? { n: pick.n, why: t("Why", { n: pick.n }) } : null;
}
