/**
 * The steps of making a hero, walked in the order of the rules' table. A row
 * says which check it runs in a column of its own, so nothing is read out of
 * its words; a row with no check belongs to the step above it. The points come
 * from the tally (build.mjs) and are never summed again here. Pure functions.
 */

/** The checks a step can run, each on boxes of the hero sheet. */
export const CHECKS = /** @type {const} */ (["profession", "character", "investigative", "allegiances", "general", "tracks", "thresholds", "sorcery", "gear", "grit", "start", "heroName"]);

/** The tally's lines a check reads. */
const LINES = /** @type {Record<string, string[]>} */ ({ investigative: ["investigative"], allegiances: ["allies", "enemies"], general: ["general"], tracks: ["tracks"], gear: ["gear"], character: ["drives"] });

/**
 * @typedef {{key: string, have: number, of: number, least?: number, top?: number, both?: boolean}} Line a line of the tally
 * @typedef {{have: number, of: number|null}} Count what is written down, beside what the rules give, null while they do not say
 * @typedef {{key: string, now: number, book: number|null}} Fixed a value the rules fix: what the sheet has, and what they say, null while they say nothing
 * @typedef {object} Facts what the hero's sheet holds
 * @property {string} profession as typed, or blank
 * @property {string} adjectives as typed
 * @property {boolean} named whether the hero has a name of its own
 * @property {{ranks: number, both: boolean, spheres: Count, aimed: boolean, learned: boolean}} sorcery the ranks that give it, whether more than one ability does, the Spheres written down, whether Sorcery's target is picked, and how it was learned
 * @property {Count & {unmet: number}} languages those named, and how many ask for ranks the hero lacks
 * @property {Fixed[]} thresholds Health's and Morale's
 * @property {Fixed[]} grit the hero's own
 * @property {Fixed[]} start starting Wealth and Repute
 * @typedef {{state: "none"|"done"|"empty"|"left"|"over"|"unmet"|"fill", n: number, lines: Line[], fill: Fixed[]}} Checked
 */

/**
 * The table's rows as steps: each row with a check, and the rows under it. A
 * table with no checks in it is walked a row at a time.
 * @template {{check?: unknown}} R
 * @param {R[]} rows
 * @returns {{row: R, under: R[]}[]}
 */
export function stepsOf(rows) {
  /** @type {{row: R, under: R[]}[]} */
  const steps = [];
  const none = rows.every((r) => !r.check);
  for (const row of rows) {
    if (none || row.check) steps.push({ row, under: [] });
    else steps.at(-1)?.under.push(row);
  }
  return steps;
}

/**
 * How a step stands. Points left are no fault (the rules allow them); too
 * many, a track below its least or an ability above its most are. While the
 * rules say nothing of a step's numbers it stands no way at all.
 * @param {string} check
 * @param {Facts} facts
 * @param {Line[]} tally
 * @returns {Checked}
 */
export function checkStep(check, facts, tally) {
  const count = (/** @type {string} */ key, /** @type {Count} */ { have, of }) => (of === null ? [] : [{ key, have, of }]);
  const lines = [
    ...(LINES[check] ?? []).flatMap((key) => tally.filter((l) => l.key === key)),
    ...(check === "sorcery" && facts.sorcery.ranks ? count("spheres", facts.sorcery.spheres).map((l) => ({ ...l, both: facts.sorcery.both })) : []),
    ...(check === "investigative" ? count("languages", facts.languages) : []),
  ];
  const as = (/** @type {Checked["state"]} */ state, n = 0, /** @type {Fixed[]} */ fill = []) => ({ state, n, lines, fill });
  switch (check) {
    case "profession": return as(facts.profession.trim() ? "done" : "empty");
    case "heroName": return as(facts.named ? "done" : "empty");
    case "thresholds":
    case "grit":
    case "start": {
      const off = facts[check].filter((f) => f.book !== null && f.now !== f.book);
      const standOf = () => {
        if (off.length) return "fill";
        return facts[check].some((f) => f.book !== null) ? "done" : "none";
      };
      return as(standOf(), off.length, off);
    }
    case "sorcery": {
      const { ranks, both, spheres, aimed, learned } = facts.sorcery;
      if (!ranks) return as("done");
      if (both) return as("over");
      const more = spheres.of === null ? 0 : spheres.of - spheres.have;
      if (more) return as(more < 0 ? "over" : "left", Math.abs(more));
      return as(aimed && learned ? "done" : "empty");
    }
    default: {
      if (!lines.length && check !== "character") return as("none");
      // more iconic gear than the least is welcome; every other line has a most
      const over = lines.reduce((n, l) => n + (check === "gear" ? 0 : Math.max(0, l.have - l.of)), 0);
      // a language may be named the day it is needed (p. 27)
      const left = lines.reduce((n, l) => n + (l.key === "languages" ? 0 : Math.max(0, l.of - l.have)), 0);
      // a track below its least is no fault while there are points left to raise it with
      if (over || lines.some((l) => l.top || (l.least && !left))) return as("over", over);
      if (check === "investigative" && facts.languages.unmet) return as("unmet", facts.languages.unmet);
      if (check === "character" && !facts.adjectives.trim()) return as("empty");
      return as(left ? "left" : "done", left);
    }
  }
}
