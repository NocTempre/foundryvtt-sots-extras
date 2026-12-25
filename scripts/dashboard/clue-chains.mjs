/**
 * The clue manager's Chains: every clue of the adventure drawn with what it
 * opens, what the heroes at the table can reach, and the panel that links one
 * to another. Each change writes the clue it opens, or the clue that leads to
 * a scene; nothing is kept here.
 */
import { clueName, finderName } from "../adventure/clue.mjs";
import { chainOf, chart, linesOf, linksOf, sceneId } from "./chain-math.mjs";
import { canGet } from "./clue-flow.mjs";
import { finders, gate, halves, openers, openersFrom, reachable, there } from "./clue-state.mjs";
import { listOf, startOf, words } from "../text.mjs";

/** Where a clue's rule stands from its card's corner, in pixels. */
const RULE = { x: 4, y: 14 };
/** How much of a clue's text names it. */
const NAME = 60;

const localize = (/** @type {string} */ key) => game.i18n?.localize(key) ?? key;
const w = words("Dashboard.Chains");

/** A clue's name on a row: the one the GM gave it, or how it starts, since the row says who finds it. */
export function rowName(/** @type {any} */ c) {
  const { lead, learn } = halves(c);
  const printed = clueName(c, finderName);
  if (c.name && c.name !== printed) return String(c.name);
  return startOf(lead || learn, NAME) || localize("SOTS-EXTRAS.Dashboard.Manage.NoText");
}

/**
 * What a clue waits for, by name: every mandatory clue, and so many of the others.
 * @param {any} clue
 * @param {Map<string, any>} all the adventure's clues by id
 */
export function openerRule(clue, all) {
  const { must, any, need } = gate(clue);
  const said = (/** @type {string[]} */ ids) => ids.map((id) => (all.has(id) ? rowName(all.get(id)) : "?"));
  const every = need === any.length ? [...must, ...any] : must;
  const someOf = () => {
    if (!need || need === any.length) return "";
    return need === 1 && !must.length ? listOf(said(any), "disjunction") : (game.i18n?.format("SOTS-EXTRAS.Dashboard.RowSome", { n: String(need), names: said(any).join(", ") }) ?? "");
  };
  const some = someOf();
  return listOf([...said(every), some].filter(Boolean), "conjunction");
}

/** The last lines drawn: a click redraws the cards, never the way the lines run. */
const drawn = { key: "", lines: /** @type {{d: string, tip: string}[]} */ ([]) };

/**
 * @typedef {object} At what the Chains are drawn from
 * @property {any[]} scenes the adventure's scenes, in order
 * @property {any[]} loose the clues in no beat of any scene
 * @property {Map<string, any>} all every clue by id
 * @property {import("./clue-state.mjs").Hero[]} table the heroes at the table
 * @property {Record<string, string>} names what each ability and Allegiance is called, by key
 * @property {import("./clue-state.mjs").Found} found what the table has
 * @property {string} wild who can point the way to a core clue all the same, in a sentence; "" for nobody
 */

/** The clues by the scene they stand in, those in none last. */
function groupsOf(/** @type {At} */ { scenes, loose, all }) {
  const groups = scenes.map((x) => ({ n: x.n, title: x.title, clues: x.sections.flatMap((/** @type {any} */ y) => y.clues.map((/** @type {any} */ c) => all.get(c.id) ?? c)) }));
  return loose.length ? [...groups, { n: null, title: w("Loose"), clues: loose }] : groups;
}

/**
 * The drawing, and what the heroes can reach on it.
 * @param {At} at
 */
function readChains(at) {
  const { scenes, all, table, found } = at;
  const groups = groupsOf(at);
  const placed = new Map(groups.filter((g) => g.n !== null).flatMap((g) => g.clues).map((c) => [c.id, c]));
  const clues = groups.flatMap((g) => g.clues);
  const map = chart(groups);
  const links = linksOf(clues, map.boxes);
  const key = JSON.stringify([[...map.boxes], links]);
  if (key !== drawn.key) Object.assign(drawn, { key, lines: linesOf(map, links) });

  const sceneOf = new Map(scenes.map((x) => [sceneId(x.n), x]));
  const into = (/** @type {string} */ id) => links.filter((l) => l.to === id).map((l) => l.from);
  const nameOf = (/** @type {string} */ id) => sceneOf.get(id)?.title ?? (all.has(id) ? rowName(all.get(id)) : localize("SOTS-EXTRAS.Clue.FollowsMissing"));
  const listed = (/** @type {string[]} */ ids, /** @type {"conjunction"|"disjunction"} */ type) => listOf(ids.map(nameOf), type);
  /** @type {Map<string, boolean>} */
  const got = new Map(clues.map((c) => [c.id, placed.has(c.id) && canGet(c, placed, table, found)]));
  for (const id of sceneOf.keys()) got.set(id, into(id).some((o) => got.get(o)));
  const can = (/** @type {string} */ id) => Boolean(got.get(id));
  const lacks = (/** @type {string} */ id) => !sceneOf.has(id) && !(id in found) && !(placed.has(id) && reachable(all.get(id), table));
  /** The clues where the way to a card stops, for want of anyone who can find them. */
  const stops = (/** @type {string} */ id) => {
    const seen = new Set([id]);
    for (const o of seen) if (!can(o) && !lacks(o)) for (const by of into(o)) if (!can(by)) seen.add(by);
    return [...seen].filter(lacks);
  };
  const why = (/** @type {string} */ id) => {
    const names = stops(id);
    const stands = (sceneOf.has(id) ? into(id) : [id]).some((k) => all.get(k)?.core) ? at.wild : "";
    return `${names.length ? w("StopsAt", { names: listed(names, "conjunction") }) : w("StopsRound")} ${stands}`.trim();
  };
  const none = !table.length;
  const mark = (/** @type {string} */ id) => {
    if (none) return "";
    return can(id) ? "is-good" : "is-cut";
  };
  return { ...at, groups, placed, clues, map, links, sceneOf, into, nameOf, listed, can, lacks, why, none, mark };
}

/** @typedef {ReturnType<typeof readChains>} Chains */

/** Who can find a clue, or why nobody will. */
function whoFinds(/** @type {Chains} */ { found, none, placed, lacks, table, names, can }, /** @type {any} */ c) {
  if (c.id in found) return w("Found");
  if (none) return "";
  if (!placed.has(c.id)) return w("NoScene");
  if (lacks(c.id)) return localize("SOTS-EXTRAS.Dashboard.Manage.Nobody");
  const said = finders(c, table, names).map((h) => h.name).join(", ");
  return can(c.id) ? said : w("CutOff", { names: said });
}

/** How many of its optional clues a clue waits for. */
function anyRule(/** @type {number} */ need, /** @type {number} */ of) {
  if (!need) return "";
  if (of === 1) return w("One");
  if (need < of) return w("Some", { n: need, of });
  return w(need === 2 ? "Both" : "All", { n: need, of });
}

/** What a clue waits for, by number. */
function ruleOf(/** @type {any} */ c, /** @type {Map<string, any>} */ all) {
  const { must, any, need } = gate(there(c, all));
  return [must.length ? w("Must", { n: must.length }) : "", anyRule(need, any.length)].filter(Boolean).join(" + ");
}

/** One line of the panel: a card linked with the one picked, and what stands in its way. */
function linkRow(/** @type {Chains} */ { none, sceneOf, can, all, lacks, map, nameOf }, /** @type {string} */ id, /** @type {string} */ from, /** @type {string} */ to) {
  const noteOf = () => {
    if (none || sceneOf.has(id) || can(id) || !all.has(id)) return "";
    return lacks(id) ? localize("SOTS-EXTRAS.Dashboard.Manage.Nobody") : w("Cut");
  };
  return { id, there: map.boxes.has(id), name: nameOf(id), note: noteOf(), from, to, cut: w("Unlink", { from: nameOf(from), to: nameOf(to) }) };
}

/** Whether the heroes can get to the card picked, in a line. */
function storyOf(/** @type {Chains} */ { none, can, why }, /** @type {string} */ picked, /** @type {any} */ clue, /** @type {string[]} */ by) {
  if (none) return "";
  if (can(picked)) return w(clue && !by.length ? "GetFree" : "Get");
  return !clue && !by.length ? w("NoWay") : `${w("GetNot")} ${why(picked)}`;
}

/** What the panel says over the clues a card waits for. */
function byTitleOf(/** @type {any} */ clue, /** @type {string[]} */ by, /** @type {string[]} */ must, /** @type {Map<string, any>} */ all) {
  if (!clue) return w("ByAny");
  return by.length > 1 || must.length ? w("ByRule", { rule: ruleOf(clue, all) }) : w("By");
}

/** How many of a clue's optional ones it waits for, with one less and one more where it can. */
const countOf = (/** @type {{any: string[], least: number, need: number}} */ { any, least, need }) => (any.length > least ? { text: w("Count", { n: need, of: any.length }), less: need > least ? need - 1 : null, more: need < any.length ? need + 1 : null } : null);

/** The panel of the card picked: what leads to it, and where it leads. */
function panelOf(/** @type {Chains} */ chains, /** @type {string} */ picked) {
  const { all, into, links, nameOf } = chains;
  const clue = all.get(picked);
  const rule = clue ? gate(there(clue, all)) : null;
  const must = rule?.must ?? [];
  const by = clue ? openers(clue) : into(picked);
  return {
    uuid: clue?.uuid ?? "",
    title: nameOf(picked),
    scene: !clue,
    story: storyOf(chains, picked, clue, by),
    byTitle: byTitleOf(clue, by, must, all),
    by: by.map((id) => ({ ...linkRow(chains, id, id, picked), turns: Boolean(clue) && all.has(id), must: must.includes(id), kind: w(must.includes(id) ? "Mandatory" : "Optional") })),
    noBy: w(clue ? "NoBy" : "NoWay"),
    count: rule ? countOf(rule) : null,
    to: links.filter((l) => l.from === picked).map((l) => linkRow(chains, l.to, picked, l.to)),
    beats: clue?.beats?.length ?? 0,
  };
}

/** Each scene, and whether the heroes can find the way there. */
function waysOf(/** @type {Chains} */ { sceneOf, into, groups, can, listed, why, nameOf, mark }) {
  return [...sceneOf.keys()].flatMap((id, i) => {
    const from = into(id);
    // the adventure opens on its first scene with clues, so nothing need lead there
    if (!from.length && groups.slice(0, i).every((g) => !g.clues.length)) return [];
    const good = from.filter(can);
    const answerOf = () => {
      if (good.length) return w("Yes", { names: listed(good, "disjunction") });
      return from.length ? `${w("No")} ${why(id)}` : w("NoWayYet");
    };
    return [{ id, name: nameOf(id), mark: from.length ? mark(id) : "", text: answerOf() }];
  });
}

/** Which cards and lines the one picked lights: only the way to it and on from it, never a line between two cards that share an end. */
function litBy(/** @type {Chains} */ { links }, /** @type {string} */ picked) {
  if (!picked) return { line: () => true, card: () => true };
  const { before, after } = chainOf(picked, links);
  return {
    line: (/** @type {import("./chain-math.mjs").Link} */ l) => before.has(l.to) || after.has(l.from),
    card: (/** @type {string} */ id) => before.has(id) || after.has(id),
  };
}

/**
 * What the Chains show.
 * @param {At & {sel: string, linking: boolean, said: string}} at sel: the card picked, a clue's id or a scene's
 */
export function chainsView({ sel, linking, said, ...at }) {
  const chains = readChains(at);
  const { map, all, groups, links, sceneOf, clues, nameOf, can, mark, none } = chains;
  const picked = sel && map.boxes.has(sel) ? sel : "";
  const lit = litBy(chains, picked);
  const card = (/** @type {string} */ id) => ({ id, at: `chain-${id.replaceAll(/\W/gu, "-")}`, name: nameOf(id), on: picked === id, dim: !lit.card(id) && !linking, mark: mark(id), ...(/** @type {any} */ (map.boxes.get(id))) });
  const clueCard = (/** @type {any} */ c) => {
    const box = map.boxes.get(c.id);
    const ruled = openers(there(c, all)).length > 1 || gate(there(c, all)).must.length;
    return { ...card(c.id), core: c.core, who: whoFinds(chains, c), tip: rowName(c), rule: ruled ? ruleOf(c, all) : "", rx: (box?.x ?? 0) + RULE.x, ry: (box?.y ?? 0) - RULE.y };
  };
  return {
    w: map.w,
    h: map.h,
    help: said || (linking ? w("Pick", { name: nameOf(picked) }) : w("Help")),
    linking,
    none,
    bands: map.bands.map((b, i) => ({ ...b, id: b.n === null ? "loose" : sceneId(b.n), title: b.n === null ? groups[i].title : "" })),
    lines: links.map((l, i) => ({ ...drawn.lines[i], mark: mark(can(l.from) ? l.to : l.from), must: l.must, dim: !lit.line(l) })),
    scenes: [...sceneOf.keys()].map(card),
    clues: clues.map(clueCard),
    panel: picked ? panelOf(chains, picked) : null,
    ways: picked || none ? [] : waysOf(chains),
  };
}

/**
 * Links a clue to what the GM clicked, as an optional way there.
 * @param {string} from the clue's id
 * @param {string} to a clue's id or a scene's
 * @param {Map<string, any>} items every clue item of the adventure, by id
 * @returns {Promise<{done: boolean, said: string}>} done: whether linking is over
 */
export async function linkUp(from, to, items) {
  const item = items.get(from);
  const target = items.get(to);
  const clueOf = (/** @type {any} */ i, /** @type {string} */ id) => ({ ...i.system, id, name: String(i.name) });
  if (!item) return { done: true, said: "" };
  const name = rowName(clueOf(item, from));
  if (!target) {
    const n = Number(to.split(":", 2)[1]);
    if (item.system.scenes.includes(n)) return { done: true, said: w("Already", { name }) };
    await item.update({ "system.scenes": [...item.system.scenes, n] });
    return { done: true, said: w("Linked", { name }) };
  }
  const had = openers(target.system);
  if (had.includes(from)) return { done: true, said: w("Already", { name }) };
  const links = [...items].flatMap(([id, i]) => openers(i.system).map((by) => ({ from: by, to: id, must: false })));
  if (chainOf(to, links).after.has(from)) return { done: false, said: w("Round", { name }) };
  await target.update({ system: openersFrom([...had, from], target.system) });
  return { done: true, said: w("Linked", { name }) };
}

/**
 * Takes a link away.
 * @param {string} from
 * @param {string} to
 * @param {Map<string, any>} items
 */
export async function unlink(from, to, items) {
  const target = items.get(to);
  if (target) {
    await target.update({ system: openersFrom(openers(target.system).filter((id) => id !== from), target.system) });
    return;
  }
  const item = items.get(from);
  await item?.update({ "system.scenes": item.system.scenes.filter((/** @type {number} */ n) => sceneId(n) !== to) });
}

/**
 * Makes a link mandatory, or optional again.
 * @param {string} from
 * @param {any} target the clue it opens
 */
export async function turn(from, target) {
  const must = target.system.must;
  await target.update({ "system.must": must.includes(from) ? must.filter((/** @type {string} */ id) => id !== from) : [...must, from] });
}
