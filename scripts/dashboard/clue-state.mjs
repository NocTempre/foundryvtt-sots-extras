/**
 * The GM dashboard's clue logic: which clues show, who at the table can find
 * each, and which core clues a scene still owes. Pure, so the unit tests check
 * it without Foundry.
 */

/** @typedef {import("../importer/clues.mjs").Clue} Clue */
/** @typedef {import("../importer/clues.mjs").Section} Section */
/**
 * @typedef {object} Hero a hero at the table, as the dashboard reads them
 * @property {string} id the actor's id
 * @property {string} name the name the table knows them by
 * @property {Record<string, number>} ratings each ability's rating by its sheet key
 * @property {string[]} allies the Allegiances the hero is for, by their journal entries' uuids
 */
/** @typedef {Record<string, {by?: string}>} Found the clues found so far, by id */

/**
 * The clues a section shows: a follow-up shows once the clue it follows is found.
 * @param {Section} section
 * @param {Found} found
 */
export function visibleClues(section, found) {
  return section.clues.filter((c) => !c.after || c.after in found);
}

/**
 * Who at the table can find a clue, and by what. Anyone finds a General lead.
 * @param {Clue} clue
 * @param {Hero[]} heroes
 * @param {Record<string, string>} names each ability's name by its key and each Allegiance's by its uuid, to show
 * @returns {{id: string, name: string, via: string[]}[]}
 */
export function finders(clue, heroes, names) {
  if (clue.general) return heroes.map((h) => ({ id: h.id, name: h.name, via: [] }));
  return heroes
    .map((h) => ({
      id: h.id,
      name: h.name,
      via: [...clue.abilities.filter((k) => (h.ratings[k] ?? 0) > 0).map((k) => names[k] ?? k), ...clue.allegiances.filter((k) => h.allies.includes(k)).map((k) => names[k] ?? k)],
    }))
    .filter((f) => f.via.length);
}

/**
 * Whether a clue the abilities find together can be found: each ability by
 * someone at the table, not necessarily the same hero.
 * @param {Clue} clue
 * @param {Hero[]} heroes
 */
export function reachable(clue, heroes) {
  if (clue.general) return heroes.length > 0;
  if (clue.together) return clue.abilities.every((k) => heroes.some((h) => (h.ratings[k] ?? 0) > 0));
  return clue.abilities.some((k) => heroes.some((h) => (h.ratings[k] ?? 0) > 0)) || clue.allegiances.some((k) => heroes.some((h) => h.allies.includes(k)));
}

/**
 * The core clues a scene shows and has not given yet, and the wild cards at
 * the table that can still give one.
 * @param {Section[]} sections
 * @param {Found} found
 * @param {Hero[]} heroes
 * @param {string[]} wild the abilities that find a core clue in any scene, by key
 * @param {Record<string, string>} names
 * @returns {{missing: Clue[], wild: {name: string, via: string}[]}|null} null when nothing is owed
 */
export function coreOwed(sections, found, heroes, wild, names) {
  const missing = sections.flatMap((s) => visibleClues(s, found)).filter((c) => c.core && !(c.id in found));
  if (!missing.length) return null;
  const cards = heroes.flatMap((h) => wild.filter((k) => (h.ratings[k] ?? 0) > 0).map((k) => ({ name: h.name, via: names[k] ?? k })));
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
  const keys = [...new Set(sections.flatMap((x) => visibleClues(x, found)).filter((c) => !c.general && !(c.id in found)).flatMap((c) => c.abilities))];
  /** @type {Record<string, string>} */
  const hints = {};
  const list = keys.flatMap((key) => {
    const holders = heroes.filter((h) => (h.ratings[key] ?? 0) > 0);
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
  const open = clues.filter((c) => !(c.id in found));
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
      if (rating > 0) add(k, names[k] ?? k, rating, c, c.together ? c.abilities.filter((o) => o !== k).map((o) => names[o] ?? o) : []);
    }
    for (const k of c.allegiances) if (hero.allies.includes(k)) add(`ally:${k}`, names[k] ?? k, null, c, []);
  }
  const general = open.filter((c) => c.general);
  return [...groups.values(), ...(general.length ? [{ key: "general", name: "", rating: null, clues: general.map((clue) => ({ clue, needs: [] })) }] : [])];
}

/**
 * A beat's note as HTML, each person it names linked to their sheet: the
 * longest name first, so "Captain Otto Barani" wins over "Otto Barani", and
 * each name only where it stands as whole words. Paragraphs stay paragraphs.
 * @param {string} note the beat's note, as typed
 * @param {{uuid: string, name: string}[]} people the actors the note may name
 * @returns {string} HTML whose links Foundry's enricher turns into content links
 */
export function linkNames(note, people) {
  const esc = (/** @type {string} */ s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const named = people.filter((p) => p.name.trim().length > 2).sort((a, b) => b.name.length - a.name.length);
  const pattern = named.length ? new RegExp(`(?<![\\p{L}\\p{N}])(${named.map((p) => p.name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\p{L}\\p{N}])`, "gu") : null;
  const byName = new Map(named.map((p) => [p.name.trim(), p.uuid]));
  const line = (/** @type {string} */ text) => {
    if (!pattern) return esc(text);
    let out = "";
    let at = 0;
    for (const m of text.matchAll(pattern)) {
      out += `${esc(text.slice(at, m.index))}@UUID[${byName.get(m[1])}]{${esc(m[1])}}`;
      at = (m.index ?? 0) + m[1].length;
    }
    return out + esc(text.slice(at));
  };
  return note
    .split(/\n{2,}/)
    .filter((p) => p.trim())
    .map((p) => `<p>${line(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}
