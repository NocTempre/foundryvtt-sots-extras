/**
 * A book in the world for a test that needs what it brings, not the import:
 * the first in a run to ask imports it, and all others get a copy of what that
 * import made. Each test's cleanup takes its copy out, so what one changed or
 * deleted never reaches the next.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { cameIn } from "./book-copy.mjs";
import { importBook, pdf, runs } from "./lf.mjs";
import { putBack, read } from "./put-back.mjs";

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {{meta: any, folders: any[], docs: any[]}} Pack */
/** @typedef {{docs: Record<string, any[]>, packs: Pack[], was: Record<string, any>, then: Record<string, any>}} Copy docs: what came, by kind; was, then: the world's settings before and after */

/** The copies hold book text: git ignores the folder. */
const HOME = "aia-tmp/books";
/** A copy is older than any run after this many milliseconds. */
const STALE = 86_400_000;
/** How the last import went, and which page runs one: neither is a book's. */
const PASSING = ["importReport", "importUnderWay"];

/** Losing Face, the book most tests are about. */
const LOSING_FACE = { id: "lf", label: "Losing Face", file: pdf };

/** Which world this is, which books it holds, and which of the module's settings are the world's. */
const worldOf = (/** @type {Page} */ gm) => gm.evaluate(() => {
  const g = /** @type {any} */ (game);
  return {
    at: `${location.origin} ${g.world.id} ${g.modules.get("sots-extras").version}`,
    books: Object.keys(g.settings.get("sots-extras", "books")).sort(),
    keys: [...g.settings.settings.values()].filter((s) => s.namespace === "sots-extras" && s.scope === "world").map((s) => String(s.key)),
  };
});

/** Runs in the page: a source's compendiums, whole. */
const packsOf = (/** @type {Page} */ gm, /** @type {string} */ id) => gm.evaluate((source) => Promise.all(/** @type {any} */ (game).packs.filter((/** @type {any} */ p) => p.collection.startsWith(`world.sots-${source}-`)).map(async (/** @type {any} */ p) => {
  const { name, label, type, ownership } = p.metadata;
  const docs = await p.getDocuments();
  return { meta: { name, label, type, ...(ownership ? { ownership } : {}) }, folders: p.folders.map((/** @type {any} */ f) => f.toObject()), docs: docs.map((/** @type {any} */ d) => d.toObject()) };
})), id);

/**
 * Imports a source and keeps what it made, for the rest of the run.
 * @param {Page} gm
 * @param {string} id
 * @param {string} file
 * @param {() => Promise<void>} bring
 */
async function importAndKeep(gm, id, file, bring) {
  const before = await read(gm, false);
  await bring();
  const after = await read(gm, false);
  const { keys } = await worldOf(gm);
  const old = new Map(Object.values(before.docs).flat().map((d) => [d._id, JSON.stringify({ ...d, _stats: null })]));
  const still = new Set(Object.values(after.docs).flat().filter((d) => old.get(d._id) === JSON.stringify({ ...d, _stats: null })).map((d) => d._id));
  if (still.size < old.size) {
    // a copy could not do that again
    console.log(`${id}: its import changed what was in the world before it, so no copy is kept`);
    return;
  }
  const its = (/** @type {Record<string, any>} */ all) => Object.fromEntries(Object.entries(all).filter(([k]) => keys.includes(k) && !PASSING.includes(k)));
  /** @type {Copy} */
  const copy = {
    docs: Object.fromEntries(Object.entries(after.docs).map(([kind, all]) => [kind, all.filter((d) => !old.has(d._id))])),
    packs: await packsOf(gm, id), was: its(before.settings), then: its(after.settings),
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (const run of fs.readdirSync(HOME)) if (Date.now() - fs.statSync(path.join(HOME, run)).mtimeMs > STALE) fs.rmSync(path.join(HOME, run), { recursive: true, force: true });
  fs.writeFileSync(file, JSON.stringify(copy));
}

/**
 * Runs in the page: makes the copy's documents, each with the id it had, so all links between them hold.
 * @param {{docs: Copy["docs"], packs: Pack[]}} copy
 * @returns {Promise<Record<string, string>>} the thumbnail Foundry drew of each scene: it deletes a scene's picture with it
 */
async function make({ docs, packs }) {
  const g = /** @type {any} */ (game);
  const { documents } = /** @type {any} */ (foundry);
  /** So many go to the server at once. */
  const AT_ONCE = 50;
  const all = async (/** @type {any} */ Kind, /** @type {any[]} */ sources, /** @type {object} */ how = {}) => {
    for (let i = 0; i < sources.length; i += AT_ONCE) await Kind.createDocuments(sources.slice(i, i + AT_ONCE), { ...how, keepId: true });
  };
  for (const { meta, folders, docs: own } of packs) {
    const pack = g.packs.get(`world.${meta.name}`) ?? (await documents.collections.CompendiumCollection.createCompendium(meta));
    await all(documents.Folder, folders, { pack: pack.collection });
    await all(pack.documentClass, own, { pack: pack.collection });
  }
  // folders first, then who is in the scenes, and the fights in them last
  for (const kind of ["folders", "actors", "items", "journal", "tables", "scenes", "combats"]) {
    await all(g[kind].documentClass, (docs[kind]).filter((d) => !g[kind].has(d._id)).map(({ thumb: _thumb, ...d }) => d));
  }
  return Object.fromEntries(docs.scenes.map((s) => [s._id, g.scenes.get(s._id)?.thumb ?? null]));
}

/**
 * Puts a copy into the world, and makes sure it is all there as it was.
 * @param {Page} gm
 * @param {string} id
 * @param {Copy} copy
 */
async function putIn(gm, id, { docs, packs, was, then }) {
  // as the copy was, in a file: without the fields that have no value
  const now = /** @type {Awaited<ReturnType<typeof read>>} */ (JSON.parse(JSON.stringify(await read(gm, false))));
  const isOn = now.docs.scenes.some((s) => s.active);
  // one scene is in play at a time, and the world's own goes first
  const scenes = docs.scenes.map((s) => (isOn ? { ...s, active: false } : s));
  const thumbs = await gm.evaluate(make, { docs: { ...docs, scenes }, packs });
  const own = { ...docs, scenes: scenes.map((s) => ({ ...s, thumb: thumbs[s._id] })) };
  const { left } = await gm.evaluate(putBack, {
    docs: Object.fromEntries(Object.entries(now.docs).map(([kind, all]) => [kind, [...all, ...(own[kind] ?? [])]])),
    there: Object.fromEntries(Object.entries(now.there).map(([kind, ids]) => [kind, [...ids, ...(own[kind] ?? []).map((d) => String(d._id))]])),
    settings: { ...now.settings, ...Object.fromEntries(Object.keys(then).map((k) => [k, cameIn(now.settings[k], was[k], then[k])])) },
  });
  const said = await packsOf(gm, id);
  const size = (/** @type {Pack[]} */ all) => all.map((p) => `${p.meta.name} ${p.folders.length} ${p.docs.length}`).sort();
  const short = JSON.stringify(size(said)) === JSON.stringify(size(packs)) ? [] : [`compendiums: ${size(said).join(", ")}`];
  if (left.length || short.length) throw new Error(`The copy of ${id} did not come in whole: ${[...left, ...short].join("; ")}`);
  await gm.waitForFunction(() => !(/** @type {any} */ (globalThis).canvas?.loading));
}

/**
 * Has a book or a site in the world: by its import for the first who asks in a run, and as a copy of that for the others.
 * @param {Page} gm
 * @param {string} id
 * @param {() => Promise<void>} bring imports it
 * @param {string} [unaware] a book in the world that this one is put beside as if it came without: its copy must be there
 */
export async function have(gm, id, bring, unaware = "") {
  const { at, books } = await worldOf(gm);
  const others = books.filter((b) => b !== id && b !== unaware);
  // named by playwright.config.mjs, and one for all of its workers
  const run = process.env.SOTS_RUN;
  if (!run) return bring();
  // what a book brings depends on which others are in
  const file = path.join(HOME, run, `${crypto.createHash("sha256").update([at, id, ...others].join(" ")).digest("hex").slice(0, 16)}.json`);
  if (fs.existsSync(file)) return putIn(gm, id, JSON.parse(fs.readFileSync(file, "utf8")));
  if (books.includes(unaware)) throw new Error(`${id} was not imported without ${unaware} in this run, so there is no copy to put beside it.`);
  return importAndKeep(gm, id, file, bring);
}

/**
 * Has a book in the world, its ready-made heroes dragged in and its adventure on the screen.
 * @param {Page} gm
 * @param {{id: string, label: string, file: string|undefined}} [book]
 * @param {string} [unaware] as `have` takes it
 */
export async function haveBook(gm, book = LOSING_FACE, unaware = "") {
  await have(gm, book.id, () => importBook(gm, book), unaware);
  await runs(gm, book.id);
}
