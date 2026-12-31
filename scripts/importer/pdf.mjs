/**
 * Reads the user's own PDF with the pdf.js Foundry already serves (at
 * `scripts/pdfjs`), so the module ships none. Text comes out as runs in
 * points from the page's top left, baseline y, the shape register.mjs reads.
 */
import { blobOf } from "../picture.mjs";
import { inTurn } from "../sheet/writes.mjs";

/** The numbers a pixel has, with and without how solid it is, and what is wholly solid. */
const RGBA = 4;
const RGB = 3;
const SOLID = 255;
/** Drawn as for a printer: pdf.js draws for the screen only while the browser shows the page, and waits for as long as another tab is in front. */
const DRAWN = { intent: "print" };
/** How much of a picture of a page, or of two, is kept. */
const LARGE = 0.85;

/** @typedef {{runs: Map<number, import("./register.mjs").Run[]>, values: Map<string, {read: Record<string, any>, ops: Record<string, any>}|null>}} Found what has been read of a PDF while it is open, so the check before an import and the import itself read it once; runs: of each page; values: of each entry of fields, by its key */

/** @returns {Promise<any>} Foundry's pdf.js, its worker wired by absolute URL */
async function pdfjs() {
  const at = (/** @type {string} */ path) => new URL(foundry.utils.getRoute(path), location.href).href;
  const lib = await import(at("scripts/pdfjs/build/pdf.mjs"));
  lib.GlobalWorkerOptions.workerSrc = at("scripts/pdfjs/build/pdf.worker.mjs");
  return lib;
}

/**
 * @param {Blob|undefined|null} file the PDF the user picked
 * @returns {Promise<{doc: any, pages: number, version: string, found: Found, release: () => Promise<void>}>} found: what has been read of it
 */
export async function openPdf(file) {
  if (!file) throw new Error("no file");
  const lib = await pdfjs();
  const task = lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
  const doc = await task.promise;
  // released through its loading task: that frees the worker's copy too
  return { doc, pages: doc.numPages, version: String(lib.version), found: { runs: new Map(), values: new Map() }, release: () => task.destroy() };
}

/**
 * Has pdf.js unpack one page of a document after the other: it keeps the
 * pictures several pages share up to a limit, and warns when two pages reach
 * that together. What is done with a page's pictures needs no turn.
 * @template T
 * @param {any} doc
 * @param {() => Promise<T>} work
 */
const unpacked = (doc, work) => inTurn(doc, work);

/**
 * The pictures a page paints, as the book stored them (not a render of the
 * page), each with its stored size in pixels: what an `art` entry names.
 * @param {any} doc
 * @param {number} n the page, counted from 1
 * @returns {Promise<{name: string, width: number, height: number, blob: (crop?: {x0: number, y0: number, x1: number, y1: number}) => Promise<Blob|null>}[]>}
 */
export async function pageImages(doc, n) {
  const lib = await pdfjs();
  const page = await doc.getPage(n);
  const there = await unpacked(doc, async () => {
    const ops = await page.getOperatorList();
    /** @type {Set<string>} */
    const names = new Set();
    ops.fnArray.forEach((/** @type {number} */ fn, /** @type {number} */ i) => {
      if (fn === lib.OPS.paintImageXObject) names.add(String(ops.argsArray[i][0]));
    });
    return Promise.all([...names].map(async (name) => {
      const store = name.startsWith("g_") ? page.commonObjs : page.objs;
      /** @type {any} */
      const img = await new Promise((resolve) => {
        store.get(name, resolve);
      });
      return { name, img };
    }));
  });
  const out = [];
  for (const { name, img } of there) {
    if (!img?.width || !img?.height) continue;
    out.push({
      name,
      width: img.width,
      height: img.height,
      blob: (crop) => {
        const whole = document.createElement("canvas");
        whole.width = img.width;
        whole.height = img.height;
        const context = /** @type {CanvasRenderingContext2D} */ (whole.getContext("2d"));
        if (img.bitmap) context.drawImage(img.bitmap, 0, 0);
        else if (img.data) {
          // raw pixels: RGBA as they are, RGB widened to RGBA
          const rgba = img.data.length === img.width * img.height * RGBA ? img.data : widen(img.data, img.width * img.height);
          context.putImageData(new ImageData(new Uint8ClampedArray(rgba), img.width, img.height), 0, 0);
        }
        // a crop keeps part of the picture, in its own pixels (a texture without the page's frame)
        const canvas = crop ? document.createElement("canvas") : whole;
        if (crop) {
          canvas.width = crop.x1 - crop.x0;
          canvas.height = crop.y1 - crop.y0;
          /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d")).drawImage(whole, crop.x0, crop.y0, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
        }
        return blobOf(canvas);
      },
    });
  }
  return out;
}

/**
 * RGB pixels as RGBA.
 * @param {Uint8Array|Uint8ClampedArray} rgb
 * @param {number} count
 */
function widen(rgb, count) {
  const out = new Uint8ClampedArray(count * RGBA);
  for (let i = 0; i < count; i++) {
    const [to, from] = [i * RGBA, i * RGB];
    out[to] = rgb[from];
    out[to + 1] = rgb[from + 1];
    out[to + 2] = rgb[from + 2];
    out[to + RGB] = SOLID;
  }
  return out;
}

/** Pixels a point a page is drawn at, for the ops that read ink. */
const SCALE = 2;

/**
 * @param {any} doc
 * @param {number} n the page, counted from 1
 * @param {number} scale pixels a point
 */
async function drawn(doc, n, scale) {
  const page = await doc.getPage(n);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await unpacked(doc, () => page.render({ canvas, viewport, ...DRAWN }).promise);
  return { canvas, viewport };
}

/**
 * A page drawn at `SCALE` pixels a point, for the ops that read ink.
 * @param {any} doc
 * @param {number} n the page, counted from 1
 * @returns {Promise<import("./register.mjs").Picture>}
 */
export async function pagePicture(doc, n) {
  const { canvas } = await drawn(doc, n, SCALE);
  const context = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  return { width: canvas.width, height: canvas.height, data, scale: SCALE };
}

/**
 * A page as printed, for the GM to check a reading against.
 * @param {any} doc
 * @param {number} n the page, counted from 1
 * @param {number} [scale] pixels a point
 * @returns {Promise<{src: string, width: number, height: number}>} the page as an image's address, and its size in points
 */
export async function pagePreview(doc, n, scale = 1.5) {
  const { canvas, viewport } = await drawn(doc, n, scale);
  return { src: canvas.toDataURL("image/jpeg", LARGE), width: viewport.width / scale, height: viewport.height / scale };
}

/**
 * A part of a page as printed, drawn and cut out: art the book draws rather
 * than stores as a picture, such as a title ribbon over its ground.
 * @param {any} doc
 * @param {number} n the page, counted from 1
 * @param {import("./register.mjs").Box} box in points from the page's top left
 * @param {number} [scale] pixels a point
 * @param {boolean} [bare] only what is drawn in lines there, without the paper under it or the words over it
 * @returns {Promise<Blob|null>}
 */
export async function pageCut(doc, n, box, scale = 3, bare = false) {
  const page = await doc.getPage(n);
  const viewport = page.getViewport({ scale, offsetX: -box.x0 * scale, offsetY: -box.y0 * scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil((box.x1 - box.x0) * scale);
  canvas.height = Math.ceil((box.y1 - box.y0) * scale);
  // pdf.js would ask for a canvas that can't be seen through; the first asking counts
  if (bare) canvas.getContext("2d");
  const only = bare ? await linesAlone() : {};
  await unpacked(doc, () => page.render({ canvas, viewport, ...DRAWN, ...only }).promise);
  return blobOf(canvas);
}

/** What has pdf.js draw a page's lines and shapes, and none of its pictures or words. */
async function linesAlone() {
  const { OPS } = await pdfjs();
  const not = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageXObjectRepeat, OPS.paintInlineImageXObjectGroup, OPS.showText, OPS.showSpacedText, OPS.nextLineShowText, OPS.nextLineSetSpacingShowText]);
  return { background: "transparent", operationsFilter: (/** @type {number} */ i, /** @type {{fnArray: number[]}} */ list) => !not.has(list.fnArray[i]) };
}

/**
 * A picture printed over two facing pages, joined: the box is cut from both,
 * its left edge on the first and its right edge on the second.
 * @param {any} doc
 * @param {number} n the left page, counted from 1
 * @param {import("./register.mjs").Box} box
 * @returns {Promise<Blob|null>}
 */
export async function spreadCut(doc, n, box) {
  const [x0, , x1] = (await doc.getPage(n)).view;
  const halves = await Promise.all([pageCut(doc, n, { ...box, x1: x1 - x0 }, 2), pageCut(doc, n + 1, { ...box, x0: 0 }, 2)]);
  if (!halves[0] || !halves[1]) return null;
  const [left, right] = await Promise.all([createImageBitmap(halves[0]), createImageBitmap(halves[1])]);
  const canvas = document.createElement("canvas");
  canvas.width = left.width + right.width;
  canvas.height = left.height;
  const context = canvas.getContext("2d");
  context?.drawImage(left, 0, 0);
  context?.drawImage(right, left.width, 0);
  return blobOf(canvas, LARGE);
}

/**
 * @param {any} doc
 * @param {number} n the page, counted from 1
 * @returns {Promise<import("./register.mjs").Run[]>}
 */
export async function pageRuns(doc, n) {
  const page = await doc.getPage(n);
  const [x0, , , y1] = page.view;
  const text = await page.getTextContent();
  return text.items
    .filter((/** @type {any} */ t) => typeof t.str === "string" && t.str.trim())
    .map((/** @type {any} */ t) => ({ x: t.transform[4] - x0, y: y1 - t.transform[5], w: t.width, h: t.height, str: t.str }));
}
