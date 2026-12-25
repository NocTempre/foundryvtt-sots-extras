/**
 * Holds tracked files free of the books' and articles' own sentences
 * (docs/IP.md). Their text is never in the repo: tools/book-prose.bin keeps a
 * short salted hash of some runs of words, so the check runs everywhere and
 * a hit says only where it is. Chosen as they are, no stretch of text as long
 * as SURE words gets by where it reads as a sentence; a list of names or a stat
 * line does not. `--write <folder>` makes the hashes from the texts there, one
 * .txt each: `pdftotext` of every book, and the articles without their markup.
 * Run by `npm run check`.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { tracked } from "./lint-names.mjs";

const HASHES = "tools/book-prose.bin";
const SALT = "sots-prose";
/** How many bytes of a hash are kept. */
const KEPT = 5;
/** How many words a run has. */
const RUN = 8;
/** Of so many runs in a row, the one with the lowest hash is kept. */
const NEAR = 4;
/** A shared stretch this long always holds a run that is kept. */
export const SURE = RUN + NEAR - 1;
/** The small words a sentence cannot do without, and how many of them make a run one. */
const SMALL = new Set("a an and are as at be but by can for from has have if in is it its not of on or so that the their them then they this to was when who will with you your".split(" "));
const PLENTY = 2;

/**
 * A text's words, each with where it stands; an address is none.
 * @param {string} text
 * @returns {{word: string, at: number}[]}
 */
const wordsOf = (text) => [...text.toLowerCase().replaceAll(/https?:\S+/gu, (url) => " ".repeat(url.length)).replaceAll("’", "'").matchAll(/[\p{L}\p{N}]+(?:'\p{L}+)?/gu)].map((m) => ({ word: m[0], at: m.index }));

/**
 * The hashes of a text that are kept, each with where its run starts.
 * @param {string} text
 * @returns {{hash: string, at: number}[]}
 */
export function printsOf(text) {
  const words = wordsOf(text);
  const runs = Array.from({ length: Math.max(0, words.length - RUN + 1) }, (_, i) => {
    const run = words.slice(i, i + RUN);
    const says = run.filter(({ word }) => SMALL.has(word)).length >= PLENTY;
    return says ? { hash: createHash("sha256").update(`${SALT}:${run.map(({ word }) => word).join(" ")}`).digest("hex").slice(0, KEPT * 2), at: run[0].at } : null;
  });
  /** @type {Map<number, {hash: string, at: number}>} */
  const kept = new Map();
  for (let i = 0; i + NEAR <= runs.length; i++) {
    const lowest = runs.slice(i, i + NEAR).filter((run) => run !== null).reduce((/** @type {{hash: string, at: number}|null} */ least, run) => (least && least.hash <= run.hash ? least : run), null);
    if (lowest) kept.set(lowest.at, lowest);
  }
  return [...kept.values()];
}

/** The lines of a text that hold a book's sentence. */
export const proseIn = (/** @type {string} */ text, /** @type {Set<string>} */ known) => [...new Set(printsOf(text).filter(({ hash }) => known.has(hash)).map(({ at }) => text.slice(0, at).split("\n").length))];

/** Every hash in the file. */
function read() {
  const all = fs.readFileSync(HASHES);
  return new Set(Array.from({ length: all.length / KEPT }, (_, i) => all.toString("hex", i * KEPT, (i + 1) * KEPT)));
}

function write(/** @type {string} */ folder) {
  const texts = fs.readdirSync(folder).filter((f) => f.endsWith(".txt"));
  // a word broken at the end of a line is one word
  const hashes = new Set(texts.flatMap((f) => printsOf(fs.readFileSync(path.join(folder, f), "utf8").replaceAll(/\u{AD}|(?<=\p{Ll})-\n(?=\p{Ll})/gu, "")).map(({ hash }) => hash)));
  fs.writeFileSync(HASHES, Buffer.from([...hashes].sort().join(""), "hex"));
  console.log(`prose: ${hashes.size} hashed from ${texts.length} texts`);
}

function main() {
  const [, , flag, folder] = process.argv;
  if (flag === "--write" && folder) {
    write(folder);
    return;
  }
  const known = read();
  const problems = tracked().filter((f) => f !== HASHES).flatMap((file) => proseIn(fs.readFileSync(file, "utf8"), known).map((line) => `${file}:${line}: a sentence of a book or an article`));
  if (problems.length) throw new Error(problems.join("\n"));
  console.log(`prose: ok (${known.size} checked)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  }
}
