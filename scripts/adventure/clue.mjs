/**
 * A clue as its own item, a type this module adds to Foundry's Items: what
 * the finder learns, the GM's notes, who can find it and whether the
 * adventure moves on through it. The importer writes one for every clue the
 * book prints, in a folder for its scene; the GM edits any of it on the
 * clue's sheet, or makes new ones. Whether the table has found it is play,
 * kept with the table's progress, never on the item.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { abilityChoices } from "../sheet/ability-groups.mjs";
import { heroesFor } from "../sheet/ready-heroes.mjs";
import { lowChoice } from "../sheet/repute.mjs";
import { allegianceName, isUuid } from "./allegiances.mjs";
import { words, startOf } from "../text.mjs";

/** How much of what a clue says names it. */
const NAME = 60;

/** What may find a clue: every ability, and low Repute among the poor (core p. 127). */
export const clueChoices = () => [...abilityChoices(), lowChoice()];

/**
 * An ability's name by its key, as the GM's ability groups name it.
 * @param {string} key
 */
export const abilityName = (key) => clueChoices().find((a) => a.value === key)?.label ?? key;

/**
 * Who a finder is, by what a clue stores: an ability's key or an Allegiance's uuid.
 * @param {string} value
 */
export const finderName = (value) => (isUuid(value) ? allegianceName(value) : abilityName(value));

/** The item type, as Foundry names a module's own types. */
export const CLUE = `${MODULE_ID}.clue`;

const t = words("Clue");

/**
 * A clue item as the scene screen reads a clue.
 * @param {any} item
 * @returns {import("../importer/clues.mjs").Clue & {uuid: string, name: string, unlinked: string[]}}
 */
export function clueOf(item) {
  const s = item.system;
  return {
    id: keyOf(item),
    uuid: String(item.uuid),
    name: String(item.name),
    abilities: [...s.abilities],
    allegiances: [...s.allegiances],
    unlinked: [...s.unlinked],
    general: Boolean(s.general),
    core: Boolean(s.core),
    together: Boolean(s.together),
    text: String(s.text),
    ...(s.gm ? { gm: String(s.gm) } : {}),
    ...(s.note ? { note: String(s.note) } : {}),
    ...(s.after ? { after: String(s.after) } : {}),
    ...(s.lead ? { lead: String(s.lead) } : {}),
    ...(s.also.length ? { also: [...s.also] } : {}),
    ...(s.must.length ? { must: [...s.must] } : {}),
    ...(s.need === null ? {} : { need: Number(s.need) }),
    ...(s.adrift ? { adrift: true } : {}),
    ...(s.rank ? { rank: Number(s.rank) } : {}),
    ...(s.meant.length ? { meant: [...new Set(s.meant.flatMap(heroesFor))] } : {}),
    ...(s.fact.trim() ? { fact: s.fact.trim() } : {}),
    ...(s.scenes.length ? { scenes: [...s.scenes] } : {}),
    ...(s.beats.length ? { beats: [...s.beats] } : {}),
    ...(s.showSkills === null ? {} : { showSkills: s.showSkills }),
    ...(s.showCore === null ? {} : { showCore: s.showCore }),
    ...(s.showFound === null ? {} : { showFound: s.showFound }),
  };
}

/**
 * A clue's item name: who finds it, then the start of what they learn.
 * @param {{text: string, abilities: string[], allegiances: string[], general: boolean}} clue
 * @param {(key: string) => string} nameOf a finder's name by what the clue stores: an ability's key, an Allegiance's uuid or name
 */
export function clueName(clue, nameOf) {
  const who = clue.general ? t("Anyone") : [...clue.abilities, ...clue.allegiances].map(nameOf).join(", ");
  const said = clue.text.replaceAll(/\s+/gu, " ").trim();
  const start = startOf(said, NAME);
  return who ? `${who}: ${start}` : start;
}

/**
 * Picks for an ability select, with any held key the picks lack kept and marked.
 * @param {{value: string, label: string}[]} picks
 * @param {string[]} held
 */
export const withUnknown = (picks, held) => [...picks, ...held.filter((k) => picks.every((p) => p.value !== k)).map((k) => ({ value: k, label: t("UnknownAbility", { key: k }) }))];

/** @param {any} item a clue */
export const keyOf = (item) => String(item.system.key || item.id);

/**
 * The world's clues of an adventure.
 * @param {string} book the name its clues go by
 * @returns {any[]}
 */
export const cluesOf = (book) => /** @type {any[]} */ (game.items?.contents ?? []).filter((i) => i.type === CLUE && String(i.system.book) === book);

/** One of an adventure's clues, by its key. */
export const clueBy = (/** @type {string} */ book, /** @type {string} */ key) => cluesOf(book).find((i) => keyOf(i) === key) ?? null;

/**
 * The Clue item of the row an element is in.
 * @param {Element} el
 * @returns {any}
 */
export const clueAt = (el) => foundry.utils.fromUuidSync((el.closest("[data-item]")?.getAttribute("data-item") ?? ""));

/** Opens the sheet of that clue, for a window's actions. */
export const openClue = (/** @type {Event} */ _event, /** @type {HTMLElement} */ target) => {
  void clueAt(target)?.sheet.render({ force: true });
};
