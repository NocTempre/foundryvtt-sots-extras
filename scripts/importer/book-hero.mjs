/**
 * Writes a ready-made hero, keeping what the table has changed or spent since.
 */
import { MODULE_ID, PACK } from "../sheet/pack.mjs";
import { bornAs } from "../sheet/ability-birth.mjs";
import { giveTableBlanks } from "../sheet/ability-groups.mjs";
import { heroesIn, heroPackName } from "../sheet/ready-heroes.mjs";
import { CIRCLES, roleFrom } from "../sheet/layout.mjs";
import { abilityKey } from "../sheet/abilities.mjs";
import { add, read } from "../sheet/lists.mjs";
import { ORIGIN } from "../sheet/origin.mjs";
import { fieldsOf, shown } from "./keep.mjs";
import { abilityName } from "../adventure/clue.mjs";
import { allegianceUuid, bookAbility, figureOf, GM_ONLY } from "./book-docs.mjs";
import { steadyIds } from "./keep-math.mjs";
import { keepAwake } from "./pack-awake.mjs";
import { words } from "../text.mjs";

const t = words("Import");

/** @typedef {import("./book-pages.mjs").Result} Result */
/** @typedef {import("./book-pages.mjs").Source} Source */
/** @typedef {import("./book-pages.mjs").Writing} Writing */
/** @typedef {import("./keep.mjs").Field} Field */
/** @typedef {import("./hero.mjs").HeroPlan} HeroPlan */
/** @typedef {{origin: any, ability: any}|null} Kin the imported Ancestry a hero is of, and the ability of its own */

const abilitiesOf = (/** @type {any} */ actor) => /** @type {any[]} */ (actor.items.filter((/** @type {any} */ i) => i.type === "investigativeAbility" || i.type === "generalAbility"));

/** @returns {string} an id for a new line of a list */
const newId = () => foundry.utils.randomID();

/**
 * A list as the book has it: an entry's id, and what play has marked or spent, are not the book's.
 * @param {import("../sheet/lists.mjs").ListName} name
 * @param {any[]} list
 * @param {string[]} keys what the book says of each
 * @returns {Field}
 */
const listField = (name, list, keys) => ({
  key: `flags.${MODULE_ID}.sheet.${name}`,
  change: { [`flags.${MODULE_ID}.sheet.${name}`]: list },
  read: (/** @type {any} */ s) => read(name, s.flags?.[MODULE_ID]?.sheet?.[name]).map((/** @type {any} */ e) => Object.fromEntries(keys.map((k) => [k, e[k]]))),
});

/**
 * What a hero is best at, the Allegiances and the Spheres. A second import corrects the book's words and keeps play: what is marked and spent stays so.
 * @param {Source} reg
 * @param {any} actor
 * @param {HeroPlan} plan
 * @returns {Promise<Field[]>}
 */
async function listFields(reg, actor, plan) {
  const sheet = actor.getFlag(MODULE_ID, "sheet") ?? {};
  const spent = /** @type {any[]} */ (sheet.allegiances ?? []);
  const used = new Set(read("best", sheet.best).filter((b) => b.mark).map((b) => b.text));
  const best = plan.best.reduce((list, b) => add("best", list, newId(), { ...b, mark: used.has(b.text) }), /** @type {any[]} */ ([]));
  /** @type {any[]} */
  let allegiances = [];
  for (const a of plan.allegiances) {
    const uuid = await allegianceUuid(reg, a.name);
    // the line as played: by its linked Allegiance, else the book's name it was imported under
    const was = spent.find((e) => (uuid && e.uuid === uuid) || (!e.uuid && e.name === a.name));
    allegiances = add("allegiances", allegiances, newId(), { ...a, pool: was?.pool ?? a.rating, unranked: was?.unranked ?? 0, uuid });
  }
  const spheres = plan.spheres.reduce((list, name) => add("spheres", list, newId(), { name, ...plan.affects }), /** @type {any[]} */ ([]));
  return [
    listField("best", best, ["text"]),
    { ...listField("allegiances", allegiances, ["name", "side", "rating"]), show: (v) => v.map((/** @type {any} */ e) => `${e.name} ${e.rating}`).join(", ") || shown("") },
    listField("spheres", spheres, ["name", "health", "morale"]),
  ];
}

/**
 * The ratings, by each ability's sheet key; Health and Morale by the resource they link to.
 * @param {any} actor
 * @param {HeroPlan} plan
 * @param {boolean} fresh whether the hero was made just now: a new one's pools are full
 * @returns {Field[]}
 */
function ratingFields(actor, plan, fresh) {
  const abilities = abilitiesOf(actor);
  /** @type {Field[]} */
  const fields = [];
  for (const item of abilities) {
    const track = item.system.linkToResource ? /** @type {"health"|"morale"} */ (item.system.resourceId) : null;
    const key = abilityKey(item, MODULE_ID);
    const n = track ? plan.tracks[track] : plan.ratings[key];
    if (n !== undefined) fields.push({ key: `rating.${track ?? key}`, label: String(item.name), book: n, items: [{ "_id": item.id, "system.rating": n, ...(fresh ? { "system.pool": n } : {}) }], read: (s) => s.items.find((/** @type {any} */ i) => i._id === item.id)?.system.rating });
  }
  // what the book gave in Investigative ranks, for the points a small group adds to them
  const printed = abilities.filter((i) => i.type === "investigativeAbility").reduce((n, i) => n + (plan.ratings[abilityKey(i, MODULE_ID)] ?? 0), plan.ancestry?.rating ?? 0);
  fields.push({ key: `flags.${MODULE_ID}.sheet.printed`, change: { [`flags.${MODULE_ID}.sheet.printed`]: printed }, read: (s) => s.flags?.[MODULE_ID]?.sheet?.printed, quiet: true });
  return fields;
}

/** The system's own item for a typed Profession. */
const isOccupation = (/** @type {any} */ i) => i.type === "personalDetail" && i.system.slotIndex === -1;

/**
 * The ability an Ancestry has of its own, in the box the sheet keeps for it.
 * @param {any} actor
 * @param {{name: string, rating: number}} ancestry
 * @param {Kin} kin
 * @returns {Field}
 */
function ancestryField(actor, { name: people, rating }, kin) {
  const name = t("AncestryAbility", { name: people });
  const isIt = (/** @type {any} */ i) => i.type === "investigativeAbility" && i.flags?.[MODULE_ID]?.imported === "ancestry";
  const have = actor.items.find((/** @type {any} */ i) => isIt(i.toObject()));
  /** @type {import("./makers.mjs").Make} */
  const make = ["items", [{ ...(kin ? /** @type {any} */ (game.items)?.fromCompendium(kin.ability) : {}), type: "investigativeAbility", name, system: { categoryId: game.i18n?.localize("SOTS-EXTRAS.Sheet.Ancestry"), rating, pool: rating, min: 0, max: CIRCLES.investigative, ...(kin ? { notes: kin.ability.system.notes } : {}) }, flags: { [MODULE_ID]: { imported: "ancestry", ...(kin ? { source: kin.ability.uuid } : {}) } } }]];
  return { key: "ancestry", label: name, book: rating, firm: true, read: (s) => s.items.find(isIt)?.system.rating ?? "", ...(have ? { items: [{ "_id": have.id, "system.rating": rating }] } : { make }) };
}

/**
 * The ability that gives a hero Sorcery in Corruption's place: a book's own, once that book is imported, else one of its name that does the same.
 * @param {any} actor
 * @param {{name: string, rating: number}} sorcery
 * @returns {Promise<Field>}
 */
async function sorceryField(actor, { name, rating }) {
  const isIt = (/** @type {any} */ i) => i.type === "investigativeAbility" && i.flags?.[MODULE_ID]?.imported === "sorcery";
  const have = actor.items.find((/** @type {any} */ i) => isIt(i.toObject()));
  const own = have ? null : await bookAbility(name);
  /** @type {import("./makers.mjs").Make} */
  const make = ["items", [{ ...(own ? /** @type {any} */ (game.items)?.fromCompendium(own) : {}), type: "investigativeAbility", name, system: { categoryId: "Sorcerer", rating, pool: rating, min: 0, max: CIRCLES.investigative, notes: own?.system.notes ?? "" }, flags: { [MODULE_ID]: { imported: "sorcery", role: roleFrom({ opens: true, lives: true }), ...(own ? { source: own.uuid } : {}) } } }]];
  return { key: "sorcery", label: name, book: rating, firm: true, read: (s) => s.items.find(isIt)?.system.rating ?? "", ...(have ? { items: [{ "_id": have.id, "system.rating": rating }] } : { make }) };
}

/**
 * The Profession, where the sheet keeps it, and what the hero's Ancestry brings.
 * @param {any} actor
 * @param {HeroPlan} plan
 * @param {Kin} kin
 * @returns {Field[]}
 */
function originFields(actor, plan, kin) {
  /** @type {Field[]} */
  const fields = [];
  if (plan.profession) fields.push({ key: "profession", book: plan.profession, read: (s) => s.items.find(isOccupation)?.name ?? "", make: ["profession", plan.profession] });
  if (kin) fields.push({ key: "origin", book: String(kin.origin.name), read: (s) => s.items.find((/** @type {any} */ i) => i.type === ORIGIN)?.name ?? "", make: ["origin", String(kin.origin.uuid)] });
  if (plan.ancestry) fields.push(ancestryField(actor, plan.ancestry, kin));
  return fields;
}

/**
 * A piece of gear, known by the book's words for it: one on the sheet stays as the table has it, one the table took off is offered again.
 * @param {string} name
 * @param {number} n its place in the book's list
 * @returns {Field}
 */
function gearField(name, n) {
  const importedAs = (/** @type {any} */ i) => {
    const said = i.flags?.[MODULE_ID]?.imported;
    return said === true ? i.name : said;
  };
  return {
    key: `gear.${name}`,
    label: t("Field.gear"),
    book: name,
    firm: true,
    read: (s) => (s.items.some((/** @type {any} */ i) => i.type === "equipment" && importedAs(i) === name) ? name : ""),
    make: ["items", [{ type: "equipment", name, sort: (n + 1) * 1000, system: { categoryId: "general" }, flags: { [MODULE_ID]: { imported: name } } }]],
  };
}

/**
 * A weapon's damage modifier, on an attack item the hero fights with.
 * @param {any} actor
 * @param {HeroPlan["weapons"][number]} w
 * @returns {Field}
 */
function weaponField(actor, w) {
  const at = `${w.ability}:${w.name}`;
  const isIt = (/** @type {any} */ i) => {
    const said = i.flags?.[MODULE_ID]?.imported;
    return i.system?.kind === "attack" && i.system.ability === w.ability && (said === at || (said === true && (!w.name || i.name === w.name)));
  };
  const have = actor.items.find((/** @type {any} */ i) => isIt(i.toObject()));
  return {
    key: `weapon.${at}`,
    label: t("Field.weapon"),
    book: { name: w.name, modifier: w.modifier },
    firm: true,
    read: (s) => {
      const i = s.items.find(isIt);
      return i ? { name: w.name, modifier: i.system.damage.modifier } : "";
    },
    show: (v) => (v ? `${v.name || abilityName(w.ability)} ${v.modifier < 0 ? "" : "+"}${v.modifier}` : shown("")),
    ...(have ? { items: [{ "_id": have.id, "system.damage.modifier": w.modifier }] } : { make: ["weapons", [{ ...w, imported: at }]] }),
  };
}

/**
 * The heroes an entry wrote before: those played in the world, and the one in
 * the source's compendium. With neither, a new one in the compendium, with
 * the blank sheet's abilities and those the GM added to it.
 * @param {Source} reg
 * @param {string} key
 * @param {string} name
 * @returns {Promise<{actor: any, fresh: boolean}[]>}
 */
async function heroesOf(reg, key, name) {
  const id = `${reg.book.id}.${key}`;
  const isIt = (/** @type {any} */ a) => a.getFlag(MODULE_ID, "import")?.id === id;
  const { CompendiumCollection } = /** @type {any} */ (foundry).documents.collections;
  const had = /** @type {any} */ (game.packs?.get(`world.${heroPackName(reg.book.id)}`));
  const found = [...(game.actors?.contents ?? []), ...(had ? await heroesIn(had) : [])].filter(isIt);
  if (found.length) return found.map((actor) => ({ actor, fresh: false }));
  const pack = had ?? (await CompendiumCollection.createCompendium({ type: "Actor", label: t("HeroesPack", { book: reg.book.label }), name: heroPackName(reg.book.id), ownership: GM_ONLY }));
  const blank = /** @type {any[]} */ (await /** @type {any} */ (game.packs?.get(`${MODULE_ID}.${PACK}`))?.getDocuments() ?? []);
  // Foundry tells nobody of the items an actor is made with, so they are given here what each gets as a hero gains it
  const items = blank.map((d) => {
    const data = /** @type {any} */ (game.items)?.fromCompendium(d);
    return foundry.utils.mergeObject(data, bornAs(data) ?? {});
  });
  const made = /** @type {any} */ (await foundry.documents.Actor.create(/** @type {any} */ ({ ...steadyIds([id], (x) => pack.index.has(x))[0], name, type: "pc", items, flags: { [MODULE_ID]: { import: { id, book: reg.book.id } } } }), { keepId: true, pack: pack.collection }));
  const actor = await pack.getDocument(made?.id);
  await giveTableBlanks(actor, new Set());
  return [{ actor, fresh: true }];
}

/**
 * Writes a hero a source was read for, a book's or an article's.
 * @param {Writing} job
 * @param {string} key
 * @param {HeroPlan} plan
 * @param {Kin} [kin]
 * @returns {Promise<Result>}
 */
export async function putHero({ reg, keeper, art = [] }, key, plan, kin = null) {
  const heroes = await heroesOf(reg, key, /** @type {string|undefined} */ (plan.update.name) ?? key);
  for (const { actor, fresh } of heroes) {
    keepAwake(actor);
    /** @type {Field[]} */
    const fields = [
      ...fieldsOf({ ...plan.update, ...figureOf(art, key, actor), ...(plan.ancestry ? { [`flags.${MODULE_ID}.sheet.origin`]: "ancestry" } : {}) }),
      ...(await listFields(reg, actor, plan)),
      ...ratingFields(actor, plan, fresh),
      ...originFields(actor, plan, kin),
      ...(plan.sorcery ? [await sorceryField(actor, plan.sorcery)] : []),
      ...plan.gear.map((name, n) => gearField(name, n)),
      ...plan.weapons.map((w) => weaponField(actor, w)),
    ];
    // one at a time: they stand in two places
    await keeper.keep([{ doc: actor, fresh, fields }]);
  }
  const { actor } = heroes[heroes.length - 1];
  return { name: String(actor.name), uuid: actor.uuid, misses: plan.misses };
}
