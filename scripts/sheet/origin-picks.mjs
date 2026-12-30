/**
 * What there is to pick when a hero is made: the sheet's Professions, those of
 * the world and its imports, and the Ancestries, each only while its optional
 * rule is on. A printed Profession a book has brought its text for stands in
 * the sheet's own one's place.
 */
import { ability } from "./abilities.mjs";
import { groupColor, groupOf } from "./ability-groups.mjs";
import { linkName, ORIGIN, swapsOf } from "./origin.mjs";
import { MODULE_ID, PROFESSIONS } from "./pack.mjs";
import { optionOn } from "../rules/option-on.mjs";
import { itemsFor } from "../rules/option-items.mjs";
import { paletteColor } from "../rules/table-store.mjs";
import { linkTip, originTip } from "./hero-tips.mjs";
import { words } from "../text.mjs";

/** @typedef {{name: string, uuid: string, group: string, abilities: string[], tip: string, stands?: string}} Choice group: the heading it is listed under; tip: what it says of itself; stands: the uuid of the sheet's own one it stands in for */

const t = words("Walk");
/** The book whose import brings the text of the printed Professions. */
const PRINTED = "core";

/** The origins of a kind in a compendium, by its index, in the compendium's own order. */
async function inPack(/** @type {any} */ pack, /** @type {string} */ kind) {
  const index = await pack.getIndex({ fields: ["system.kind", "system.abilities", "system.note", "system.ref", `flags.${MODULE_ID}.import.book`] });
  return [...index].filter((e) => e.type === ORIGIN && e.system?.kind === kind).toSorted((a, b) => (a.sort ?? 0) - (b.sort ?? 0)).map((e) => ({ name: String(e.name), uuid: String(pack.getUuid(e._id)), group: String(pack.title), abilities: [...(e.system.abilities ?? [])], tip: originTip(e.system), book: String(e.flags?.[MODULE_ID]?.import?.book ?? "") }));
}

const byName = (/** @type {Choice} */ a, /** @type {Choice} */ b) => a.name.localeCompare(b.name, game.i18n?.lang);

/**
 * The origins this player may pick for a new hero, in the order they are listed.
 * @param {"profession"|"ancestry"} kind
 * @param {boolean} [forced] whether the GM picks an Ancestry by hand, though the optional rule is off
 * @returns {Promise<Choice[]>}
 */
export async function originChoices(kind, forced = false) {
  const packs = /** @type {any[]} */ (game.packs?.contents ?? []).filter((p) => p.documentName === "Item" && p.collection.startsWith("world.") && p.visible);
  const brought = (await Promise.all(packs.map((p) => inPack(p, kind)))).flat().toSorted(byName);
  const own = /** @type {any[]} */ (game.items?.contents ?? []).filter((i) => i.visible && i.type === ORIGIN && i.system.kind === kind).map((i) => ({ name: String(i.name), uuid: String(i.uuid), group: t("Own"), abilities: [...i.system.abilities], tip: originTip(i.system) })).toSorted(byName);
  if (kind === "ancestry") return optionOn("ancestries") || forced ? [...own, ...brought] : [];
  const pack = game.packs?.get(`${MODULE_ID}.${PROFESSIONS}`);
  const printed = (pack ? await inPack(pack, kind) : []).map((sheets) => {
    const told = brought.find((x) => x.book === PRINTED && x.abilities.includes(sheets.abilities[0]));
    return { ...(told ? { ...told, stands: sheets.uuid } : sheets), group: t("Printed") };
  });
  return [...printed, ...(optionOn("ownProfessions") ? [...own, ...brought.filter((x) => x.book !== PRINTED)] : [])];
}

/**
 * The abilities an origin gives, as a list under its pick shows them, then
 * those it may swap. An article's own ability whose optional rule is off says
 * so: the hero does not have it to buy.
 * @param {any} actor the hero, whose own copies say what each does
 * @param {any} system the origin's
 */
export const givenBy = (actor, system) => [...system.abilities.map((/** @type {string} */ link) => given(actor, link, system.kind === "ancestry")), ...swapsOf(system).map(([gone, taken]) => ({ ...given(actor, taken, false), name: t("Swap", { taken: linkName(taken), gone: linkName(gone) }) }))];

/**
 * @param {any} actor
 * @param {string} link
 * @param {boolean} ancestry whether one that is not printed is the Ancestry's own
 */
function given(actor, link, ancestry) {
  const own = ancestry && !ability(link);
  const off = !optionOn("divineMagic") && itemsFor("divineMagic").some((i) => i.uuid === link);
  const doc = /** @type {any} */ (foundry.utils.fromUuidSync(link));
  // one still in its compendium tells its name alone
  const group = ability(link)?.group ?? (doc?.system ? groupOf(doc) : "");
  return { name: linkName(link), tip: linkTip(actor, link), own, off: off ? t("RuleOff") : "", group: own ? "Sorcerer" : group, color: own ? paletteColor("ancestry") : groupColor(group) };
}
