/**
 * The full strict lint rules, for every file. The files in LEFT leave out those in LATER until they
 * are brought up to them; then both go.
 */
import js from "@eslint/js";
import stylistic from "@stylistic/eslint-plugin";
import tseslint from "typescript-eslint";

/** The files still to be brought up to LATER. None is added: the list only shrinks, and goes with LATER when it is empty. */
export const LEFT = [
  "scripts/dashboard/clue-manager.mjs",
  "scripts/importer/importer.mjs",
  "scripts/rules/chase-app.mjs",
  "scripts/rules/healing.mjs",
  "scripts/rules/references.mjs",
  "scripts/rules/table-store.mjs",
  "scripts/sheet/build.mjs",
  "scripts/sheet/foe-sheet.mjs",
  "scripts/sheet/hero-build.mjs",
  "scripts/sheet/hero-sheet.mjs",
  "scripts/sheet/hero-walk.mjs",
  "scripts/sheet/lifestyle.mjs",
  "scripts/sheet/origin.mjs",
  "scripts/sheet/pack.mjs",
  "scripts/sheet/register.mjs",
  "tests/conventions/rules.test.mjs",
  "tools/lint-register.mjs",
];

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
 * What a file in LEFT still breaks: size and shape, and guards the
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
