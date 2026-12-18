/**
 * Allegiances as documents: a clue, a hero's Allegiance line and the scene
 * screen all name an Allegiance by its journal entry's uuid, never by its
 * name. The importer writes each book's list to its own compendium; the GM
 * links any other journal entry by dropping it.
 */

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

