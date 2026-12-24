/**
 * Static checks Foundry would only report at runtime, or never:
 * - every path module.json names exists, with the same case (Foundry's servers on Linux are case-sensitive);
 * - every JSON file in the runtime tree parses;
 * - every lang file is listed in module.json, names no key twice, and no lang key is both a leaf and a prefix (merged across files);
 * - every "SOTS-EXTRAS.*" key a script or template names exists;
 * - every CSS selector is scoped under .sots-extras, so nothing restyles the GUMSHOE sheets;
 *   styles/values.css alone stands on :root, and holds only the module's own properties.
 * Exits 1 with one line per finding.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The byte order mark. */
const MARK = 0xFE_FF;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RUNTIME = ["scripts", "styles", "templates", "lang", "register"];
const KEY_PREFIX = "SOTS-EXTRAS";
const SCOPE = ".sots-extras";
/** @type {string[]} */
const findings = [];
const rel = (/** @type {string} */ p) => path.relative(ROOT, p).split(path.sep).join("/");

/** @returns {string[]} every file under `dir`, absolute */
function walk(/** @type {string} */ dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

/** Whether `p` (forward-slashed, relative) exists with exactly this case. */
function existsExact(/** @type {string} */ p) {
  let at = ROOT;
  for (const part of p.split("/")) {
    if (!fs.existsSync(at) || !fs.readdirSync(at).includes(part)) return false;
    at = path.join(at, part);
  }
  return true;
}

const BOM = new RegExp(`^${String.fromCharCode(MARK)}`, "u");

function readJson(/** @type {string} */ file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8").replace(BOM, ""));
  } catch (error) {
    findings.push(`${rel(file)}: does not parse: ${/** @type {Error} */ (error).message}`);
    return null;
  }
}

// Manifest
const manifest = readJson(path.join(ROOT, "module.json")) ?? {};
const named = [...(manifest.esmodules ?? []), ...(manifest.styles ?? []), ...(manifest.languages ?? []).map((/** @type {{path: string}} */ l) => l.path), ...(manifest.packs ?? []).map((/** @type {{path: string}} */ p) => p.path).filter(Boolean)];
for (const p of named) if (!existsExact(p) && !p.startsWith("packs/")) findings.push(`module.json: names ${p}, which does not exist with that case`);
if (manifest.id !== "sots-extras") findings.push("module.json: id must be sots-extras");
// an update installs what this link names: the release of this very version
if (!String(manifest.download).endsWith(`/releases/download/v${manifest.version}/module.zip`)) findings.push(`module.json: download must name v${manifest.version}`);

// JSON
const runtimeFiles = RUNTIME.flatMap((d) => walk(path.join(ROOT, d)));
for (const f of runtimeFiles.filter((file) => file.endsWith(".json"))) readJson(f);

// Lang
const langFiles = walk(path.join(ROOT, "lang")).filter((f) => f.endsWith(".json"));
const listed = new Set((manifest.languages ?? []).map((/** @type {{path: string}} */ l) => l.path));
for (const f of langFiles) if (!listed.has(rel(f))) findings.push(`${rel(f)}: not listed in module.json languages`);
/** @type {Map<string, string>} key -> file */
const leaves = new Map();
const flatten = (/** @type {any} */ obj, /** @type {string} */ prefix, /** @type {string} */ file) => {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object") flatten(v, key, file);
    else {
      if (leaves.has(key)) findings.push(`${rel(file)}: ${key} is also defined in ${leaves.get(key)}`);
      leaves.set(key, rel(file));
    }
  }
};
/** Every key of an object, at any depth. */
const keysOf = (/** @type {any} */ o) => (o && typeof o === "object" ? Object.values(o).reduce((n, v) => n + 1 + keysOf(v), 0) : 0);
for (const f of langFiles) {
  // a key written twice in one object: the second silently replaces the first
  const written = [...fs.readFileSync(f, "utf8").matchAll(/"(?:[^"\\]|\\.)*"(?<colon>\s*:)?/gu)].filter((m) => m[1]).length;
  if (written !== keysOf(JSON.parse(fs.readFileSync(f, "utf8").replace(BOM, "")))) findings.push(`${rel(f)}: a key stands twice in one object`);
}
for (const f of langFiles) {
  const data = readJson(f);
  if (data) flatten(data, "", f);
}
for (const key of leaves.keys()) {
  if ([...leaves.keys()].some((k) => k.startsWith(`${key}.`))) findings.push(`lang: ${key} is both a leaf and a prefix`);
}
const keyPattern = new RegExp(`["'\`](${KEY_PREFIX}\\.[A-Za-z0-9_.-]+)["'\`]`, "gu");
for (const f of runtimeFiles.filter((file) => /\.(?:mjs|hbs|html)$/u.test(file))) {
  for (const m of fs.readFileSync(f, "utf8").matchAll(keyPattern)) {
    if (!leaves.has(m[1]) && !m[1].endsWith(".")) findings.push(`${rel(f)}: names lang key ${m[1]}, which no lang file defines`);
  }
}

// CSS scope
const VALUES = "styles/values.css";
/** A comma inside brackets parts no selectors, so what is in brackets is left out, the inmost first. */
const outside = (/** @type {string} */ selector) => {
  let outer = selector;
  while (/\([^()]*\)/u.test(outer)) outer = outer.replaceAll(/\([^()]*\)/gu, "");
  return outer;
};
const inScope = (/** @type {string} */ file, /** @type {string} */ selector) => selector.startsWith(SCOPE) || (file === VALUES && selector === ":root");
for (const f of runtimeFiles.filter((file) => file.endsWith(".css"))) {
  const css = fs.readFileSync(f, "utf8").replaceAll(/\/\*[\s\S]*?\*\//gu, "");
  let depth = 0;
  let buf = "";
  for (const ch of css) {
    if (ch === "{") {
      const selector = buf.trim();
      if (depth === 0 && !selector.startsWith("@")) {
        findings.push(...outside(selector).split(",").map((x) => x.trim()).filter((s) => !inScope(rel(f), s)).map((s) => `${rel(f)}: selector "${s}" is not scoped under ${SCOPE}`));
      }
      if (!selector.startsWith("@")) depth++;
      buf = "";
    } else if (ch === "}") {
      depth = Math.max(0, depth - 1);
      buf = "";
    } else buf += ch;
  }
}

for (const [, name] of fs.readFileSync(path.join(ROOT, VALUES), "utf8").matchAll(/^\s*(?<name>[\w-]+):/gmu)) if (!name.startsWith("--sots-extras-")) findings.push(`${VALUES}: ${name} is no value of the module's own`);

if (findings.length) {
  for (const line of findings) console.error(line);
  process.exit(1);
}
console.log(`validate: ok (${named.length} manifest paths, ${leaves.size} lang keys, ${runtimeFiles.length} runtime files)`);
