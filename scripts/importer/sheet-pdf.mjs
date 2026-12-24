/**
 * Writes a hero onto the user's own blank character sheet: one page of their
 * PDF, with a form field on every place of it, so the saved sheet can be
 * filled in in any PDF program and read back by the fields' names. pdf-lib
 * (lib/, MIT) lays the fields; Foundry's own pdf.js then types into them, as
 * it can draw letters the PDF's standard font has not.
 */
import { PREFIX, typeSize } from "./sheet-places.mjs";

/** @typedef {import("./sheet-places.mjs").Layout} Layout */
/** @typedef {{key: string, label: string, text: string}} More what the sheet has no room for, for the page after it */

/** The most a box is typed at, and a line's height at that, in points. */
const TYPE = 9;
const ROW = 12;
/** How wide the lines of a ring round a number, one round a word, a cross and a frame are drawn, and how far a ring and a cross stay inside their box, in points. */
const RING = 1.6;
const ROUND = 0.8;
const STROKE = 1.4;
const THIN = 0.7;
const INSIDE = 0.9;
const CLEAR = 2;
/** The page after the sheet, in points: its margin, its title and what that takes, a box's label, and what stands over and under a box. */
const MARGIN = 46;
const TITLE = 16;
const HEAD = 34;
const LABEL = 11;
const OVER = 16;
const AFTER = 14;
const PAD = 6;
/** The sheets' own near-black, and a frame's grey. */
const INK = { type: "RGB", red: 0.13, green: 0.12, blue: 0.12 };
const GREY = { type: "RGB", red: 0.7, green: 0.65, blue: 0.6 };
/** How far down its line a letter stands. */
const BASE = 0.8;

/** @typedef {{x: number, y: number, width: number, height: number}} At a box as a PDF counts it, from the page's bottom left */
/** @typedef {(width: number, height: number) => any[]} Draw a mark's PDF operators, for a box so wide and high */
/** @typedef {{draw: Draw, like: string}} Mark like: the nearest sign a program that draws its own has, by its letter in the PDF's sign font */
/** @typedef {typeof import("../../lib/pdf-lib.mjs")} Lib */

/**
 * The marks a field can have: a filled circle, a ring round a number, one round a word, and a cross.
 * @param {Lib} lib
 * @returns {Record<"disc"|"ring"|"round"|"cross", Mark>}
 */
function marksOf(lib) {
  const oval = (/** @type {number} */ w, /** @type {number} */ h, /** @type {object} */ look) => lib.drawEllipse({ x: w / 2, y: h / 2, xScale: w / 2 - INSIDE, yScale: h / 2 - INSIDE, rotate: lib.degrees(0), borderWidth: 0, color: undefined, borderColor: undefined, ...look });
  const line = (/** @type {number} */ w, /** @type {number} */ from, /** @type {number} */ to) => lib.drawLine({ start: { x: CLEAR, y: from }, end: { x: w - CLEAR, y: to }, thickness: STROKE, color: INK });
  return {
    disc: { draw: (w, h) => oval(w, h, { color: INK }), like: "l" },
    ring: { draw: (w, h) => oval(w, h, { borderColor: INK, borderWidth: RING }), like: "8" },
    round: { draw: (w, h) => oval(w, h, { borderColor: INK, borderWidth: ROUND }), like: "8" },
    cross: { draw: (w, h) => [...line(w, CLEAR, h - CLEAR), ...line(w, h - CLEAR, CLEAR)], like: "8" },
  };
}

/**
 * Lays form fields on a document's pages.
 * @param {Lib} lib
 * @param {any} doc
 * @param {any} face the letters they are typed in
 */
function fieldsOn(lib, doc, face) {
  const form = doc.getForm();
  // where a program that draws the fields again looks for their face
  form.acroForm.dict.set(lib.PDFName.of("DR"), doc.context.obj({ Font: { [face.name]: face.ref } }));
  // no frame and no ground: the sheet has its own
  const bare = (/** @type {any} */ field) => {
    for (const w of field.acroField.getWidgets()) for (const k of ["BG", "BC"]) w.getOrCreateAppearanceCharacteristics().dict.delete(lib.PDFName.of(k));
    return field;
  };
  const marked = (/** @type {any} */ field, /** @type {Mark} */ { draw, like }) => {
    for (const w of field.acroField.getWidgets()) w.getOrCreateAppearanceCharacteristics().dict.set(lib.PDFName.of("CA"), lib.PDFString.of(like));
    bare(field).updateAppearances((/** @type {any} */ _field, /** @type {any} */ widget) => {
      const { width, height } = widget.getRectangle();
      return { normal: { on: draw(width, height), off: [] }, down: { on: draw(width, height), off: [] } };
    });
  };
  return {
    text: (/** @type {any} */ page, /** @type {string} */ key, /** @type {At} */ at, /** @type {{many: boolean, text: string}} */ { many, text }) => {
      const field = form.createTextField(PREFIX + key);
      if (many) field.enableMultiline();
      field.addToPage(page, { ...at, borderWidth: 0, textColor: INK, font: face });
      field.setFontSize(typeSize(text, at.width, at.height, many, TYPE));
      bare(field).updateAppearances(face);
    },
    /** A mark that is there or not. */
    tick: (/** @type {any} */ page, /** @type {string} */ key, /** @type {At} */ at, /** @type {Mark} */ mark) => {
      const field = form.createCheckBox(PREFIX + key);
      field.addToPage(page, { ...at, borderWidth: 0 });
      marked(field, mark);
    },
    /** One of many, each by what it stands for. */
    pick: (/** @type {any} */ page, /** @type {string} */ key, /** @type {{value: string, at: At}[]} */ options, /** @type {Mark} */ mark) => {
      const field = form.createRadioGroup(PREFIX + key);
      for (const { value, at } of options) field.addOptionToPage(value, page, { ...at, borderWidth: 0 });
      marked(field, mark);
    },
    /** A value nobody sees. */
    keep: (/** @type {any} */ page, /** @type {string} */ key, /** @type {string} */ value) => {
      const field = form.createTextField(`${PREFIX}kept.${key}`);
      field.setText(value);
      field.addToPage(page, { x: 0, y: 0, width: 1, height: 1, borderWidth: 0, font: face, hidden: true });
    },
  };
}

/**
 * The page after the sheet: a titled box for each thing the sheet has no room for.
 * @param {any} doc
 * @param {ReturnType<typeof fieldsOn>} fields
 * @param {string} title
 * @param {More[]} more
 */
function pageAfter(doc, fields, title, more) {
  const { width, height } = doc.getPage(0).getSize();
  let page = doc.addPage([width, height]);
  let y = height - MARGIN - HEAD;
  page.drawText(title, { x: MARGIN, y: height - MARGIN - TITLE, size: TITLE, color: INK });
  for (const { key, label, text } of more) {
    const high = Math.min(Math.max(2, text.split("\n").length + 1) * ROW + PAD, height - 2 * MARGIN - HEAD - OVER);
    if (y - high - OVER < MARGIN) {
      page = doc.addPage([width, height]);
      y = height - MARGIN;
    }
    page.drawText(label, { x: MARGIN, y: y - LABEL, size: LABEL, color: INK });
    const at = { x: MARGIN, y: y - OVER - high, width: width - 2 * MARGIN, height: high };
    page.drawRectangle({ ...at, borderColor: GREY, borderWidth: THIN });
    fields.text(page, `more.${key}`, at, { many: true, text });
    y -= OVER + high + AFTER;
  }
}

/**
 * One page of a PDF as a PDF of its own.
 * @param {ArrayBuffer} pdf
 * @param {number} n the page, counted from 1
 * @returns {Promise<Uint8Array<ArrayBuffer>>}
 */
export async function onePage(pdf, n) {
  const lib = await import("../../lib/pdf-lib.mjs");
  const doc = await lib.PDFDocument.create();
  const [page] = await doc.copyPages(await lib.PDFDocument.load(pdf, { ignoreEncryption: false, password: "", updateMetadata: false }), [n - 1]);
  doc.addPage(page);
  return new Uint8Array(await doc.save({ updateFieldAppearances: false }));
}

/**
 * One page of a blank with its form fields, still empty.
 * @param {ArrayBuffer|Uint8Array} blank the user's PDF
 * @param {number} n the blank sheet's page, counted from 1
 * @param {Layout} layout
 * @param {import("./sheet-places.mjs").Shift} shift
 * @param {{values: Record<string, import("./sheet-places.mjs").Value>, title: string, more?: More[], kept?: Record<string, string>, picture?: Uint8Array|null}} extra values: what will be typed, for the size of its letters; title: the second page's; kept: fields nobody sees; picture: the portrait, as a PNG
 * @returns {Promise<Uint8Array>}
 */
export async function withFields(blank, n, layout, shift, { values, title, more = [], kept = {}, picture = null }) {
  const lib = await import("../../lib/pdf-lib.mjs");
  const doc = await lib.PDFDocument.create();
  const [page] = await doc.copyPages(await lib.PDFDocument.load(blank, { ignoreEncryption: false, password: "", updateMetadata: false }), [n - 1]);
  doc.addPage(page);
  const fields = fieldsOn(lib, doc, await doc.embedFont(lib.StandardFonts.Helvetica));
  const marks = marksOf(lib);
  const paper = /** @type {At} */ (page.getMediaBox());
  /** @returns {At} */
  const rect = (/** @type {import("./sheet-places.mjs").Rect} */ [x0, y0, x1, y1]) => ({ x: paper.x + x0 + shift.x, y: paper.y + paper.height - y1 - shift.y, width: x1 - x0, height: y1 - y0 });
  const round = (/** @type {import("./sheet-places.mjs").Point} */ [x, y], /** @type {number} */ r) => rect([x - r, y - r, x + r, y + r]);

  for (const [key, { box, lines, tick, picture: portrait, dots, track, loop }] of Object.entries(layout.fields)) {
    if (dots) for (const [i, p] of dots.at.entries()) fields.tick(page, `${key}.${i + 1}`, round(p, dots.r), marks.disc);
    else if (track) fields.pick(page, key, track.at.map((p, i) => ({ value: String(track.from + i), at: round(p, track.r + 1) })), marks.ring);
    else if (loop) fields.tick(page, key, rect(loop), marks.round);
    else if (box && tick) fields.tick(page, key, rect(box), marks.cross);
    else if (box && !portrait) fields.text(page, key, rect(box), { many: Boolean(lines), text: String(values[key] ?? "") });
    else if (box && picture) {
      const at = rect(box);
      const image = await doc.embedPng(picture);
      const size = /** @type {{width: number, height: number}} */ (image.scaleToFit(at.width, at.height));
      page.drawImage(image, { x: at.x + (at.width - size.width) / 2, y: at.y + (at.height - size.height) / 2, ...size });
    }
  }
  for (const [key, value] of Object.entries(kept)) fields.keep(page, key, value);
  if (more.length) pageAfter(doc, fields, title, more);
  // the marks keep the shapes drawn above
  return doc.save({ updateFieldAppearances: false });
}

/**
 * Types a hero's values into the fields, with pdf.js.
 * @param {any} doc the PDF `withFields` made, opened
 * @param {Layout} layout
 * @param {Record<string, import("./sheet-places.mjs").Value>} values by place
 * @param {More[]} [more]
 * @returns {Promise<Uint8Array>}
 */
export async function fill(doc, layout, values, more = []) {
  const said = new Map(Object.entries(values));
  for (const { key, text } of more) said.set(`more.${key}`, text);
  for (const field of await widgets(doc)) {
    const key = field.name.slice(PREFIX.length);
    const at = key.lastIndexOf(".");
    const [row, n] = [key.slice(0, Math.max(0, at)), key.slice(at + 1)];
    const store = (/** @type {unknown} */ value) => doc.annotationStorage.setValue(field.id, { value });
    if (key.startsWith("kept.")) continue;
    if (Object.hasOwn(layout.fields, row) && layout.fields[row].dots) store(Number(n) <= Number(said.get(row) ?? 0));
    else if (field.option !== null) store(String(said.get(key) ?? "") === field.option);
    else if (field.box) store(Boolean(said.get(key)));
    else store(String(said.get(key) ?? ""));
  }
  return doc.saveDocument();
}

/**
 * The module's own form fields in a PDF, one for each widget.
 * @param {any} doc
 * @returns {Promise<{id: string, name: string, box: boolean, option: string|null, value: unknown}[]>} option: what a track's circle stands for
 */
export async function widgets(doc) {
  const out = [];
  for (let n = 1; n <= doc.numPages; n++) {
    for (const a of await (await doc.getPage(n)).getAnnotations({ intent: "any" })) {
      if (!a.fieldName?.startsWith(PREFIX)) continue;
      out.push({ id: a.id, name: a.fieldName, box: Boolean(a.checkBox), option: a.radioButton ? String(a.buttonValue) : null, value: a.checkBox ? a.fieldValue === a.exportValue : a.fieldValue });
    }
  }
  return out;
}

/**
 * What was typed over a sheet that has no form fields, in a program that lays
 * its words on the page as notes: as text runs, beside the page's own.
 * @param {any} doc
 * @param {number} n the page, counted from 1
 * @returns {Promise<import("./register.mjs").Run[]>}
 */
export async function typedOver(doc, n) {
  const page = await doc.getPage(n);
  const [x0, , , y1] = page.view;
  return (await page.getAnnotations()).filter((/** @type {any} */ a) => a.subtype === "FreeText").flatMap((/** @type {any} */ a) => {
    const lines = String(a.contentsObj?.str ?? "").split(/\r\n?|\n/u);
    const [left, bottom, right, top] = a.rect;
    const h = (top - bottom) / lines.length;
    return lines.map((str, i) => ({ x: left - x0, y: y1 - top + h * (i + BASE), w: right - left, h, str })).filter((r) => r.str.trim());
  });
}
