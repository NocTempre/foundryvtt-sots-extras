/**
 * Reads an official character sheet out of a file: a PDF saved from here or
 * filled in with another program, by its fields or by place, or a scan or a
 * photo of one, by its circles alone.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { openPdf, pagePicture, pagePreview, pageRuns } from "./pdf.mjs";
import { onePage, typedOver, widgets } from "./sheet-pdf.mjs";
import { SCHEMA, findLayout, readFields, readPlaces } from "./sheet-places.mjs";
import { straighten } from "./sheet-scan.mjs";

/** @typedef {import("./sheet-places.mjs").Layout} Layout */
/** @typedef {import("./sheet-places.mjs").Shift} Shift */
/** @typedef {{n: number, layout: Layout, shift: Shift}} Found n: the page, counted from 1 */
/** @typedef {import("./sheet-places.mjs").Reading & {how: "fields"|"place"|"scan", layout: Layout, shift: Shift, page: {src: string, width: number, height: number}}} Read page: how it looks, and its size in points */

/** The most pages a PDF with no sheet it knows may have, to be looked at as a scan. */
const SCANNED = 4;
/** The widest a photo is read at, in pixels. */
const WIDE = 2000;
const QUALITY = 0.85;

/** @type {Promise<Layout[]>|null} */
let known = null;
/** @returns {Promise<Layout[]>} the official sheets' places */
export const layouts = () => (known ??= (async () => {
  const file = await (await fetch(foundry.utils.getRoute(`modules/${MODULE_ID}/sheets/places.json`))).json();
  if (file.schema !== SCHEMA) throw new Error(`sheets/places.json is ${file.schema}, not ${SCHEMA}`);
  return file.layouts;
})());

/**
 * The pages of a PDF that are an official sheet.
 * @param {any} doc
 * @returns {Promise<Found[]>}
 */
async function sheetsIn(doc) {
  const all = await layouts();
  const found = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const hit = findLayout(all, await pageRuns(doc, n));
    if (hit) found.push({ n, ...hit });
  }
  return found;
}

/**
 * What a page of a PDF says, by place.
 * @param {any} doc
 * @param {Found} found
 */
const byPlace = async (doc, { n, layout, shift }) => readPlaces(layout, shift, [...await pageRuns(doc, n), ...await typedOver(doc, n)], await pagePicture(doc, n));

const isBlank = (/** @type {import("./sheet-places.mjs").Reading} */ { values }) => !Object.values(values).some(Boolean);

/**
 * The blank sheet in a PDF, as a PDF of that page alone: a book's last one, after its ready-made heroes.
 * @param {File} file
 * @returns {Promise<Uint8Array<ArrayBuffer>|null>}
 */
export async function blankIn(file) {
  const pdf = await openPdf(file);
  try {
    for (const found of (await sheetsIn(pdf.doc)).reverse()) if (isBlank(await byPlace(pdf.doc, found))) return await onePage(await file.arrayBuffer(), found.n);
    return null;
  } finally {
    await pdf.release();
  }
}

/**
 * What a picture of a sheet says: its circles, and what is ringed or crossed, all of that to be checked.
 * @param {import("./register.mjs").Picture} picture
 * @returns {Promise<Read|null>}
 */
async function readPicture(picture) {
  const laid = straighten(await layouts(), picture);
  if (!laid) return null;
  const { layout, picture: straight, shown } = laid;
  const { width, height, scale } = straight;
  const shift = { x: 0, y: 0 };
  const { values, unsure } = readPlaces(layout, shift, [], straight);
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [width, height];
  canvas.getContext("2d")?.putImageData(new ImageData(shown, width, height), 0, 0);
  // no words are read off a picture: what a line says is not there to match its ranks with
  const drawn = Object.fromEntries(Object.entries(values).filter(([key]) => key.startsWith("ability.") || ["track", "loop", "tick"].some((kind) => kind in layout.fields[key])));
  return { how: "scan", layout, shift, values: drawn, unsure, page: { src: canvas.toDataURL("image/jpeg", QUALITY), width: width / scale, height: height / scale } };
}

/**
 * A photo's pixels, turned the way it was taken.
 * @param {File} file
 * @returns {Promise<import("./register.mjs").Picture>}
 */
async function pixels(file) {
  const photo = await createImageBitmap(file);
  const scale = Math.min(1, WIDE / photo.width);
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [Math.round(photo.width * scale), Math.round(photo.height * scale)];
  const context = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
  context.drawImage(photo, 0, 0, canvas.width, canvas.height);
  photo.close();
  return { width: canvas.width, height: canvas.height, data: context.getImageData(0, 0, canvas.width, canvas.height).data, scale: 1 };
}

/**
 * The first page of a short PDF that is a scan of a sheet.
 * @param {any} doc
 */
async function firstScan(doc) {
  for (let n = 1; n <= doc.numPages; n++) {
    const scan = await readPicture(await pagePicture(doc, n));
    if (scan) return scan;
  }
  return null;
}

/** @typedef {{pages: number[], read: (n: number) => Promise<Read|null>, release: () => Promise<void>}} Opened pages: those with a filled-in sheet, or the one picture */

/**
 * Opens a file to read the sheets in it.
 * @param {File} file
 * @returns {Promise<Opened|null>} null when it holds no official sheet
 */
export async function openSheets(file) {
  if (file.type.startsWith("image/")) {
    const read = await readPicture(await pixels(file));
    return read && { pages: [1], read: () => Promise.resolve(read), release: () => Promise.resolve() };
  }
  const pdf = await openPdf(file);
  const { doc } = pdf;
  const found = await sheetsIn(doc);
  if (!found.length) {
    const scan = doc.numPages <= SCANNED ? await firstScan(doc) : null;
    await pdf.release();
    return scan && { pages: [1], read: () => Promise.resolve(scan), release: () => Promise.resolve() };
  }
  const fields = await widgets(doc);
  /** @type {Map<number, Read>} */
  const done = new Map();
  const read = async (/** @type {number} */ n) => {
    const hit = found.find((f) => f.n === n);
    if (!hit) return null;
    const typed = readFields(hit.layout, fields);
    const got = done.get(n) ?? { ...typed ?? await byPlace(doc, hit), how: typed ? /** @type {const} */ ("fields") : /** @type {const} */ ("place"), layout: hit.layout, shift: hit.shift, page: await pagePreview(doc, n) };
    done.set(n, got);
    return got;
  };
  /** @type {number[]} */
  const pages = [];
  // a book's blank sheet has nothing to read
  for (const { n } of found) {
    const got = await read(n);
    if (got && !isBlank(got)) pages.push(n);
  }
  return { pages: pages.length ? pages : [found[0].n], read, release: pdf.release };
}
