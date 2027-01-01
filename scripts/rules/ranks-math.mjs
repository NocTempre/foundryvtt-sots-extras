/**
 * What an item does beyond its own numbers (core p. 136, 143-153), as a list
 * of rows the GM edits on it. Pure, so the unit tests check it
 * without Foundry. An ability is named by its registry key; a row's `from` may
 * be a whole group instead.
 *
 * - `counts`: while its box is pressed on, the ranks and points of `from` are those of `to` instead;
 * - `spends`: a point of `from` may be spent as one of `to`;
 * - `rank`: `n` ranks more in `to`, with no points;
 * - `points`: a use of it is worth `n` points of `to`;
 * - `repute`: while its box is pressed on, the hero's Repute is `n`, below 0 for low;
 * - `self`: a use of it puts the ready-made effect `what` on whoever has it;
 * - `target`: a use of it puts `what` on whoever is targeted;
 * - `opens`: it sets cover, or a use of it opens the hazards on a fire (`OPENS`).
 */

/** @typedef {"counts"|"spends"|"rank"|"points"|"repute"|"self"|"target"|"opens"} Kind */
/** @typedef {{kind: Kind, from: string, to: string, n: number, what?: string, test?: string, fire?: string}} Row what: an effect's key, or one of `OPENS`; test: the General ability tested first, or none; both on the kinds that need `what` alone; fire: on one that starts a fire, the key of what burns (tables/burns.mjs), or none */
/** @typedef {{key: string, group: string, rank: number}} Own one of a hero's abilities as the sheet has it */
/** @typedef {{own: number, lent: number, n: number, as: string, by: string[]}} Rank own: the hero's; lent: what items add; n: what it comes to; as: the ability it counts as instead; by: the items' names */

/** What each kind is filled in with. */
export const NEEDS = /** @type {Record<Kind, ("from"|"to"|"n"|"what")[]>} */ ({ counts: ["from", "to"], spends: ["from", "to"], rank: ["to", "n"], points: ["to", "n"], repute: ["n"], self: ["what"], target: ["what"], opens: ["what"] });
/** What an item may open: cover for its holder, a fire dampened, a fire started. */
export const OPENS = /** @type {const} */ (["cover", "damp", "burn"]);
/** The kinds that make the hero someone else, so they are pressed on and off; the rest of what lasts counts by itself. */
const TURNS = new Set(["counts", "repute"]);
export const turns = (/** @type {Row} */ row) => TURNS.has(row.kind);
export const KINDS = /** @type {Kind[]} */ (Object.keys(NEEDS));
const GROUP = "group:";
/** A group as a row's `from`. */
export const groupKey = (/** @type {string} */ name) => GROUP + name;
/** The group a row's `from` names, or "" for an ability. */
export const groupIn = (/** @type {string} */ from) => (from.startsWith(GROUP) ? from.slice(GROUP.length) : "");

/**
 * A row made whole.
 * @param {any} row
 * @returns {Row}
 */
export function wholeRow(row) {
  const kind = KINDS.find((k) => k === row?.kind) ?? KINDS[0];
  const n = Math.trunc(Number(row?.n ?? 1)) || 0;
  return { kind, from: String(row?.from ?? ""), to: String(row?.to ?? ""), n: kind === "repute" ? n : Math.max(0, n), ...(NEEDS[kind].includes("what") ? { what: String(row?.what ?? ""), test: String(row?.test ?? "") } : {}), ...(kind === "opens" && row?.what === "burn" ? { fire: String(row?.fire ?? "") } : {}) };
}

/** Whether a row says all its kind needs; one still being filled in does nothing. */
export const complete = (/** @type {Row} */ row) => NEEDS[row.kind].every((k) => Boolean(row[k])) && (!NEEDS[row.kind].includes("from") || row.from !== row.to);

/**
 * Whether a row is about an ability.
 * @param {Row} row
 * @param {string} key
 * @param {string} group the ability's
 */
export const takes = (row, key, group) => row.to !== key && (row.from === key || (groupIn(row.from) !== "" && groupIn(row.from) === group));

/**
 * What each of a hero's Investigative abilities comes to with the hero's items.
 * Lent ranks come first, so an ability that counts as another takes them along;
 * nothing counts on from there.
 * @param {Own[]} own
 * @param {(Row & {by: string})[]} rows
 * @returns {Record<string, Rank>}
 */
export function reckon(own, rows) {
  /** @type {Record<string, Rank>} */
  const out = {};
  const at = (/** @type {string} */ key) => (out[key] ??= { own: 0, lent: 0, n: 0, as: "", by: [] });
  for (const { key, rank } of own) if (key) at(key).own = Math.max(at(key).own, rank);
  for (const { to, n, by } of rows.filter((r) => r.kind === "rank")) {
    at(to).lent += n;
    at(to).by.push(by);
  }
  for (const { key, group } of own) {
    const row = key ? rows.find((r) => r.kind === "counts" && takes(r, key, group)) : undefined;
    if (!row || at(key).as) continue;
    at(key).as = row.to;
    at(key).by.push(row.by);
  }
  for (const { as } of Object.values(out)) if (as) at(as);
  for (const [key, it] of Object.entries(out)) it.n = (it.as ? 0 : it.own + it.lent) + Object.values(out).filter((x) => x.as === key).reduce((sum, x) => sum + x.own + x.lent, 0);
  return out;
}
