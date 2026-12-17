/**
 * Holds tracked files free of the books' printed names (docs/IP.md). The list
 * itself is local only: SOTS_NAMES names it, else aia-tmp/book-names.txt; one
 * name per line, # for a comment, matched as a whole word. Without a list the
 * check says so and passes, since a fresh checkout has none. Run by
 * `npm run check`.
 */
import fs from "node:fs";
import { execFileSync } from "node:child_process";

const list = process.env.SOTS_NAMES ?? "aia-tmp/book-names.txt";
if (!fs.existsSync(list)) {
  console.log(`names: no local list at ${list}, skipped`);
  process.exit(0);
}
const names = fs.readFileSync(list, "utf8").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
const escape = (/** @type {string} */ s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pattern = new RegExp(`(?<![\\w-])(?:${names.map(escape).join("|")})(?![\\w-])`, "u");
const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" }).split("\0").filter((f) => f && !/(^|\/)package-lock\.json$|\.(webp|png|jpg|woff2?|ttf|otf)$/.test(f));
/** @type {string[]} */
const problems = [];
for (const file of files) {
  if (!fs.existsSync(file)) continue;
  fs.readFileSync(file, "utf8").split("\n").forEach((line, i) => {
    const m = line.match(pattern);
    if (m) problems.push(`${file}:${i + 1}: a printed name (${m[0].length} letters)`);
  });
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`names: ok (${names.length} checked)`);
