import js from "@eslint/js";
import stylistic from "@stylistic/eslint-plugin";
import jsdoc from "eslint-plugin-jsdoc";
import globals from "globals";
import tseslint from "typescript-eslint";
import { FULL, oldFiles, TESTS } from "./tools/strict-new.mjs";
import { STRICT } from "./tools/strict-rules.mjs";

const old = oldFiles();

export default tseslint.config(
  { ignores: ["node_modules/", "aia-tmp/", "lib/", "packs/", "test-results/", "site/.astro/", "site/dist/"] },
  js.configs.recommended,
  jsdoc.configs["flat/recommended"],
  {
    files: ["**/*.mjs"],
    plugins: { "@stylistic": stylistic, "@typescript-eslint": tseslint.plugin },
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      parser: tseslint.parser,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      ...STRICT,
      eqeqeq: ["error", "always", { null: "ignore" }],
      "no-unused-vars": ["error", { args: "after-used", argsIgnorePattern: "^_" }],
      "jsdoc/require-jsdoc": "off",
      "jsdoc/require-param-description": "off",
      "jsdoc/require-returns": "off",
      "jsdoc/require-returns-description": "off",
      // Inline casts (/** @type {T} */ (x)) type parameters here, not @param tags.
      "jsdoc/require-param": "off",
      "jsdoc/reject-any-type": "off",
      "@stylistic/semi": ["error", "always"],
      "@stylistic/quotes": ["error", "double", { avoidEscape: true }],
    },
  },
  {
    files: ["scripts/**/*.mjs"],
    languageOptions: { globals: { ...globals.browser, game: "readonly", Hooks: "readonly", foundry: "readonly", CONFIG: "readonly", CONST: "readonly", ui: "readonly" } },
    rules: {
      // what the module leaves in the browser console is a message with a level; the command line tools print
      "no-console": ["error", { allow: ["warn", "error", "info", "debug"] }],
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/await-thenable": "error",
    },
  },
  {
    files: ["tools/**/*.mjs", "tests/**/*.mjs", "*.mjs"],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    // Spec bodies passed to page.evaluate run in the browser.
    files: ["tools/e2e/**/*.mjs"],
    languageOptions: { globals: { ...globals.node, ...globals.browser, game: "readonly", CONST: "readonly", foundry: "readonly", canvas: "readonly" } },
  },
  // files written since the last release keep every strict rule; what this file and STRICT set above stays as they set it
  { files: ["**/*.mjs"], ignores: old, rules: { ...FULL, ...STRICT } },
  { files: ["scripts/**/*.mjs"], ignores: old, rules: { "no-console": ["error", { allow: ["warn", "error", "info", "debug"] }] } },
  { files: ["tools/**/*.mjs", "tests/**/*.mjs", "*.mjs"], ignores: old, rules: { "no-console": "off" } },
  // so are a rule's own limits
  { files: ["tests/**/*.mjs", "tools/e2e/**/*.mjs", "tools/strict-new.mjs"], ignores: old, rules: TESTS },
);
