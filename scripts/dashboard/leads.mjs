/**
 * The table's shared Leads journal: what the heroes have found, in the
 * players' words only. The GM's seat keeps it: each time a clue is marked
 * found or not, the scene's page is written again from the progress, so the
 * players read their leads without the adventure's GM-only journal ever
 * reaching them.
 */
import { MODULE_ID } from "../sheet/pack.mjs";

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Leads.${key}`, data) ?? key;

/**
 * @param {any} adventure the GM-only adventure journal
 * @returns {any} its Leads journal, if made
 */
export function leadsOf(adventure) {
  return (game.journal?.contents ?? []).find((/** @type {any} */ j) => j.getFlag(MODULE_ID, "leads") === adventure.id) ?? null;
}

/**
 * The found clues of each scene, as the players may read them.
 * @param {any[]} scenes the adventure's typed scenes
 * @param {Record<string, {by?: string}>} found
 * @param {(id: string) => string} nameOf a finder's name
 * @returns {{n: number, title: string, leads: {text: string, by: string}[]}[]}
 */
export function leadsByScene(scenes, found, nameOf) {
  return scenes
    .map((s) => ({
      n: s.n,
      title: s.title,
      leads: s.sections.flatMap((/** @type {any} */ x) => x.clues).filter((/** @type {any} */ c) => c.id in found).map((/** @type {any} */ c) => ({ text: String(c.text), by: found[c.id]?.by ? nameOf(String(found[c.id].by)) : "" })),
    }))
    .filter((s) => s.leads.length);
}

/**
 * Writes the Leads journal from the progress: one page a scene with leads.
 * @param {any} adventure
 * @param {Record<string, {by?: string}>} found
 */
export async function writeLeads(adventure, found) {
  if (!game.user?.isGM) return;
  const scenes = adventure.getFlag(MODULE_ID, "scenes") ?? [];
  const nameOf = (/** @type {string} */ id) => String(game.actors?.get(id)?.name ?? "");
  const want = leadsByScene(scenes, found, nameOf);
  let journal = leadsOf(adventure);
  if (!journal && !want.length) return;
  const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(s);
  journal ??= await foundry.documents.JournalEntry.create(/** @type {any} */ ({
    name: t("Journal", { adventure: adventure.name }),
    folder: adventure.folder?.id ?? null,
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
    flags: { [MODULE_ID]: { leads: adventure.id } },
  }));
  /** @type {Map<number, any>} */
  const have = new Map(journal.pages.contents.filter((/** @type {any} */ p) => !p.getFlag(MODULE_ID, "table")).map((/** @type {any} */ p) => [Number(p.getFlag(MODULE_ID, "scene")), p]));
  const html = (/** @type {{text: string, by: string}[]} */ leads) => `<ul>${leads.map((l) => `<li>${esc(l.text)}${l.by ? ` <em>(${esc(l.by)})</em>` : ""}</li>`).join("")}</ul>`;
  const update = want.filter((s) => have.has(s.n)).map((s) => ({ _id: have.get(s.n).id, "text.content": html(s.leads), [`flags.${MODULE_ID}.leads`]: s.leads }));
  const create = want.filter((s) => !have.has(s.n)).map((s) => ({ name: s.title, type: "text", sort: s.n * 100, text: { content: html(s.leads) }, flags: { [MODULE_ID]: { scene: s.n, leads: s.leads } } }));
  // the table's own notes: a page every player may write in
  if (!journal.pages.some((/** @type {any} */ p) => p.getFlag(MODULE_ID, "table"))) create.push(/** @type {any} */ ({ name: t("TableNotes"), type: "text", sort: 0, ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER }, flags: { [MODULE_ID]: { table: true } } }));
  const gone = [...have.keys()].filter((n) => !Number.isNaN(n) && !want.some((s) => s.n === n)).map((n) => have.get(n).id);
  if (update.length) await journal.updateEmbeddedDocuments("JournalEntryPage", update);
  if (create.length) await journal.createEmbeddedDocuments("JournalEntryPage", create);
  if (gone.length) await journal.deleteEmbeddedDocuments("JournalEntryPage", gone);
}
