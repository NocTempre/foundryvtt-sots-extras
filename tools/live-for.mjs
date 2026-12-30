/**
 * Names the live tests that cover a change: `npm run live-for` for what is not
 * committed yet, `npm run live-for -- <commit>` for all that came after it, and
 * `--run` to run them. It names the windows of the smoke that change too, which
 * runs apart: it empties its world. A test covers code when it names it: its file, a
 * function it calls, a button or class of its own, or the book page of a rule
 * it is tagged with. Where that leads nowhere it goes on to the files that use
 * the changed one. What it can't place, it says; it never guesses.
 */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { OTHERS, WINDOWS } from "./e2e/windows.mjs";

/** The most files named one by one. */
const NAMED = 3;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/** A name in more files than this belongs to none of them. */
const SHARED = 3;
/** A name in more tests than this is how they get about, not what they check; so is a file found through that many. */
const WIDE = 8;

const git = (/** @type {string[]} */ ...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 1e9 });
const lines = (/** @type {string} */ s) => s.split("\n").filter(Boolean);
const args = process.argv.slice(2);
const since = args.find((a) => !a.startsWith("-")) ?? "HEAD";

const known = lines(git("ls-files", "--cached", "--others", "--exclude-standard", "scripts", "templates", "styles", "tools/e2e")).filter((f) => /\.(?:mjs|hbs|css)$/u.test(f) && !f.startsWith("tools/e2e/smoke/") && fs.existsSync(path.join(ROOT, f)));
const text = Object.fromEntries(known.map((f) => [f, fs.readFileSync(path.join(ROOT, f), "utf8")]));
const specs = known.filter((f) => f.endsWith(".spec.mjs"));
const code = known.filter((f) => /^(?:scripts|templates)\//u.test(f));

/** The buttons, classes and data attributes some text names. */
const marksIn = (/** @type {string} */ s) => new Set([...s.matchAll(/data-action=\\?["']?(?<action>[\w-]+)|\b(?<mark>sots-[a-z]+(?:-[a-z]+)+)/gu)].map((m) => m.groups?.action ?? m.groups?.mark ?? ""));
/** @type {Partial<Record<string, Set<string>>>} */
const marks = Object.fromEntries(known.map((f) => [f, marksIn(text[f] ?? "")]));
const tells = (/** @type {string} */ mark) => code.filter((f) => marks[f]?.has(mark)).length <= SHARED && specs.filter((s) => marks[s]?.has(mark)).length <= WIDE;

/** The files that use this one: by an import, or by a template's path. */
const usersOf = (/** @type {string} */ file) =>
  known.filter((f) => f !== file && (file.endsWith(".hbs") ? (text[f] ?? "").includes(file) : [...(text[f] ?? "").matchAll(/from "(?<file>\.[^"]+)"/gu)].some((m) => path.posix.join(path.posix.dirname(f), m[1]) === file)));

/**
 * The tests that name something of a file.
 * @param {string} file
 * @param {string} part the text that changed, or all of it
 */
function namedBy(file, part) {
  const own = [...marksIn(part)].filter(tells);
  const exported = [...part.matchAll(/^[ +]?export (?:async )?(?:function|const|class) (?<name>\w+)/gmu)].map((m) => new RegExp(`\\b${m[1]}\\b`, "u")).filter((name) => specs.filter((s) => name.test(text[s] ?? "")).length <= WIDE);
  return specs.filter((s) => own.some((m) => marks[s]?.has(m)) || ((text[s] ?? "").includes(file) && exported.some((name) => name.test(text[s] ?? ""))));
}

/**
 * The tests for one changed file, and how they were found.
 * @param {string} file
 * @returns {{tests: string[], how: string}}
 */
function testsFor(file) {
  if (file.endsWith(".spec.mjs")) return { tests: text[file] ? [file] : [], how: "a test itself" };
  if (!(file in text)) return { tests: [], how: fs.existsSync(path.join(ROOT, file)) ? "not code a test can name" : "deleted" };
  // whole functions, so that a change inside one is known by the function's names
  const diff = lines(git("diff", "-W", since, "--", file));
  const changed = diff.length ? diff.filter((l) => !l.startsWith("-")).join("\n") : (text[file] ?? "");
  const pages = [...diff.filter((l) => /^[+-]/u.test(l)).join("\n").matchAll(/\b(?<book>SotS|LF) pp?\. (?<page>\d+)/gu)].map((m) => `@${m[1] === "SotS" ? "core" : "lf"}.${m[2]}.`);
  const tagged = specs.filter((s) => pages.some((p) => (text[s] ?? "").includes(p)));
  const near = [...new Set([...namedBy(file, changed), ...tagged])];
  if (near.length) return { tests: near, how: "names what changed" };
  let level = [file];
  const seen = new Set(level);
  for (let far = 0; level.length; far++) {
    const found = [...new Set(level.flatMap((f) => (f.endsWith(".spec.mjs") ? [f] : namedBy(f, text[f] ?? ""))))];
    if (found.length) return { tests: found, how: far ? `through ${level.length > NAMED ? `${level.length} files that use it` : level.join(", ")}` : "names the file" };
    // every script is used by the module's entry in the end, which says nothing
    level = [...new Set(level.flatMap(usersOf))].filter((f) => f !== "scripts/module.mjs" && !seen.has(f));
    for (const f of level) seen.add(f);
  }
  return { tests: [], how: "no test names it" };
}

/** The windows of the smoke a file is part of: those whose class it has, or the nearest that use it. */
function smokeFor(/** @type {string} */ file) {
  const every = Object.entries({ ...WINDOWS, ...OTHERS });
  let level = [file];
  const seen = new Set(level);
  while (level.length) {
    const here = level.map((f) => text[f] ?? "").join("\n");
    const found = every.filter(([, w]) => [...(w.is ?? []), ...(w.through ?? [])].some((cls) => here.includes(`class ${cls} `))).map(([name]) => name);
    if (found.length) return found;
    level = [...new Set(level.flatMap(usersOf))].filter((f) => f !== "scripts/module.mjs" && !seen.has(f));
    for (const f of level) seen.add(f);
  }
  return [];
}

const changed = [...new Set([...lines(git("diff", "--name-only", since)), ...lines(git("ls-files", "--others", "--exclude-standard"))])].filter((f) => !/^(?:docs|changelog\.d|tests)\//u.test(f));
const answers = changed.map((file) => ({ file, ...testsFor(file) }));
const placed = answers.filter((a) => a.tests.length && a.tests.length <= WIDE);
const unplaced = answers.filter((a) => !placed.includes(a));
const run = [...new Set(placed.flatMap((a) => a.tests))].sort((x, y) => (x < y ? -1 : Number(x > y)));

for (const { file, tests, how } of placed) console.log(`${file}: ${tests.length} (${how})`);
if (unplaced.length) console.log(`\nCan't tell for these, so pick by hand:\n${unplaced.map((a) => `  ${a.file}: ${a.tests.length ? `${a.tests.length} tests use it` : a.how}`).join("\n")}`);
console.log(run.length ? `\n${run.length} live tests:\n  ${run.join("\n  ")}` : "\nNo live test named.");
const windows = [...new Set(changed.filter((f) => /^(?:scripts|templates)\//u.test(f)).flatMap(smokeFor))].sort((x, y) => (x < y ? -1 : Number(x > y)));
if (windows.length) console.log(`\nEvery button of what changed, in a throwaway world:\n  npm run smoke -- -g "every button: (${windows.join("|")}),"`);
if (args.includes("--run")) {
  // the guide's steps have a setup of their own
  const guides = run.filter((f) => f.includes("/guides/"));
  for (const [config, list] of /** @type {[string, string[]][]} */ ([["tools/e2e/playwright.config.mjs", run.filter((f) => !guides.includes(f))], ["tools/e2e/guides/playwright.config.mjs", guides]])) {
    // Playwright reads each as a pattern on the whole path, in the system's own slashes
    const only = list.map((f) => `${f.slice("tools/".length).replaceAll("/", "[\\\\/]").replaceAll(".", "[.]")}$`);
    if (only.length) process.exitCode = spawnSync(process.execPath, [path.join(ROOT, "node_modules/@playwright/test/cli.js"), "test", "-c", config, "--trace", "off", ...only], { cwd: ROOT, stdio: "inherit" }).status || process.exitCode;
  }
}
