/**
 * The full strict lint rules, for every file. The files BASE was released with leave out those in LATER until they
 * are brought up to them; then BASE and LATER go.
 */
import { execFileSync } from "node:child_process";
import js from "@eslint/js";
import stylistic from "@stylistic/eslint-plugin";
import tseslint from "typescript-eslint";

const BASE = "v2026.12.23";
const ROOT = `${import.meta.dirname}/..`;

/**
 * Asks git, with paths as they are written and one to a field.
 * @param {string[]} args
 */
const git = (args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1e8 }).split("\0").filter(Boolean);

/** The scripts BASE has, and those only moved since: a rename is no new file. */
export function oldFiles() {
  try {
    const moved = git(["diff", "--cached", "--name-status", "-M", "-z", "--diff-filter=R", BASE, "--", ":(top,glob)**/*.mjs"]);
    // a state, the old path and the new one for each
    const now = moved.filter((_, i) => /^R\d+$/u.test(moved[i - 2] ?? ""));
    return [...git(["ls-tree", "-r", "-z", "--full-tree", "--name-only", BASE]), ...now].filter((file) => file.endsWith(".mjs"));
  } catch (error) {
    throw new Error(`The strict lint rules need the tag ${BASE} to tell new files from old: run "git fetch --tags".`, { cause: error });
  }
}

/**
 * The rules of a published set, its parts merged in order.
 * @param {readonly {rules?: object}[]} configs
 * @returns {import("eslint").Linter.RulesRecord}
 */
const rulesOf = (configs) => Object.assign({}, ...configs.map((config) => config.rules));

/** Off for one of three reasons, a line each. */
const OFF = [
  // another rule asks for the opposite, or the same
  "init-declarations", "no-inline-comments", "no-unused-vars",
  // Foundry makes a module write it: documents saved in order, handlers called with the window as `this`
  "no-await-in-loop", "no-invalid-this", "class-methods-use-this", "no-underscore-dangle", "@typescript-eslint/unbound-method",
  // the whole code is written the other way
  "arrow-body-style", "capitalized-comments", "id-length", "no-continue", "no-eq-null", "no-negated-condition", "no-plusplus", "no-ternary",
  "no-undefined", "prefer-destructuring", "sort-imports", "sort-keys", "sort-vars", "@stylistic/list-style", "@stylistic/multiline-ternary",
  // Foundry's documents are untyped here until they have types of their own
  "@typescript-eslint/no-unsafe-argument", "@typescript-eslint/no-unsafe-assignment", "@typescript-eslint/no-unsafe-call",
  "@typescript-eslint/no-unsafe-member-access", "@typescript-eslint/no-unsafe-return", "@typescript-eslint/no-unsafe-class-instance-assignment",
];

/** @type {import("eslint").Linter.RulesRecord} */
export const FULL = {
  ...js.configs.all.rules,
  ...rulesOf(tseslint.configs.strictTypeChecked),
  ...rulesOf(tseslint.configs.stylisticTypeChecked),
  ...stylistic.configs.customize({ semi: true, quotes: "double", indent: 2, arrowParens: true, braceStyle: "1tbs" }).rules,
  ...Object.fromEntries(OFF.map((rule) => [rule, "off"])),
  "complexity": ["error", 20],
  "curly": ["error", "multi-line"],
  "eqeqeq": ["error", "always", { null: "ignore" }],
  "max-lines": ["error", 1500],
  "max-lines-per-function": ["error", { max: 100, skipBlankLines: true, skipComments: true }],
  "max-params": ["error", 5],
  "max-statements": ["error", 40],
  "no-magic-numbers": ["error", { ignore: [-1, 0, 1, 2, 10, 100, 1000], ignoreArrayIndexes: true, ignoreDefaultValues: true, enforceConst: true }],
  // a hash mixes its bits; every other bit trick has a plain way to say it
  "no-bitwise": ["error", { allow: ["^"] }],
  // a name the canvas library reads
  "camelcase": ["error", { properties: "never" }],
  "no-shadow": ["error", { allow: ["event", "name", "status"] }],
  "no-void": ["error", { allowAsStatement: true }],
  "one-var": ["error", { initialized: "never" }],
  "@stylistic/quote-props": ["error", "consistent-as-needed"],
  "@stylistic/quotes": ["error", "double", { avoidEscape: true, allowTemplateLiterals: "always" }],
  // an empty text or a 0 gives way on purpose
  "@typescript-eslint/prefer-nullish-coalescing": ["error", { ignorePrimitives: true }],
  "@typescript-eslint/restrict-plus-operands": ["error", { allowAny: true }],
  // a subsystem's `register…` is all its file's first words describe
  "jsdoc/require-jsdoc": ["error", { publicOnly: true, require: { ClassDeclaration: true, FunctionDeclaration: false }, contexts: ["FunctionDeclaration[id.name!=/^register/]"] }],
};

/**
 * What a file of BASE still breaks: size and shape, and guards the
 * types call needless while Foundry's documents have no types to prove it. A rule leaves the list once every file keeps it.
 * @type {import("eslint").Linter.RulesRecord}
 */
export const LATER = Object.fromEntries([
  "@typescript-eslint/no-unnecessary-condition", "@typescript-eslint/no-unnecessary-type-conversion",
  "complexity", "max-classes-per-file", "max-depth", "max-lines", "max-lines-per-function", "max-params",
  "max-statements", "no-bitwise", "no-magic-numbers", "no-nested-ternary",
].map((rule) => [rule, "off"]));

/**
 * A test's own figures are its data, and it runs long. What it hands the page keeps its name there.
 * @type {import("eslint").Linter.RulesRecord}
 */
export const TESTS = Object.fromEntries(["no-magic-numbers", "max-lines-per-function", "max-statements", "max-lines", "complexity", "no-shadow"].map((rule) => [rule, "off"]));
