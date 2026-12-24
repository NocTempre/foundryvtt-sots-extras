/**
 * The clue manager's Chains: every clue of the adventure drawn with what it
 * opens, what the heroes at the table can reach, and the panel that links one
 * to another. Each change writes the clue it opens, or the clue that leads to
 * a scene; nothing is kept here.
 */
import { rowName } from "./dashboard.mjs";
import { chainOf, chart, linesOf, linksOf, sceneId } from "./chain-math.mjs";
import { canGet } from "./clue-flow.mjs";
import { finders, gate, openers, openersFrom, reachable, there } from "./clue-state.mjs";
import { listOf, words } from "../text.mjs";

/** Where a clue's rule stands from its card's corner, in pixels. */
const RULE = { x: 4, y: 14 };

const localize = (/** @type {string} */ key) => game.i18n?.localize(key) ?? key;
const w = words("Dashboard.Chains");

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
 * What the Chains show.
 * @param {{scenes: any[], loose: any[], all: Map<string, any>, table: import("./clue-state.mjs").Hero[], names: Record<string, string>, found: import("./clue-state.mjs").Found, sel: string, linking: boolean, said: string}} at
 *   all: every clue by id; found: what the table has; sel: the card picked, a clue's id or a scene's
 */
export function chainsView({ scenes, loose, all, table, names, found, sel, linking, said }) {
  const groups = [...scenes.map((x) => ({ n: x.n, title: x.title, clues: x.sections.flatMap((/** @type {any} */ y) => y.clues.map((/** @type {any} */ c) => all.get(c.id) ?? c)) })), ...(loose.length ? [{ n: null, title: w("Loose"), clues: loose }] : [])];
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
    const at = stops(id);
    return at.length ? w("StopsAt", { names: listed(at, "conjunction") }) : w("StopsRound");
  };

  const picked = sel && map.boxes.has(sel) ? sel : "";
  const walk = picked ? chainOf(picked, links) : null;
  // a line lights only on the way to the card or on from it, not between two cards that share an end
  const lit = (/** @type {import("./chain-math.mjs").Link} */ l) => !walk || walk.before.has(l.to) || walk.after.has(l.from);
  const on = (/** @type {string} */ id) => !walk || walk.before.has(id) || walk.after.has(id);
  const none = !table.length;
  const mark = (/** @type {string} */ id) => {
    if (none) return "";
    return can(id) ? "is-good" : "is-cut";
  };
  const who = (/** @type {any} */ c) => {
    if (c.id in found) return w("Found");
    if (none) return "";
    if (!placed.has(c.id)) return w("NoScene");
    if (lacks(c.id)) return localize("SOTS-EXTRAS.Dashboard.Manage.Nobody");
    const names_ = finders(c, table, names).map((h) => h.name).join(", ");
    return can(c.id) ? names_ : w("CutOff", { names: names_ });
  };
  const rule = (/** @type {any} */ c) => {
    const { must, any, need } = gate(there(c, all));
    const anyRule = () => {
      if (!need) return "";
      const howMany = () => {
        if (need < any.length) return "Some";
        return need === 2 ? "Both" : "All";
      };
      return any.length === 1 ? w("One") : w(howMany(), { n: need, of: any.length });
    };
    return [must.length ? w("Must", { n: must.length }) : "", anyRule()].filter(Boolean).join(" + ");
  };

  const card = (/** @type {string} */ id) => ({ id, at: `chain-${id.replaceAll(/\W/gu, "-")}`, name: nameOf(id), on: picked === id, dim: !on(id) && !linking, mark: mark(id), ...(/** @type {any} */ (map.boxes.get(id))) });
  /** @type {any} */
  let panel = null;
  if (picked) {
    const clue = all.get(picked);
    const { must, any, least, need } = clue ? gate(there(clue, all)) : { must: [], any: [], least: 1, need: 1 };
    const by = clue ? openers(clue) : into(picked);
    const row = (/** @type {string} */ id, /** @type {string} */ from, /** @type {string} */ to) => {
      const noteOf = () => {
        if (none || sceneOf.has(id) || can(id) || !all.has(id)) return "";
        return lacks(id) ? localize("SOTS-EXTRAS.Dashboard.Manage.Nobody") : w("Cut");
      };
      return ({ id, there: map.boxes.has(id), name: nameOf(id), note: noteOf(), from, to, cut: w("Unlink", { from: nameOf(from), to: nameOf(to) }) });
    };
    const ruleTitle = () => {
      if (!clue) return w("ByAny");
      return by.length > 1 || must.length ? w("ByRule", { rule: rule(clue) }) : w("By");
    };
    const storyOf = () => {
      if (none) return "";
      if (can(picked)) return w(clue && !by.length ? "GetFree" : "Get");
      return !clue && !by.length ? w("NoWay") : `${w("GetNot")} ${why(picked)}`;
    };
    panel = {
      uuid: clue?.uuid ?? "",
      title: nameOf(picked),
      scene: !clue,
      story: storyOf(),
      byTitle: ruleTitle(),
      by: by.map((id) => ({ ...row(id, id, picked), turns: Boolean(clue) && all.has(id), must: must.includes(id), kind: w(must.includes(id) ? "Mandatory" : "Optional") })),
      noBy: w(clue ? "NoBy" : "NoWay"),
      count: clue && any.length > least ? { text: w("Count", { n: need, of: any.length }), less: need > least ? need - 1 : null, more: need < any.length ? need + 1 : null } : null,
      to: links.filter((l) => l.from === picked).map((l) => row(l.to, picked, l.to)),
      beats: clue?.beats?.length ?? 0,
    };
  }
  const ways = panel || none ? [] : [...sceneOf.keys()].flatMap((id, i) => {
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
  return {
    w: map.w,
    h: map.h,
    help: said || (linking ? w("Pick", { name: nameOf(picked) }) : w("Help")),
    linking,
    none,
    bands: map.bands.map((b, i) => ({ ...b, id: b.n === null ? "loose" : sceneId(b.n), title: b.n === null ? groups[i].title : "" })),
    lines: links.map((l, i) => ({ ...drawn.lines[i], mark: mark(l.from), must: l.must, dim: !lit(l) })),
    scenes: [...sceneOf.keys()].map(card),
    clues: clues.map((c) => ({ ...card(c.id), core: c.core, who: who(c), tip: rowName(c), rule: openers(there(c, all)).length > 1 || gate(there(c, all)).must.length ? rule(c) : "", rx: (map.boxes.get(c.id)?.x ?? 0) + RULE.x, ry: (map.boxes.get(c.id)?.y ?? 0) - RULE.y })),
    panel,
    ways,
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
