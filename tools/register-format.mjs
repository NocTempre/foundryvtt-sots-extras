/**
 * Writes every register with one row or op a line, so two people's changes
 * merge: `npm run register:format`, with `--check` only saying which are not.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** What fits on one line. */
const WIDE = 200;

/**
 * JSON with a part on a line of its own as soon as the whole is too wide for one.
 * @param {unknown} value
 * @param {string} [indent]
 * @returns {string}
 */
export function formatted(value, indent = "") {
  const flat = JSON.stringify(value);
  if (flat.length + indent.length <= WIDE || !value || typeof value !== "object") return flat;
  const [open, close] = Array.isArray(value) ? ["[", "]"] : ["{", "}"];
  const inner = `${indent} `;
  const parts = Object.entries(value).map(([k, v]) => `${inner}${open === "{" ? `${JSON.stringify(k)}:` : ""}${formatted(v, inner)}`);
  return `${open}\n${parts.join(",\n")}\n${indent}${close}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const check = process.argv.includes("--check");
  for (const file of fs.readdirSync("register", { encoding: "utf8", recursive: true }).filter((f) => f.endsWith(".json"))) {
    const at = path.join("register", file);
    const now = fs.readFileSync(at, "utf8");
    const want = `${formatted(JSON.parse(now))}\n`;
    if (now === want) continue;
    if (check) process.exitCode = 1;
    else fs.writeFileSync(at, want);
    console.log(`${at}: ${check ? "run npm run register:format" : "formatted"}`);
  }
}
