/**
 * Writes the foes and people of a book, and the special abilities foes have.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { keyOf } from "../sheet/layout.mjs";
import { opened } from "./foes.mjs";
import { formsFrom } from "./forms.mjs";
import { doesBefore } from "../rules/does-math.mjs";
import { asImported, attackItems, definitionFor, definitionOf, giveAttacks, giveSpecials, linkSpecials, specialItems } from "../sheet/ability-item.mjs";
import { changedSince, fieldsOf, itemFields } from "./keep.mjs";
import { byKey, steadyIds } from "./keep-math.mjs";
import { formsOf } from "../rules/foe-forms.mjs";
import { writeStandIns } from "./stand-in.mjs";
import { esc, words } from "../text.mjs";
import { readSpecials, readFoes, readAway, missesOf } from "./book-read.mjs";
import { GM_ONLY, foeFolder, stamped, writeJournal, figureOf } from "./book-docs.mjs";

const t = words("Import");

/** @typedef {import("./keep.mjs").Keeper} Keeper */
/** @typedef {import("./book-pages.mjs").Entry} Entry */
/** @typedef {import("./book-pages.mjs").Art} Art */
/** @typedef {import("./book-pages.mjs").Result} Result */
/** @typedef {import("./book-pages.mjs").Source} Source */
/** @typedef {import("./book-pages.mjs").Writing} Writing */
/** @typedef {import("./book-pages.mjs").Job} Job */
/** @typedef {Awaited<ReturnType<typeof import("./book-read.mjs").readFoes>>[number]} FoeRead */
/** @typedef {Pick<FoeRead, "row"|"id"|"inWorld"|"one"|"fields"> & Partial<Pick<FoeRead, "as"|"forms">>} FoeToPut as, forms: of one with more than one form */

/**
 * A person the book names without stats: a plain NPC actor, its scene noted,
 * the prose that brings them in as its notes, and its picture where the book has one.
 * @param {Writing} job
 * @param {string} key
 * @param {Pick<Entry, "kind"|"scene"|"adventure"|"fields">} entry
 * @param {Record<string, any>} values
 */
export async function writeNpc(job, key, entry, values) {
  const { reg, art = [], keeper } = job;
  const misses = missesOf(entry, values);
  if (!values.name) return { name: key, misses };
  const name = opened(String(values.name));
  const { actor, fresh } = await stamped(`${reg.book.id}.${key}`, reg, "npc", name);
  const figure = art.find((a) => a.npc === key);
  await keeper.keep([{ doc: actor, fresh, fields: fieldsOf({
    name,
    // the prose that brings them in, for the GM: plain text, as the sheet's notes box shows and takes it
    "system.notes": String(values.biography ?? "").replaceAll(/\s*\n\s*/gu, " "),
    ...(figure && !String(actor?.img ?? "").includes("/portraits/") ? { img: figure.path } : {}),
    "prototypeToken.actorLink": true,
    [`flags.${MODULE_ID}.npc.scene`]: Number(entry.scene),
    ...(entry.adventure ? { [`flags.${MODULE_ID}.npc.adventure`]: entry.adventure } : {}),
  }) }]);
  return { name: String(actor?.name ?? key), uuid: actor?.uuid, misses };
}

/** Where an older version kept what a special does. */
const LEGACY = ["system.round.threshold", "system.round.half", "system.bonus"];

/**
 * The book's list of special abilities: a journal page for what each does, and
 * the definition its foes' copies are made from, linked to that page. A second
 * import rewrites both and keeps what the GM changed.
 * @param {Job} job
 * @param {string} key
 * @param {Entry} entry
 */
export async function writeSpecials(job, key, entry) {
  const { reg, keeper } = job;
  const list = await readSpecials(job, entry);
  if (!list.length) return { name: key, misses: ["list"] };
  const name = t("SpecialsJournal", { book: reg.book.label });
  const pages = list.map((s) => ({ name: s.name, type: "text", text: { content: `<p>${esc(s.text)}</p>` }, flags: { [MODULE_ID]: { special: keyOf(s.name) } } }));
  // what a foe can do is the GM's to tell
  const journal = await writeJournal(job, "specials", name, pages, { flag: "special" });
  const told = new Map(journal.pages.contents.map((/** @type {any} */ p) => [p.getFlag(MODULE_ID, "special"), p.uuid]));
  /** @type {import("./keep.mjs").Entry[]} */
  const entries = [];
  for (const s of list) {
    const system = { cost: s.cost, note: s.note, asks: s.asks, orCost: s.orCost, does: s.does, ...(s.uses ? { uses: s.uses } : {}), ref: String(told.get(keyOf(s.name)) ?? "") };
    const old = definitionOf("special", s.name, reg.book.id);
    // an older version kept what it does in other fields: what the GM changed there goes on the list, and is kept
    if (old && !old.system.does && (!asImported(old.system, s.does) || LEGACY.some((id) => changedSince(old, id)))) await old.update({ "system.does": doesBefore(old.system) });
    // one a foe's own block made first has no page yet, nor what the list says of it
    entries.push({ doc: old ?? (await definitionFor("special", s.name, system, reg.book.id, reg.book.label)), made: !old, fresh: Boolean(old && !old.system.ref), fields: itemFields(s.name, system) });
  }
  await keeper.keep(entries);
  await linkSpecials();
  return { name, uuid: journal.uuid, misses: [] };
}

/**
 * A named person's tokens are linked, so what happens to one shows on the
 * sheet; any other foe's stay apart, each with a Health of its own.
 * @param {boolean} inWorld an adventure's foe, not one of a bestiary's
 * @param {boolean} one whether it is one person
 */
const linkOf = (inWorld, one) => (inWorld && one ? { "prototypeToken.actorLink": true } : {});

/**
 * A foe's specials and attacks, as items to create.
 * @param {Source} reg
 * @param {ReturnType<typeof import("./foe.mjs").foeFields>} fields
 */
const foeItems = async (reg, fields) => [...(await specialItems(fields.specials, reg.book.id, reg.book.label)), ...(await attackItems(fields.attacks))];

export const foePackName = (/** @type {Source} */ reg) => `sots-${reg.book.id}-foes`;

/** The book has built an imported foe: its sheet starts locked, and a later import leaves the lock as the GM has it. */
const BUILT = { [`flags.${MODULE_ID}.foe.locked`]: true };

/**
 * A bestiary: the foes an adventure uses into the world, the rest into a
 * world compendium of the book's own, for the GM to drag out as needed. A foe
 * imported before is written again in place and keeps its attacks and specials.
 * @param {Job} job
 * @param {string} key
 * @param {Entry} entry
 * @returns {Promise<Result[]>} what was written, and each foe that missed something
 */
export async function writeFoes(job, key, entry) {
  const { reg, skip, art, keeper } = job;
  const foes = (await readFoes(job, key, entry)).filter((f) => !skip.has(f.key));
  return foes.length ? putFoes(reg, foes, art, keeper) : [{ name: key, misses: ["foes"] }];
}

/**
 * A foe's further forms, as the flag that keeps them; nothing for one that has none, or whose forms are in the world already.
 * @param {Source} reg
 * @param {FoeToPut} foe
 * @param {any} actor as it is, if it was imported before
 * @returns {Promise<Record<string, unknown>>}
 */
async function shapesOf(reg, { id, as = "", forms = [] }, actor) {
  if (!forms.length || (actor && formsOf(actor).length)) return {};
  const made = await Promise.all(forms.map(async (f) => ({ name: String(f.update.name), update: f.update, items: await foeItems(reg, f) })));
  return { [`flags.${MODULE_ID}.foe.forms`]: formsFrom(id, as, made) };
}

/**
 * Writes the foes that go in one place, the world or the book's compendium. One imported
 * before is written again in place and keeps its attacks and specials.
 * @param {Writing} job
 * @param {FoeToPut[]} foes
 * @param {{pack: any, docs: any[], folder: any}} place pack: null for the world
 */
async function putFoesIn({ reg, art = [], keeper }, foes, { pack, docs, folder }) {
  const had = new Map(docs.map((/** @type {any} */ a) => [a.getFlag(MODULE_ID, "import")?.id, a]));
  const create = [];
  /** @type {import("./keep.mjs").Entry[]} */
  const entries = [];
  for (const foe of foes) {
    const { row, id, one, fields } = foe;
    const actor = had.get(id);
    // what its first form's numbers are written over is that form: turned to another, it is left as it stands
    if (actor && formsOf(actor)[0]?.kept) continue;
    const shapes = await shapesOf(reg, foe, actor);
    const update = { ...fields.update, ...figureOf(art, row, actor), ...linkOf(!pack, one) };
    if (actor) {
      if (Object.keys(shapes).length) await actor.update(shapes);
      entries.push({ doc: actor, fields: fieldsOf(update) });
      await giveSpecials(actor, fields.specials, reg.book.id, reg.book.label);
      await giveAttacks(actor, fields.attacks);
      continue;
    }
    const data = /** @type {any} */ (foundry.utils.expandObject({ ...update, ...shapes, [`flags.${MODULE_ID}.import`]: { id, book: reg.book.id }, ...BUILT }));
    create.push({ id, data: { ...data, type: "npc", items: await foeItems(reg, fields), ...(pack ? {} : { folder: folder?.id }) }, fields: fieldsOf(update) });
  }
  const ids = steadyIds(create.map((c) => c.id), (id) => (pack ? pack.index : /** @type {any} */ (game).actors).has(id));
  const made = create.length ? await foundry.documents.Actor.createDocuments(create.map((c, i) => ({ ...c.data, ...ids[i] })), { keepId: true, ...(pack ? { pack: pack.collection } : {}) }) : [];
  const by = byKey(made, (a) => a.getFlag(MODULE_ID, "import").id);
  await keeper.keep([...entries, ...create.map((c) => ({ doc: by.get(c.id), made: true, fields: c.fields }))]);
}

/**
 * Writes foes a source was read for, a book's or an article's.
 * @param {Source} reg
 * @param {FoeToPut[]} foes
 * @param {Art[]} art
 * @param {Keeper} keeper
 * @returns {Promise<Result[]>}
 */
export async function putFoes(reg, foes, art, keeper) {
  const { CompendiumCollection } = /** @type {any} */ (foundry).documents.collections;
  const [here, stored] = [foes.filter((f) => f.inWorld), foes.filter((f) => !f.inWorld)];
  const pack = stored.length ? (game.packs?.get(`world.${foePackName(reg)}`) ?? (await CompendiumCollection.createCompendium({ type: "Actor", label: t("FoesPack", { book: reg.book.label }), name: foePackName(reg), ownership: GM_ONLY }))) : null;
  const job = { reg, art, keeper };
  if (here.length) await putFoesIn(job, here, { pack: null, docs: game.actors?.contents ?? [], folder: await foeFolder(reg) });
  if (pack) await putFoesIn(job, stored, { pack, docs: await pack.getDocuments(), folder: null });
  const missed = foes.filter((f) => f.fields.misses.length).map((f) => ({ name: String(f.fields.update.name), misses: f.fields.misses }));
  return [{ name: t("FoesRead", { n: String(foes.length) }), pack: pack?.collection, misses: [] }, ...missed];
}

/**
 * The foes the book only names, blank until the book that prints them is imported.
 * @param {Job} job
 * @param {string} _key
 * @param {Entry} entry
 */
export async function writeAway(job, _key, entry) {
  const { reg } = job;
  const found = await readAway(job, entry);
  const folder = await foeFolder(reg);
  const made = await writeStandIns(reg.book, found.filter((x) => x.name), String(folder?.id));
  return { name: t("StandIns", { n: String(made.length) }), misses: found.filter((x) => !x.name).map((x) => x.key) };
}
