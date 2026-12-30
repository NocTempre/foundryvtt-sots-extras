/**
 * The type check and ESLint in one run. Both read every script and all of
 * Foundry's types, which is most of the time either takes: here the program is
 * built once, checked, and handed to ESLint for the rules that ask about
 * types. The same files, options and rules as `npm run types` and
 * `npm run lint`, and like them it exits 1 on an error or a warning. It also
 * checks what the live tests ask of the module's scripts (asked-scripts.mjs), and that
 * the module carries no code or words nothing uses (unused.mjs).
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import ts from "typescript";
import { askedWrong } from "./asked-scripts.mjs";
import { unusedCode, unusedWords } from "./unused.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG = path.join(ROOT, "tsconfig.json");
const host = { getCanonicalFileName: (/** @type {string} */ f) => f, getCurrentDirectory: () => ROOT, getNewLine: () => "\n" };

const config = ts.getParsedCommandLineOfConfigFile(CONFIG, {}, {
  ...ts.sys,
  getCurrentDirectory: () => ROOT,
  onUnRecoverableConfigFileDiagnostic: (d) => {
    console.error(ts.formatDiagnostic(d, host));
    process.exit(1);
  },
});
if (!config) throw new Error(`${CONFIG} did not load`);

const program = ts.createProgram({ rootNames: config.fileNames, options: config.options, projectReferences: config.projectReferences, configFileParsingDiagnostics: config.errors });
const wrong = ts.getPreEmitDiagnostics(program);
if (wrong.length) console.error(ts.formatDiagnostics(wrong, host));
const root = ROOT.split(path.sep).join("/");
const lacks = askedWrong(program, root);
if (lacks.length) console.error(`Live tests ask the module's scripts for what they lack:\n${lacks.join("\n")}\n`);
const unused = [...unusedCode(program, root), ...unusedWords(program, root)];
if (unused.length) console.error(`Nothing in the module uses these, so take them out:\n${unused.join("\n")}\n`);

const eslint = new ESLint({
  cwd: ROOT,
  overrideConfig: [{ files: ["**/*.mjs"], languageOptions: { parserOptions: { projectService: false, programs: [program] } } }],
});
const results = await eslint.lintFiles(["."]);
const report = await (await eslint.loadFormatter("stylish")).format(results);
if (report) console.error(report);
const poor = results.some((r) => r.errorCount || r.warningCount);

if (wrong.length || lacks.length || unused.length || poor) process.exit(1);
console.log(`static: ok (${config.fileNames.length} files type checked, ${results.length} linted)`);
