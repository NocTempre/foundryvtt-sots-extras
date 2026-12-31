/** What the smoke leaves: a file for each window, by seat, and one report made of them all. */
import fs from "node:fs";
import path from "node:path";
import { unnamed } from "../seat.mjs";
import { OTHERS, WINDOWS } from "../windows.mjs";
import { OUT } from "./start.mjs";

/** @typedef {{fight?: boolean, pursuit?: "chase"|"contest", option?: string, bare?: boolean, blank?: boolean, at?: string}} Staged what goes on when a window opens: a fight, or a chase or contest, or an optional rule that is on, or an adventure without a scene, or a blank official sheet the GM lets everyone use; at: the moment it opens at; none where the adventure's first scene is up */
/** @typedef {import("./press.mjs").Record_ & {window: string, seat: string, from?: string, fonts?: string[]}} Kept from: which run of the smoke it was pressed in; fonts: what Foundry said of its own fonts as a window was detached */

const staging = (/** @type {[string, import("../windows.mjs").Opens & Staged]} */ [, { fight, pursuit, option, bare, blank }]) => JSON.stringify([fight, pursuit, option, bare, blank]);
const all = Object.entries(/** @type {Record<string, import("../windows.mjs").Opens & Staged>} */ ({ ...WINDOWS, ...OTHERS }));
const kinds = [...new Set(all.map(staging))];
/** The windows, those of a like world one after the other. */
export const EVERY = Object.fromEntries(all.toSorted((a, b) => kinds.indexOf(staging(a)) - kinds.indexOf(staging(b))));

/** The module's templates and scripts, as text. */
const SOURCE = ["scripts", "templates"].flatMap((dir) => fs.readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => /\.(?:mjs|hbs)$/u.test(f)).map((f) => fs.readFileSync(path.join(dir, f), "utf8"))).join("\n");
/** What the module's own files write out whole, as `name=value`. */
export const LITERAL = [...new Set([...SOURCE.matchAll(/\b(?:data-)?(?<name>[a-z-]+)="(?<value>[^"{}$<>]+)"/gu)].map((m) => `${m[1]}=${m[2]}`))];
/** What marks a button that no window's list of actions names: on a card, in a menu, in a part drawn by hand. */
const MARKS = [...new Set([...SOURCE.matchAll(/<button\b[^>]*?\sdata-(?<name>[a-z-]+)/gu)].map((m) => m[1]).filter((n) => !/^(?:action|tooltip)/u.test(n)))];

/**
 * Two records of one window as one: what some named buttons did, added to all that was known before.
 * @param {Kept} was
 * @param {Kept} now
 * @returns {Kept}
 */
const joined = (was, now) => {
  const both = (/** @type {"done"|"came"|"marks"|"said"} */ of) => [...new Set([...was[of], ...now[of]])];
  const lists = (/** @type {"windows"|"pressed"} */ of) => Object.fromEntries([...Object.entries(was[of]), ...Object.entries(now[of])].map(([cls]) => [cls, [...new Set([...was[of][cls] ?? [], ...now[of][cls] ?? []])]]));
  const is = (/** @type {{on: string, button: string, how: string}} */ p) => `${p.on} ${p.button} ${p.how}`;
  const again = new Set(now.presses.map(is));
  return {
    ...was,
    presses: [...was.presses.filter((p) => !again.has(is(p))), ...now.presses],
    done: both("done"), came: both("came"), marks: both("marks"), said: both("said"),
    fonts: [...was.fonts ?? [], ...now.fonts ?? []],
    windows: lists("windows"), pressed: lists("pressed"),
    left: was.left.filter(({ id }) => !now.came.some((k) => k.startsWith(`${id}|`))),
  };
};

/**
 * Writes one window's record, whole or not at all: another worker may read it meanwhile.
 * @param {string} file
 * @param {Kept} run
 * @param {Kept|null} earlier what it is added to
 */
export function keepRun(file, run, earlier = null) {
  fs.writeFileSync(`${file}.part`, unnamed(JSON.stringify(earlier ? joined(earlier, run) : run)));
  fs.renameSync(`${file}.part`, file);
}

/** Every window that was pressed, of this run and of those before it. */
export const kept = () => fs.readdirSync(OUT).filter((f) => f.endsWith(".json")).map((f) => /** @type {Kept} */ (JSON.parse(fs.readFileSync(path.join(OUT, f), "utf8"))));

/** What went away before it could be pressed, and was not pressed by the same seat in another window's turn of the same run. */
export const gone = (/** @type {Pick<Kept, "seat"|"from"|"left">} */ run, /** @type {Kept[]} */ runs) => {
  const came = runs.filter((r) => r.seat === run.seat && r.from === run.from).flatMap((r) => r.came);
  return run.left.filter(({ id }) => !came.some((k) => k.startsWith(`${id}|`))).map(({ says }) => says);
};

/** What no press came to, on either seat. */
export function never(/** @type {Kept[]} */ runs) {
  const all = (/** @type {"windows"|"pressed"} */ of, /** @type {string} */ cls) => new Set(runs.flatMap((r) => r[of][cls] ?? []));
  const seen = new Set(runs.flatMap((r) => Object.keys(r.windows)));
  const marks = new Set(runs.flatMap((r) => r.marks.map((m) => m.split("=")[0])));
  return [
    ...[...new Set(Object.values(EVERY).flatMap((w) => w.is ?? []))].filter((cls) => !seen.has(cls)).map((cls) => `${cls}: never on the screen`),
    ...[...seen].flatMap((cls) => [...all("windows", cls)].filter((a) => !all("pressed", cls).has(a)).map((a) => `${cls}: ${a}`)),
    ...MARKS.filter((m) => !marks.has(m)).map((m) => `a button marked data-${m}`),
  ];
}

/** Writes all that was pressed as one table, what went wrong first. */
export function report(/** @type {Kept[]} */ runs) {
  const cell = (/** @type {string} */ s) => s.replaceAll("|", "\\|").replaceAll(/\s+/gu, " ");
  const rows = runs.flatMap((r) => r.presses.map((p) => ({ ...p, from: `${r.window}, ${r.seat}` })));
  const bad = rows.filter((p) => p.said.length);
  const table = (/** @type {typeof rows} */ list) => ["| Window | On | Button | Mouse | Console |", "| --- | --- | --- | --- | --- |", ...list.map((p) => `| ${[p.from, p.on, p.button, p.byMouse ? p.how : `${p.how}, covered`, p.said.join("; ") || (p.known ? "Foundry's own error, known" : "clean")].map(cell).join(" | ")} |`)];
  const list = (/** @type {string} */ title, /** @type {string[]} */ lines) => [`## ${title}: ${lines.length}`, "", ...lines.map((l) => `- ${cell(l)}`), ""];
  fs.writeFileSync(path.join(OUT, "report.md"), unnamed([
    "# Every button pressed", "", `${rows.length} presses on ${new Set(rows.map((p) => p.on)).size} windows, cards and menus; ${bad.length} said something.`, "",
    "## What the console said", "", ...table(bad), "",
    ...list("Said while a window opened or closed", runs.flatMap((r) => r.said.map((s) => `${r.window}, ${r.seat}: ${s}`))),
    ...list("Known, and Foundry's own: the player's highlight button in the text editor", rows.flatMap((p) => (p.known ?? []).map((s) => `${p.from}, ${p.on}: ${s}`))),
    ...list("Known, and Foundry's own: a font, as a window was detached", runs.flatMap((r) => (r.fonts ?? []).map((s) => `${r.window}, ${r.seat}: ${s}`))),
    ...list("Never pressed", never(runs)),
    ...list("Gone before it could be pressed", runs.flatMap((r) => gone(r, runs).map((s) => `${r.window}, ${r.seat}: ${s}`))),
    ...list("Still to press when it was last written", runs.flatMap((r) => r.waiting.map((s) => `${r.window}, ${r.seat}: ${s}`))),
    ...list("Only ever greyed out", runs.flatMap((r) => r.greyed.map((s) => `${r.window}, ${r.seat}: ${s}`))),
    "## Every press", "", ...table(rows), "",
  ].join("\n")));
}
