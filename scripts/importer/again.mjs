/**
 * An adventure as its book has it: what an import writes for that adventure
 * alone, with the book's word put over what the GM changed. The report keeps
 * the GM's words, so its Put mine back still has them until the next import.
 */
import { registers } from "../registers.mjs";
import { everything, runImport, running } from "./import-run.mjs";
import { importOf } from "./keep.mjs";
import { report, swapKept } from "./report.mjs";
import { elsewhere } from "./under-way.mjs";

/** What a book's import writes of an adventure and whoever is in it; each may name the adventure it is of. */
const TOLD = new Set(["adventure", "start", "questions", "readaloud", "npc", "foes", "standins"]);

const jobOf = async (/** @type {any} */ journal) => (await everything()).jobs.find((j) => j.id === importOf(journal).book);

/**
 * Whether an adventure can be read again from its book now.
 * @param {any} journal
 * @returns {Promise<"ready"|"noPdf"|"busy"|"byHand">} byHand: it is of no book
 */
export async function readable(journal) {
  if (!importOf(journal).book) return "byHand";
  if (running() || elsewhere()) return "busy";
  return (await jobOf(journal)) ? "ready" : "noPdf";
}

/**
 * Brings an adventure to what its book says.
 * @param {any} journal
 * @param {any[]} docs what the adventure is made of
 * @returns {Promise<boolean>} whether the book was read to its end
 */
export async function asPrinted(journal, docs) {
  const job = await jobOf(journal);
  if (!job) return false;
  const entries = (await registers()).find((r) => r.book.id === job.id)?.entries ?? {};
  const own = String(importOf(journal).id).slice(job.id.length + 1);
  const isOther = (/** @type {string} */ key, /** @type {{kind: string, adventure?: string}} */ e) => !TOLD.has(e.kind) || (e.kind === "adventure" ? key !== own : Boolean(e.adventure) && e.adventure !== own);
  const others = Object.entries(entries).filter(([key, e]) => isOther(key, e)).map(([key]) => key);
  await runImport([{ ...job, ...(job.site ? {} : { others }) }], report().sources.filter((s) => s.id !== job.id));
  const uuids = docs.map((d) => String(d.uuid));
  await swapKept(true, (row) => row.source === job.id && uuids.some((u) => row.uuid === u || row.uuid.startsWith(`${u}.`)));
  return report().sources.find((s) => s.id === job.id)?.state === "done";
}
