/**
 * Temporary abilities (core p. 224): abilities the GM adds for one adventure,
 * each with ranks the party shares. The Party actor keeps the list; a hero's
 * ranks are an ability on its own sheet, marked with the list entry's id, so
 * what is left is always counted and never stored.
 */
import { partyActor, partyHeroes } from "../party.mjs";
import { paletteIcon } from "../rules/table-store.mjs";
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
 * The ranks nobody has taken yet.
 * @param {import("./lists.mjs").Temporary} entry
 */
export const leftOf = (entry) =>
  Math.max(0, entry.ranks - partyHeroes().flatMap(temporariesOf).reduce((sum, i) => sum + (temporaryOf(i) === entry.id ? Number(i.system.rating) || 0 : 0), 0));

/** The hourglass that marks one, as templates/temporary.hbs draws it. */
export const temporaryIcon = () => `<span class="sots-temporary" role="img" aria-label="${esc(game.i18n?.localize("SOTS-EXTRAS.Temporary.Title") ?? "")}">${iconHtml(paletteIcon(TEMPORARY))}</span>`;

/**
 * Gives a hero ranks of one: a new ability, whole.
 * @param {any} actor
 * @param {import("./lists.mjs").Temporary} entry
 * @param {number} ranks
 * @returns {Promise<string[]>} the uuid of what was made
 */
export async function takeTemporary(actor, entry, ranks) {
  const investigative = entry.group !== "General";
  const type = investigative ? "investigativeAbility" : "generalAbility";
  const made = await actor.createEmbeddedDocuments("Item", [
    {
      type,
      name: entry.name,
      sort: sortAfter(actor.items.filter((/** @type {any} */ i) => i.type === type)),
      system: { categoryId: entry.group, rating: ranks, pool: ranks, min: 0, max: Math.max(ranks, investigative ? CIRCLES.investigative : CIRCLES.general) },
      flags: { [MODULE_ID]: { [TEMPORARY]: entry.id } },
    },
  ]);
  return made.map((/** @type {any} */ i) => String(i.uuid));
}
