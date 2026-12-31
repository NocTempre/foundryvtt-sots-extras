/**
 * What the importer works from: the registers the module ships, the GM's own PDF, and its pages read once an import.
 */
import { openPdf, pageCut, pageImages, pageRuns, spreadCut } from "./pdf.mjs";
import { SCHEMA, isBook, linesIn, runOp } from "./register.mjs";
import { words } from "../text.mjs";
import { registers } from "../registers.mjs";

const t = words("Import");

/** @typedef {import("./keep.mjs").Keeper} Keeper */
/** @typedef {import("./register.mjs").Box & {page: number, spread?: boolean}} Picture a part of a page kept as a picture; a spread runs on over the next page */
/** @typedef {{place?: string, pins?: Record<string, [number, number, number][]>, as?: string, fit?: import("./setting.mjs").Fit}} Drawn a picture that is a map, and becomes a scene: of a place, with the pins of each place on it; as: with the pins of another map drawn alike, by its stamp; fit: where on this one they go */
/** @typedef {{kind: string, page: number, group?: string, fields?: Record<string, any>, effects?: (import("./effect-list.mjs").EffectRow & Record<string, unknown>)[], montages?: import("./montage-list.mjs").MontageRow[], layout?: string, flow?: import("./adventure.mjs").Flow, wild?: string[], width?: number, height?: number, use?: string, crop?: import("./register.mjs").Box, look?: string, foe?: string, npc?: string, hero?: string, caption?: import("./register.mjs").Box, rewards?: {page: number, rows: import("./parts.mjs").RewardRow[]}, maps?: import("./parts.mjs").MapRow[], cut?: import("./register.mjs").Box, drawn?: boolean, spread?: boolean, of?: string, faction?: string, cell?: string, spare?: boolean, scene?: number, speaker?: string, at?: {x: number, y: number}, rows?: any[], category?: string, world?: [number, number][], title?: string, adventure?: string, needed?: import("./question-rows.mjs").Needed[], pictures?: Picture[], map?: Picture & {also?: {to: string, x: number, y: number}[]} & Drawn, people?: import("./setting.mjs").PersonRow[], boxes?: (import("./register.mjs").Box & {page: number, row?: string})[]}} Entry */
/** @typedef {{key: string, use: string, page: number, path: string, foe?: string, npc?: string, hero?: string, of?: string, faction?: string, cell?: string, map?: Drawn & {width: number, height: number}, spare?: boolean, caption?: string}} Art a picture the importer took from the book; of: the row or entry it shows; faction: the Allegiance it shows one of; cell: the cell of a rules table it goes in, as `<table>.<row>.<column>`; spare: kept to pick from, and put nowhere */
/** @typedef {{scene: number, key: string, text: string, speaker: string, kept?: boolean}} Line a line read aloud; kept: left as the world has it */
/** @typedef {{name: string, misses: string[], uuid?: string, pack?: string, note?: boolean}} Result uuid, pack: what was written; note: no entry but a word on what is still to do */
/** @typedef {{at: {x: number, y: number}, fields: Record<string, any>}} Layout */
/** @typedef {{book: {id: string, label: string}, shelf?: string}} Source shelf: a folder of its own within the source's; what the world's documents are stamped with and foldered by: a book's register, or an article's site */
/** @typedef {Source & {entries: Record<string, {kind: string}>}} Shelf a source with all its entries, which say how many adventures it holds */
/** @typedef {{schema: string, pdfjs: string, book: {id: string, label: string, short?: string, folio?: number, pages: number, probe: any, print?: string}, layouts?: Record<string, Layout>, entries: Record<string, Entry>}} Register */
/** @typedef {{reg: Register, pdf: any, pages: Map<number, import("./register.mjs").Run[]>, wordsOnly?: boolean}} Reading a book being read; pages: the runs of each page read so far; wordsOnly: its pictures are not looked at */
/** @typedef {{reg: Source, keeper: Keeper, art?: Art[]}} Writing what a source is written with; art: the pictures taken so far */
/** @typedef {{path: string, caption: string}} Taken a picture put in the world's folder, with the text printed with it */
/** @typedef {Reading & {keeper: Keeper, art: Art[], pictures: {get: (key: string) => Promise<Taken|null>}, unlisted: import("../sheet/art.mjs").Imported[], lines: Line[], skip: Set<string>}} Job an import under way; pictures: those of its art entries, by key; unlisted: the pictures taken that the picker's list has not got yet; lines: what is read aloud; skip: the entries the GM left unchecked */

/**
 * Names the book a PDF is, or says why it cannot.
 * @param {Blob} file
 * @returns {Promise<{reg: Register, pdf: Awaited<ReturnType<typeof import("./pdf.mjs").openPdf>>} | {problem: string}>}
 */
export async function recognise(file) {
  const pdf = await openPdf(file);
  for (const reg of await registers()) {
    if (reg.schema !== SCHEMA) continue;
    // a map with no word on it is told by the PDF's own fingerprint
    if (!(reg.book.print ? pdf.doc.fingerprints[0] === reg.book.print : await isBook(reg.book, pdf.pages, (n) => runsOf({ pdf, pages: pdf.found.runs }, n)))) continue;
    if (reg.pdfjs !== pdf.version) {
      await pdf.release();
      return { problem: t("Version", { book: reg.book.label, want: reg.pdfjs, have: pdf.version }) };
    }
    return { reg, pdf };
  }
  await pdf.release();
  return { problem: t("Unknown") };
}

/**
 * The runs of every page in some page ranges.
 * @param {Reading} job
 * @param {[number, number][]} ranges
 */
export async function pagesOf(job, ranges) {
  /** @type {Record<number, import("./register.mjs").Run[]>} */
  const pages = {};
  for (const [from, to] of ranges) {
    for (let n = from; n <= to; n++) {
      pages[n] = await runsOf(job, n);
    }
  }
  return pages;
}

/**
 * What reads a row's ops: every page the row names is read first.
 * @param {Reading} job
 * @param {any} row
 * @returns {Promise<(op: import("./register.mjs").Op) => any>}
 */
export async function readerOf(job, row) {
  const named = (/** @type {any} */ at) => (at && typeof at === "object" ? /** @type {number[]} */ (Object.entries(at).flatMap(([key, v]) => (key === "page" ? [Number(v)] : named(v)))) : []);
  for (const n of new Set(named(row))) await runsOf(job, n);
  const runs = (/** @type {number} */ n) => job.pages.get(n) ?? [];
  return (op) => runOp(op, runs(op.page ?? row.page), undefined, "", runs);
}

/**
 * A page's runs, read from the book once an import.
 * @param {Pick<Reading, "pdf"|"pages">} job
 * @param {number} n the page, counted from 1
 */
export async function runsOf({ pdf, pages }, n) {
  const runs = pages.get(n) ?? (await pageRuns(pdf.doc, n));
  pages.set(n, runs);
  return runs;
}

/**
 * An art entry's picture: drawn art is cut from the page as printed, or lifted off its paper where the entry says `drawn`; stored art is taken as the book keeps it.
 * @param {Pick<Reading, "pdf">} job
 * @param {Entry} entry
 * @param {number} [scale] pixels a point, for a cut
 */
export async function pictureOf({ pdf }, entry, scale) {
  if (entry.cut) return entry.spread ? spreadCut(pdf.doc, entry.page, entry.cut) : pageCut(pdf.doc, entry.page, entry.cut, scale, entry.drawn);
  const blob = await (await pageImages(pdf.doc, entry.page)).find((i) => i.width === entry.width && i.height === entry.height)?.blob(entry.crop);
  // pdf.js keeps a page's pictures unpacked until told: a book's worth is gigabytes
  (await pdf.doc.getPage(entry.page)).cleanup();
  return blob;
}

/** The text printed with an art entry's picture, in one line. */
export const captionOf = async (/** @type {Pick<Reading, "pdf"|"pages">} */ job, /** @type {Entry} */ entry) => (entry.caption ? linesIn(await runsOf(job, entry.page), entry.caption).join(" ") : "");
