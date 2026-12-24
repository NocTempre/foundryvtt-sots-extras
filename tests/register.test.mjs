import { test } from "node:test";
import assert from "node:assert/strict";
import { bulletsIn, countDots, isBook, linesIn, runOp } from "../scripts/importer/register.mjs";

const run = (x, y, str, w = str.length * 5) => ({ x, y, w, h: 10, str });
const BOX = { x0: 0, y0: 0, x1: 300, y1: 100 };
// made-up text in the shape a statblock takes: words split into runs, a faux-bold double
const RUNS = [
  run(10, 20, "Name"), run(10, 20, "Name"), run(40, 20, "Here"),
  run(10, 40, "Guard"), run(40, 40, "-"), run(50, 40, "Body"), run(70, 40, ":"), run(80, 40, "Mark 4, Pad 1"),
  run(10, 53, "(note), Body 7 each"),
  run(10, 140, "outside the box"),
];

test("runs become lines: by baseline, a double printed once, no space before punctuation", () => {
  assert.deepEqual(linesIn(RUNS, BOX), ["Name Here", "Guard - Body: Mark 4, Pad 1", "(note), Body 7 each"]);
});

test("a value is the pattern's first number, and a miss is null, never a default", () => {
  assert.equal(runOp({ op: "value", box: BOX, pattern: "Mark (\\d+)" }, RUNS), 4);
  assert.equal(runOp({ op: "value", box: BOX, pattern: "Body (\\d+)" }, RUNS), 7);
  assert.equal(runOp({ op: "value", box: BOX, pattern: "Absent (\\d+)" }, RUNS), null);
  assert.equal(runOp({ op: "flag", box: BOX, pattern: "\\d+ each" }, RUNS), true);
  assert.equal(runOp({ op: "text", box: { x0: 0, y0: 0, x1: 300, y1: 25 } }, RUNS), "Name Here");
  assert.equal(runOp({ op: "text", box: { x0: 0, y0: 200, x1: 1, y1: 201 } }, RUNS), null);
  // words: the first group as printed, such as a name inside a line
  assert.equal(runOp({ op: "words", box: { x0: 0, y0: 0, x1: 300, y1: 25 }, pattern: "Name (\\w+)" }, RUNS), "Here");
  assert.equal(runOp({ op: "words", box: BOX, pattern: "Absent (\\w+)" }, RUNS), null);
  // with keys: the module's own key for what is printed, and nothing for a word it has none for
  const keyed = (/** @type {Record<string, string>} */ keys) => runOp({ op: "words", box: BOX, pattern: "Mark (\\d+)", keys }, RUNS);
  assert.deepEqual([keyed({ 4: "four" }), keyed({ 5: "five" })], ["four", null]);
});

test("a book is known by its page count and the title in its probe box", async () => {
  const book = { pages: 3, probe: { page: 1, box: { x0: 0, y0: 0, x1: 300, y1: 25 }, text: "Name Here" } };
  const read = async () => RUNS;
  assert.equal(await isBook(book, 3, read), true);
  assert.equal(await isBook(book, 4, read), false);
  assert.equal(await isBook({ ...book, probe: { ...book.probe, text: "Other" } }, 3, read), false);
});

/** A made-up picture: paper, with ink discs at the given centres (points) and red rings elsewhere. */
function picture(inked, rings) {
  const scale = 2;
  const width = 200;
  const height = 40;
  const data = new Uint8ClampedArray(width * height * 4).fill(240);
  const paint = (cx, cy, r, rgb, ring) => {
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const d = Math.hypot(x - cx * scale, y - cy * scale);
      if (ring ? Math.abs(d - r * scale) < 1 : d <= r * scale) data.set([...rgb, 255], (y * width + x) * 4);
    }
  };
  for (const cx of inked) paint(cx, 10, 4.5, [40, 40, 40], false);
  for (const cx of rings) paint(cx, 10, 4.5, [140, 40, 40], true);
  return { width, height, data, scale };
}

test("filled dots are counted; red rings, paper and thin strokes are not", () => {
  const box = { x0: 0, y0: 6, x1: 99, y1: 13 };
  assert.equal(countDots(picture([10, 23, 36], [49, 62]), box), 3);
  assert.equal(countDots(picture([], [10, 23]), box), 0);
  assert.equal(runOp({ op: "dots", box }, [], picture([10], [])), 1);
  assert.equal(runOp({ op: "dots", box }, []), null);
});

test("a mark reads the number printed nearest it on its line", () => {
  const runs = [run(100, 50, "9", 3), run(110, 50, "10", 6), run(124, 50, "11", 6), run(109, 52, "O", 11)];
  assert.equal(runOp({ op: "mark", box: { x0: 0, y0: 45, x1: 200, y1: 55 }, text: "O" }, runs), 10);
  assert.equal(runOp({ op: "mark", box: { x0: 0, y0: 45, x1: 200, y1: 55 }, text: "X" }, runs), null);
});

test("a bulleted list runs on across its boxes, one item a bullet", () => {
  const runs = [run(10, 10, "\u2022", 4), run(20, 10, "First item runs", 60), run(20, 22, "on, well-", 40), run(20, 34, "known", 20), run(110, 10, "and on.", 30), run(100, 22, "\u2022", 4), run(110, 22, "Second", 30)];
  assert.deepEqual(bulletsIn(runs, [{ x0: 0, y0: 0, x1: 90, y1: 50 }, { x0: 95, y0: 0, x1: 200, y1: 50 }]), ["First item runs on, well-known and on.", "Second"]);
  assert.equal(runOp({ op: "bullets", boxes: [{ x0: 0, y0: 60, x1: 9, y1: 70 }] }, runs), null);
});

test("a footnote's mark beside the text is left out, a small line of its own words is not", () => {
  const runs = [run(0, 10, "many"), { ...run(22, 7, "1"), h: 6 }, { ...run(0, 24, "small print"), h: 6 }];
  assert.equal(runOp({ op: "text", box: { x0: 0, y0: 0, x1: 99, y1: 99 } }, runs), "many\nsmall print");
});
