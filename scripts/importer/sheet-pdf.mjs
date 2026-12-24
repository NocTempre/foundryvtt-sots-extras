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

/** The most a box is typed at, in points. */
const TYPE = 9;
const MARGIN = 46;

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
  const { PDFDocument, PDFName, rgb } = lib;
  const from = await PDFDocument.load(blank, { ignoreEncryption: false, password: "", updateMetadata: false });
  const doc = await PDFDocument.create();
  const [page] = await doc.copyPages(from, [n - 1]);
  doc.addPage(page);
  const form = doc.getForm();
  // the face the fields name, where a program that draws them again looks for it
  const face = await doc.embedFont(lib.StandardFonts.Helvetica);
  form.acroForm.dict.set(PDFName.of("DR"), doc.context.obj({ Font: { [face.name]: face.ref } }));
  const ink = rgb(0.13, 0.12, 0.12);
  const { x: left, y: bottom, height } = page.getMediaBox();
  /** @param {import("./sheet-places.mjs").Rect} r */
  const rect = ([x0, y0, x1, y1]) => ({ x: left + x0 + shift.x, y: bottom + height - y1 - shift.y, width: x1 - x0, height: y1 - y0 });
  // no frame and no ground: the sheet has its own
  const bare = (/** @type {any} */ field) => {
    for (const w of field.acroField.getWidgets()) for (const k of ["BG", "BC"]) w.getOrCreateAppearanceCharacteristics().dict.delete(PDFName.of(k));
    return field;
  };
  const textField = (/** @type {any} */ on, /** @type {string} */ key, /** @type {any} */ at, /** @type {boolean} */ many, /** @type {unknown} */ text) => {
    const field = form.createTextField(PREFIX + key);
    if (many) field.enableMultiline();
    field.addToPage(on, { ...at, borderWidth: 0, textColor: ink, font: face });
    field.setFontSize(typeSize(String(text ?? ""), at.width, at.height, many, TYPE));
    bare(field).updateAppearances(face);
  };
  /** A mark that is there or not, drawn by its own shape: `draw` gives the PDF operators for a box so wide and high; `like` is the nearest sign a program that draws its own has, by its letter in the PDF's sign font. */
  const marked = (/** @type {any} */ field, /** @type {(w: number, h: number) => any[]} */ draw, /** @type {string} */ like) => {
    for (const w of field.acroField.getWidgets()) w.getOrCreateAppearanceCharacteristics().dict.set(PDFName.of("CA"), lib.PDFString.of(like));
    bare(field).updateAppearances((/** @type {any} */ _field, /** @type {any} */ widget) => {
      const { width, height: high } = widget.getRectangle();
      return { normal: { on: draw(width, high), off: [] }, down: { on: draw(width, high), off: [] } };
    });
  };
  const oval = (/** @type {number} */ w, /** @type {number} */ h, /** @type {any} */ look) => lib.drawEllipse({ x: w / 2, y: h / 2, xScale: w / 2 - 0.9, yScale: h / 2 - 0.9, rotate: lib.degrees(0), borderWidth: 0, color: undefined, borderColor: undefined, ...look });
  const disc = (/** @type {number} */ w, /** @type {number} */ h) => oval(w, h, { color: ink });
  const ring = (/** @type {number} */ w, /** @type {number} */ h) => oval(w, h, { borderColor: ink, borderWidth: 1.6 });
  const cross = (/** @type {number} */ w, /** @type {number} */ h) => [[0, 0, w, h], [0, h, w, 0]].flatMap(([x0, y0, x1, y1]) => lib.drawLine({ start: { x: x0 + 2, y: y0 ? y0 - 2 : 2 }, end: { x: x1 - 2, y: y1 ? y1 - 2 : 2 }, thickness: 1.4, color: ink }));
  const round = (/** @type {import("./sheet-places.mjs").Point} */ [x, y], /** @type {number} */ r) => ({ ...rect([x - r, y - r, x + r, y + r]), borderWidth: 0 });

  for (const [key, place] of Object.entries(layout.fields)) {
    if (place.picture) {
      if (picture && place.box) {
        const at = rect(place.box);
        const img = await doc.embedPng(picture);
        const { width, height: high } = img.scaleToFit(at.width, at.height);
        page.drawImage(img, { x: at.x + (at.width - width) / 2, y: at.y + (at.height - high) / 2, width, height: high });
      }
    } else if (place.dots) {
      const { at, r } = place.dots;
      at.forEach((p, i) => {
        const dot = form.createCheckBox(`${PREFIX}${key}.${i + 1}`);
        dot.addToPage(page, round(p, r));
        marked(dot, disc, "l");
      });
    } else if (place.track) {
      const { from: first, at, r } = place.track;
      const track = form.createRadioGroup(PREFIX + key);
      at.forEach((p, i) => track.addOptionToPage(String(first + i), page, round(p, r + 1)));
      marked(track, ring, "8");
    } else if (place.loop || place.tick) {
      const box = form.createCheckBox(PREFIX + key);
      box.addToPage(page, { ...rect(/** @type {any} */ (place.loop ?? place.box)), borderWidth: 0 });
      marked(box, place.loop ? ring : cross, "8");
    } else if (place.box) textField(page, key, rect(place.box), Boolean(place.lines), values[key]);
  }

  for (const [key, value] of Object.entries(kept)) {
    const field = form.createTextField(`${PREFIX}kept.${key}`);
    field.setText(value);
    field.addToPage(page, { x: left, y: bottom, width: 1, height: 1, borderWidth: 0, font: face, hidden: true });
  }

  if (more.length) {
    const size = page.getSize();
    let on = doc.addPage([size.width, size.height]);
    let y = size.height - MARGIN;
    on.drawText(title, { x: MARGIN, y: y - 14, size: 16, color: ink });
    y -= 34;
    for (const { key, label, text } of more) {
      const high = Math.min(Math.max(2, text.split("\n").length + 1) * (TYPE + 3) + 6, size.height - 2 * MARGIN - 60);
      if (y - high - 22 < MARGIN) {
        on = doc.addPage([size.width, size.height]);
        y = size.height - MARGIN;
      }
      on.drawText(label, { x: MARGIN, y: y - 10, size: 11, color: ink });
      const at = { x: MARGIN, y: y - 16 - high, width: size.width - 2 * MARGIN, height: high };
      on.drawRectangle({ ...at, borderColor: rgb(0.7, 0.65, 0.6), borderWidth: 0.7 });
      textField(on, `more.${key}`, at, true, text);
      y -= high + 30;
    }
  }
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
    const [, row, n] = key.match(/^(.+)\.(\d+)$/) ?? [];
    const store = (/** @type {unknown} */ value) => doc.annotationStorage.setValue(field.id, { value });
    if (key.startsWith("kept.")) continue;
    if (row && layout.fields[row]?.dots) store(Number(n) <= Number(said.get(row) ?? 0));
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
    const lines = String(a.contentsObj?.str ?? "").split(/\r\n?|\n/);
    const [left, bottom, right, top] = a.rect;
    const h = (top - bottom) / lines.length;
    return lines.map((str, i) => ({ x: left - x0, y: y1 - top + h * (i + 0.8), w: right - left, h, str })).filter((r) => r.str.trim());
  });
}
