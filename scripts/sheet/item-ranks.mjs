/**
 * The list on an item's own window of what it does beyond its numbers
 * (rules/ranks-math.mjs): its one home, filled in by an import or by hand. It
 * stands above the fields of GUMSHOE's equipment sheet, whose window the
 * module does not own, and on the first page of a weapon's.
 */
import { MODULE_ID } from "./pack.mjs";
import { abilityGroups } from "./ability-groups.mjs";
import { ability } from "./abilities.mjs";
import { isAbilityItem } from "./ability-item.mjs";
import { inTurn } from "./writes.mjs";
import { isCarried } from "../gumshoe/categories.mjs";
import { givable, readyMades } from "../rules/effects.mjs";
import { burnsOf } from "../rules/harm-effect.mjs";
import { getTable } from "../rules/table-store.mjs";
import { isTold, onAbility, onFoe, onPerson, spiritSide } from "../rules/effect-math.mjs";
import { groupKey, KINDS, NEEDS, OPENS, wholeRow } from "../rules/ranks-math.mjs";
import { esc, optionHtml, words } from "../text.mjs";
import { int } from "../numbers.mjs";

const t = words("Ranks");
/** What a row is dragged as. */
const DRAG = "SotsExtrasRanks";

/** Whether an item is one a hero carries, so it can do this. */
const mayHave = (/** @type {any} */ item) => (item?.type === "equipment" ? isCarried(String(item.system?.categoryId ?? "")) : isAbilityItem(item, "attack"));

/** An item's rows as they stand, those still being filled in too. */
const rowsOf = (/** @type {any} */ item) => {
  const rows = item.getFlag(MODULE_ID, "ranks");
  return (Array.isArray(rows) ? rows : []).map(wholeRow);
};

/** Whether the list may be changed now: where the window has an edit switch, only while it is on. */
const mayType = (/** @type {any} */ app) => app.editing ?? app.isEditable;

/**
 * Writes an item's list, whole.
 * @param {any} app the item's window
 * @param {(rows: import("../rules/ranks-math.mjs").Row[]) => any[]} change
 */
async function write(app, change) {
  if (mayType(app)) await inTurn(app.document, () => app.document.setFlag(MODULE_ID, "ranks", change(rowsOf(app.document)).map(wholeRow)));
}

/**
 * The abilities a row may name, by group. Corruption has rules of its own for what its points do.
 * @param {string} value
 * @param {boolean} groups whether a whole group may be picked too
 */
function abilityOptions(value, groups) {
  return optionHtml("", "", value) + abilityGroups("investigative").map((g) => {
    const list = g.abilities.filter((a) => a.key && !ability(a.key)?.corruption);
    return list.length ? `<optgroup label="${esc(g.name)}">${groups ? optionHtml(groupKey(g.name), t("Any", { group: g.name }), value) : ""}${list.map((a) => optionHtml(a.key, a.name || a.key, value)).join("")}</optgroup>` : "";
  }).join("");
}

/** The effects someone may be given with nothing more asked: a hero's own, or a target's. */
const effectsFor = (/** @type {string} */ kind) => (kind === "self" ? givable().filter((r) => !onFoe(r.stat)) : readyMades().filter(({ stat }) => stat !== "bond" && ![onAbility, onPerson, onFoe, isTold, spiritSide].some((is) => is(stat))));

/** What a fire started burns as: a row of the GM's table, by its key. One the table no longer has stays picked, and says so. */
function burnsHtml(/** @type {string} */ value, /** @type {string} */ off) {
  const list = burnsOf(getTable("burns"));
  const lost = value && !list.some((b) => b.key === value) ? optionHtml(value, t("Gone"), value) : "";
  return `<select data-ranks-field="fire" aria-label="${esc(t("Field.fire"))}" ${off}>${optionHtml("", t("NoFire"), value)}${lost}${list.map((b) => optionHtml(b.key, b.name, value)).join("")}</select>`;
}

/**
 * What a row puts on or opens, the test that comes first, and for a fire what burns.
 * @param {import("../rules/ranks-math.mjs").Row} row
 * @param {string} off
 */
function whatHtml(row, off) {
  const list = row.kind === "opens" ? OPENS.map((id) => ({ id, name: t(`Opens.${id}`) })) : effectsFor(row.kind);
  // one the rules no longer have stays picked, and says so
  const lost = row.what && !list.some((x) => x.id === row.what) ? optionHtml(row.what, t("Gone"), row.what) : "";
  const tests = row.kind === "opens" && row.what === "cover" ? "" : `<select data-ranks-field="test" aria-label="${esc(t("Field.test"))}" ${off}>${optionHtml("", t("NoTest"), row.test)}${abilityGroups("general").flatMap((g) => g.abilities).filter((a) => a.key).map((a) => optionHtml(a.key, t("After", { ability: a.name || a.key }), row.test)).join("")}</select>`;
  return `<select data-ranks-field="what" aria-label="${esc(t("Field.what"))}" ${off}>${optionHtml("", "", row.what)}${lost}${list.map((x) => optionHtml(x.id, x.name, row.what)).join("")}</select>${tests}${row.what === "burn" ? burnsHtml(row.fire ?? "", off) : ""}`;
}

/**
 * @param {import("../rules/ranks-math.mjs").Row} row
 * @param {number} i
 * @param {boolean} editable
 */
function rowHtml(row, i, editable) {
  const needs = NEEDS[row.kind];
  const off = editable ? "" : "disabled";
  const pick = (/** @type {"from"|"to"} */ key) => (needs.includes(key) ? `<select data-ranks-field="${key}" aria-label="${esc(t(`Field.${key}`))}" ${off}>${abilityOptions(row[key], key === "from")}</select>` : "");
  return `<div class="sots-ranks-row" data-ranks-row="${i}">
${editable ? `<span class="sots-ranks-handle" draggable="true" aria-label="${esc(game.i18n?.localize("SOTS-EXTRAS.Sheet.Reorder"))}"><i class="fa-solid fa-grip-vertical"></i></span>` : "<span></span>"}
<select data-ranks-field="kind" aria-label="${esc(t("Field.kind"))}" ${off}>${KINDS.map((k) => `<option value="${k}" ${k === row.kind ? "selected" : ""}>${esc(t(`Kind.${k}`))}</option>`).join("")}</select>
${pick("from")}
${pick("to")}
${needs.includes("what") ? whatHtml(row, off) : ""}
${needs.includes("n") ? `<input type="number" step="1" ${row.kind === "repute" ? "" : 'min="0"'} data-ranks-field="n" value="${row.n}" aria-label="${esc(t("Field.n"))}" ${row.kind === "repute" ? `data-tooltip="${esc(t("ReputeHint"))}"` : ""} ${off}>` : ""}
${editable ? `<button type="button" data-ranks-remove aria-label="${esc(game.i18n?.localize("SOTS-EXTRAS.Sheet.Remove"))}"><i class="fa-solid fa-xmark"></i></button>` : ""}
</div>`;
}

const rowAt = (/** @type {Event} */ event) => /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (event.target).closest("[data-ranks-row]"))?.dataset.ranksRow ?? null;

/**
 * Puts the list in an item's window, or draws it anew.
 * @param {any} app
 * @param {HTMLElement} element
 */
function draw(app, element) {
  const item = app.document;
  const old = /** @type {HTMLElement|null} */ (element.querySelector(".sots-ranks"));
  const rows = mayHave(item) ? rowsOf(item) : [];
  if (!mayHave(item) || (!rows.length && !mayType(app))) {
    old?.remove();
    return;
  }
  const box = old ?? element.ownerDocument.createElement("section");
  // the field being typed in stays the one after its row is drawn anew
  const at = /** @type {HTMLElement|null} */ (element.ownerDocument.activeElement);
  const field = at && box.contains(at) ? `[data-ranks-row="${at.closest("[data-ranks-row]")?.getAttribute("data-ranks-row")}"] [data-ranks-field="${at.dataset.ranksField}"]` : "";
  box.className = "sots-extras sots-ranks";
  box.innerHTML = `<h3>${esc(t("Title"))}</h3>${rows.map((r, i) => rowHtml(r, i, mayType(app))).join("")}${mayType(app) ? `<button type="button" data-ranks-add><i class="fa-solid fa-plus"></i> ${esc(t("Add"))}</button>` : ""}`;
  if (field) /** @type {HTMLElement|null} */ (box.querySelector(field))?.focus();
  if (old) return;
  listen(app, box);
  // on the first page of a window with pages, under that page's own fields; else over the window's
  const page = element.querySelector(".sots-clue-body > .tab");
  if (page) page.append(box);
  else element.querySelector(".window-content")?.before(box);
}

/**
 * @param {any} app
 * @param {HTMLElement} box
 */
function listen(app, box) {
  box.addEventListener("change", (event) => {
    // the window's own form has no part in it
    event.stopPropagation();
    const el = /** @type {HTMLInputElement} */ (event.target);
    const [at, field] = [int(rowAt(event)), String(el.dataset.ranksField)];
    void write(app, (rows) => rows.map((r, i) => (i === at ? { ...r, [field]: el.value } : r)));
  });
  box.addEventListener("click", (event) => {
    const button = /** @type {HTMLElement} */ (event.target).closest("button");
    if (!button) return;
    const at = int(rowAt(event));
    if (button.dataset.ranksAdd !== undefined) void write(app, (rows) => [...rows, {}]);
    else if (button.dataset.ranksRemove !== undefined) void write(app, (rows) => rows.filter((_, i) => i !== at));
  });
  box.addEventListener("dragstart", (event) => event.dataTransfer?.setData("text/plain", JSON.stringify({ type: DRAG, at: int(rowAt(event)), item: app.document.uuid })));
  box.addEventListener("dragover", (event) => {
    event.preventDefault();
  });
  box.addEventListener("drop", (event) => {
    const [data, to] = [/** @type {any} */ (foundry.applications.ux.TextEditor.implementation.getDragEventData(event)), rowAt(event)];
    if (data?.type !== DRAG || data.item !== app.document.uuid || to === null) return;
    event.stopPropagation();
    void write(app, (rows) => rows.toSpliced(data.at, 1).toSpliced(int(to), 0, rows[data.at]));
  });
}

/** Draws the list whenever an item's window is drawn. */
export function registerItemRanks() {
  Hooks.on(/** @type {any} */ ("renderItemSheetV2"), (/** @type {any} */ app, /** @type {HTMLElement} */ element) => {
    draw(app, element);
  });
}
