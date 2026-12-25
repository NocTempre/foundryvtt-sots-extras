import { test } from "node:test";
import assert from "node:assert/strict";
import { bulletsIn, countDots, isBook, linesIn, minutesIn, numberIn, runOp, stands, wordsIn } from "../scripts/importer/register.mjs";

const run = (x, y, str, w = str.length * 5) => ({ x, y, w, h: 10, str });
const BOX = { x0: 0, y0: 0, x1: 300, y1: 100 };
// made-up text in the shape a statblock takes: words split into runs, a faux-bold double
const RUNS = [
  run(10, 20, "Name"), run(10, 20, "Name"), run(40, 20, "Here"),
  run(10, 40, "Guard"), run(40, 40, "-"), run(50, 40, "Body"), run(70, 40, ":"), run(80, 40, "Mark 4, Pad 1"),
  run(10, 53, "(note), Body 7 each"),
  run(10, 140, "outside the box"),
];

void test("runs become lines: by baseline, a double printed once, no space before punctuation", () => {
  assert.deepEqual(linesIn(RUNS, BOX), ["Name Here", "Guard - Body: Mark 4, Pad 1", "(note), Body 7 each"]);
});

/** The words of one line, from 0: Guard-, Body:, Mark, 4,, Pad, 1 */
const LINE = { x0: 0, y0: 35, x1: 300, y1: 45 };
const at = (/** @type {any} */ op) => runOp({ box: LINE, ...op }, RUNS);

void test("a value is what stands at its place, and a miss is null, never a default", () => {
  assert.equal(at({ op: "text" }), "Guard - Body: Mark 4, Pad 1");
  assert.equal(at({ op: "text", word: [2, 4] }), "Body: Mark 4");
  assert.equal(at({ op: "text", word: [[0, 0], [3, 3]] }), "Guard Mark");
  assert.equal(at({ op: "name", word: 2 }), "Body");
  assert.deepEqual([at({ op: "number" }), at({ op: "number", word: [5, -1] }), at({ op: "number", word: 2 })], [4, 1, null]);
  assert.deepEqual([at({ op: "flag", word: 4 }), at({ op: "flag", word: 40 })], [true, false]);
  assert.deepEqual([at({ op: "pick", key: "four", word: 4 }), at({ op: "pick", key: "four", word: 40 })], ["four", null]);
  assert.equal(runOp({ op: "text", box: { x0: 0, y0: 200, x1: 1, y1: 201 } }, RUNS), null);
});

void test("a number keeps its sign only where that is asked, and may be a word", () => {
  assert.deepEqual([numberIn("takes \u20132 to hit"), numberIn("takes \u20132 to hit", true), numberIn("+3", true)], [2, -2, 3]);
  assert.deepEqual([numberIn("twice a day"), numberIn("two of 5"), numberIn("1,200 coins"), numberIn("many")], [2, 5, 1200, null]);
  assert.deepEqual([numberIn("two dozen guards"), numberIn("a dozen"), numberIn("dozen")], [24, 12, 12]);
  assert.deepEqual(wordsIn("lose 4-6 half-eaten pies"), ["lose", "4", "6", "half-eaten", "pies"]);
});

void test("a length of time comes in minutes, and anything else is a miss", () => {
  assert.deepEqual(["10 minutes", "two hours", "each hour", "half an hour,", "every half-hour", "a quarter of an hour", "two rounds"].map(minutesIn), [10, 120, 60, 30, 30, 15, null]);
  assert.equal(runOp({ op: "number", minutes: true, box: BOX, word: [1, 2] }, [run(0, 10, "lose 3"), run(0, 22, "minutes")]), 3);
});

void test("a text runs on from box to box and page to page, and a narrow column's hyphens can go", () => {
  const pages = { 1: [run(0, 10, "It runs"), run(0, 22, "well-")], 2: [run(0, 10, "known")] };
  const boxes = [{ x0: 0, y0: 0, x1: 99, y1: 99 }, { x0: 0, y0: 0, x1: 99, y1: 99, page: 2 }];
  assert.equal(runOp({ op: "text", boxes, word: [0, -1] }, pages[1], undefined, "", (n) => pages[n]), "It runs well-known");
  assert.equal(runOp({ op: "text", boxes: [boxes[0]], whole: true }, [run(0, 10, "imper-"), run(0, 22, "sonate")]), "impersonate");
  assert.equal(runOp({ op: "text", word: 1 }, [], undefined, "own words here"), "words");
});

void test("a thing stands at a spot within two points", () => {
  const spot = { page: 3, x: 50, y: 100 };
  assert.deepEqual([{ ...spot, x: 51.5 }, { ...spot, y: 97 }, { ...spot, page: 4 }, {}].map((b) => stands(b, spot)), [true, false, false, false]);
});

void test("a book is known by its page count and the title in its probe box", async () => {
  const book = { pages: 3, probe: { page: 1, box: { x0: 0, y0: 0, x1: 300, y1: 25 }, text: "Name Here" } };
  const read = () => Promise.resolve(RUNS);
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
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const d = Math.hypot(x - cx * scale, y - cy * scale);
        if (ring ? Math.abs(d - r * scale) < 1 : d <= r * scale) data.set([...rgb, 255], (y * width + x) * 4);
      }
    }
  };
  for (const cx of inked) paint(cx, 10, 4.5, [40, 40, 40], false);
  for (const cx of rings) paint(cx, 10, 4.5, [140, 40, 40], true);
  return { width, height, data, scale };
}

void test("filled dots are counted; red rings, paper and thin strokes are not", () => {
  const box = { x0: 0, y0: 6, x1: 99, y1: 13 };
  assert.equal(countDots(picture([10, 23, 36], [49, 62]), box), 3);
  assert.equal(countDots(picture([], [10, 23]), box), 0);
  assert.equal(runOp({ op: "dots", box }, [], picture([10], [])), 1);
  assert.equal(runOp({ op: "dots", box }, []), null);
});

void test("rings shaded by hand are counted, and a track's one is read from its lowest", () => {
  const box = { x0: 0, y0: 5, x1: 78, y1: 15 };
  const row = picture([6.5, 19.5, 32.5], [45.5, 58.5]);
  assert.equal(runOp({ op: "rings", of: 6, box }, [], row), 3);
  assert.equal(runOp({ op: "ring", of: 6, box }, [], picture([32.5], [6.5, 19.5])), -10);
  assert.equal(runOp({ op: "ring", of: 6, box }, [], picture([], [6.5])), null);
  assert.equal(runOp({ op: "rings", of: 6, box }, []), null);
});

void test("a mark reads the number printed nearest it on its line", () => {
  const runs = [run(100, 50, "9", 3), run(110, 50, "10", 6), run(124, 50, "11", 6), run(109, 52, "O", 11)];
  assert.equal(runOp({ op: "mark", box: { x0: 0, y0: 45, x1: 200, y1: 55 }, text: "O" }, runs), 10);
  assert.equal(runOp({ op: "mark", box: { x0: 0, y0: 45, x1: 200, y1: 55 }, text: "X" }, runs), null);
});

void test("a bulleted list runs on across its boxes, one item a bullet", () => {
  const runs = [run(10, 10, "\u{2022}", 4), run(20, 10, "First item runs", 60), run(20, 22, "on, well-", 40), run(20, 34, "known", 20), run(110, 10, "and on.", 30), run(100, 22, "\u{2022}", 4), run(110, 22, "Second", 30)];
  assert.deepEqual(bulletsIn(runs, [{ x0: 0, y0: 0, x1: 90, y1: 50 }, { x0: 95, y0: 0, x1: 200, y1: 50 }]), ["First item runs on, well-known and on.", "Second"]);
  assert.equal(runOp({ op: "bullets", boxes: [{ x0: 0, y0: 60, x1: 9, y1: 70 }] }, runs), null);
});

void test("a footnote's mark beside the text is left out, a small line of its own words is not", () => {
  const runs = [run(0, 10, "many"), { ...run(22, 7, "1"), h: 6 }, { ...run(0, 24, "small print"), h: 6 }];
  assert.equal(runOp({ op: "text", box: { x0: 0, y0: 0, x1: 99, y1: 99 } }, runs), "many\nsmall print");
});

void test("a list's number is a word of its own where the register parts it, and a drawn stop reads as one", () => {
  const runs = [run(0, 10, "12.Mill\ufffd", 40)];
  const box = { x0: 0, y0: 0, x1: 99, y1: 20 };
  assert.equal(runOp({ op: "text", box, word: [1, -1], split: true }, runs), "Mill.");
  assert.equal(runOp({ op: "text", box, word: 0 }, runs), "12.Mill.");
});
