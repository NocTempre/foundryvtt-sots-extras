/**
 * What the convention tests read the module by: its files as they stand on
 * disk, and each script as the TypeScript parser sees it.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export const read = (/** @type {string} */ file) => fs.readFileSync(path.join(ROOT, file), "utf8");

/**
 * Every file under a folder, forward-slashed and relative to the repo.
 * @param {string} dir
 * @param {string} [ending]
 * @returns {string[]}
 */
export const filesIn = (dir, ending = "") =>
  fs.readdirSync(path.join(ROOT, dir), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith(ending))
    .map((e) => path.relative(ROOT, path.join(e.parentPath, e.name)).split(path.sep).join("/"))
    .sort((x, y) => (x < y ? -1 : Number(x > y)));

/** @type {Map<string, ts.SourceFile>} */
const parsed = new Map();

/** A script as the parser sees it, read once a run. */
export function parse(/** @type {string} */ file) {
  const source = parsed.get(file) ?? ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  parsed.set(file, source);
  return source;
}

/**
 * Calls `visit` on every node of a file.
 * @param {ts.Node} node
 * @param {(node: ts.Node) => void} visit
 */
export function walk(node, visit) {
  visit(node);
  ts.forEachChild(node, (child) => {
    walk(child, visit);
  });
}

/** The scripts one imports as it loads, and those it asks for later. */
export function importsOf(/** @type {string} */ file) {
  const source = parse(file);
  const whole = (/** @type {string} */ said) => path.posix.join(path.posix.dirname(file), said);
  const loads = source.statements.flatMap((s) => ((ts.isImportDeclaration(s) || ts.isExportDeclaration(s)) && s.moduleSpecifier && ts.isStringLiteral(s.moduleSpecifier) ? [whole(s.moduleSpecifier.text)] : []));
  /** @type {string[]} */
  const later = [];
  walk(source, (node) => {
    const asked = ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword ? node.arguments.at(0) : undefined;
    if (asked && ts.isStringLiteral(asked)) later.push(whole(asked.text));
  });
  return { loads, later };
}

/** Where a node stands, as `file:line`. */
export const at = (/** @type {ts.SourceFile} */ source, /** @type {ts.Node} */ node) => `${source.fileName}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;

/**
 * The places in some files where `broken` says a node breaks the rule.
 * @param {string[]} files
 * @param {(node: ts.Node) => boolean} broken
 * @returns {string[]}
 */
export const breaches = (files, broken) =>
  files.flatMap((file) => {
    const source = parse(file);
    /** @type {string[]} */
    const found = [];
    walk(source, (node) => {
      if (broken(node)) found.push(at(source, node));
    });
    return found;
  });

/** An expression without the parentheses a type cast stands in. */
export function bare(/** @type {ts.Expression} */ node) {
  let on = node;
  while (ts.isParenthesizedExpression(on)) on = on.expression;
  return on;
}

/** The name a chain like `foundry.dice.Roll` starts from, or empty. */
export function rootOf(/** @type {ts.Expression} */ node) {
  let on = bare(node);
  while (ts.isPropertyAccessExpression(on) || ts.isElementAccessExpression(on) || ts.isCallExpression(on)) on = bare(on.expression);
  return ts.isIdentifier(on) ? on.text : "";
}

/** The lang files as one tree, as Foundry merges them. */
export const LANG = filesIn("lang/en", ".json").map((f) => JSON.parse(read(f))).reduce(merge, {});

/**
 * @param {any} into
 * @param {any} from
 * @returns {any}
 */
function merge(into, from) {
  for (const [k, v] of Object.entries(from)) into[k] = v && typeof v === "object" ? merge(into[k] ?? {}, v) : v;
  return into;
}
