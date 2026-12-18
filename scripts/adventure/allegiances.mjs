/**
 * Allegiances as documents: a clue, a hero's Allegiance line and the scene
 * screen all name an Allegiance by its journal entry's uuid, never by its
 * name. The importer writes each book's list to its own compendium; the GM
 * links any other journal entry by dropping it.
 *
 * Names older worlds stored in place of uuids are resolved once, on the GM's
 * load, and never read again.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { allegianceKey } from "../importer/allegiance.mjs";
import { read, update } from "../sheet/lists.mjs";

/** The compendium each book's Allegiances are imported to: `sots-<book>-allegiances`. */
const PACK = /^sots-.+-allegiances$/;

/**
 * A stored value that is a document's uuid, not an old name.
 * @param {string} value
 */
export const isUuid = (value) => /^(Compendium|JournalEntry)\./.test(value);

/** The imported Allegiance compendia. */
const packs = () => /** @type {any[]} */ ([...(game.packs ?? [])]).filter((p) => p.documentName === "JournalEntry" && PACK.test(String(p.metadata?.name ?? "")));

/**
 * Every imported Allegiance, by name, for a picker.
 * @returns {{uuid: string, name: string}[]}
 */
export function allegianceChoices() {
  return packs()
    .flatMap((p) => [...p.index].map((e) => ({ uuid: String(e.uuid ?? p.getUuid(e._id)), name: String(e.name) })))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * An Allegiance's name by its uuid; an old stored name stands as it is.
 * @param {string} uuid
 * @returns {string}
 */
export function allegianceName(uuid) {
  if (!isUuid(uuid)) return uuid;
  return String(/** @type {any} */ (foundry.utils.fromUuidSync(uuid, { strict: false }))?.name ?? "");
}

/**
 * The uuid an old name stood for: the imported entry whose name matches it,
 * else the one it is the head of ("Guild of Bakers" for "Guild of Bakers and
 * Millers"), as the importer read clues.
 * @param {{key: string, uuid: string}[]} index
 * @param {string} name
 * @returns {string}
 */
function resolve(index, name) {
  const short = allegianceKey(name);
  const head = allegianceKey(`${name} and`).replace(/ and$/, " ");
  return index.find((e) => e.key === short)?.uuid ?? index.find((e) => e.key.startsWith(head))?.uuid ?? "";
}

/**
 * A clue's old Allegiance fields as the new ones: uuids it could resolve,
 * the names it could not.
 * @param {any} item the clue
 * @param {{key: string, uuid: string}[]} index
 * @returns {{allegiances: string[], unlinked: string[]}|null} null when it holds uuids only already
 */
function clueChange(item, index) {
  const system = item.system;
  const held = /** @type {string[]} */ ([...(system.allegiances ?? [])]);
  if (held.every(isUuid)) return null;
  const allegiances = [];
  const unlinked = [...(system.unlinked ?? [])];
  held.forEach((value) => {
    if (isUuid(value)) return allegiances.push(value);
    const uuid = resolve(index, value);
    if (uuid) allegiances.push(uuid);
    else unlinked.push(value);
  });
  return { allegiances: [...new Set(allegiances)], unlinked };
}

/** Gives every clue, world or found, and every hero's Allegiance line its uuids, once. */
export async function migrateAllegiances() {
  if (!game.user?.isGM) return;
  /** @type {{key: string, uuid: string}[]} */
  const index = [];
  for (const p of packs()) for (const e of await p.getIndex()) index.push({ key: allegianceKey(String(e.name)), uuid: String(e.uuid ?? p.getUuid(e._id)) });
  const CLUE = `${MODULE_ID}.clue`;
  const worldClues = /** @type {any[]} */ (game.items?.contents ?? []).filter((i) => i.type === CLUE);
  for (const item of worldClues) {
    const change = clueChange(item, index);
    if (change) await item.update({ system: change });
  }
  for (const actor of /** @type {any[]} */ (game.actors?.contents ?? [])) {
    const changes = /** @type {any[]} */ (actor.items.contents)
      .filter((i) => i.type === CLUE)
      .map((i) => ({ i, change: clueChange(i, index) }))
      .filter((c) => c.change)
      .map((c) => ({ _id: c.i.id, system: c.change }));
    if (changes.length) await actor.updateEmbeddedDocuments("Item", changes);
    // a hero's typed line whose name an imported Allegiance has
    const sheet = actor.getFlag(MODULE_ID, "sheet");
    if (!sheet?.allegiances) continue;
    let lines = sheet.allegiances;
    for (const e of read("allegiances", lines)) {
      if (e.uuid) continue;
      const uuid = index.find((x) => x.key === allegianceKey(String(e.name)))?.uuid;
      if (uuid) lines = update("allegiances", lines, e.id, { uuid });
    }
    if (lines !== sheet.allegiances) await actor.setFlag(MODULE_ID, "sheet", { ...sheet, allegiances: lines });
  }
}
