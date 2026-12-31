/**
 * How a scene's clues follow from one another: the lead a clue gives freely
 * and what asking teaches, how far the table is with each, what opens it, and
 * whether the heroes at the table can get out of the scene. Pure, so the unit
 * tests check it without Foundry.
 */
import { allLead, halves, isAdrift, openers, opensBy, reachable, there } from "./clue-state.mjs";

/** @typedef {import("../importer/clues.mjs").Clue} Clue */
/** @typedef {import("./clue-state.mjs").Hero} Hero */
/** @typedef {import("./clue-state.mjs").Found} Found */
/** @typedef {Record<string, true>} Led the clues whose lead the table has and whose answer it does not, by id */
/** @typedef {"none"|"lead"|"clue"} State how far the table is with a clue */

/**
 * How far the table is with a clue. What is found is kept in one record, and
 * a lead whose clue is still to find in another, so nothing that asks what is
 * found ever counts a lead.
 * @param {Clue} clue
 * @param {Found} found
 * @param {Led} led
 * @returns {State}
 */
export function stateOf(clue, found, led) {
  if (clue.id in found) return allLead(clue) ? "lead" : "clue";
  return clue.id in led ? "lead" : "none";
}

/**
 * What to record for a clue put in a state.
 * @param {Clue} clue
 * @param {State} state
 * @returns {{found: boolean, led: boolean}}
 */
export const recordFor = (clue, state) => ({ found: state === "clue" || (state === "lead" && allLead(clue)), led: state === "lead" && !allLead(clue) });

/** The fact a clue teaches, as two clues are compared by it: a capital or a space more is no other fact. */
export const factOf = (/** @type {Clue} */ clue) => (clue.fact ?? "").normalize("NFKC").replaceAll(/\s+/gu, " ").trim().toLowerCase();

/**
 * What is found, with every clue that teaches a fact already learned counted too.
 * @param {Clue[]} clues every clue of the adventure
 * @param {Found} found
 * @returns {Found}
 */
export function withFacts(clues, found) {
  const known = new Set(clues.filter((c) => c.id in found).map(factOf).filter(Boolean));
  return known.size ? { ...Object.fromEntries(clues.filter((c) => known.has(factOf(c))).map((c) => [c.id, {}])), ...found } : found;
}

/**
 * Whether the heroes at the table can find a clue, and enough of the clues that open it, back to one open from the start.
 * @param {Clue} clue
 * @param {Map<string, Clue>} all
 * @param {Hero[]} heroes
 * @param {Found} found
 * @param {Set<string>} [seen]
 * @returns {boolean}
 */
export function canGet(clue, all, heroes, found, seen = new Set()) {
  if (clue.id in found) return true;
  if (seen.has(clue.id) || isAdrift(clue) || !reachable(clue, heroes)) return false;
  const next = new Set([...seen, clue.id]);
  return opensBy(there(clue, all), (id) => {
    const c = all.get(id);
    return Boolean(c && canGet(c, all, heroes, found, next));
  });
}

/**
 * @typedef {object} Exit one way out of a scene
 * @property {number} n the scene it goes to
 * @property {"open"|"yes"|"part"|"no"|"unset"} state open: a clue that leads there is found; yes: the heroes can find one; part: they can find what opens one, and not that one; no: neither; unset: no clue says it leads there
 * @property {Clue[]} by the clues that decided it
 * @property {Clue[]} [stops] for part: the clues the heroes can get to before it stops
 * @property {boolean} core whether a core clue leads there, which the abilities that give any core clue can find
 */

/**
 * The scenes a scene leads to, by number: the ones it is linked to and the ones its clues point at.
 * @param {{clues: Clue[]}[]} sections
 * @param {number[]} outs
 */
export const waysOut = (sections, outs) => [...new Set([...outs, ...sections.flatMap((x) => x.clues.flatMap((c) => c.scenes ?? []))])].sort((a, b) => a - b);

/**
 * The ways out of a scene: to each scene it is linked to, and each its clues lead to.
 * @param {{clues: Clue[]}[]} sections the scene's beats
 * @param {number[]} outs the scenes it is linked to
 * @param {Map<string, Clue>} all every clue of the adventure
 * @param {Hero[]} heroes
 * @param {Found} found
 * @returns {Exit[]}
 */
export function exitsOf(sections, outs, all, heroes, found) {
  const clues = sections.flatMap((x) => x.clues);
  return waysOut(sections, outs).map((n) => {
    const lead = clues.filter((c) => c.scenes?.includes(n));
    const core = lead.some((c) => c.core);
    const had = lead.filter((c) => c.id in found);
    if (had.length) return { n, state: "open", by: had, core };
    if (!lead.length) return { n, state: "unset", by: [], core };
    const can = lead.filter((c) => canGet(c, all, heroes, found));
    if (can.length) return { n, state: "yes", by: can, core };
    const before = lead.flatMap((c) => openers(c)).map((id) => all.get(id)).filter((c) => c !== undefined);
    const stops = [...new Set(before)].filter((c) => canGet(c, all, heroes, found));
    return stops.length ? { n, state: "part", by: lead, stops, core } : { n, state: "no", by: lead, core };
  });
}

/**
 * The leads a table is given for nothing: a clue's written lead, once the clue
 * is open and with no condition on it.
 * @param {Clue[]} clues the clues showing in the beats the table is at
 * @param {Found} found
 * @param {Led} led
 */
export const writtenLeads = (clues, found, led) => clues.filter((c) => (c.lead ?? "").trim() && !c.meant?.length && !c.note && !(c.id in found) && !(c.id in led));

/** @typedef {import("./table-record.mjs").Progress} Progress */

/**
 * An adventure's progress with a clue found. Whoever found it first stays its finder.
 * @param {Progress} progress
 * @param {string} key
 * @param {{by?: string, kept?: boolean}} mark
 * @param {boolean} [again] whether the mark takes the place of one there is
 * @returns {Progress}
 */
export const withFound = (progress, key, mark, again = false) => (key in progress.found && !again ? progress : { ...progress, found: { ...progress.found, [key]: mark } });

/**
 * An adventure's progress with nothing left of a clue: neither found nor led to.
 * @param {Progress} progress
 * @param {string} key
 * @returns {Progress}
 */
export function withoutFound(progress, key) {
  const { found, led = {} } = progress;
  if (!(key in found) && !(key in led)) return progress;
  const rest = (/** @type {Record<string, any>} */ of) => Object.fromEntries(Object.entries(of).filter(([k]) => k !== key));
  return { ...progress, found: rest(found), led: rest(led) };
}

/**
 * An adventure's progress with the leads the table has for nothing: those anyone finds, and those written on clues still to find.
 * @param {Progress} progress
 * @param {string[]} free
 * @param {string[]} written
 * @returns {Progress}
 */
export const withLeads = (progress, free, written) => ({
  ...progress,
  found: { ...Object.fromEntries(free.map((k) => [k, {}])), ...progress.found },
  led: { ...progress.led, ...Object.fromEntries(written.map((k) => [k, /** @type {const} */ (true)])) },
});

/**
 * What the players have of a scene, each line once: a lead still open, or a
 * thing learned. A lead with no words of its own says only what it came from,
 * and those from one source are one line, under the first of them. Nothing of
 * a clue's answer, its GM note or its condition is in an open lead.
 * @param {{title: string, clues: Clue[]}[]} sections
 * @param {Found} found
 * @param {Led} led
 * @param {(clue: Clue, title: string) => string} from the words for what a clue came from
 * @returns {{text: string, known: boolean, clues: Clue[]}[]}
 */
export function playersLines(sections, found, led, from) {
  /** @type {Map<string, {text: string, known: boolean, clues: Clue[]}>} */
  const open = new Map();
  const lines = [];
  for (const x of sections) {
    for (const c of x.clues) {
      // the lead of one meant for some of the heroes is told to them alone
      if (c.meant?.length && !(c.id in found)) continue;
      const { lead, learn } = halves(c);
      if (c.id in found) lines.push({ text: learn || lead, known: true, clues: [c] });
      else if (c.id in led) {
        const text = lead || from(c, x.title);
        const line = open.get(text);
        if (line) line.clues.push(c);
        else {
          const made = { text, known: false, clues: [c] };
          open.set(text, made);
          lines.push(made);
        }
      }
    }
  }
  return lines;
}

/**
 * What the players may read of a scene, with what the table's settings show of each open lead.
 * @param {{title: string, clues: Clue[]}[]} sections
 * @param {Found} found
 * @param {Led} led
 * @param {{skills: boolean, core: boolean, from: (clue: Clue, title: string) => string, nameOf: (key: string) => string, who: (id: string, clue: Clue) => string}} show the table's settings, and the words for what a clue came from, a finder and the heroes who found it, by the first one's id
 * @returns {{open: {text: string, skills: string[], core: boolean}[], known: {text: string, by: string}[]}}
 */
export function playersView(sections, found, led, show) {
  const lines = playersLines(sections, found, led, show.from);
  return {
    open: lines.filter((x) => !x.known).map(({ text, clues }) => ({
      text,
      skills: [...new Set(clues.filter((c) => c.showSkills ?? show.skills).flatMap((c) => [...c.abilities, ...c.allegiances].map(show.nameOf)))],
      core: clues.some((c) => c.core && (c.showCore ?? show.core)),
    })),
    known: lines.filter((x) => x.known).map(({ text, clues: [c] }) => ({ text, by: ((by) => (by ? show.who(by, c) : ""))(found[c.id]?.by) })),
  };
}

/**
 * The adventure's cards for the players' board, and the links between them
 * the GM set: only those with both ends on it.
 * @template {{n: number, sections: {title: string, clues: Clue[]}[]}} S
 * @param {S[]} scenes
 * @param {Found} found
 * @param {Led} led
 * @param {{core: boolean, from: (clue: Clue, title: string, scene: S) => string, who: (id: string, clue: Clue) => string}} say core: whether the players may know a core clue, where the clue itself says nothing
 * @returns {{cards: import("./board-math.mjs").Card[], links: [string, string][], cores: string[]}} cores: the cards with a core clue behind them, for the GM's eyes
 */
export function boardOf(scenes, found, led, { core, from, who }) {
  /** @type {Map<string, string>} each clue's card */
  const on = new Map();
  /** @type {string[]} */
  const cores = [];
  const cards = scenes.flatMap((x) => playersLines(x.sections, found, led, (c, title) => from(c, title, x)).map(({ text, known, clues }) => {
    const id = clues[0].id;
    // a lead that stands for several says nothing of which is linked
    if (known || clues.length === 1) on.set(id, id);
    const by = found[id]?.by;
    if (clues.some((c) => c.core)) cores.push(id);
    return { id, scene: x.n, text, by: by ? who(by, clues[0]) : "", known, ...(clues.some((c) => c.core && (c.showCore ?? core)) ? { core: true } : {}) };
  }));
  const links = scenes.flatMap((x) => x.sections.flatMap((y) => y.clues)).filter((c) => on.has(c.id)).flatMap((c) => openers(c).filter((id) => on.has(id)).map((id) => /** @type {[string, string]} */ ([id, c.id])));
  return { cards, links, cores };
}
