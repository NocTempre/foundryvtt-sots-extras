/**
 * Keeps the world's own art in place when a media optimizer gives the files
 * another type. Foundry's documents may be changed by the optimizer or not,
 * the module's lists of pictures never are: when the GM's client opens the
 * world and a listed picture is gone, whatever names it gets the path of the
 * file that took its place.
 */
import { MODULE_ID } from "./pack.mjs";
import { ART_FOLDER, library, sheetArt } from "./art.mjs";
import { follow, stemOf } from "./art-math.mjs";

/** The cut portraits, in a folder of their own. */
const CUTS = "/portraits/";

/** The files of one of the world's folders. */
async function filesIn(/** @type {string} */ folder) {
  try {
    const { files } = await /** @type {any} */ (foundry).applications.apps.FilePicker.implementation.browse("data", folder);
    return /** @type {string[]} */ (files);
  } catch {
    return []; // no folder yet
  }
}

/**
 * What of some data changes, by its first keys.
 * @param {Record<string, unknown>} data
 * @param {string[]} files
 */
const changesIn = (data, files) => Object.fromEntries(Object.entries(data).flatMap(([key, value]) => {
  if (value === undefined) return [];
  const text = JSON.stringify(value);
  const next = follow(text, files);
  return next === text ? [] : [[key, JSON.parse(next)]];
}));

/**
 * The updates of some documents of one kind, and then of what is inside them.
 * @param {any[]} docs
 * @param {string[]} files
 */
async function followIn(docs, files) {
  const [first] = docs;
  if (!first) return;
  // a token's own changes to its actor are part of the token's data
  const inside = Object.values(first.constructor.metadata.embedded ?? {}).filter((name) => first[name]?.contents);
  const updates = docs.flatMap((doc) => {
    const change = changesIn(Object.fromEntries(Object.entries(doc.toObject()).filter(([key]) => !["_id", "_stats", ...inside].includes(key))), files);
    return Object.keys(change).length ? [{ _id: doc.id, ...change }] : [];
  });
  if (updates.length) await first.constructor.updateDocuments(updates, { pack: first.pack ?? undefined, parent: first.parent ?? undefined });
  for (const doc of docs) for (const name of inside) await followIn(doc[name].contents, files);
}

/** Gives everything in the world that names a picture of ours the file that is there now. */
export async function followArt() {
  if (!game.users?.activeGM?.isSelf) return;
  const { settings, actors, items, journal, scenes, tables, packs } = /** @type {any} */ (game);
  const cuts = [...actors.contents.flatMap((/** @type {any} */ a) => [a, ...a.items]), ...items].map((/** @type {any} */ d) => String(d.img ?? "").replace(/\?.*$/u, "")).filter((path) => path.startsWith(ART_FOLDER()) && path.includes(CUTS));
  const listed = [...library().map((e) => e.path), ...Object.values(sheetArt())].filter((path) => path.startsWith(ART_FOLDER()));
  const files = [...(listed.length ? await filesIn(ART_FOLDER()) : []), ...(cuts.length ? await filesIn(`${ART_FOLDER()}${CUTS.slice(0, -1)}`) : [])];
  const stems = new Set(files.map(stemOf));
  if (![...listed, ...cuts].some((path) => !files.includes(path) && stems.has(stemOf(path)))) return;
  for (const { namespace, key, scope } of settings.settings.values()) {
    if (namespace !== MODULE_ID || scope !== "world") continue;
    const { value } = changesIn({ value: settings.get(MODULE_ID, key) }, files);
    if (value !== undefined) await settings.set(MODULE_ID, key, value);
  }
  for (const all of [actors, items, journal, scenes, tables]) await followIn(all.contents, files);
  for (const pack of packs.filter((/** @type {any} */ p) => p.collection.startsWith("world.sots-") && !p.locked)) await followIn(await pack.getDocuments(), files);
}
