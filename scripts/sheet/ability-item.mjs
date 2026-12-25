/**
 * The module's ability item: everything a hero or foe can do that the
 * GUMSHOE system has no rated item for. Its `kind` says which:
 *
 * - `special`: a foe's special, with its cost and the pool that pays it;
 * - `attack`: an attack, rolled with a combat ability, with its bonus, its
 *   damage and the tracks a hit hurts;
 * - `talent`: what a General ability's Talent does.
 *
 * An ability is defined once, as a world item (or one in a compendium),
 * stamped with an import id when the importer wrote it. An owner holds a copy
 * that links back to the definition by its uuid (`flags.sots-extras.source`)
 * and keeps its own values, such as the pool that pays. The importer and the
 * GM's drop make copies the same way (copyOf).
 */
import { MODULE_ID } from "./pack.mjs";
import { clickValue, keyOf, routed, useCircles } from "./layout.mjs";
import { ability, defaultRole } from "./abilities.mjs";
import { allowedOf, doesOf } from "../rules/does.mjs";
import { byTheOne, doesBefore, lastsOf, paidFor, wholeRow } from "../rules/does-math.mjs";
import { int } from "../numbers.mjs";
import { words } from "../text.mjs";

/** The item type, as Foundry names a module's own types. */
export const ABILITY_ITEM = `${MODULE_ID}.ability`;
/**
 * A special's cost as it was typed: left blank, it is asked for each time.
 * @param {string|number} typed
 */
export const costFrom = (typed) => (String(typed).trim() === "" ? { "system.cost": 0, "system.asks": true } : { "system.cost": Math.max(0, int(typed)), "system.asks": false });

const t = words("Special");

/**
 * @param {any} item
 * @param {string} [kind] one kind only
 */
export const isAbilityItem = (item, kind) => item?.type === ABILITY_ITEM && (!kind || item.system.kind === kind);

/** @param {any} item */
export const isSpecial = (item) => isAbilityItem(item, "special");

/**
 * An attack item as a roll takes it: what the foe sheet and the fight rail both roll.
 * @param {any} item
 * @returns {{item: any, name: string, ability: string, bonus: number, modifier: number, fixed: number, tracks: ("health"|"morale")[], dodgeable: boolean, ranges: number[], route?: import("./layout.mjs").Route}|null}
 */
export function attackOf(item) {
  if (!isAbilityItem(item, "attack")) return null;
  const s = item.system;
  return { item, name: item.name, ability: s.ability, bonus: s.bonus, modifier: s.damage.modifier, fixed: s.damage.fixed, tracks: [...s.tracks], dodgeable: s.dodgeable, ranges: [...s.ranges], ...routed(s) };
}

/**
 * The definition a foe's special links back to, by its uuid.
 * @param {any} item a foe's special
 * @returns {string}
 */
export const sourceOf = (item) => String(item.getFlag(MODULE_ID, "source") ?? "");

/**
 * A special's uses as dots: those left filled, those gone spent.
 * @param {any} item
 */
export function useDots(item) {
  const { most } = allowedOf(item);
  return useCircles(most, most - int(item.getFlag(MODULE_ID, "used")));
}

/**
 * A click on one of a special's dots: that many are left, and one less from the last there.
 * @param {any} item
 * @param {number} n
 */
export function clickUses(item, n) {
  const { most } = allowedOf(item);
  const left = clickValue(n, Math.max(0, most - int(item.getFlag(MODULE_ID, "used"))));
  return item.setFlag(MODULE_ID, "used", most - left);
}

/**
 * The folder a kind of definition sits in: a book's own, or the world's when no book.
 * @param {string} kind
 * @param {string} book the book's id, or ""
 * @param {string} label the book's name, or ""
 */
async function folderFor(kind, book, label) {
  const found = game.folders?.find((/** @type {any} */ f) => f.type === "Item" && f.getFlag(MODULE_ID, "abilities") === kind && (f.getFlag(MODULE_ID, "book") ?? "") === book);
  if (found) return found;
  const name = label ? t(`BookFolder.${kind}`, { book: label }) : t(`Folder.${kind}`);
  return foundry.documents.Folder.create(/** @type {any} */ ({ name, type: "Item", flags: { [MODULE_ID]: { abilities: kind, book } } }));
}

/**
 * The definition the world already has of an ability, if any.
 * @param {string} kind
 * @param {string} name
 * @param {string} [book]
 * @returns {any}
 */
export const definitionOf = (kind, name, book = "") => game.items?.find((/** @type {any} */ i) => i.getFlag(MODULE_ID, "import")?.id === `${book || "world"}.${kind}.${keyOf(name)}`);

/**
 * The world's definition of an ability item, by the import id the importer
 * (or the conversion of an older foe) stamps on it; made from `seed` when
 * there is none, so owners that share an ability share one item.
 * @param {string} kind
 * @param {string} name
 * @param {object} seed the new definition's system data
 * @param {string} [book]
 * @param {string} [label]
 */
export async function definitionFor(kind, name, seed, book = "", label = "") {
  const id = `${book || "world"}.${kind}.${keyOf(name)}`;
  const found = definitionOf(kind, name, book);
  if (found) return found;
  const folder = /** @type {any} */ (await folderFor(kind, book, label));
  const made = await foundry.documents.Item.create(/** @type {any} */ ({ name, type: ABILITY_ITEM, folder: folder?.id, system: { ...seed, kind }, flags: { [MODULE_ID]: { import: { id, book } } } }));
  if (kind === "special") await linkSpecials();
  return made;
}

/**
 * Links the specials of a book that only names them to the same ones in the
 * book whose list says what they do, so they do that too: by their ids, once.
 */
export async function linkSpecials() {
  const all = /** @type {any[]} */ (game.items?.filter((/** @type {any} */ i) => isSpecial(i) && i.getFlag(MODULE_ID, "import")) ?? []);
  const linked = (/** @type {any} */ i) => sourceOf(i) && foundry.utils.fromUuidSync(sourceOf(i), { strict: false });
  const told = new Map(all.filter((i) => i.system.does && i.system.ref).map((i) => [keyOf(i.name), i.uuid]));
  const links = all.filter((i) => !i.system.does && !linked(i) && told.has(keyOf(i.name))).map((i) => ({ _id: i.id, [`flags.${MODULE_ID}.source`]: told.get(keyOf(i.name)) }));
  if (links.length) await foundry.documents.Item.updateDocuments(links);
}

/**
 * An owner's copy of an ability item: the definition's values, with what the
 * owner holds of its own over them, linked back to the definition. The
 * importer and a GM's drop both make copies here.
 * @param {any} def the definition: a world or compendium item, or another owner's copy
 * @param {Record<string, any>} [own] this owner's values: a pool that pays, a bonus, damage
 */
export function copyOf(def, own = {}) {
  const source = def.parent ? sourceOf(def) : def.uuid;
  const system = /** @type {any} */ (def.toObject?.().system ?? def.system);
  // an owner's own name for it is not a system value
  const mine = Object.fromEntries(Object.entries(own).filter(([k]) => k !== "name"));
  return {
    name: def.name,
    // GUMSHOE gives a picture to an item made on its own, not to one made with its owner: said here, both look alike
    img: def.img,
    type: ABILITY_ITEM,
    system: foundry.utils.mergeObject({ ...system, pool: "" }, mine, { inplace: false }),
    flags: { [MODULE_ID]: { source } },
  };
}

/**
 * The world's definition of an attack with a combat ability: the tracks it
 * hurts and whether it can be dodged start as the printed ability's, and the
 * GM edits them on the definition.
 * @param {string} key the combat ability's key
 */
function attackDefinition(key) {
  const { hurts, dodgeable } = defaultRole(key);
  return definitionFor("attack", ability(key)?.name ?? key, { ability: key, tracks: hurts, dodgeable });
}

/**
 * Gives an owner one attack: a copy of the world's attack with that combat
 * ability, and the owner's own bonus and damage.
 * @param {any} actor
 * @param {{ability: string, bonus: number, modifier: number, fixed: number, note?: string}} row
 */
export async function giveAttack(actor, row) {
  const def = /** @type {any} */ (await attackDefinition(row.ability));
  if (def) await actor.createEmbeddedDocuments("Item", [copyOf(def, { bonus: row.bonus, damage: { modifier: row.modifier, fixed: row.fixed }, note: row.note ?? "" })]);
}

/**
 * A hero's weapons, as the importer read them from the hero's sheet: each a
 * copy of the world's attack with its combat ability, under the weapon's own
 * name, with its damage modifier.
 * @param {any} actor the hero
 * @param {{ability: string, name: string, modifier: number, imported: string}[]} rows imported: the book's words for it, by which a second import knows it
 */
export async function giveWeapons(actor, rows) {
  const items = [];
  for (const row of rows) {
    const def = /** @type {any} */ (await attackDefinition(row.ability));
    if (!def) continue;
    const copy = copyOf(def, { damage: { modifier: row.modifier, fixed: 0 } });
    items.push({ ...copy, name: row.name || copy.name, flags: { [MODULE_ID]: { ...copy.flags[MODULE_ID], imported: row.imported } } });
  }
  if (items.length) await actor.createEmbeddedDocuments("Item", items);
}

/**
 * The weapons a hero holds for a combat ability.
 * @param {any} actor
 * @param {string} key the combat ability's key
 * @returns {any[]}
 */
export const weaponsOf = (actor, key) => /** @type {any[]} */ (actor?.items?.contents ?? []).filter((i) => isAbilityItem(i, "attack") && key && i.system.ability === key);

/**
 * The weapon a hero fights with when rolling an ability: of the hero's attack
 * items that roll with it, the one with the best damage modifier.
 * @param {any} actor
 * @param {string} key the combat ability's key
 * @returns {any} the attack item, or null
 */
export function weaponOf(actor, key) {
  const held = weaponsOf(actor, key);
  return held.reduce((/** @type {any} */ best, i) => (!best || i.system.damage.modifier > best.system.damage.modifier ? i : best), null);
}

/**
 * Gives a foe its attacks, each a copy of the world's attack with its combat
 * ability and the foe's own bonus and damage. A foe that has attacks keeps them.
 * @param {any} actor the foe
 * @param {{ability: string, bonus: number, modifier: number, fixed: number, note?: string, tracks?: string[]}[]} rows tracks: the ones a hit hurts, when not the ability's own
 */
export async function giveAttacks(actor, rows) {
  if (!actor || actor.items.some((/** @type {any} */ i) => isAbilityItem(i, "attack")) || !rows.length) return;
  await actor.createEmbeddedDocuments("Item", await attackItems(rows));
}

/**
 * A foe's attacks as items to create: giveAttacks' rows.
 * @param {Parameters<typeof giveAttacks>[1]} rows
 * @returns {Promise<any[]>}
 */
export async function attackItems(rows) {
  const items = [];
  for (const row of rows) {
    const def = /** @type {any} */ (await attackDefinition(row.ability));
    if (def) items.push(copyOf(def, { bonus: row.bonus, damage: { modifier: row.modifier, fixed: row.fixed }, note: row.note ?? "", ...(row.tracks ? { tracks: row.tracks } : {}) }));
  }
  return items;
}

/**
 * Gives a foe its specials, each a copy of the world's definition with the
 * foe's own cost, note and paying pool. A foe that has specials keeps them;
 * what nobody has filled in on one yet, such as what it does, is.
 * @param {any} actor the foe
 * @param {{name: string, cost: number|null, note: string, pool: string, asks?: boolean, does?: Partial<import("../rules/does-math.mjs").Does>[], uses?: import("../rules/does-math.mjs").Allowed, together?: number, lasts?: string, besides?: boolean}[]} rows besides: one the block tells of outside its list; does: what this foe's own does, over the book's list; lasts: how long, where this foe's block says; cost: null where the foe's own block prints none, for the definition's
 * @param {string} [book] the book's id
 * @param {string} [label] the book's name
 */
export async function giveSpecials(actor, rows, book = "", label = "") {
  if (!actor || !rows.length) return;
  if (actor.items.some(isSpecial)) {
    await fillSpecials(actor, rows, book, label);
    return;
  }
  await actor.createEmbeddedDocuments("Item", await specialItems(rows, book, label));
}

/**
 * A foe's specials as items to create: giveSpecials' rows, in the book's order.
 * @param {Parameters<typeof giveSpecials>[1]} rows
 * @param {string} book
 * @param {string} label
 * @returns {Promise<any[]>}
 */
export async function specialItems(rows, book, label) {
  const items = [];
  for (const row of rows) {
    const { cost, does, lasts, ...rest } = row;
    delete rest.besides;
    const def = /** @type {any} */ (await definitionFor("special", row.name, { cost: cost ?? 0, note: row.note }, book, label));
    if (!def) continue;
    const its = does?.map(wholeRow) ?? paidFor(doesOf(def), cost ?? 0).map((r) => (lasts && lastsOf(r.stat).includes(lasts) ? { ...r, lasts } : r));
    items.push({
      ...copyOf(def, {
        ...rest,
        ...(cost === null ? {} : { cost }),
        // what no list said yet is still to be filled in; an empty list would say it does nothing
        does: its.length || def.system.does ? its : null,
        // a price by the point is not one to ask for, and a foe whose block prints another than the list's has that one alone
        ...(byTheOne(its) ? { asks: false } : {}),
        ...(cost !== null && cost !== def.system.cost ? { orCost: null } : {}),
      }),
      sort: (items.length + 1) * 1000,
    });
  }
  return items;
}

/**
 * Whether an older version's fields still say what the import left there: each thing they do is one of the book's.
 * @param {any} system
 * @param {import("../rules/does-math.mjs").Does[]} rows the book's
 */
export const asImported = (system, rows) => doesBefore(system).every((r) => rows.some((x) => x.stat === r.stat && x.n === r.n));

/**
 * Fills in what a foe's specials do where nobody has yet: on foes brought in
 * before there was a list of it. One whose old fields the GM changed keeps those.
 * @param {any} actor
 * @param {Parameters<typeof giveSpecials>[1]} rows
 * @param {string} book
 * @param {string} label
 */
async function fillSpecials(actor, rows, book, label) {
  const wanted = await specialItems(rows, book, label);
  const changes = [];
  const unfilled = actor.items.filter((/** @type {any} */ i) => isSpecial(i) && !i.system.does);
  // one an older version did not read comes along with the first filling in, and never again where the GM removes it
  const extra = unfilled.length ? wanted.filter((w) => rows.some((r) => r.besides && r.name === w.name) && actor.items.every((/** @type {any} */ i) => !(isSpecial(i) && keyOf(i.name) === keyOf(w.name)))) : [];
  for (const item of unfilled) {
    const want = wanted.find((w) => keyOf(w.name) === keyOf(item.name))?.system;
    if (!want?.does && !want?.uses?.most) continue;
    if (!asImported(item.system, want.does ?? [])) continue;
    const { does, uses, asks, orCost, together, cost } = want;
    changes.push({ _id: item.id, system: { does, ...(item.system.uses.most === null ? { uses } : {}), ...(item.system.cost === cost ? { asks, orCost } : {}), ...(together > 1 && !item.system.cost ? { together, cost, asks, orCost } : {}) } });
  }
  if (changes.length) await actor.updateEmbeddedDocuments("Item", changes);
  if (extra.length) await actor.createEmbeddedDocuments("Item", extra);
}
