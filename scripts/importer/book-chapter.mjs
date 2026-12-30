/**
 * Writes a chapter of a book: its places as journal pages, its people, its plot hooks and its map.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { fieldsOf } from "./keep.mjs";
import { CLUE, abilityName, clueName } from "../adventure/clue.mjs";
import { pinMap, pinsOn, writeMap } from "./map-scene.mjs";
import { fitted, pinsOf } from "./setting.mjs";
import { pageCut, spreadCut } from "./pdf.mjs";
import { upload } from "../sheet/art.mjs";
import { esc, words } from "../text.mjs";
import { registers } from "../registers.mjs";
import { readChapter } from "./book-read.mjs";
import { headWith, picturePages, stamped, writeJournal, itemPack, putItems } from "./book-docs.mjs";

const t = words("Import");

/** @typedef {import("./keep.mjs").Keeper} Keeper */
/** @typedef {import("./book-pages.mjs").Entry} Entry */
/** @typedef {import("./book-read.mjs").Chapter} Chapter */
/** @typedef {import("./book-pages.mjs").Result} Result */
/** @typedef {import("./book-pages.mjs").Source} Source */
/** @typedef {import("./book-pages.mjs").Register} Register */
/** @typedef {import("./book-pages.mjs").Job} Job */

/**
 * The people a chapter tells of, as characters with the stats left blank: the
 * book gives none.
 * @param {Register} reg
 * @param {Chapter["people"]} people
 * @param {Keeper} keeper
 * @returns {Promise<Map<string, any>>} each actor, by the person's key
 */
async function writePeople(reg, people, keeper) {
  const actors = new Map();
  for (const { key, of, name, text } of people) {
    const { actor, fresh } = await stamped(`${reg.book.id}.${key}`, { reg, keeper }, name);
    await keeper.keep([{ doc: actor, fresh, fields: fieldsOf({ name, "system.notes": text, "prototypeToken.actorLink": true, [`flags.${MODULE_ID}.npc.of`]: of }) }]);
    actors.set(key, actor);
  }
  return actors;
}

/**
 * What a place's page says for the GM alone, under its text: who is there and
 * its plot hooks, each a link. Foundry's own secret block, so a player shown
 * the page sees none of it.
 * @param {string} key the place's own
 * @param {{uuid: string, name: string}[]} people
 * @param {{uuid: string, name: string}[]} hooks
 */
function secretOf(key, people, hooks) {
  const list = (/** @type {string} */ label, /** @type {{uuid: string, name: string}[]} */ links) => (links.length ? `<h3>${esc(t(label))}</h3><ul>${links.map((l) => `<li>@UUID[${l.uuid}]{${esc(l.name)}}</li>`).join("")}</ul>` : "");
  const html = list("PeopleHere", people) + list("HooksHere", hooks);
  return html && `<section class="secret" id="secret-${key.replace(/\W/gu, "-")}">${html}</section>`;
}

/**
 * The chapter's map as a scene with its pins, and a pin for a page of another
 * chapter where the register names one.
 * @param {Job} job
 * @param {string} key
 * @param {Entry} entry
 * @returns {Promise<Result[]>}
 */
async function writeChapterMap(job, key, entry, { chapter, journal }) {
  const { reg, pdf, keeper } = job;
  if (!entry.map) return [];
  const { page, spread, also = [], ...box } = entry.map;
  const name = t("Map", { name: chapter.title });
  const blob = spread ? await spreadCut(pdf.doc, page, box) : await pageCut(pdf.doc, page, box, 2);
  if (!blob) return [{ name, misses: ["map"] }];
  const src = await upload(`${reg.book.id}-${key}-map.webp`, blob, "image/webp");
  const pageBy = new Map(/** @type {any[]} */ (game.journal?.contents ?? []).filter((/** @type {any} */ j) => j.getFlag(MODULE_ID, "import")?.book === reg.book.id).flatMap((/** @type {any} */ j) => j.pages.contents.map((/** @type {any} */ p) => /** @type {const} */ ([p.getFlag(MODULE_ID, "page"), p]))));
  const pins = [...pinsOf(chapter.places).map((pin) => ({ ...pin, page: pageBy.get(pin.place) })), ...also.map(({ to, x, y }) => ({ key: `${key}.${to}`, page: pageBy.get(to), text: String(pageBy.get(to)?.name ?? ""), x, y }))];
  const notes = pins.filter((p) => p.page).map(({ key: pin, page: opens, text, x, y }) => ({ key: pin, page: opens, text, x, y }));
  const width = (spread ? 2 : 1) * (box.x1 - box.x0);
  const scene = await writeMap({ id: `${reg.book.id}.${key}`, book: reg.book.id, name, src, width, height: box.y1 - box.y0 }, journal, notes, keeper);
  // a map drawn alike, imported from a PDF of its own, has the same pins
  const twins = game.scenes?.filter((/** @type {any} */ s) => s.getFlag(MODULE_ID, "import")?.as === `${reg.book.id}.${key}`) ?? [];
  const regs = twins.length ? await registers() : [];
  for (const twin of /** @type {any[]} */ (twins)) {
    const [book, art] = String(twin.getFlag(MODULE_ID, "import").id).split(".");
    const fit = regs.find((r) => r.book.id === book)?.entries[art]?.map?.fit;
    await pinMap(twin, fit ? fitted(pinsOn(scene), fit) : pinsOn(scene), keeper);
  }
  return [{ name: `${name}: ${notes.length}`, uuid: scene.uuid, misses: pins.filter((p) => !p.page).map((p) => p.key) }, ...(await writeParts(job, key, { chapter, journal }))];
}

/**
 * The maps of a part of the chapter's map as scenes, each with the pins of the places on it.
 * @param {Job} job
 * @param {string} key
 * @param {{chapter: Chapter, journal: any}} told
 */
async function writeParts({ reg, art, keeper }, key, { chapter, journal }) {
  /** @type {Result[]} */
  const results = [];
  for (const { key: picture, path, map } of art.filter((a) => a.map?.pins && a.of === key)) {
    const name = t("Map", { name: chapter.places.find((p) => p.key === map?.place)?.name ?? chapter.title });
    const notes = pinsOf(chapter.places.map((p) => ({ ...p, pins: map?.pins?.[p.key] ?? [] }))).map(({ key: pin, place, text, x, y }) => ({ key: pin, page: journal.pages.find((/** @type {any} */ p) => p.getFlag(MODULE_ID, "page") === place), text, x, y })).filter((n) => n.page);
    const scene = await writeMap({ id: `${reg.book.id}.${picture}`, book: reg.book.id, name, src: path, width: Number(map?.width), height: Number(map?.height) }, journal, notes, keeper);
    results.push({ name: `${name}: ${notes.length}`, uuid: scene.uuid, misses: [] });
  }
  return results;
}

/**
 * The chapter's charts as journal pages, each with the page of the book it is on.
 * @param {Job} job
 * @param {string} key
 * @param {Entry} entry
 */
async function chapterPictures({ reg, pdf }, key, entry) {
  const pictures = [];
  const misses = [];
  for (const { page, spread, ...box } of entry.pictures ?? []) {
    const name = t("PictureOn", { page: String(page - (reg.book.folio ?? 0)) });
    const blob = spread ? await spreadCut(pdf.doc, page, box) : await pageCut(pdf.doc, page, box, 2);
    if (!blob) misses.push(name);
    else pictures.push({ page, data: { name, type: "image", src: await upload(`${reg.book.id}-${key}-${page}.webp`, blob, "image/webp"), flags: { [MODULE_ID]: { page: `picture.${page}` } } } });
  }
  return { pictures, misses };
}

/** The most of a clue's text its link shows. */
const CLUE_LENGTH = 80;

/** A clue's text as its link shows it, cut at a word. */
const clueShort = (/** @type {string} */ text) => (text.length > CLUE_LENGTH ? `${text.slice(0, CLUE_LENGTH).replace(/\s+\S*$/u, "")}\u2026` : text);

/**
 * A chapter's plot hooks as clues, each with its id: the pages name the clues and the clues their page, so a new one has its id before either is written.
 * @param {Source} reg
 * @param {Chapter} chapter
 */
async function chapterClues(reg, { title, places, hooks }) {
  const pack = hooks.length ? await itemPack(reg, "hooks", t("HooksPack", { book: reg.book.label })) : null;
  const had = new Map((pack ? await pack.getDocuments() : []).map((/** @type {any} */ d) => [d.getFlag(MODULE_ID, "import")?.id, d.id]));
  const placeName = new Map(places.map((p) => [p.key, p.name]));
  return hooks.map((h) => {
    const id = String(had.get(`${reg.book.id}.hooks.${h.key}`) ?? foundry.utils.randomID());
    return { ...h, id, uuid: `Compendium.${pack.collection}.Item.${id}`, name: `${placeName.get(h.of) ?? title}: ${clueName({ text: h.text, abilities: [], allegiances: [], general: false }, abilityName)}` };
  });
}

/**
 * A chapter for the GM to read: a journal of its own, a page a place, with its
 * charts as pictures, its map as a scene, the people it tells of as characters
 * and its plot hooks as clues in a compendium the GM drags from into a scene.
 * A second import rewrites them in place.
 * @param {Job} job
 * @param {string} key
 * @param {Entry} entry
 * @returns {Promise<Result[]>}
 */
export async function writeChapter(job, key, entry) {
  const { reg, keeper } = job;
  const chapter = await readChapter(job, entry);
  const { title: name, places } = chapter;
  if (!places.length) return [{ name, misses: ["flow"] }];
  const actors = await writePeople(reg, chapter.people, keeper);
  const clues = await chapterClues(reg, chapter);
  // one group is no grouping: its pages are listed plainly
  const every = [...new Map(places.map((p) => [p.group.key, p.group])).values()];
  const groups = every.length > 1 ? every : [];
  /** @type {{page: number, data: any}[]} */
  const wanted = places.map((p) => {
    const people = chapter.people.filter((x) => x.of === p.key).map((x) => ({ uuid: String(actors.get(x.key).uuid), name: x.name }));
    const own = clues.filter((c) => c.of === p.key).map((c) => ({ uuid: c.uuid, name: clueShort(c.text) }));
    return { page: p.page, data: { name: p.name, type: "text", text: { content: p.html + secretOf(p.key, people, own) }, ...(groups.length ? { category: p.group.key } : {}), flags: { [MODULE_ID]: { page: p.key } } } };
  });
  const { pictures, misses } = await chapterPictures(job, key, entry);
  for (const picture of [...pictures, ...picturePages(reg, job.art.filter((a) => a.use === "picture" && a.of === key))].sort((a, b) => a.page - b.page)) {
    // a picture follows the text it was printed in, and is listed with it
    const at = wanted.findIndex((w) => w.page > picture.page);
    const place = at === -1 ? wanted.length : at;
    const { category } = wanted[Math.max(0, place - 1)].data;
    wanted.splice(place, 0, { ...picture, data: { ...picture.data, ...(category ? { category } : {}) } });
  }
  const journal = await writeJournal(job, key, name, wanted.map(({ data }, i) => ({ ...data, sort: (i + 1) * 1000 })), { flag: "page", groups });
  await headWith(journal, job.art, key);
  /** @type {Result[]} */
  const results = [{ name, uuid: journal.uuid, misses: [...chapter.misses, ...misses] }, ...[...actors.values()].map((a) => ({ name: String(a.name), uuid: a.uuid, misses: [] }))];
  results.push(...(await writeChapterMap(job, key, entry, { chapter, journal })));
  if (clues.length) {
    const pageOf = new Map(journal.pages.contents.map((/** @type {any} */ p) => [p.getFlag(MODULE_ID, "page"), p.uuid]));
    const list = clues.map((c) => ({ key: c.key, id: c.id, name: c.name, type: CLUE, page: c.page, system: { text: c.text, place: String(pageOf.get(c.of) ?? "") } }));
    results.push(await putItems(job, { id: "hooks", label: t("HooksPack", { book: reg.book.label }), alone: "hooks" }, list));
  }
  return results;
}
