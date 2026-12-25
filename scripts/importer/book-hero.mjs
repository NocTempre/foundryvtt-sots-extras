/**
 * Writes a ready-made hero, keeping what the table has changed or spent since.
 */
import { MODULE_ID, PROFESSIONS } from "../sheet/pack.mjs";
import { keyOf, sheetAbilities, CIRCLES } from "../sheet/layout.mjs";
import { abilityKey } from "../sheet/abilities.mjs";
import { add, read } from "../sheet/lists.mjs";
import { giveOrigin, ORIGIN } from "../sheet/origin.mjs";
import { giveWeapons } from "../sheet/ability-item.mjs";
import { fieldsOf, shown } from "./keep.mjs";
import { abilityName } from "../adventure/clue.mjs";
import { stamped, allegianceUuid, figureOf } from "./book-docs.mjs";
import { words } from "../text.mjs";

const t = words("Import");

/** @typedef {import("./book-pages.mjs").Result} Result */
/** @typedef {import("./book-pages.mjs").Source} Source */
/** @typedef {import("./book-pages.mjs").Writing} Writing */
/** @typedef {import("./keep.mjs").Field} Field */
/** @typedef {import("./hero.mjs").HeroPlan} HeroPlan */
/** @typedef {{origin: any, ability: any}|null} Kin the imported Ancestry a hero is of, and the ability of its own */

/**
 * The Profession a hero's line names, looked for once, as the hero is written: an imported one, else the sheet's own.
 * @param {string} name
 * @returns {Promise<any>} the item, or null for one only typed
 */
async function professionNamed(name) {
  const own = game.packs?.get(`${MODULE_ID}.${PROFESSIONS}`);
  const imported = /** @type {any[]} */ (game.packs?.contents ?? []).filter((p) => p.collection.startsWith("world.sots-") && p.collection.endsWith("-professions"));
  for (const pack of /** @type {any[]} */ ([...imported, ...(own ? [own] : [])])) {
    const hit = [...(await pack.getIndex())].find((/** @type {any} */ e) => keyOf(e.name) === keyOf(name));
    if (hit) return pack.getDocument(hit._id);
  }
  return null;
}

/**
 * A hero's abilities arrive from the sheet's compendium a moment after the
 * actor: wait for them before setting their ratings.
 * @param {any} actor
 */
async function abilitiesOf(actor) {
  const count = () => actor.items.filter((/** @type {any} */ i) => i.type === "investigativeAbility" || i.type === "generalAbility").length;
  // as many as the sheet's compendium holds
  const all = sheetAbilities(MODULE_ID).length;
  for (let i = 0; i < 100 && count() < all; i++) {
    await new Promise((r) => {
      setTimeout(r, 100);
    });
  }
  return actor.items.filter((/** @type {any} */ i) => i.type === "investigativeAbility" || i.type === "generalAbility");
}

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
 * @returns {Promise<Field[]>}
 */
async function ratingFields(actor, plan, fresh) {
  const abilities = await abilitiesOf(actor);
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
 * Gives a hero the Profession the book names: the imported one, else its name alone.
 * @param {any} actor
 * @param {string} name
 */
async function giveProfession(actor, name) {
  const def = await professionNamed(name);
  if (def) {
    await giveOrigin(actor, def);
    return;
  }
  const occupation = actor.items.find(isOccupation);
  if (occupation) await occupation.update({ name });
  else await actor.createEmbeddedDocuments("Item", [{ type: "personalDetail", name, system: { slotIndex: -1 } }]);
}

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
  const make = () => actor.createEmbeddedDocuments("Item", [{ ...(kin ? /** @type {any} */ (game.items)?.fromCompendium(kin.ability) : {}), type: "investigativeAbility", name, system: { categoryId: game.i18n?.localize("SOTS-EXTRAS.Sheet.Ancestry"), rating, pool: rating, min: 0, max: CIRCLES.investigative, ...(kin ? { notes: kin.ability.system.notes } : {}) }, flags: { [MODULE_ID]: { imported: "ancestry", ...(kin ? { source: kin.ability.uuid } : {}) } } }]);
  return { key: "ancestry", label: name, book: rating, firm: true, read: (s) => s.items.find(isIt)?.system.rating ?? "", ...(have ? { items: [{ "_id": have.id, "system.rating": rating }] } : { make }) };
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
  if (plan.profession) fields.push({ key: "profession", book: plan.profession, read: (s) => s.items.find(isOccupation)?.name ?? "", make: () => giveProfession(actor, plan.profession) });
  if (kin) fields.push({ key: "origin", book: String(kin.origin.name), read: (s) => s.items.find((/** @type {any} */ i) => i.type === ORIGIN)?.name ?? "", make: () => giveOrigin(actor, kin.origin, { opens: false }) });
  if (plan.ancestry) fields.push(ancestryField(actor, plan.ancestry, kin));
  return fields;
}

/**
 * A piece of gear, known by the book's words for it: one on the sheet stays as the table has it, one the table took off is offered again.
 * @param {any} actor
 * @param {string} name
 * @param {number} n its place in the book's list
 * @returns {Field}
 */
function gearField(actor, name, n) {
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
    make: () => actor.createEmbeddedDocuments("Item", [{ type: "equipment", name, sort: (n + 1) * 1000, system: { categoryId: "general" }, flags: { [MODULE_ID]: { imported: name } } }]),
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
    ...(have ? { items: [{ "_id": have.id, "system.damage.modifier": w.modifier }] } : { make: () => giveWeapons(actor, [{ ...w, imported: at }]) }),
  };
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
  const { actor, fresh } = await stamped(`${reg.book.id}.${key}`, reg, "pc", /** @type {string|undefined} */ (plan.update.name) ?? key);
  if (!actor) return { name: key, misses: plan.misses };
  /** @type {Field[]} */
  const fields = [
    ...fieldsOf({ ...plan.update, ...figureOf(art, key, actor), ...(plan.ancestry ? { [`flags.${MODULE_ID}.sheet.origin`]: "ancestry" } : {}) }),
    ...(await listFields(reg, actor, plan)),
    ...(await ratingFields(actor, plan, fresh)),
    ...originFields(actor, plan, kin),
    ...plan.gear.map((name, n) => gearField(actor, name, n)),
    ...plan.weapons.map((w) => weaponField(actor, w)),
  ];
  await keeper.keep([{ doc: actor, fresh, fields }]);
  return { name: String(actor.name), uuid: actor.uuid, misses: plan.misses };
}
