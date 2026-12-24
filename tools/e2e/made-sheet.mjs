/**
 * A made-up blank sheet for the tests: labels, circles and words where an
 * official layout has them, and nothing of the official sheet itself. A test
 * run never needs the user's own PDF.
 */
import fs from "node:fs";
import path from "node:path";
import { PDFDocument, StandardFonts, degrees } from "../../lib/pdf-lib.mjs";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
const [WIDTH, HEIGHT] = [612, 792];
const LETTERS = 7;
const SMALL = 4;
const LINE = 0.7;
const INK = { type: "RGB", red: 0.42, green: 0.12, blue: 0.09 };

/**
 * Writes the sheet, after a page that is none, as in a book.
 * @param {string} file
 * @param {string} [id] the layout's
 */
export async function makeSheet(file, id = "classic") {
  /** @type {{layouts: import("../../scripts/importer/sheet-places.mjs").Layout[]}} */
  const { layouts } = JSON.parse(fs.readFileSync(path.join(ROOT, "sheets", "places.json"), "utf8"));
  const { marks, fields } = layouts.find((l) => l.id === id) ?? layouts[0];
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  doc.addPage([WIDTH, HEIGHT]).drawText("A page before the sheet", { x: 60, y: 700, size: 12, font });
  const page = doc.addPage([WIDTH, HEIGHT]);
  const text = (/** @type {string} */ s, /** @type {number} */ x, /** @type {number} */ y, size = LETTERS) => {
    page.drawText(s, { x, y: HEIGHT - y, size, font, color: INK });
  };
  const circle = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ r) => {
    page.drawEllipse({ x, y: HEIGHT - y, xScale: r, yScale: r, borderWidth: LINE, borderColor: INK, rotate: degrees(0) });
  };
  for (const [i, [x, y]] of marks.entries()) text(`Label ${i + 1}`, x, y);
  for (const { box, loop, dots, track } of Object.values(fields)) {
    if (dots) for (const [x, y] of dots.at) circle(x, y, dots.r);
    if (track) {
      for (const [i, [x, y]] of track.at.entries()) {
        circle(x, y, track.r - LINE);
        text(String(track.from + i), x - 2, y + 1, SMALL);
      }
    }
    if (loop) text("word", loop[0], loop[3] - 1, SMALL);
    if (box) page.drawRectangle({ x: box[0], y: HEIGHT - box[3], width: box[2] - box[0], height: box[3] - box[1], borderWidth: LINE, borderColor: INK });
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, await doc.save());
}
