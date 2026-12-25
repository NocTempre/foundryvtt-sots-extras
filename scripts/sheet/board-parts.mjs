/**
 * What the boards are built from: the band that says what the die needs, the
 * points with their steps, a sum whose parts can each be changed, and what
 * else a roll may take, put away behind a link until it is wanted.
 */
import { needs } from "./how-math.mjs";
import { leftHtml, stackHtml } from "./stack.mjs";
import { iconHtml } from "./icons.mjs";
import { abilityGroups } from "./ability-groups.mjs";
import { paletteColor, paletteIcon } from "../rules/table-store.mjs";
import { comesTo } from "../rules/malus-math.mjs";
import { esc, words } from "../text.mjs";
import { int, FACES } from "../numbers.mjs";
import { closestTo } from "../find.mjs";

const t = words("Board");
/** What the die can show. */
export const SHOWS = Array.from({ length: FACES }, (_, i) => i + 1);

/** @param {string} category an ability's group; one the table does not name goes with the General abilities */
const groupRow = (category) => abilityGroups().find((g) => g.name === category) ?? abilityGroups("general").at(0);

/**
 * The board's head: the ability with its group's icon and colour, both the
 * GM's to change. An attack takes the colour of the track it hurts. In a
 * window it goes in the title bar (scripts/frame.mjs).
 * @param {{name: string, who?: string, category?: string, track?: string, attack?: boolean, icon?: string, color?: string}} head icon, color: its own, over the group's
 */
export function boardHead({ name, who = "", category = "", track = "", attack = false, icon = "", color = "" }) {
  const group = groupRow(category);
  const own = color || group?.color || "var(--sots-extras-ink)";
  const hurts = attack ? ["health", "morale"].map((x) => `--sots-extras-c-${x}: ${paletteColor(x) || own}`).join("; ") : "";
  // with nothing of its own it is a tool's: its frame stays neutral, with the icon of its track or the tools'
  const about = color || category ? "data-about" : "";
  return `<header class="sots-board-head" ${about} data-hurts="${esc(attack ? track : "")}" style="--sots-extras-dot: ${esc(own)}; ${esc(hurts)}">${iconHtml(icon || (about ? group?.icon : paletteIcon(track || "bar")))}<b>${esc(name)}</b><i>${esc(who)}</i></header>`;
}

/** What the die has to show, kept in step with the board by `refreshOdds`. */
export const oddsBand = () => `<div class="sots-odds" aria-live="polite"><div><strong></strong><span></span></div><ol aria-hidden="true">${SHOWS.map((n) => `<li>${n}</li>`).join("")}</ol></div>`;

/**
 * The points a roll spends, as a stack; a click on its pile rolls.
 * @param {{name: string, value: number, min: number, max: number, category?: string, color?: string, ring?: string, label?: string, each?: number}} points category: the ability's group, for the tokens' colour; color: one of their own instead; ring: the colour of what paid for them; label: whose points, where the board's head does not say; each: how much one adds to the roll
 */
export const pointsRow = ({ name, value, min, max, category = "", color = "", ring = "", label = "", each = 1 }) =>
  `<div class="sots-points${ring ? " is-ringed" : ""}" style="--sots-extras-dot: ${esc(color || groupRow(category)?.color || "var(--sots-extras-ink)")}${ring ? `; --sots-extras-ring: ${esc(ring)}` : ""}"><b>${esc(label || t("Points"))}</b><span class="sots-stack-left">${leftHtml(max, value)}</span>${stackHtml({ name: (ring && label) || t("Points"), value, min, max, input: `name="${name}" data-each="${each}"`, pile: "data-roll-now" })}</div>`;

/**
 * Points a window asks for that no pool on it holds, as a stack, with a box beside it to type the number.
 * @param {{name: string, label: string, value: number, min?: number, max?: number, color: string}} points color: of the pool they belong to
 */
export const stackField = ({ name, label, value, min = 0, max = 99, color }) =>
  `<div class="sots-points sots-asked has-box" style="--sots-extras-dot: ${esc(color || "var(--sots-extras-ink)")}"><b>${esc(label)}</b>${stackHtml({ name: label, label, value, min, max, input: `name="${esc(name)}"`, pile: "data-roll-now" })}</div>`;

/**
 * A sum read from left to right: where it starts, what is picked, what it comes to.
 * @param {{title: string, start: string, pieces: string, final?: string, die?: boolean}} sum each as form groups; die: what it holds goes on the die, its picks against it
 */
export const sumRow = ({ title, start, pieces, final = "", die = false }) => `<fieldset class="sots-sum" ${die ? "data-die" : ""}><legend>${esc(title)}</legend>${start}<div class="sots-sum-pieces">${pieces}</div><div class="sots-sum-final">${final}</div></fieldset>`;

/**
 * One of a few, as buttons side by side; the select they stand for keeps the answer.
 * @param {string} label
 * @param {string} name
 * @param {{id: string, label: string}[]} options
 * @param {string} value
 */
export const switchField = (label, name, options, value) =>
  `<div class="form-group"><label>${esc(label)}</label><select name="${name}" hidden>${options.map((o) => `<option value="${esc(o.id)}" ${o.id === value ? "selected" : ""}>${esc(o.label)}</option>`).join("")}</select><div class="sots-roll-switch" role="group" aria-label="${esc(label)}">${options.map((o) => `<button type="button" data-switch="${esc(o.id)}" aria-pressed="${o.id === value}">${esc(o.label)}</button>`).join("")}</div></div>`;

document.addEventListener("click", (event) => {
  const button = closestTo(event.target, ".sots-roll-switch [data-switch]");
  const select = /** @type {HTMLSelectElement|null} */ (button?.closest(".form-group")?.querySelector("select") ?? null);
  if (!button || !select || select.value === button.dataset.switch) return;
  select.value = String(button.dataset.switch);
  for (const el of button.parentElement?.children ?? []) el.setAttribute("aria-pressed", String(el === button));
  select.dispatchEvent(new Event("change", { bubbles: true }));
});

/** A combatant as `whoField` lists it. */
export const faceOf = (/** @type {any} */ x) => ({ id: String(x.id), name: String(x.name), img: String(x.img || x.actor?.img || "") });

/**
 * Who is in something: a portrait each, ringed when picked. The answers are `who`, for the window to give as a list.
 * @param {string} title
 * @param {{id: string, name: string, img?: string, on?: boolean, note?: string, data?: string}[]} people data: what its box, or the label with `on` it, carries besides
 * @param {{all?: string}} [more] all: the words of a button that picks everyone, or no one once all are
 */
export const whoField = (title, people, { all = "" } = {}) =>
  `<fieldset class="sots-who"><legend>${esc(title)}</legend>${all ? `<button type="button" data-who-all>${esc(all)}</button>` : ""}${people.map((p) => `<label class="checkbox"><input type="checkbox" name="who" value="${esc(p.id)}" ${p.data ?? ""} ${p.on ? "checked" : ""}><img src="${esc(p.img || "icons/svg/mystery-man.svg")}" alt=""><span>${esc(p.name)}</span>${p.note ? `<small>${esc(p.note)}</small>` : ""}</label>`).join("")}</fieldset>`;

document.addEventListener("click", (event) => {
  const field = closestTo(event.target, ".sots-who [data-who-all]")?.closest(".sots-who");
  if (!field) return;
  const boxes = [.../** @type {NodeListOf<HTMLInputElement>} */ (field.querySelectorAll("input[name=who]:enabled"))].filter((b) => !b.closest("label")?.hidden);
  const on = !boxes.every((b) => b.checked);
  for (const box of boxes) box.checked = on;
  field.dispatchEvent(new Event("change", { bubbles: true }));
});

/**
 * What a hit does: what is added to its dice, and the number it comes to, where the roller sets that.
 * @param {string} added
 */
export const damageRow = (added) => sumRow({ title: t("Damage"), start: added, pieces: "", final: `<div class="form-group"><label>${esc(t("Effect"))}</label><input name="effect" type="number" min="0" step="1" placeholder="${esc(t("EffectBlank"))}" data-tooltip="${esc(t("EffectHint"))}"></div>` });

/**
 * One thing a roll may take besides, put away until its link is used.
 * @param {string} key its words are SOTS-EXTRAS.Board.Shows.<key>
 * @param {string} html its form groups; none leaves it out
 * @param {string} [cls]
 */
export const extra = (key, html, cls = "") => (html ? { key, html: `<div class="sots-extra ${cls}" data-extra="${key}">${html}</div>`, out: cls.includes("is-shown") } : null);

/** @param {({key: string, html: string, out?: boolean}|null)[]} list out: shown from the start, so nothing brings it out */
export function extras(list) {
  const kept = list.filter((x) => x !== null);
  return kept.length ? `${kept.map((x) => x.html).join("")}<div class="sots-shows">${kept.filter((x) => !x.out).map((x) => `<button type="button" data-shows="${x.key}"><i class="fa-solid fa-plus" inert></i> ${esc(t(`Shows.${x.key}`))}</button>`).join("")}</div>` : "";
}

/** @param {Element} part an extra */
function show(part) {
  part.classList.add("is-shown");
  part.parentElement?.querySelector(`[data-shows="${/** @type {HTMLElement} */ (part).dataset.extra}"]`)?.remove();
}

/**
 * Brings out the extra a field is in.
 * @param {Element} field
 */
export function showFor(field) {
  const part = field.closest(".sots-extra");
  if (part) show(part);
}

/**
 * What the pick lists of the board's sums add.
 * @param {HTMLFormElement} form
 * @param {boolean} [die] those that count against the die, and not those that raise what it has to meet
 */
export function pickedSum(form, die = false) {
  let sum = 0;
  for (const el of /** @type {NodeListOf<HTMLSelectElement>} */ (form.querySelectorAll(`.sots-sum${die ? "[data-die]" : ":not([data-die])"} .sots-pick select`))) {
    const own = /** @type {HTMLInputElement|null} */ (el.value === "custom" ? form.querySelector(`[name="${el.name}.n"]`) : null);
    sum += int(own ? own.value : el.selectedOptions.item(0)?.dataset.n);
  }
  return sum;
}

/**
 * What stands on the die besides points: a foe's own bonus and the like.
 * @param {HTMLFormElement} form
 */
function onDie(form) {
  let sum = int(/** @type {HTMLInputElement|null} */ (form.querySelector("[data-die] [name=bonus]"))?.value) - pickedSum(form, true);
  for (const el of form.querySelectorAll("[data-die] :is(option:checked, input:checked)[data-adds]")) sum += Number(/** @type {HTMLElement} */ (el).dataset.adds);
  return sum;
}

/** @param {HTMLFormElement} form */
export function refreshOdds(form) {
  const band = form.querySelector(".sots-odds");
  const head = /** @type {HTMLElement|null} */ ((form.closest(".application") ?? form).querySelector(".sots-board-head"));
  const track = /** @type {HTMLSelectElement|null} */ (form.querySelector("select[name=track]"))?.value;
  if (head?.dataset.hurts && track) head.dataset.hurts = track;
  const [strong, span] = [band?.querySelector("strong"), band?.querySelector("span")];
  if (!band || !strong || !span) {
    return;
  }
  // with nobody, or several, to meet there is no one number
  /** @type {HTMLElement} */ (band).hidden = !form.querySelector("[name=final]");
  const value = (/** @type {string} */ name) => /** @type {HTMLInputElement|null} */ (form.querySelector(`[name=${name}]`))?.value ?? "";
  const final = value("final");
  const spend = comesTo(Number(value("spend")) + Number(value("sanctum")), Number(/** @type {HTMLInputElement|null} */ (form.querySelector("[name=spend]"))?.dataset.each ?? 1));
  const adds = spend + onDie(form);
  const need = final === "" ? null : needs(Number(final), adds);
  const needSays = () => {
    if (need === null) return t("Blank");
    if (need <= 1) return t("Any");
    return need > FACES ? t("Never", { n: need - FACES }) : t("Needs", { n: need });
  };
  strong.textContent = needSays();
  span.textContent = adds > 0 ? t("Spend", { n: adds }) : "";
  for (const [i, li] of [...band.querySelectorAll("li")].entries()) li.classList.toggle("is-hit", need !== null && i + 1 >= need);
}

document.addEventListener("click", (event) => {
  const button = closestTo(event.target, ".sots-roll-dialog :is([data-roll-now], [data-shows])");
  if (!button) return;
  const form = button.closest("form");
  // the pile rolls as the board's own button does
  if (button.dataset.rollNow !== undefined) {
    (/** @type {HTMLElement|null} */ (form?.querySelector("button[data-action=ok]"))?.click());
    return;
  }
  const part = form?.querySelector(`[data-extra="${button.dataset.shows}"]`);
  if (!part) return;
  show(part);
  /** @type {HTMLElement|null} */ (part.querySelector("input, select"))?.focus();
});
