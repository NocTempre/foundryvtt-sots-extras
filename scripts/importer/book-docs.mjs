/**
 * Where an import puts things: a source's folders, journals and compendiums, each stamped so a second import finds it again.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { keyOf } from "../sheet/layout.mjs";
import { allegianceKey } from "./allegiance.mjs";
import { factionLink } from "../sheet/factions.mjs";
import { fieldsOf, itemFields, pageFields } from "./keep.mjs";
import { byKey, steadyIds } from "./keep-math.mjs";
import { words } from "../text.mjs";

const t = words("Import");

/** @typedef {import("./keep.mjs").Keeper} Keeper */
/** @typedef {import("./book-pages.mjs").Art} Art */
/** @typedef {import("./book-pages.mjs").Register} Register */
/** @typedef {import("./book-pages.mjs").Source} Source */
/** @typedef {import("./book-pages.mjs").Writing} Writing */

/** A compendium only the GM sees, until the GM opens it to others. */
export const GM_ONLY = { PLAYER: "NONE", TRUSTED: "NONE", ASSISTANT: "OWNER" };

/**
 * @param {Source} reg
 * @returns {Promise<any>} the world folder this book's foes and heroes go in
 */
export async function foeFolder(reg) {
  const found = game.folders?.find((/** @type {any} */ f) => f.type === "Actor" && f.getFlag(MODULE_ID, "book") === reg.book.id && (f.getFlag(MODULE_ID, "shelf") ?? "") === (reg.shelf ?? ""));
  return found ?? foundry.documents.Folder.create(/** @type {any} */ ({ name: reg.shelf ? `${reg.book.label}: ${t(`Web.Tag.${reg.shelf}`)}` : reg.book.label, type: "Actor", flags: { [MODULE_ID]: { book: reg.book.id, ...(reg.shelf ? { shelf: reg.shelf } : {}) } } }));
}

/**
 * The figure the book draws a foe or a hero with, as its portrait. One the table cut
 * for itself stays over the book's.
 * @param {Art[]} art
 * @param {string} key the foe's or hero's
 * @param {any} actor as it is, if it was imported before
 * @returns {{img?: string}}
 */
export function figureOf(art, key, actor) {
  const figure = art.find((a) => a.foe === key || a.hero === key);
  return figure && !String(actor?.img ?? "").includes("/portraits/") ? { img: figure.path } : {};
}

/** The id a new document of the world is made with (keep-math.mjs). */
export const idIn = (/** @type {any} */ collection, /** @type {string} */ stamp) => steadyIds([stamp], (id) => collection.has(id))[0];

/**
 * The picture the book shows a thing with, as its item wears it.
 * @param {Art[]} art
 * @param {string} key the thing's row
 * @returns {{img?: string}}
 */
export function pictured(art, key) {
  const picture = art.find((a) => ["item", "foe"].includes(a.use) && a.of === key);
  return picture ? { img: picture.path } : {};
}

/**
 * The pictures that go with a journal, as pages of it, each with the page of the book it is on.
 * @param {Register} reg
 * @param {Art[]} art
 */
export const picturePages = (reg, art) => art.map(({ key, page, path, caption }) => ({ page, data: { name: caption || t("PictureOn", { page: String(page - (reg.book.folio ?? 0)) }), type: "image", src: path, flags: { [MODULE_ID]: { page: `picture.${key}` } } } }));

/**
 * Heads a journal with its title ribbon from the book, unless the GM picked another header since.
 * @param {any} journal
 * @param {Art[]} art
 * @param {string} key the journal's own; a ribbon that names none is the only one its book has
 */
export async function headWith(journal, art, key) {
  const ribbon = art.find((a) => a.use === "ribbon" && !a.spare && (a.of ?? key) === key);
  if (ribbon && !journal.getFlag(MODULE_ID, "ribbon")) await journal.setFlag(MODULE_ID, "ribbon", ribbon.path);
}

/**
 * A journal of the book's own pages, each known by one of the module's flags:
 * made once, its pages rewritten in place by a second import, and any page the
 * GM added kept.
 * @param {Writing} job
 * @param {string} key the journal's own, after the book's
 * @param {string} name
 * @param {any[]} pages
 * @param {{flag: string, ownership?: Record<string, number>, flags?: Record<string, unknown>, groups?: import("./setting.mjs").Group[]}} made flag: the module's own that tells one page from another; the rest: what else the journal holds when it is made; groups: what its pages are listed under, each page's `category` naming one
 * @returns {Promise<any>}
 */
export async function writeJournal(job, key, name, pages, { flag, ...made }) {
  const { reg, keeper } = job;
  const journal = importedJournal(reg, key) ?? /** @type {any} */ (await foundry.documents.JournalEntry.create(/** @type {any} */ ({ ...idIn(game.journal, `${reg.book.id}.${key}`), name, folder: (await journalFolder(reg)).id, pages: [], ownership: made.ownership ?? { default: 0 }, flags: { [MODULE_ID]: { import: { id: `${reg.book.id}.${key}`, book: reg.book.id }, ...made.flags } } }), { keepId: true }));
  const groups = made.groups?.length ? await writeGroups(journal, made.groups, keeper) : null;
  await writePages(journal, groups ? pages.map((p) => ({ ...p, category: groups.get(p.category) ?? null })) : pages, (p) => p.flags?.[MODULE_ID]?.[flag], keeper);
  return journal;
}

/** A journal of the book's an import wrote, by its key. */
export const importedJournal = (/** @type {Source} */ reg, /** @type {string} */ key) => /** @type {any} */ (game.journal?.find((/** @type {any} */ j) => j.getFlag(MODULE_ID, "import")?.id === `${reg.book.id}.${key}`));

/**
 * The groups a journal lists its pages under: Foundry's own page categories.
 * @param {any} journal
 * @param {import("./setting.mjs").Group[]} groups in the book's order
 * @param {Keeper} keeper
 * @returns {Promise<Map<string, string>>} each category's id, by the group's key
 */
async function writeGroups(journal, groups, keeper) {
  const groupOf = (/** @type {any} */ c) => c.getFlag(MODULE_ID, "group");
  const had = byKey(journal.categories.contents, groupOf);
  const fresh = groups.filter((g) => !had.has(g.key));
  const made = fresh.length ? await journal.createEmbeddedDocuments("JournalEntryCategory", fresh.map((g) => ({ name: g.name, sort: (groups.indexOf(g) + 1) * 1000, flags: { [MODULE_ID]: { group: g.key } } }))) : [];
  const by = byKey(made, groupOf);
  await keeper.keep([
    ...fresh.map((g) => ({ doc: by.get(g.key), made: true, fields: fieldsOf({ name: g.name }) })),
    ...groups.filter((g) => had.has(g.key)).map((g) => ({ doc: had.get(g.key), fields: fieldsOf({ name: g.name }) })),
  ]);
  return new Map([...had, ...by].map(([key, c]) => [key, c.id]));
}

/**
 * Puts the book's pages in a journal: a new one made, one it has brought to
 * the book's word but for what the table changed, and any other left alone.
 * @param {any} journal
 * @param {any[]} printed the book's pages, in its order
 * @param {(page: any) => unknown} keyOfPage what tells one page from another
 * @param {Keeper} keeper
 */
export async function writePages(journal, printed, keyOfPage, keeper) {
  // in the book's order: pages with none are listed at random
  const pages = printed.map((p, i) => ({ sort: (i + 1) * 1000, ...p }));
  const have = new Map(journal.pages.contents.filter((/** @type {any} */ p) => keyOfPage(p) !== undefined).map((/** @type {any} */ p) => [keyOfPage(p), p]));
  const create = pages.filter((p) => !have.has(keyOfPage(p)));
  const ids = steadyIds(create.map((p) => String(keyOfPage(p))), (id) => journal.pages.has(id));
  const made = create.length ? await journal.createEmbeddedDocuments("JournalEntryPage", create.map((p, i) => ({ ...ids[i], ...p })), { keepId: true }) : [];
  const by = byKey(made, keyOfPage);
  await keeper.keep([
    ...create.map((p) => ({ doc: by.get(keyOfPage(p)), made: true, fields: pageFields(p) })),
    ...pages.filter((p) => have.has(keyOfPage(p))).map((p) => ({ doc: have.get(keyOfPage(p)), fields: pageFields(p) })),
  ]);
}

/**
 * @param {string} id the entry's stamp
 * @param {Source} reg
 * @param {string} type
 * @param {string} name
 * @returns {Promise<{actor: any, fresh: boolean}>} the actor this entry wrote before, or a new one still to be filled
 */
export async function stamped(id, reg, type, name) {
  const found = game.actors?.find((/** @type {any} */ a) => a.getFlag(MODULE_ID, "import")?.id === id);
  if (found) return { actor: found, fresh: false };
  const folder = await foeFolder(reg);
  return { actor: await foundry.documents.Actor.create(/** @type {any} */ ({ ...idIn(game.actors, id), name, type, folder: folder?.id, flags: { [MODULE_ID]: { import: { id, book: reg.book.id }, ...(type === "npc" ? { foe: { locked: true } } : {}) } } }), { keepId: true }), fresh: true };
}

/**
 * A book's own world compendium of Allegiances, so each book's factions stay
 * in their own silo: the sheet's Allegiance rows drop and link from it.
 * @param {Source} reg
 */
export const allegiancePackName = (reg) => `sots-${reg.book.id}-allegiances`;

/**
 * @param {Source} reg
 * @returns {Promise<any>} the book's Allegiances compendium, made the first time
 */
export function allegiancePack(reg) {
  const found = game.packs?.get(`world.${allegiancePackName(reg)}`);
  if (found) return Promise.resolve(found);
  const { CompendiumCollection } = /** @type {any} */ (foundry).documents.collections;
  return CompendiumCollection.createCompendium({ type: "JournalEntry", label: t("AllegiancesPack", { book: reg.book.label }), name: allegiancePackName(reg) });
}

/**
 * The imported Allegiance a pregen's line names: its own book's, or the one the GM offers by that name.
 * @param {Source} reg
 * @param {string} name
 * @returns {Promise<string>} its uuid, or "" for a hand-typed one
 */
export async function allegianceUuid(reg, name) {
  const pack = game.packs?.get(`world.${allegiancePackName(reg)}`);
  if (!pack) return factionLink(name);
  const index = await pack.getIndex();
  const hit = index.find((/** @type {any} */ e) => allegianceKey(e.name) === allegianceKey(name));
  return hit ? pack.getUuid(hit._id) : factionLink(name);
}

/**
 * @param {Source} reg
 * @returns {Promise<any>} the world journal folder this book's adventure goes in
 */
export async function journalFolder(reg) {
  const found = game.folders?.find((/** @type {any} */ f) => f.type === "JournalEntry" && f.getFlag(MODULE_ID, "book") === reg.book.id);
  if (found) return found;
  return foundry.documents.Folder.create(/** @type {any} */ ({ name: reg.book.label, type: "JournalEntry", flags: { [MODULE_ID]: { book: reg.book.id } } }));
}

/**
 * A book's world compendium for its items, made where there is none yet.
 * @param {Source} reg
 * @param {string} alone a compendium of their own, by this name; "" for the book's gear
 * @param {string} label its name where it is one of their own
 * @param {object} [ownership]
 */
export async function itemPack(reg, alone, label, ownership = GM_ONLY) {
  const packName = `sots-${reg.book.id}-${alone || "equipment"}`;
  const { CompendiumCollection } = /** @type {any} */ (foundry).documents.collections;
  return game.packs?.get(`world.${packName}`) ?? (await CompendiumCollection.createCompendium({ type: "Item", label: alone ? label : t("ItemsPack", { book: reg.book.label }), name: packName, ...(alone && ownership === GM_ONLY ? { ownership } : {}) }));
}

/**
 * An ability an imported book adds to the printed ones (`writeAbility`), as its compendium holds it.
 * @param {string} name
 * @returns {Promise<any>} null while no such book is imported
 */
export async function bookAbility(name) {
  for (const pack of /** @type {any[]} */ (game.packs?.filter((/** @type {any} */ p) => p.documentName === "Item" && p.collection.startsWith("world.sots-")) ?? [])) {
    const found = (await pack.getIndex({ fields: [`flags.${MODULE_ID}.import.id`] })).find((/** @type {any} */ e) => String(e.flags?.[MODULE_ID]?.import?.id ?? "").endsWith(`.abilities.${keyOf(name)}`));
    if (found) return pack.getDocument(found._id);
  }
  return null;
}

/**
 * Puts a book's items into its world compendium, in a folder of their kind.
 * One imported before is written again in place.
 * @param {Writing} job
 * @param {{id: string, label: string, alone?: string, ownership?: object}} where id: the folder's key; label: its name; alone: a compendium of their own, by this name and the label, with no folder in it; ownership: who may see one of their own, the GM only unless it says
 * @param {{name: string, type: string, page: number, system: any, img?: string, role?: import("../sheet/layout.mjs").Role, ranks?: import("../rules/ranks-math.mjs").Row[], key?: string, id?: string}[]} list img: its picture from the book; key: what a later import knows it by, where its name is not that; id: the one a new item gets
 */
export async function putItems(job, { id: categoryId, label, alone = "", ownership = GM_ONLY }, list) {
  const { reg, keeper } = job;
  const pack = await itemPack(reg, alone, label, ownership);
  const folder = alone ? null : pack.folders.find((/** @type {any} */ f) => f.getFlag(MODULE_ID, "category") === categoryId) ?? (await foundry.documents.Folder.create(/** @type {any} */ ({ name: label, type: "Item", flags: { [MODULE_ID]: { category: categoryId } } }), { pack: pack.collection }));
  const had = new Map((await pack.getDocuments()).map((/** @type {any} */ d) => [d.getFlag(MODULE_ID, "import")?.id, d]));
  const create = [];
  /** @type {import("./keep.mjs").Entry[]} */
  const entries = [];
  for (const e of list) {
    const id = `${reg.book.id}.${categoryId}.${e.key ?? keyOf(e.name)}`;
    const old = had.get(id);
    const fields = [...itemFields(e.name, e.system), ...(e.img ? fieldsOf({ img: e.img }) : []), ...(e.ranks ? fieldsOf({ [`flags.${MODULE_ID}.ranks`]: e.ranks }) : [])];
    if (old) entries.push({ doc: old, fields });
    else create.push({ fields, ...(e.id ? { _id: e.id } : {}), name: e.name, ...(e.img ? { img: e.img } : {}), system: e.system, type: e.type, folder: folder?.id, flags: { [MODULE_ID]: { import: { id, book: reg.book.id, page: e.page }, ...(e.role ? { role: e.role } : {}), ...(e.ranks ? { ranks: e.ranks } : {}) } } });
  }
  const { Item } = /** @type {any} */ (foundry).documents;
  const ids = steadyIds(create.map((c) => c.flags[MODULE_ID].import.id), (id) => pack.index.has(id));
  const made = create.length ? await Item.createDocuments(create.map(({ fields: _, ...data }, i) => ({ ...ids[i], ...data })), { pack: pack.collection, keepId: true }) : [];
  const by = byKey(made, (d) => d.getFlag(MODULE_ID, "import").id);
  await keeper.keep([...entries, ...create.map((c) => ({ doc: by.get(c.flags[MODULE_ID].import.id), made: true, fields: c.fields }))]);
  return { name: `${label}: ${list.length}`, pack: pack.collection, misses: [] };
}
