/**
 * Holds tracked files free of the books' printed names (docs/IP.md). The names
 * are never in the repo: tools/book-names.json keeps a short salted hash of
 * each, so the check runs everywhere and a hit says only where it is and how
 * long. The readable list is local (SOTS_NAMES, else aia-tmp/book-names.txt):
 * one name per line, matched as whole words in the case it is written; # for a
 * comment; ~ before a single word that is also refused in any case and inside a
 * longer name (`gearWord`). `--write` makes the hashes from it, and where the
 * list is there the check says when it has a name they lack. Run by `npm run check`.
 */
import fs from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/** How much of a hash is kept. */
const KEPT = 8;

const HASHES = "tools/book-names.json";
const LIST = process.env.SOTS_NAMES ?? "aia-tmp/book-names.txt";
/** @typedef {{ salt: string, longest: number, hashes: string[] }} Hashed */

const words = (/** @type {string} */ text) => text.match(/[\p{L}\p{N}]+/gu) ?? [];
const parts = (/** @type {string} */ word) => word.match(/\p{Lu}?\p{Ll}+|\p{Lu}+(?!\p{Ll})/gu) ?? [];
const hash = (/** @type {string} */ salt, /** @type {string} */ name) => createHash("sha256").update(`${salt}:${name}`).digest("hex").slice(0, KEPT);

/**
 * @param {string} list the readable one
 * @param {string} salt
 * @returns {Hashed}
 */
export function hashed(list, salt) {
  const names = list.split(/\r?\n/u).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  const said = names.map((n) => (n.startsWith("~") ? `~${n.slice(1).toLowerCase()}` : words(n).join(" ")));
  return { salt, longest: Math.max(1, ...said.map((n) => n.split(" ").length)), hashes: [...new Set(said.map((n) => hash(salt, n)))].sort() };
}

/**
 * How long each name on a line is.
 * @param {string} line
 * @param {Hashed} known
 * @param {Map<string, boolean>} [seen] what was hashed before
 */
export function namesIn(line, { salt, longest, hashes }, seen = new Map()) {
  const is = (/** @type {string} */ name) => {
    if (!seen.has(name)) seen.set(name, hashes.includes(hash(salt, name)));
    return seen.get(name);
  };
  const all = words(line);
  const runs = all.flatMap((_, i) => Array.from({ length: Math.min(longest, all.length - i) }, (__, n) => all.slice(i, i + n + 1).join(" ")));
  const inside = all.flatMap(parts).map((p) => `~${p.toLowerCase()}`);
  return [...runs.filter(is).map((n) => n.length), ...inside.filter(is).map((n) => n.length - 1)];
}

/** Every file of the repo that holds words. */
export const tracked = () => execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" }).split("\0").filter((f) => f && !/(?:^|\/)package-lock\.json$|^lib\/|\.(?:webp|png|jpg|woff2?|ttf|otf|bin)$/u.test(f) && fs.existsSync(f));

function main() {
  /** @type {Hashed} */
  const known = JSON.parse(fs.readFileSync(HASHES, "utf8"));
  if (fs.existsSync(LIST)) {
    const now = hashed(fs.readFileSync(LIST, "utf8"), known.salt);
    if (process.argv.includes("--write")) {
      fs.writeFileSync(HASHES, `${JSON.stringify(now, null, 2)}\n`);
      console.log(`names: ${now.hashes.length} hashed`);
      return;
    }
    if (now.hashes.some((h) => !known.hashes.includes(h))) throw new Error(`${HASHES} is behind the local list: node tools/lint-names.mjs --write`);
  }
  const seen = new Map();
  const problems = tracked().filter((f) => f !== HASHES).flatMap((file) =>
    fs.readFileSync(file, "utf8").split("\n").flatMap((line, i) => namesIn(line, known, seen).map((n) => `${file}:${i + 1}: a printed name (${n} letters)`)));
  if (problems.length) throw new Error(problems.join("\n"));
  console.log(`names: ok (${known.hashes.length} checked)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  }
}
