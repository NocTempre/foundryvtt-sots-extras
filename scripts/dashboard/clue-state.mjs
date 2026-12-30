/**
 * The GM dashboard's clue logic: which clues show, who at the table can find
 * each, and which core clues a scene still owes. Pure, so the unit tests check
 * it without Foundry.
 */
import { escPlain } from "../text.mjs";
import { mayHold } from "../find.mjs";

/** @typedef {import("../importer/clues.mjs").Clue} Clue */
/** @typedef {import("../importer/clues.mjs").Section} Section */
/**
 * @typedef {object} Hero a hero at the table, as the dashboard reads them
 * @property {string} id the actor's id
 * @property {string} name the name the table knows them by
 * @property {Record<string, number>} ratings each ability's rating by its sheet key
 * @property {Record<string, number>} [least] the hero's General abilities alone, by the same key: the rating each needs before it finds a clue
 * @property {string[]} allies the Allegiances the hero is for, by their journal entries' uuids
 * @property {Record<string, number>} [allyRanks] the hero's rank in each of those Allegiances, by the same uuid
 * @property {Record<string, string>} [halls] what the party's sanctum lends the hero, by ability key or uuid, and where it works
 */
/** @typedef {Partial<Record<string, {by?: string, kept?: boolean}>>} Found the clues found so far, by id: who found it first, and whether it was kept back from the table then */

/**
 * Whether a clue is kept back: all the copies its finders hold are, or with none left, it was when it was found, or it is for some of the heroes.
 * @param {boolean[]} copies whether each one is
 * @param {string[]|undefined} meant
 * @param {{kept?: boolean}|undefined} mark
 */
export const keptBack = (copies, meant, mark) => (copies.length ? copies.every(Boolean) : Boolean(mark?.kept || meant?.length));

/**
 * What a clue answers after a press on what the players see of it: the other answer than the table's, then the table's own for good, then whatever the table says.
 * @param {boolean|null} own
 * @param {boolean} table
 * @returns {boolean|null}
 */
export const answerAfter = (own, table) => {
  if (own === null) return !table;
  return own === table ? null : table;
};

/** The rating a clue asks of an ability. */
const rankOf = (/** @type {Clue} */ c) => Math.max(1, c.rank ?? 1);

/** Whether a hero is good enough at an ability to find anything with it: a General one asks for more than a rank (core p. 52). */
export const finds = (/** @type {Hero} */ h, /** @type {string} */ k) => (h.ratings[k] ?? 0) >= Math.max(1, h.least?.[k] ?? 1);

/** Whether a clue is this hero's to find: some are for one hero, or a few. */
export const isFor = (/** @type {Clue} */ c, /** @type {Hero} */ h) => !c.meant?.length || c.meant.includes(h.id);

/** Whether a hero holds an ability well enough to find a clue with it. */
export const holds = (/** @type {Hero} */ h, /** @type {string} */ k, /** @type {Clue} */ c) => isFor(c, h) && finds(h, k) && (h.ratings[k] ?? 0) >= rankOf(c);

/**
 * A clue's two halves. One anyone finds, with no lead of its own, is all
 * lead: there is nothing more to ask.
 * @param {Clue} clue
 * @returns {{lead: string, learn: string}}
 */
export function halves(clue) {
  const lead = (clue.lead ?? "").trim();
  const text = clue.text.trim();
  return clue.general && !lead ? { lead: text, learn: "" } : { lead, learn: text };
}

/** Whether a clue is all lead, so that having its lead is having found it. */
export const allLead = (/** @type {Clue} */ clue) => clue.general && !(clue.lead ?? "").trim();

/**
 * The clues that open a clue; none for one open from the start.
 * @param {Clue} clue
 * @returns {string[]}
 */
export const openers = (clue) => [...new Set([clue.after ?? "", ...(clue.also ?? [])].filter(Boolean))];

/**
 * A clue without the openers the adventure no longer has: it waits on the
 * rest, and shows from the start only when none are left.
 * @template {Clue} C
 * @param {C} clue
 * @param {Map<string, any>} all the adventure's clues by id
 * @returns {C}
 */
export function there(clue, all) {
  const by = openers(clue);
  return by.every((id) => all.has(id)) ? clue : { ...clue, ...openersFrom(by.filter((id) => all.has(id)), clue) };
}

/**
 * What it takes to open a clue: every mandatory opener, and so many of the
 * optional ones. An opener is optional and one of them is enough, unless the
 * GM says otherwise.
 * @param {Clue} clue
 * @returns {{must: string[], any: string[], least: number, need: number}} least: the fewest optional ones that can be asked for
 */
export function gate(clue) {
  const by = openers(clue);
  const must = by.filter((id) => clue.must?.includes(id));
  const any = by.filter((id) => !must.includes(id));
  const least = must.length ? 0 : 1;
  return { must, any, least, need: Math.min(any.length, Math.max(least, clue.need ?? 1)) };
}

/**
 * Whether a clue opens, by a test of each clue that may open it.
 * @param {Clue} clue
 * @param {(id: string) => boolean} has
 */
export function opensBy(clue, has) {
  const { must, any, need } = gate(clue);
  let left = need;
  return must.every(has) && (!left || any.some((id) => has(id) && !--left));
}

/** Whether nothing leads to a clue since the one that did was deleted: it waits until something does again. */
export const isAdrift = (/** @type {Clue} */ clue) => Boolean(clue.adrift) && !openers(clue).length;

/**
 * Whether a clue is there to be found: nothing need open it, or enough of those that do are found.
 * @param {Clue} clue
 * @param {Found} found
 */
export const isOpen = (clue, found) => !isAdrift(clue) && opensBy(clue, (id) => id in found);

/**
 * The openers to store for the clues the GM picked: the one that was first
 * stays first, and one no longer picked is no longer mandatory.
 * @param {string[]} picked
 * @param {{after?: string, must?: string[]}} was what the clue stored before
 * @returns {{after: string, also: string[], must: string[]}}
 */
export function openersFrom(picked, was) {
  const first = picked.find((id) => id === was.after) ?? picked.at(0) ?? "";
  return { after: first, also: picked.filter((id) => id !== first), must: (was.must ?? []).filter((id) => picked.includes(id)) };
}

/**
 * Why a clue could never open, if it could not: every clue that opens it is
 * gone from the adventure, what it needs leads only back round to itself, or
 * nothing leads there since the one that did was deleted.
 * @param {Clue} clue
 * @param {Map<string, Clue>} all the adventure's clues by id
 * @returns {"gone"|"loop"|"adrift"|undefined}
 */
export function stuck(clue, all) {
  if (isAdrift(clue)) return "adrift";
  if (!openers(clue).length) return undefined;
  if (!openers(there(clue, all)).length) return "gone";
  /** @type {(c: Clue, seen: Set<string>) => boolean} */
  const starts = (c, seen) => opensBy(there(c, all), (id) => {
    const o = all.get(id);
    return Boolean(o) && !seen.has(id) && starts(/** @type {Clue} */ (o), new Set([...seen, id]));
  });
  return starts(clue, new Set([clue.id])) ? undefined : "loop";
}

/** The clues that can come up at all, by id: from those open at the start, on by what opens what. */
function comingUp(/** @type {Clue[]} */ clues) {
  /** @type {Set<string>} */
  const has = new Set();
  for (let was = -1; was < has.size;) {
    was = has.size;
    for (const c of clues) if (!has.has(c.id) && !isAdrift(c) && opensBy(c, (id) => has.has(id))) has.add(c.id);
  }
  return has;
}

/**
 * What goes with a clue when it is deleted: its links on the clues it opens,
 * and with them every clue and scene that nothing leads to any more.
 * @param {string} key the clue's id
 * @param {Clue[]} clues every clue of the adventure
 * @returns {{leads: number, changes: {id: string, after: string, also: string[], must: string[], adrift: boolean}[], lost: Clue[], scenes: number[]}} leads: the links it takes along; lost: nobody could reach these any more; scenes: by number, those only it led to
 */
export function goneWith(key, clues) {
  const gone = clues.find((c) => c.id === key);
  const rest = clues.filter((c) => c.id !== key);
  const changes = rest.filter((c) => openers(c).includes(key)).map((c) => {
    const by = openers(c).filter((id) => id !== key);
    return { id: c.id, ...openersFrom(by, c), adrift: !by.length };
  });
  const left = rest.map((c) => ({ ...c, ...changes.find((x) => x.id === c.id) }));
  const [before, after] = [comingUp(clues), comingUp(left)];
  const led = [...new Set(gone?.scenes ?? [])];
  return {
    leads: changes.length + led.length + (gone?.beats ?? []).length,
    changes,
    lost: rest.filter((c) => before.has(c.id) && !after.has(c.id)),
    scenes: led.filter((n) => !rest.some((c) => c.scenes?.includes(n))),
  };
}

/**
 * An adventure's scenes with no follow-up waiting on a clue that is gone, and every one that could never show freed and marked.
 * @template {{sections: {clues: any[]}[]}} S
 * @param {S[]} scenes
 * @returns {S[]}
 */
export function settled(scenes) {
  const all = new Map(scenes.flatMap((x) => x.sections.flatMap((y) => y.clues)).map((c) => [c.id, c]));
  return scenes.map((x) => ({ ...x, sections: x.sections.map((y) => ({ ...y, clues: y.clues.map((c) => {
    const broken = stuck(c, all);
    return broken ? { ...c, after: "", also: [], broken } : there(c, all);
  }) })) }));
}

/**
 * What a clue lacks to be found in play as printed, each by the name its text has.
 * @param {Clue & {unlinked?: string[]}} clue
 * @param {{all: Map<string, Clue>, names: Record<string, string>, placed: boolean, heroes: Hero[]}} at
 * @returns {string[]}
 */
export function gapsOf(clue, { all, names, placed, heroes }) {
  const nobody = !clue.general && !clue.abilities.length && !clue.allegiances.length;
  const unknown = [...clue.abilities, ...clue.allegiances].some((k) => !names[k]);
  return [
    !clue.text.trim() && !(clue.lead ?? "").trim() && "noText",
    nobody && "noFinder",
    clue.unlinked?.length && "unlinked",
    unknown && "unknown",
    stuck(clue, all),
    !placed && "noBeat",
    clue.core && !nobody && !unknown && heroes.length && !reachable(clue, heroes) && "noOne",
  ].filter((x) => typeof x === "string");
}

/**
 * The leads the table has for nothing: those anyone finds, with something to
 * say and no condition on it, each given once, so one the GM takes back stays back.
 * @param {Clue[]} clues the clues showing in the beats the table is at
 * @param {Found} found
 * @param {string[]} given the ids given before
 */
export const freeLeads = (clues, found, given) => clues.filter((c) => allLead(c) && !c.meant?.length && c.showFound !== false && !c.note && c.text.trim() && !(c.id in found) && !given.includes(c.id));

/**
 * What a hero's look with one ability or Allegiance finds: clues to give, and
 * those the GM decides, with a condition on them or an ability of someone else's needed too.
 * @param {Hero} hero
 * @param {string} key an ability's key, or `ally:` and an Allegiance's uuid
 * @param {Clue[]} clues the clues showing in the beats the table is at
 * @param {Found} found
 * @param {Clue[]} [owed] the scene's core clues still to find, where the ability is a wild card: the GM may give any one of them for it
 * @returns {{gives: Clue[], asks: Clue[]}}
 */
export function lookWith(hero, key, clues, found, owed = []) {
  const reached = (heroOffers(hero, clues, found, {}).find((o) => o.key === key && key !== "general")?.clues ?? []).map((x) => x.clue);
  const free = (/** @type {Clue} */ c) => !c.note && Boolean(c.text.trim()) && (key.startsWith("ally:") || !c.together || c.abilities.every((k) => holds(hero, k, c)));
  const gives = reached.filter(free);
  const wild = finds(hero, key) && gives.every((c) => !c.core) ? owed.filter((c) => isFor(c, hero) && !reached.includes(c)) : [];
  return { gives, asks: [...reached.filter((c) => !free(c)), ...wild] };
}

/**
 * The clues a section shows: a follow-up shows once enough of the clues that open it are found.
 * @param {Section} section
 * @param {Found} found
 */
export function visibleClues(section, found) {
  return section.clues.filter((c) => isOpen(c, found));
}

/**
 * Who at the table can find a clue, and by what: the highest rank first, of
 * the heroes and of each one's ways, and the table's own order where they are
 * level. A General ability, rated on a longer scale, comes after every rank.
 * Anyone finds a General lead.
 * @param {Clue} clue
 * @param {Hero[]} heroes
 * @param {Partial<Record<string, string>>} names each ability's name by its key and each Allegiance's by its uuid, to show
 * @returns {{id: string, name: string, ways: {key: string, name: string, rank: number, general: boolean}[]}[]}
 */
export function finders(clue, heroes, names) {
  if (clue.general) return heroes.filter((h) => isFor(clue, h)).map((h) => ({ id: h.id, name: h.name, ways: [] }));
  const way = (/** @type {Hero} */ h) => (/** @type {string} */ key) => ({ key, name: h.halls?.[key] ?? names[key] ?? key, rank: mayHold(h.ratings, key) ?? h.allyRanks?.[key] ?? 1, general: key in (h.least ?? {}) });
  const best = (/** @type {{general: boolean, rank: number}} */ a, /** @type {{general: boolean, rank: number}} */ b) => Number(a.general) - Number(b.general) || b.rank - a.rank;
  return heroes
    .map((h) => ({
      id: h.id,
      name: h.name,
      ways: [...clue.abilities.filter((k) => holds(h, k, clue)), ...clue.allegiances.filter((k) => isFor(clue, h) && h.allies.includes(k))].map(way(h)).sort(best),
    }))
    .filter((f) => f.ways.length)
    .sort((a, b) => best(a.ways[0], b.ways[0]));
}

/**
 * How many of an adventure's clues each hero has found, by the hero's id.
 * @param {Iterable<Clue>} clues
 * @param {(clue: Clue) => string[]} findersOf the heroes who found a clue, by id
 * @returns {Record<string, number>}
 */
export function foundBy(clues, findersOf) {
  /** @type {Record<string, number>} */
  const count = {};
  for (const by of [...clues].flatMap(findersOf)) count[by] = (count[by] ?? 0) + 1;
  return count;
}

/**
 * Whether a clue the abilities find together can be found: each ability by
 * someone at the table, not necessarily the same hero.
 * @param {Clue} clue
 * @param {Hero[]} heroes
 */
export function reachable(clue, heroes) {
  if (clue.general) return heroes.some((h) => isFor(clue, h));
  if (clue.together) return clue.abilities.every((k) => heroes.some((h) => holds(h, k, clue)));
  return clue.abilities.some((k) => heroes.some((h) => holds(h, k, clue))) || clue.allegiances.some((k) => heroes.some((h) => isFor(clue, h) && h.allies.includes(k)));
}

/**
 * The core clues a scene shows and has not given, while it has given none:
 * one is enough to move on. With them, the wild cards at the table that can
 * still give one.
 * @param {Section[]} sections
 * @param {Found} found
 * @param {Hero[]} heroes
 * @param {string[]} wild the abilities that find a core clue in any scene, by key
 * @param {Record<string, string>} names
 * @returns {{missing: Clue[], wild: {name: string, via: string}[]}|null} null when nothing is owed
 */
export function coreOwed(sections, found, heroes, wild, names) {
  if (sections.some((s) => s.clues.some((c) => c.core && c.id in found))) return null;
  const missing = sections.flatMap((s) => visibleClues(s, found)).filter((c) => c.core);
  if (!missing.length) return null;
  const cards = heroes.flatMap((h) => wild.filter((k) => finds(h, k)).map((k) => ({ name: h.name, via: names[k] ?? k })));
  return { missing, wild: cards };
}

/**
 * What the players may try in a scene: each ability someone at the table
 * holds that would find a clue still unfound there, with those heroes, and for each hero the
 * first such ability they hold. Only ability names leave the GM's seat, never
 * the clues.
 * @param {Section[]} sections
 * @param {Found} found
 * @param {Hero[]} heroes
 * @param {Record<string, string>} names
 * @returns {{tries: {key: string, name: string, who: string}[], hints: Record<string, string>}}
 */
export function tries(sections, found, heroes, names) {
  const open = sections.flatMap((x) => visibleClues(x, found)).filter((c) => !c.general && !(c.id in found));
  const keys = [...new Set(open.flatMap((c) => c.abilities))];
  /** @type {Record<string, string>} */
  const hints = {};
  const list = keys.flatMap((key) => {
    const holders = heroes.filter((h) => open.some((c) => c.abilities.includes(key) && holds(h, key, c)));
    for (const h of holders) hints[h.id] ??= names[key] ?? key;
    return holders.length ? [{ key, name: names[key] ?? key, who: holders.map((h) => h.name).join(", ") }] : [];
  });
  return { tries: list, hints };
}

/**
 * What one hero can bring to a beat: each ability they hold and each
 * Allegiance they are for that reaches a clue still unfound, with those
 * clues; then the General leads, which anyone finds. A clue found by abilities
 * together names the others it still needs.
 * @param {Hero} hero
 * @param {Clue[]} clues the beat's visible clues
 * @param {Found} found
 * @param {Record<string, string>} names
 * @returns {{key: string, name: string, rating: number|null, clues: {clue: Clue, needs: string[]}[]}[]}
 */
export function heroOffers(hero, clues, found, names) {
  const open = clues.filter((c) => !(c.id in found) && isFor(c, hero));
  /** @type {Map<string, {key: string, name: string, rating: number|null, clues: {clue: Clue, needs: string[]}[]}>} */
  const groups = new Map();
  const add = (/** @type {string} */ key, /** @type {string} */ name, /** @type {number|null} */ rating, /** @type {Clue} */ clue, /** @type {string[]} */ needs) => {
    if (!groups.has(key)) groups.set(key, { key, name, rating, clues: [] });
    groups.get(key)?.clues.push({ clue, needs });
  };
  for (const c of open) {
    if (c.general) continue;
    for (const k of c.abilities) {
      const rating = hero.ratings[k] ?? 0;
      if (holds(hero, k, c)) add(k, names[k] ?? k, rating, c, c.together ? c.abilities.filter((o) => o !== k).map((o) => names[o] ?? o) : []);
    }
    for (const k of c.allegiances) if (hero.allies.includes(k)) add(`ally:${k}`, names[k] ?? k, null, c, []);
  }
  const general = open.filter((c) => c.general);
  return [...groups.values(), ...(general.length ? [{ key: "general", name: "", rating: null, clues: general.map((clue) => ({ clue, needs: [] })) }] : [])];
}

/**
 * A beat's note as HTML, each person it names linked to their sheet: the
 * longest name first, so "Captain Mara Venn" wins over "Mara Venn", and
 * each name only where it stands as whole words. Paragraphs stay paragraphs.
 * @param {string} note the beat's note, as typed
 * @param {{uuid: string, name: string}[]} people the actors the note may name
 * @returns {string} HTML whose links Foundry's enricher turns into content links
 */
export function linkNames(note, people) {
  const named = people.filter((p) => p.name.trim().length > 2).sort((a, b) => b.name.length - a.name.length);
  const pattern = named.length ? new RegExp(`(?<![\\p{L}\\p{N}])(${named.map((p) => p.name.trim().replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")).join("|")})(?![\\p{L}\\p{N}])`, "gu") : null;
  const byName = new Map(named.map((p) => [p.name.trim(), p.uuid]));
  const line = (/** @type {string} */ text) => {
    if (!pattern) return escPlain(text);
    let out = "";
    let at = 0;
    for (const m of text.matchAll(pattern)) {
      out += `${escPlain(text.slice(at, m.index))}@UUID[${byName.get(m[1])}]{${escPlain(m[1])}}`;
      at = (m.index) + m[1].length;
    }
    return out + escPlain(text.slice(at));
  };
  return note
    .split(/\n{2,}/u)
    .filter((p) => p.trim())
    .map((p) => `<p>${line(p).replaceAll("\n", "<br>")}</p>`)
    .join("");
}
