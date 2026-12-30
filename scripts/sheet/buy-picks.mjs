/** The fields of a board that buys an effect with points: they show what is picked. */
import { OFF, CUSTOM } from "../pick-math.mjs";
import { onFoe, grows, isTold, reaches, takesFoe, spiritSide } from "../rules/effect-math.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { followStat } from "../rules/effect-form.mjs";
import { words } from "../text.mjs";

const t = words("Buy");

/**
 * Fills the fields in from a new pick, and takes what it costs as far as the pool goes.
 * @param {HTMLFormElement} form
 * @param {HTMLInputElement} picked
 * @param {{stat: HTMLInputElement, how: HTMLInputElement, n: HTMLInputElement, lasts: HTMLInputElement}} fields
 */
function fillBuy(form, picked, { stat, how, n, lasts }) {
  if (picked.value !== OFF && picked.value !== CUSTOM) {
    [stat.value, how.value, n.value, lasts.value] = [picked.dataset.stat ?? "", picked.dataset.how ?? "", picked.dataset.n ?? "", picked.dataset.lasts ?? ""];
  }
  const points = /** @type {HTMLInputElement|null} */ (form.elements.namedItem("spend"));
  if (points) {
    points.value = String(Math.min(Number(points.max), Number(picked.dataset.points ?? 1)));
    points.dispatchEvent(new Event("input", { bubbles: true }));
  }
  // what is lent against a foe is for someone else
  const whose = /** @type {HTMLSelectElement|null} */ (form.elements.namedItem("for"));
  if (whose && onFoe(stat.value) && !whose.value) whose.value = whose.options.item(1)?.value ?? "";
  if (points && grows(stat.value)) n.value = String((Number(picked.dataset.n) || 1) * Number(points.value));
}

/** The book's range as a hint beside the number, as for any the GM settles. */
function hintAt(/** @type {HTMLInputElement} */ n, /** @type {string} */ stat) {
  const { poisonMoreLow, poisonMoreHigh } = rulesValues();
  for (const [key, edge] of /** @type {const} */ ([["low", poisonMoreLow], ["high", poisonMoreHigh]])) {
    if (stat === "more" && typeof edge === "number") n.dataset[key] = String(edge);
    else Reflect.deleteProperty(n.dataset, key);
  }
  n.removeAttribute("data-outside");
}

/**
 * Shows the fields what is picked has, filled in from it.
 * @param {HTMLFormElement} form
 * @param {boolean} [fill] a new pick brings its own numbers
 */
export function followBuy(form, fill = false) {
  const picked = /** @type {HTMLInputElement|null} */ (form.querySelector("[name=boost]:checked"));
  const field = (/** @type {string} */ name) => /** @type {HTMLInputElement|null} */ (form.elements.namedItem(name));
  const [stat, how, n, lasts] = ["stat", "how", "n", "lasts"].map(field);
  if (!picked || !stat || !how || !n || !lasts) return;
  const [off, own] = [picked.value === OFF, picked.value === CUSTOM];
  if (fill) fillBuy(form, picked, { stat, how, n, lasts });
  followStat(form);
  const onOne = "foe" in picked.dataset;
  if (onOne) field("foe")?.closest(".form-group")?.toggleAttribute("hidden", false);
  hintAt(n, stat.value);
  showBuy(form, stat.value, { off, own, onOne, open: "open" in picked.dataset });
  how.hidden = !own;
  const label = n.closest(".form-group")?.querySelector("label");
  if (label) label.textContent = own ? (game.i18n?.localize("SOTS-EXTRAS.Effects.Form.By") ?? "") : t(how.value === "least" ? "Least" : "Add", { what: game.i18n?.localize(`SOTS-EXTRAS.Rules.Choice.${stat.value}`) ?? "" });
}

/** What the pick decides on its own: it has no length to pick, and no one to pick it for. */
const settled = (/** @type {string} */ stat) => stat === "cures" || isTold(stat);

/** Whether what is picked can be for another hero: not what reaches many, a foe, an animal or the spirit world. */
const forAnother = (/** @type {string} */ stat) => !settled(stat) && !reaches(stat) && !takesFoe(stat) && !spiritSide(stat);

/**
 * Shows each field where the pick has a use for it.
 * @param {HTMLFormElement} form
 * @param {string} stat
 * @param {{off: boolean, own: boolean, onOne: boolean, open: boolean}} picked off: nothing; own: made up by the table; onOne: put on one foe; open: the table settles what it does
 */
function showBuy(form, stat, { off, own, onOne, open }) {
  const show = (/** @type {string} */ name, /** @type {boolean} */ on) => /** @type {HTMLElement|null} */ (form.elements.namedItem(name))?.closest(".form-group")?.toggleAttribute("hidden", !on);
  const part = (/** @type {string} */ at, /** @type {boolean} */ on) => form.querySelector(at)?.toggleAttribute("hidden", !on);
  for (const name of ["label", "stat"]) show(name, own);
  if (off) for (const name of ["n", "of", "foe"]) show(name, false);
  const ready = !own && !off;
  part(".sots-buys-open", open);
  part("[data-stage]", !off && Boolean(spiritSide(stat)));
  for (const [at, is] of [["gaze", "gaze"], ["cures", "cures"], ["wakes", "wakes"], ["each-round", "hurts"]]) part(`[data-${at}]`, !off && stat === is);
  show("lasts", !off && stat !== "hurts" && !settled(stat));
  show("for", !off && forAnother(stat) && !(ready && stat === "bond") && !onOne);
  show("animal", ready && stat === "bond");
  show("blow", ready && stat === "guard");
}
