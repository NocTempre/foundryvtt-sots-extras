/**
 * Temporary abilities (core p. 224): abilities the GM adds for one adventure,
 * each with ranks the party shares. The Party actor keeps the list; a hero's
 * ranks are an ability on its own sheet, marked with the list entry's id, so
 * what is left is always counted and never stored.
 */
import { partyActor, partyHeroes } from "../party.mjs";
import { CUSTOM } from "../pick-math.mjs";
import { paletteColor, paletteIcon } from "../rules/table-store.mjs";
import { abilityGroups, groupOf } from "./ability-groups.mjs";
import { sortAfter } from "./groups.mjs";
import { iconHtml } from "./icons.mjs";
import { CIRCLES } from "./layout.mjs";
import { read } from "./lists.mjs";
import { MODULE_ID } from "./pack.mjs";
import { esc } from "../text.mjs";

export const TEMPORARY = "temporary";

/** @returns {import("./lists.mjs").Temporary[]} what the GM added for this adventure */
export const temporaries = () => read(TEMPORARY, partyActor()?.getFlag(MODULE_ID, TEMPORARY));

/** The list entry an ability on a hero's sheet is of, or "". */
export const temporaryOf = (/** @type {any} */ item) => String(item?.getFlag?.(MODULE_ID, TEMPORARY) ?? "");

/** A hero's temporary abilities. */
export const temporariesOf = (/** @type {any} */ actor) => actor.items.filter((/** @type {any} */ i) => temporaryOf(i));

/**
 * The ranks nobody has taken yet; none of what each hero was given.
 * @param {import("./lists.mjs").Temporary} entry
 */
export const leftOf = (entry) =>
  entry.each ? 0 : Math.max(0, entry.ranks - partyHeroes().flatMap(temporariesOf).reduce((sum, i) => sum + (temporaryOf(i) === entry.id ? Number(i.system.rating) || 0 : 0), 0));

/** The hourglass that marks one, as templates/temporary.hbs draws it. */
export const temporaryIcon = () => `<span class="sots-temporary" role="img" aria-label="${esc(game.i18n?.localize("SOTS-EXTRAS.Temporary.Title") ?? "")}">${iconHtml(paletteIcon(TEMPORARY), paletteColor(TEMPORARY))}</span>`;

/** Whether a group's abilities are General ones: the table says, and any other group's are Investigative. */
const isGeneral = (/** @type {string} */ group) => group === "General" || abilityGroups("general").some((g) => g.name === group);

/**
 * The pick list for the group one stands in: every group of the table, the
 * Ancestry's, any other the party's heroes have, and Custom with a name of its own.
 * @param {{group: string, field: string, own: string, custom?: boolean, label: string}} pick field and own: the attributes that mark the list and the box for a name; custom: Custom is picked and waits for its name
 */
export function groupPick({ group, field, own, custom = false, label }) {
  const theirs = partyHeroes().flatMap((/** @type {any} */ a) => a.items.filter((/** @type {any} */ i) => i.type === "investigativeAbility").map(groupOf));
  const names = [...new Set([...abilityGroups().map((g) => g.name), "General", game.i18n?.localize("SOTS-EXTRAS.Sheet.Ancestry") ?? "", ...theirs])].filter(Boolean);
  const now = custom || (group && !names.includes(group)) ? CUSTOM : group;
  const option = (/** @type {string} */ id, /** @type {string} */ text) => `<option value="${esc(id)}" ${id === now ? "selected" : ""}>${esc(text)}</option>`;
  const name = esc(game.i18n?.localize("SOTS-EXTRAS.Pick.Name") ?? "");
  return `<span class="sots-pick sots-group-pick"><select ${field} aria-label="${esc(label)}">${names.map((n) => option(n, n)).join("")}${option(CUSTOM, game.i18n?.localize("SOTS-EXTRAS.Pick.Custom") ?? "")}</select><input type="text" class="sots-pick-own" ${own} value="${now === CUSTOM && !custom ? esc(group) : ""}" placeholder="${name}" aria-label="${name}"></span>`;
}

/** What a temporary ability's points are good for, in the GM's words, or "". */
export const goodFor = (/** @type {any} */ item) => (temporaryOf(item) && temporaries().find((e) => e.id === temporaryOf(item))?.good) || "";

/**
 * A hero's new ability with ranks of one, whole.
 * @param {any} actor
 * @param {import("./lists.mjs").Temporary} entry
 * @param {number} ranks
 */
export function temporaryItem(actor, entry, ranks) {
  const investigative = !isGeneral(entry.group);
  const type = investigative ? "investigativeAbility" : "generalAbility";
  return {
    type,
    name: entry.name,
    sort: sortAfter(actor.items.filter((/** @type {any} */ i) => i.type === type)),
    system: { categoryId: entry.group, rating: ranks, pool: ranks, min: 0, max: Math.max(ranks, investigative ? CIRCLES.investigative : CIRCLES.general) },
    flags: { [MODULE_ID]: { [TEMPORARY]: entry.id } },
  };
}

/**
 * Gives a hero ranks of one.
 * @param {any} actor
 * @param {import("./lists.mjs").Temporary} entry
 * @param {number} ranks
 * @returns {Promise<string[]>} the uuid of what was made
 */
export async function takeTemporary(actor, entry, ranks) {
  const made = await actor.createEmbeddedDocuments("Item", [temporaryItem(actor, entry, ranks)]);
  return made.map((/** @type {any} */ i) => String(i.uuid));
}

/**
 * What a hero has of one follows what the GM changed of it: its name, the group
 * it stands in, and the ranks where each hero was given their own.
 * @param {any} item the hero's
 * @param {import("./lists.mjs").Temporary} entry as it is now
 * @param {Partial<Record<string, string>>} change what changed
 */
export async function followTemporary(item, entry, change) {
  const { rating, pool } = item.system;
  const made = temporaryItem(item.parent, entry, entry.each && change.ranks !== undefined ? entry.ranks : rating);
  const now = { ...made.system, pool: Math.max(0, Math.min(made.system.rating, pool + Math.max(0, made.system.rating - rating))) };
  if (made.type !== item.type) {
    // General and Investigative are two types of item
    await item.parent.createEmbeddedDocuments("Item", [{ ...made, system: now }]);
    await item.delete();
    return;
  }
  await item.update({ "name": made.name, "system.categoryId": now.categoryId, "system.rating": now.rating, "system.pool": now.pool, "system.max": now.max });
}
