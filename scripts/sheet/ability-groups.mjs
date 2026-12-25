/**
 * The ability groups as the world keeps them: the rules table
 * `abilityGroups`, seeded with the blank sheet's own (layout.mjs) until the
 * GM saves rows of their own. The hero sheet lays its groups out in this
 * order; a hero given the sheet's abilities gets each in the group a row
 * names it in. Ratings, roles and links stay on each hero's items.
 */
import { getTable, paletteColor, paletteIcon, seedTable } from "../rules/table-store.mjs";
import { abilityKey, roleOf } from "./abilities.mjs";
import { CIRCLES, TRACKS, groupRows, sheetAbilities } from "./layout.mjs";
import { MODULE_ID } from "./pack.mjs";
import { houseAbility } from "../rules/option-items.mjs";

seedTable("abilityGroups", groupRows);

/**
 * The groups, in order, as the table holds them.
 * @param {"investigative"|"general"} [kind] only the groups of one list
 * @returns {{key: string, name: string, kind: string, color: string, icon: string, abilities: {key: string, name: string}[]}[]}
 */
export function abilityGroups(kind) {
  const rows = /** @type {any[]} */ (getTable("abilityGroups")).map((r) => ({ key: String(r.key ?? ""), name: String(r.name ?? ""), kind: String(r.kind ?? ""), color: String(r.color ?? ""), icon: String(r.icon ?? ""), abilities: (Array.isArray(r.abilities) ? r.abilities : []).map((/** @type {any} */ a) => ({ key: String(a.key ?? ""), name: String(a.name ?? "") })) }));
  return kind ? rows.filter((r) => r.kind === kind) : rows;
}

/**
 * Every ability the table names, as picks for a select: its key and name,
 * Investigative first, in the table's order. The tracks are left out.
 * @returns {{value: string, label: string}[]}
 */
export function abilityChoices() {
  const tracks = new Set(TRACKS.map((x) => x.key));
  return [...abilityGroups("investigative"), ...abilityGroups("general")].flatMap((g) => g.abilities).filter((a) => a.key && !tracks.has(a.key)).map((a) => ({ value: a.key, label: a.name || a.key }));
}

/**
 * Where the table puts an ability: its group's name and its place in the
 * table's reading order. Null for a key no row names.
 * @param {string} key
 * @returns {{group: string, sort: number}|null}
 */
export function placeOf(key) {
  let n = 0;
  for (const g of abilityGroups()) {
    for (const a of g.abilities) {
      n += 1;
      if (a.key === key) return { group: g.name, sort: n * 100 };
    }
  }
  return null;
}

/** The keys of the abilities the blank sheet prints. */
const printed = () => new Set(sheetAbilities(MODULE_ID).map((a) => a.flags[MODULE_ID].key));

/** How many abilities of each kind the GM added to the game: those the table names and the blank sheet does not print. */
export function addedAbilities() {
  const known = printed();
  const count = (/** @type {"investigative"|"general"} */ kind) => abilityGroups(kind).flatMap((g) => g.abilities).filter((a) => a.key && !known.has(a.key)).length;
  return { investigative: count("investigative"), general: count("general") };
}

/**
 * Gives an actor a blank ability for each the table names that it lacks and
 * the module's compendium has none of: the GM's own additions to the sheet.
 * @param {any} actor
 * @param {Set<string>} have the keys the actor has or is being given
 */
export async function giveTableBlanks(actor, have) {
  const known = printed();
  const data = await Promise.all(abilityGroups()
    .flatMap((g) => g.abilities.map((a) => ({ ...a, kind: g.kind, group: g.name })))
    .filter((a) => a.key && !have.has(a.key) && !known.has(a.key))
    .map(async (a) => {
      const house = await houseAbility(a.key);
      if (house) return { ...house, name: a.name || house.name, system: { ...house.system, categoryId: a.group }, flags: { [MODULE_ID]: { ...house.flags[MODULE_ID], key: a.key } } };
      const general = a.kind === "general";
      return { name: a.name || a.key, type: general ? "generalAbility" : "investigativeAbility", system: { categoryId: a.group, rating: 0, pool: 0, min: 0, max: general ? CIRCLES.general : CIRCLES.investigative }, flags: { [MODULE_ID]: { key: a.key } } };
    }));
  if (data.length) await actor.createEmbeddedDocuments("Item", data);
}

/**
 * A new hero made empty gets, beside the system's copies of the compendium,
 * the abilities the GM added to the table. Run where the system's own
 * new-character hook runs: on the creating user's client, for a hero with no items.
 */
export function registerAbilityGroups() {
  Hooks.on("createActor", (/** @type {any} */ actor, /** @type {any} */ _options, /** @type {string} */ userId) => {
    if (game.userId !== userId || actor.type !== "pc" || actor.items.size > 0) return;
    void giveTableBlanks(actor, new Set());
  });
}

/**
 * The name of the group an ability stands in: every General ability is in the one.
 * @param {any} item an ability
 */
export const groupOf = (item) => (item.type === "generalAbility" ? "General" : String(item.system.categoryId ?? ""));

/**
 * A group's colour by its name (an ability's `system.categoryId`), or "" when
 * the table gives it none: the hero sheet sets it as a CSS variable. A group
 * the table does not have, an Ancestry's or one made up, has the Ancestry's.
 * @param {string} name
 */
export const groupColor = (name) => abilityGroups().find((g) => g.name === name)?.color ?? (name && name !== "General" ? paletteColor("ancestry") : "");

/**
 * The colour of an ability's points: Corruption has one of its own, every other its group's.
 * @param {any} item an ability
 */
export const itemColor = (item) => (roleOf(item, MODULE_ID).corruption && paletteColor("corruption")) || groupColor(groupOf(item));

/**
 * The icon that goes with that colour.
 * @param {any} item an ability
 */
export function itemIcon(item) {
  if (roleOf(item, MODULE_ID).corruption) return paletteIcon("corruption");
  return (abilityGroups().find((g) => g.name === groupOf(item))?.icon ?? "") || paletteIcon("ancestry");
}

/** An actor's ability by its key, whatever it is called there; null without one. */
export const abilityOf = (/** @type {any} */ actor, /** @type {string} */ key) => actor?.items?.find((/** @type {any} */ i) => abilityKey(i, MODULE_ID) === key) ?? null;
