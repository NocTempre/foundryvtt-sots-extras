/**
 * What is typed on the hero sheet in a field that is no plain value of the actor: a line of a list, an ability's
 * numbers, a group's name, the hero's journal pages, a party pool.
 */

import { changePage, setLine } from "./hero-journal.mjs";
import { isList, update } from "./lists.mjs";
import { changePartyPools } from "./pools.mjs";
import { MODULE_ID } from "./pack.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { typeProfession } from "./hero-build.mjs";
import { factionLink } from "./factions.mjs";
import { words } from "../text.mjs";
import { int, whole } from "../numbers.mjs";
import { FOLDED, foldedGroups } from "./hero-view.mjs";

const t = words("Sheet");

/** @typedef {import("./hero-sheet.mjs").HeroSheet} HeroSheet */

/**
 * The id a row carries.
 * @param {HTMLElement} el
 * @param {"entry"|"gear"|"pool"} kind
 */
const rowId = (el, kind) => el.closest(`[data-${kind}]`)?.getAttribute(`data-${kind}`) ?? "";

/**
 * A group of the hero's own, renamed: every ability in it follows.
 * @param {HeroSheet} app
 * @param {HTMLInputElement} el
 */
async function renameGroup(app, el) {
  const from = el.dataset.group ?? "";
  const to = el.value.trim();
  if (!to || to === from) return app.render();
  const actor = /** @type {any} */ (app.document);
  const moved = actor.items.filter((/** @type {any} */ i) => i.type === "investigativeAbility" && i.system.categoryId === from);
  // a group this user keeps folded stays folded under its new name
  const folded = foldedGroups();
  if (folded.includes(from)) await game.settings?.set(MODULE_ID, FOLDED, folded.map((g) => (g === from ? to : g)));
  return actor.updateEmbeddedDocuments("Item", moved.map((/** @type {any} */ i) => ({ "_id": i.id, "system.categoryId": to })));
}

/**
 * The X / Y after a row of circles: X the pool (or the track's mark), Y the rating (or its maximum); its name, limit and least.
 * @param {HeroSheet} app
 * @param {HTMLInputElement} el
 */
function changeAbility(app, el) {
  const item = app.itemOf(el);
  if (!item) return undefined;
  const n = int(el.value);
  switch (el.dataset.field) {
    case "name": return item.update({ name: el.value.trim() || item.name });
    // the rules' own limit is kept as none of the ability's, so it follows them
    case "cap": return item.update({ [`flags.${MODULE_ID}.cap`]: el.value.trim() === "" || n === rulesValues().investigativeCap ? null : Math.max(0, n) });
    case "min": return game.user?.isGM ? item.update({ "system.min": Math.min(0, n) }) : undefined;
    case "rating": return item.update({ system: { rating: n, pool: Math.min(Number(item.system.pool), n) } });
    default: return item.update({ system: { pool: n } });
  }
}

/**
 * A party pool's name or size; the pools are a world setting, so only a GM changes them.
 * @param {HTMLElement} el
 * @param {{name: string}|{max: number|null}} change
 */
const changePool = (el, change) => (game.user?.isGM ? changePartyPools((pools) => update("pools", pools, rowId(el, "pool"), change)) : undefined);

/**
 * What each kind of field changes, by its `data-list`.
 * @type {Record<string, (app: HeroSheet, el: HTMLInputElement) => any>}
 */
const FIELDS = {
  profession: (app, el) => typeProfession(app.document, el.value),
  groupName: renameGroup,
  // the hero's journal is the only home of these two: what is typed goes to its pages
  description: (app, el) => changePage(app.document, "description", () => el.value),
  corruption: (app, el) => {
    const [n, text] = [Number(rowId(el, "entry")), el.value];
    return changePage(app.document, "corruption", (html) => setLine(html, n, text));
  },
  ability: changeAbility,
  gear: (app, el) => /** @type {any} */ (app.document).items.get(rowId(el, "gear"))?.update({ name: el.value.trim() || t("NewGear") }),
  partyPoolMax: (_app, el) => changePool(el, { max: whole(el.value) }),
  partyPool: (_app, el) => changePool(el, { name: el.value }),
};

/**
 * Saves what was typed in a field marked with a list.
 * @param {HeroSheet} app
 * @param {HTMLInputElement} el
 */
export function typed(app, el) {
  const list = String(el.dataset.list);
  const change = Object.hasOwn(FIELDS, list) ? FIELDS[list] : null;
  if (change) return change(app, el);
  if (!isList(list)) return undefined;
  const field = el.dataset.field ?? "";
  const id = rowId(el, "entry");
  const value = el.type === "number" ? int(el.value) : el.value;
  // a faction the GM offers brings its page along
  const uuid = list === "allegiances" && field === "name" ? factionLink(String(value)) : "";
  return app.changeList(/** @type {any} */ (list), (now) => update(/** @type {any} */ (list), now, id, { [field]: value, ...(uuid ? { uuid } : {}) }));
}
