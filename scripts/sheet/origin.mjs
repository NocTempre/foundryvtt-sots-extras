/**
 * A hero's origin as an item of the module's own: a Profession, or an
 * Ancestry (the playtest rules for heroes who are not human). It holds what
 * the origin brings, each by link, never by name: the abilities it grants and
 * forbids (registry keys, or the uuids of ability items), natural weapons
 * (the uuids of attack ability items), its factions (journal entry uuids),
 * natural Armor, the least Lifestyle level it needs, a note, and the page
 * that describes it.
 *
 * An origin is defined once as a world item (or one in a compendium). A hero
 * holds a copy linked back by `flags.sots-extras.source`, the same way as the
 * module's ability items; dropping one on the hero sheet makes the copy and
 * names the system's occupation after it, so the system's own sheet agrees.
 * Nothing here applies the origin's rules: it is where they are kept.
 */
import { MODULE_ID } from "./pack.mjs";
import { ability } from "./abilities.mjs";
import { words } from "../text.mjs";

/** The item type, as Foundry names a module's own types. */
export const ORIGIN = `${MODULE_ID}.origin`;
/** What an origin can be. */
export const ORIGIN_KINDS = /** @type {const} */ (["profession", "ancestry"]);
/** What a piece of an origin is: always so, for a spend, its gear, its Allegiances, or two abilities it may swap. */
export const PIECES = /** @type {const} */ (["always", "spend", "gear", "ally", "swap"]);

const t = words("Origin");

/** What an origin item holds. */
export class OriginData extends foundry.abstract.TypeDataModel {
  /** @override */
  static defineSchema() {
    const f = foundry.data.fields;
    const links = () => new f.ArrayField(new f.StringField({ blank: false }));
    return {
      kind: new f.StringField({ choices: [...ORIGIN_KINDS], initial: "ancestry", blank: false }),
      // abilities it grants and forbids: registry keys, or ability item uuids
      abilities: links(),
      forbidden: links(),
      // what each ability it grants stands for, in the same order
      stands: new f.ArrayField(new f.StringField({ blank: true })),
      // the Social abilities that suit it
      social: links(),
      // what else it brings, in words: a swap names two abilities, the one given up first; `from` is the origin a piece was borrowed from
      pieces: new f.ArrayField(new f.SchemaField({
        is: new f.StringField({ choices: [...PIECES], initial: "always", blank: false }),
        text: new f.StringField({ blank: true, initial: "" }),
        // null until someone says it: no book gives a cost to a spend it does not name
        cost: new f.NumberField({ integer: true, min: 0, initial: null, nullable: true }),
        abilities: links(),
        from: new f.StringField({ blank: true, initial: "" }),
      })),
      // natural weapons: attack ability item uuids
      attacks: links(),
      // its factions: journal entry uuids
      factions: links(),
      armor: new f.NumberField({ integer: true, min: 0, initial: 0, nullable: false }),
      // the least Lifestyle level it needs (the rules values' numbering); 0 for none
      lifestyle: new f.NumberField({ integer: true, min: 0, initial: 0, nullable: false }),
      note: new f.StringField({ blank: true, initial: "" }),
      // the journal page that describes it, by its uuid
      ref: new f.StringField({ blank: true, initial: "" }),
    };
  }
}

/** @param {any} item */
export const isOrigin = (item) => item?.type === ORIGIN;

/**
 * The origin a hero began with; one that came over them in play stands beside it.
 * @param {any} actor
 */
export const originOf = (actor) => actor.items.find((/** @type {any} */ i) => isOrigin(i) && !i.getFlag(MODULE_ID, "inPlay"));

/**
 * The Ancestry that came over a hero in play, if one did.
 * @param {any} actor
 */
export const changedInto = (actor) => actor.items.find((/** @type {any} */ i) => isOrigin(i) && i.getFlag(MODULE_ID, "inPlay"));

/** Whether an ability item is the one a link names: by the sheet key it stands under, or the item it was copied from. */
const isAt = (/** @type {any} */ item, /** @type {Set<string>} */ links, /** @type {string} */ key) => [key, item.getFlag(MODULE_ID, "source"), item._stats?.compendiumSource, item._stats?.duplicateSource].some((x) => Boolean(x) && links.has(x));
const keyOf = (/** @type {any} */ item) => String(item.getFlag(MODULE_ID, "key") ?? "");

/** The swaps an origin allows: the ability given up, and the one taken in its place. */
export const swapsOf = (/** @type {any} */ system) => /** @type {[gone: string, taken: string][]} */ ((system.pieces ?? []).filter((/** @type {any} */ p) => p.is === "swap" && p.abilities.length === 2).map((/** @type {any} */ p) => p.abilities));

/**
 * Tells which abilities a hero's origin grants it.
 * @param {any} origin the hero's origin item, if it has one
 * @param {any[]} [bought] the abilities the hero has ranks in, to count what the origin may swap: the one taken is granted while the one given up has none
 * @returns {(item: any, key?: string) => boolean} by an ability item, and the sheet key it stands under
 */
export function grantedBy(origin, bought) {
  const swaps = origin && bought ? swapsOf(origin.system).filter(([gone]) => !bought.some((i) => isAt(i, new Set([gone]), keyOf(i)))) : [];
  const granted = new Set(/** @type {string[]} */ ([...(origin?.system.abilities ?? []), ...swaps.map(([, taken]) => taken)]));
  return (item, key = keyOf(item)) => isAt(item, granted, key);
}

/**
 * A link's name as the sheet shows it: a registry ability's printed name, a
 * document's name, or a note that it is gone.
 * @param {string} link
 */
export function linkName(link) {
  const printed = ability(link);
  if (printed) return printed.name;
  const doc = /** @type {any} */ (foundry.utils.fromUuidSync(link));
  return doc?.name ? String(doc.name) : t("Missing");
}

/**
 * A hero's copy of an origin, linked back to its definition.
 * @param {any} def a world or compendium origin, or another hero's copy
 */
export function originCopy(def) {
  const source = def.parent ? String(def.getFlag(MODULE_ID, "source") ?? "") : def.uuid;
  return { name: def.name, type: ORIGIN, img: def.img, system: def.toObject().system, flags: { [MODULE_ID]: { source } } };
}

/** Whether a hero has an ability by the item it was copied from. */
const hasFrom = (/** @type {any} */ actor, /** @type {string} */ uuid) => actor.items.some((/** @type {any} */ i) => [i.getFlag(MODULE_ID, "source"), i._stats?.compendiumSource, i._stats?.duplicateSource].includes(uuid));

/**
 * Opens on a hero the ability an Ancestry has of its own, at no ranks, where the hero does not have it.
 * @param {any} actor
 * @param {any} def
 */
async function openOwn(actor, def) {
  if (def.system.kind !== "ancestry") return;
  const links = def.system.abilities.filter((/** @type {string} */ link) => !ability(link) && !hasFrom(actor, link));
  const docs = /** @type {any[]} */ (await Promise.all(links.map((/** @type {string} */ link) => foundry.utils.fromUuid(link)))).filter((d) => d?.type === "investigativeAbility");
  if (docs.length) await actor.createEmbeddedDocuments("Item", docs.map((d) => ({ name: d.name, type: d.type, img: d.img, system: { ...d.toObject().system, rating: 0, pool: 0 }, flags: { [MODULE_ID]: { source: d.uuid } } })));
}

/** Names the system's occupation after a hero's origin, so the system's own sheet agrees. */
async function callIt(/** @type {any} */ actor, /** @type {any} */ def) {
  const occupation = actor.items.find((/** @type {any} */ i) => i.type === "personalDetail" && i.system.slotIndex === -1);
  if (occupation) await occupation.update({ name: def.name });
  else await actor.createEmbeddedDocuments("Item", [{ type: "personalDetail", name: def.name, system: { slotIndex: -1 } }]);
}

/**
 * Gives a hero an origin: its copy replaces the one it had, the system's
 * occupation takes the origin's name, and the ability an Ancestry has of its
 * own is there to put ranks in. The hero sheet's drop calls it. A Profession
 * leaves the Ancestry that came over the hero in play.
 * @param {any} actor
 * @param {any} def
 * @param {{opens?: boolean, fresh?: boolean}} [how] opens: whether to add an Ancestry's own ability; an import brings it with its ranks. fresh: the hero is still being made, so the ranks in the first one's own ability go with it
 */
export async function giveOrigin(actor, def, { opens = true, fresh = false } = {}) {
  const ancestry = def.system.kind === "ancestry";
  const old = actor.items.filter((/** @type {any} */ i) => isOrigin(i) && (ancestry || !i.getFlag(MODULE_ID, "inPlay")));
  await actor.createEmbeddedDocuments("Item", [originCopy(def)]);
  await takeOrigin(actor, old, fresh);
  if (opens) await openOwn(actor, def);
  await callIt(actor, def);
  await actor.setFlag(MODULE_ID, "sheet", { origin: def.system.kind });
}

/**
 * Takes origins off a hero, with the abilities they opened that hold no ranks and no other origin of the hero opens.
 * @param {any} actor
 * @param {any[]} old
 * @param {boolean} [fresh] whether the hero is still being made: then those with ranks go too
 */
export async function takeOrigin(actor, old, fresh = false) {
  const opens = (/** @type {any[]} */ of) => of.filter((o) => o.system.kind === "ancestry").flatMap((o) => o.system.abilities.filter((/** @type {string} */ link) => !ability(link)));
  const kept = new Set(opens(actor.items.filter((/** @type {any} */ i) => isOrigin(i) && !old.includes(i))));
  const opened = new Set(opens(old).filter((link) => !kept.has(link)));
  const gone = actor.items.filter((/** @type {any} */ i) => opened.has(i.getFlag(MODULE_ID, "source")) && (fresh || !i.system.rating));
  if (old.length) await actor.deleteEmbeddedDocuments("Item", [...old, ...gone].map((i) => i.id));
}

/**
 * A hero turns into something else in play: the Ancestry stands beside the
 * Profession they began with, its own ability opens, and ranks move as said.
 * A hero has one Ancestry, so it takes the place of any they had.
 * @param {any} actor
 * @param {any} def
 * @param {Record<string, number>} ranks what each ability's rating becomes, by the item's id; the new ability's by ""
 */
export async function changeInto(actor, def, ranks) {
  const old = actor.items.filter((/** @type {any} */ i) => isOrigin(i) && i.system.kind === "ancestry");
  const beside = originOf(actor)?.system.kind !== "ancestry";
  const copy = originCopy(def);
  await actor.createEmbeddedDocuments("Item", [{ ...copy, flags: { [MODULE_ID]: { ...copy.flags[MODULE_ID], ...(beside ? { inPlay: true } : {}) } } }]);
  await openOwn(actor, def);
  const own = actor.items.find((/** @type {any} */ i) => i.type === "investigativeAbility" && def.system.abilities.includes(i.getFlag(MODULE_ID, "source")));
  const updates = Object.entries(ranks).flatMap(([id, rating]) => {
    const item = id ? actor.items.get(id) : own;
    // what a rank adds or takes, its pool gains or loses with it
    return item && rating !== item.system.rating ? [{ "_id": item.id, "system.rating": rating, "system.pool": Math.max(0, item.system.pool + rating - item.system.rating) }] : [];
  });
  if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
  await takeOrigin(actor, old);
  if (!beside) await callIt(actor, def);
}

/** Makes the item type known; its sheet is the designer (origin-sheet.mjs). */
export function registerOrigins() {
  Hooks.once("init", () => {
    Object.assign(CONFIG.Item.dataModels, { [ORIGIN]: OriginData });
  });
}
