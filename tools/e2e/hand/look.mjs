/**
 * What an imported document holds, in names instead of ids, so a copy typed
 * by hand can be held to it. Runs in the GM's page and only reads.
 */

/**
 * @typedef {{group: string, uuid: string, name: string, features: string[]}} Import one imported document: `features` names each field the import filled
 * @typedef {any} Held
 */

/** The importer's own marks: how a second import finds and keeps what it wrote. Nothing at the table reads them. */
const MARKS = ["import", "imported", "said", "whole", "page", "article", "handout", "ability", "special", "npc", "abilities", "standIn", "unfilled"];

/**
 * A document as plain data: without ids, dates, order, folder, owner and name.
 * @param {[string, string[]]} args its uuid and the marks to leave out
 * @returns {Promise<Held>}
 */
async function read([uuid, marks]) {
  const F = /** @type {any} */ (foundry);
  const M = "sots-extras";
  const Item = F.documents.Item.implementation;
  const { doesBefore } = await import(new URL("/modules/sots-extras/scripts/rules/does-math.mjs", location.href).href);
  const name = (/** @type {string} */ u) => {
    const d = u ? F.utils.fromUuidSync(u, { strict: false }) : null;
    return d ? `[${d.name}]` : "";
  };
  const without = (/** @type {any} */ o, /** @type {string[]} */ ...keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
  const list = (/** @type {any} */ x) => (Array.isArray(x) ? x : Object.values(x ?? {}));
  const html = (/** @type {string|undefined} */ s) => {
    const box = document.createElement("div");
    box.innerHTML = (s ?? "").replace(/@UUID\[(?<id>[^\]]+)\]/gu, (_m, u) => `@UUID${name(u)}`);
    return box.innerHTML;
  };
  const sorted = (/** @type {any[]} */ items) => items.map((i) => JSON.stringify(i)).sort().map((s) => JSON.parse(s));
  const plain = (/** @type {any} */ doc, /** @type {any} */ pools) => {
    const whole = doc.toObject();
    let o = without(whole, "_id", "_stats", "sort", "folder", "ownership", "items", "pages", "effects", "flags");
    const own = without(whole.flags?.[M] ?? {}, ...marks);
    if (own.source) own.source = name(own.source);
    const poolsOf = (/** @type {any} */ x) => list(x).map((/** @type {any} */ p) => without(p, "id"));
    if (own.foe) own.foe = { ...own.foe, pools: poolsOf(own.foe.pools) };
    // another form keeps its attacks and specials as data: made whole, they read as items do
    if (own.foe?.forms) own.foe.forms = list(own.foe.forms).map((/** @type {any} */ f) => ({ name: f.name, ...(f.kept ? { kept: { ...f.kept, pools: poolsOf(f.kept.pools), items: sorted(f.kept.items.map((/** @type {any} */ i) => plain(new Item(i), list(f.kept.pools)))) } } : {}) }));
    // a list nobody filled in shows what an older version kept, or nothing
    if (o.system?.kind === "special") {
      o.system.does ??= doesBefore(o.system);
      // its list stands in for an older version's fields, and a book's own special only links to its namesake's list
      if (o.system.does.length) o.system = without(o.system, "round", "bonus", "damage", "tracks");
      if (!pools) delete own.source;
    }
    if (o.system?.ref) o.system.ref = name(o.system.ref);
    if (o.system?.pool && pools) o.system.pool = pools.find((/** @type {any} */ p) => p.id === o.system.pool)?.name ?? "[missing]";
    if (typeof o.system?.notes === "string" && doc.documentName === "Item") o.system.notes = html(o.system.notes);
    // a table's results, as its die finds them; one with no picture shows as Foundry's own icon, which a result made by hand is given
    if (Array.isArray(o.results)) o.results = o.results.map((/** @type {any} */ r) => ({ ...without(r, "_id", "_stats", "flags"), img: r.img ?? /** @type {any} */ (globalThis).CONFIG.RollTable.resultIcon, description: html(r.description) })).sort((/** @type {any} */ a, /** @type {any} */ b) => a.range[0] - b.range[0]);
    if (o.text) o.text = { content: html(o.text.content) };
    // a page's heading in the list is its journal's own, as its place there is
    if (doc.documentName === "JournalEntryPage") o = without(o, "title", "category");
    return { ...o, ...(Object.keys(own).length ? { own } : {}) };
  };
  const doc = await F.utils.fromUuid(uuid);
  const top = without(plain(doc, null), "name");
  const items = sorted([...(doc.items ?? [])].map((i) => plain(i, list(doc.getFlag(M, "foe")?.pools))));
  return { ...top, ...(doc.items ? { items } : {}), ...(doc.documentName === "JournalEntry" ? { pages: doc.pages.contents.map((/** @type {any} */ p) => plain(p, null)) } : {}) };
}

/** @returns {Promise<Held>} */
export const look = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ uuid) => page.evaluate(read, /** @type {[string, string[]]} */ ([uuid, MARKS]));

/** Every path at which a value stands, lists' places left out: what the import filled. */
export function filled(/** @type {any} */ value, at = "") {
  if (value === null || value === undefined || value === "" || value === 0 || value === false) return [];
  if (typeof value !== "object") return [at];
  return [...new Set(Object.entries(value).flatMap(([k, v]) => filled(v, Array.isArray(value) ? `${at}[]` : `${at}.${k}`)))];
}

/** The start of a value as JSON, which has nothing for one that is not there. */
const said = (/** @type {unknown} */ x) => (x === undefined ? "nothing" : JSON.stringify(x).slice(0, 160));

/** Each place two of them differ, as `path: import, hand`. */
export function differences(/** @type {any} */ want, /** @type {any} */ got, at = "") {
  // a field left out reads as its blank, 0 or false; null and false are two answers
  const none = (/** @type {unknown} */ x) => x === undefined || x === null || x === "";
  const off = (/** @type {unknown} */ x) => none(x) || x === 0 || x === false;
  if (want === got || (none(want) && none(got)) || (want === undefined && off(got)) || (got === undefined && off(want))) return [];
  const object = (/** @type {unknown} */ x) => x !== null && typeof x === "object";
  if (want === undefined && object(got)) return differences({}, got, at);
  if (got === undefined && object(want)) return differences(want, {}, at);
  if (!object(want) || !object(got)) return [`${at}: ${said(want)} | ${said(got)}`];
  return [...new Set([...Object.keys(want), ...Object.keys(got)])].flatMap((k) => differences(want[k], got[k], `${at}.${k}`));
}

/**
 * The fewest imports that between them fill every field the whole group fills: a type is proven by these.
 * @template {{features: string[]}} T
 * @param {T[]} all
 * @returns {T[]}
 */
export function cover(all) {
  const left = new Set(all.flatMap((x) => x.features));
  const out = [];
  while (left.size) {
    const best = all.toSorted((a, b) => b.features.filter((f) => left.has(f)).length - a.features.filter((f) => left.has(f)).length)[0];
    out.push(best);
    for (const f of best.features) left.delete(f);
  }
  return out;
}
