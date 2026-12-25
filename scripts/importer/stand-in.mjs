/**
 * A foe one book names and another prints. It comes in under its name with a
 * note of where its numbers are, for the GM to fill in by hand; once the
 * world has the other book, its numbers come in on the same foe, so whatever
 * points to it still does. What the GM wrote in it by then stays.
 */
import { FOE_NUMBERS } from "../sheet/layout.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { BOOKS_SOLD } from "./books.mjs";
import { fieldsOf, importOf, markedKeys } from "./keep.mjs";
import { steadyIds } from "./keep-math.mjs";
import { stampBook, workedOn } from "./take-out.mjs";
import { words } from "../text.mjs";

const t = words("Import.StandIn");

/** @typedef {{of: string, page: string}} From of: the stamp the foe has where its book is imported; page: where that book prints it, as "SotS p. 24" */
/** @typedef {From & {key: string, name: string}} StandIn key: its own, after the book's */

const fromOf = (/** @type {any} */ actor) => /** @type {From|undefined} */ (actor.getFlag(MODULE_ID, "standIn"));
const bookOf = (/** @type {From} */ from) => from.of.split(".")[0];

/** @returns {any[]} the world's own foes */
const people = () => /** @type {any} */ (game).actors.contents;

/**
 * What a stand-in holds before anyone fills it in.
 * @param {{id: string}} book the one that names the foe
 * @param {StandIn} foe
 */
function blankOf(book, { key, name, of, page }) {
  const sold = BOOKS_SOLD.find((b) => b.id === bookOf({ of, page }));
  return {
    name,
    type: "npc",
    // a new foe has no Threshold (register.mjs), where the system's own data starts at one: said here, both start alike
    system: { notes: t("Note", { page, book: sold?.label ?? "" }), stats: { hitThreshold: 0 } },
    flags: { [MODULE_ID]: { import: { id: `${book.id}.${key}`, book: book.id }, standIn: { of, page }, unfilled: Object.fromEntries(FOE_NUMBERS.map((n) => [n, true])) } },
  };
}

/**
 * Brings in the foes a book only names, blank. One an earlier import brought
 * is left as it is, filled in or not.
 * @param {{id: string}} book
 * @param {StandIn[]} foes
 * @param {string|null} folder the id of the folder they go in
 * @returns {Promise<any[]>} the foes, in the order given
 */
export async function writeStandIns(book, foes, folder = null) {
  const had = new Map(people().map((a) => [importOf(a).id, a]));
  const fresh = foes.filter((f) => !had.has(`${book.id}.${f.key}`));
  const ids = steadyIds(fresh.map((f) => `${book.id}.${f.key}`), (id) => /** @type {any} */ (game).actors.has(id));
  const made = await foundry.documents.Actor.createDocuments(/** @type {any} */ (fresh.map((f, i) => ({ ...ids[i], ...blankOf(book, f), folder }))), { keepId: true });
  for (const actor of made) had.set(importOf(actor).id, actor);
  return foes.map((f) => had.get(`${book.id}.${f.key}`));
}

/** The foes another book prints, by their stamps, from the world and the compendia imports make. */
async function printed(/** @type {Set<string>} */ wanted) {
  const found = /** @type {Map<string, any>} */ (new Map());
  const packs = /** @type {any[]} */ ([.../** @type {any} */ (game).packs]).filter((p) => p.metadata.packageType === "world" && p.documentName === "Actor");
  for (const pack of packs) {
    const index = await pack.getIndex({ fields: [`flags.${MODULE_ID}.import`] });
    for (const entry of index) {
      const id = entry.flags?.[MODULE_ID]?.import?.id;
      if (wanted.has(id)) found.set(id, await pack.getDocument(entry._id));
    }
  }
  for (const actor of people()) {
    const { id = "" } = importOf(actor);
    if (wanted.has(id)) found.set(id, actor);
  }
  return found;
}

/**
 * Gives a stand-in the numbers of the foe it stands for.
 * @param {any} actor
 * @param {any} foe
 * @param {import("./keep.mjs").Keeper} keeper lists what the GM wrote in it, with the book's beside it
 */
async function fill(actor, foe, keeper) {
  const source = foe.toObject();
  const { id = "", book = "" } = importOf(actor);
  const from = /** @type {From} */ (fromOf(actor));
  const { implementation: ActorClass } = /** @type {any} */ (foundry).documents.Actor;
  const blank = new ActorClass(blankOf({ id: book }, { ...from, key: id.slice(book.length + 1), name: actor.name })).toObject();
  const now = actor.toObject();
  const get = /** @type {(from: any, key: string) => unknown} */ (foundry.utils.getProperty);
  // the name is the one this book gives it
  const keys = markedKeys(foe).filter((key) => key !== "name" && get(source, key) !== undefined);
  const untouched = (/** @type {string} */ key) => JSON.stringify(get(now, key)) === JSON.stringify(get(blank, key));
  const ofFoe = (/** @type {string[]} */ list) => fieldsOf(Object.fromEntries(list.map((key) => [key, get(source, key)])));
  await keeper.keep([{ doc: actor, fresh: true, fields: ofFoe(keys.filter(untouched)) }]);
  await keeper.keep([{ doc: actor, fields: ofFoe(keys.filter((key) => !untouched(key))) }]);
  const has = new Set(now.items.map((/** @type {any} */ i) => `${i.type}|${i.name}`));
  const items = source.items.filter((/** @type {any} */ i) => !has.has(`${i.type}|${i.name}`));
  if (items.length) await actor.createEmbeddedDocuments("Item", items);
  await actor.unsetFlag(MODULE_ID, "standIn");
  await actor.unsetFlag(MODULE_ID, "unfilled");
}

/**
 * Fills in every stand-in whose book the world has by now.
 * @param {import("./keep.mjs").Keeper} keeper
 * @returns {Promise<{filled: any[], blank: any[]}>} blank: those whose book is still missing
 */
export async function fillStandIns(keeper) {
  const waiting = people().filter((a) => fromOf(a));
  if (!waiting.length) return { filled: [], blank: [] };
  const foes = await printed(new Set(waiting.map((a) => /** @type {From} */ (fromOf(a)).of)));
  const ofFoe = (/** @type {any} */ a) => foes.get(/** @type {From} */ (fromOf(a)).of);
  const filled = waiting.filter((a) => ofFoe(a));
  const books = [...new Set(filled.map((a) => String(importOf(a).book)))];
  // what the table has worked on stays marked as such when the book is taken out
  const worked = await Promise.all(books.map((id) => workedOn(id)));
  for (const actor of filled) await fill(actor, ofFoe(actor), keeper);
  for (const [i, id] of books.entries()) await stampBook(id, worked[i]);
  return { filled, blank: waiting.filter((a) => fromOf(a)) };
}

/**
 * What the end of an import says of the foes still blank: which book has them.
 * @param {any[]} blank
 * @returns {string[]} a line for each missing book
 */
export function missingBooks(blank) {
  const ids = [...new Set(blank.map((a) => fromOf(a)).filter((from) => from !== undefined).map(bookOf))];
  return ids.map((id) => t("Missing", {
    names: blank.filter((a) => fromOf(a)?.of.startsWith(`${id}.`)).map((a) => String(a.name)).join(", "),
    book: BOOKS_SOLD.find((b) => b.id === id)?.label ?? id,
  }));
}
