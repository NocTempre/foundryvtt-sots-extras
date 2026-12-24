/**
 * The rules of the books against the tests: `tests/coverage/rules.json` has a
 * row for each rule by its page and paragraph (core.24.10 is page 24,
 * paragraph 10), with no word of the book, and a live test carries the ids of
 * the rules it shows as Playwright tags ("@core.24.10"). A commit is held to
 * the list being whole (tests/conventions/coverage.test.mjs). Before a release,
 * `npm run coverage:rules -- <report.json>...` reads what Playwright's json
 * reporter wrote of the whole run, and also fails while a rule is missing, has
 * no test, or has none that ran and passed. That a test ran is never written
 * in the list, where it would go stale.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

/** @typedef {{id: string, book: string, pages: number[], at?: string, state: string, tests?: string[], broad?: boolean, reason?: string, piece?: string|number}} Rule */
/** @typedef {Map<string, Set<string>>} Tags the ids a spec's tests carry, by file */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const LIST = "tests/coverage/rules.json";
const ID = /^(?<book>btl|core|lf|pbos)\.\d+\.\d+(?<part>\.\d+)?$/u;
const STATES = new Set(["named", "built", "missing", "table", "advice", "phase4", "phase5"]);
/** Why a rule has nothing built, by state. */
export const REASONS = /** @type {Record<string, string[]>} */ ({
  // the GM or the players decide; it is narrated and nothing is counted; a field takes it when typed
  table: ["judgment", "told", "typed"],
  // how to run or design; an example; a repeat of another row's rule; the world
  advice: ["guidance", "example", "repeat", "setting"],
});

/**
 * The ids each test of a spec carries. A test that is skipped in the source shows nothing, so its tags are not read.
 * @param {string} name
 * @param {string} text
 * @returns {Set<string>}
 */
export function tagsOf(name, text) {
  const found = /** @type {Set<string>} */ (new Set());
  const visit = (/** @type {ts.Node} */ node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "test") {
      const details = node.arguments.at(1);
      const tag = details && ts.isObjectLiteralExpression(details) ? details.properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText() === "tag") : undefined;
      const value = tag && ts.isPropertyAssignment(tag) ? tag.initializer : undefined;
      const tagNodes = () => {
        if (value && ts.isArrayLiteralExpression(value)) return value.elements;
        return value ? [value] : [];
      };
      for (const e of tagNodes()) {
        if (!ts.isStringLiteralLike(e)) throw new Error(`${name}: a test's tags are written out, since nothing runs it to read them`);
        if (/^@(?:btl|core|lf|pbos)\./u.test(e.text)) found.add(e.text.slice(1));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS));
  return found;
}

/**
 * What is wrong with the list, whatever is still to be built.
 * @param {Rule[]} rows
 * @param {Tags} tags
 * @returns {string[]}
 */
export function faults(rows, tags) {
  const out = [];
  const ids = new Set(rows.map((r) => r.id));
  const seen = new Set();
  for (const r of /** @type {(Omit<Rule, "id"|"pages"> & Partial<Pick<Rule, "id"|"pages">>)[]} */ (rows)) {
    const say = (/** @type {string} */ what) => out.push(`${r.id || JSON.stringify(r)}: ${what}`);
    if (!ID.test(r.id ?? "")) say("no id of a book, a page and a paragraph");
    if (seen.has(r.id)) say("two rows have this id");
    seen.add(r.id);
    if (!r.pages?.length || r.pages.some((p) => !(Number.isInteger(p) && p >= 0))) say("no page");
    if (!STATES.has(r.state)) say(`no known state (${r.state})`);
    const reasons = r.state in REASONS ? REASONS[r.state] : null;
    if (reasons && !reasons.includes(r.reason ?? "")) say(`no reason it is left ${r.state === "table" ? "to the table" : "as advice"} (${reasons.join(", ")})`);
    if (r.state === "named" && !r.tests?.length) say("no test");
    for (const file of r.tests ?? []) {
      const has = tags.get(file);
      if (!has) say(`${file} does not exist`);
      else if (!has.has(String(r.id))) say(`no test in ${file} is tagged @${r.id}`);
    }
  }
  for (const [file, has] of tags) {
    for (const id of has) {
      if (!ids.has(id)) out.push(`${file}: @${id} is no rule on the list`);
      else if (!rows.find((r) => r.id === id)?.tests?.includes(file)) out.push(`${file}: @${id} is tagged here, and its row does not say so`);
    }
  }
  return out;
}

/**
 * The ids of the rules whose every test in a run passed; a skipped one shows nothing.
 * @param {any[]} reports what Playwright's json reporter wrote
 * @returns {Set<string>}
 */
export function passedIn(reports) {
  const good = /** @type {Set<string>} */ (new Set());
  const bad = /** @type {Set<string>} */ (new Set());
  const visit = (/** @type {any} */ suite) => {
    for (const spec of suite.specs ?? []) {
      // skipped here (a book this world has not), it may have run on another server
      if (spec.tests.every((/** @type {any} */ x) => x.status === "skipped")) continue;
      const passed = spec.tests.length > 0 && spec.tests.every((/** @type {any} */ x) => x.status === "expected");
      for (const tag of spec.tags ?? []) (passed ? good : bad).add(tag.replace(/^@/u, ""));
    }
    for (const s of suite.suites ?? []) visit(s);
  };
  for (const report of reports) visit(report);
  return new Set([...good].filter((id) => !bad.has(id)));
}

const WAITS = /** @type {Record<string, string>} */ ({ missing: "not built", built: "built, with no test" });

/**
 * What a release waits for: rules not built, rules built that no test shows, and rules whose test has not passed.
 * @param {Rule[]} rows
 * @param {Set<string>} passed
 * @returns {string[]}
 */
export const unfinished = (rows, passed) =>
  rows.flatMap((r) => {
    const why = WAITS[r.state] ?? (r.state === "named" && !passed.has(r.id) ? "its test did not run and pass" : "");
    return why ? [`${r.id}: ${why}${r.piece ? ` (piece ${r.piece})` : ""}`] : [];
  });

/** @returns {{rows: Rule[], tags: Tags}} the list, and the tags of every live test */
export function load() {
  const dir = "tools/e2e";
  const specs = fs.readdirSync(path.join(ROOT, dir), { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".spec.mjs")).map((f) => `${dir}/${f.split(path.sep).join("/")}`);
  return {
    rows: JSON.parse(fs.readFileSync(path.join(ROOT, LIST), "utf8")).rows,
    tags: new Map(specs.map((f) => [f, tagsOf(f, fs.readFileSync(path.join(ROOT, f), "utf8"))])),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { rows, tags } = load();
  const wrong = [...faults(rows, tags), ...unfinished(rows, passedIn(process.argv.slice(2).map((f) => JSON.parse(fs.readFileSync(f, "utf8")))))];
  const states = [...STATES].map((state) => `${rows.filter((r) => r.state === state).length} ${state}`).join(", ");
  if (wrong.length) console.error(wrong.join("\n"));
  console.log(`rules: ${rows.length} (${states}); ${wrong.length ? `${wrong.length} to settle` : "ok"}`);
  process.exitCode = wrong.length ? 1 : 0;
}
