/**
 * The ranks and points of a hero's Investigative abilities as the items they
 * have on make them (core p. 136, 143-148). The rows are on the item
 * (ranks-math.mjs), and nothing is written to the hero: taking the item off is
 * all it takes. Whatever asks what a hero can do with an ability asks here;
 * building and advancing a hero read the sheet's own ranks.
 */
import { ability, abilityKey } from "../sheet/abilities.mjs";
import { abilityOf, groupOf, placeOf } from "../sheet/ability-groups.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { groupIn, reckon, takes } from "./ranks-math.mjs";
import { hallRanks } from "./halls.mjs";
import { ranksOn, rowsOn } from "./worn.mjs";
import { words } from "../text.mjs";
import { int } from "../numbers.mjs";

/** @typedef {import("./ranks-math.mjs").Rank} Rank */
/** @typedef {{key: string, rank: number|null, by: string, n?: number}} Way what a point may be spent as: the ability's key, the ranks its effects are reckoned by, and the item that lets it, "" for the ability itself; n: the most points, where an item gives them */

const t = words("Ranks");

const isInvestigative = (/** @type {any} */ item) => item?.type === "investigativeAbility";
const itemsOf = (/** @type {any} */ actor) => /** @type {any[]} */ ([...(actor?.items ?? [])]);

/** The rows of an actor's items that count now. */
const rowsNow = (/** @type {any} */ actor) => itemsOf(actor).flatMap((i) => rowsOn(i).map((r) => ({ ...r, by: String(i.name) })));

/**
 * What each of an actor's Investigative abilities comes to now, by key.
 * @param {any} actor
 * @returns {Partial<Record<string, Rank>>}
 */
export const ranksNow = (actor) => reckon(itemsOf(actor).filter(isInvestigative).map((i) => ({ key: abilityKey(i, MODULE_ID), group: groupOf(i), rank: int(i.system.rating) })), rowsNow(actor));

/** An actor's ranks in one ability now. */
export const rankOf = (/** @type {any} */ actor, /** @type {string} */ key) => ranksNow(actor)[key]?.n ?? 0;

/** What an ability is called: an actor's own word for it, else the printed one. */
export const nameOf = (/** @type {any} */ actor, /** @type {string} */ key) => String(abilityOf(actor, key)?.name ?? ability(key)?.name ?? key);

/**
 * What a point of an ability may be spent as, first what it is without a choice.
 * @param {any} item an Investigative ability
 * @returns {Way[]}
 */
export function waysOf(item) {
  const actor = item?.parent;
  const own = abilityKey(item, MODULE_ID);
  const rows = own && isInvestigative(item) ? rowsNow(actor) : [];
  const now = ranksNow(actor);
  // someone with no rank of their own has the sanctum's while they are in it
  const rank = (/** @type {string} */ key) => [now[key]?.n ?? 0, int(item?.system?.rating), hallRanks(actor).find((h) => h.key === key)?.rank ?? 0].find((n) => n > 0) ?? null;
  const forced = rows.find((r) => r.kind === "counts" && takes(r, own, groupOf(item)));
  const first = forced ? { key: forced.to, rank: rank(forced.to), by: forced.by } : { key: own, rank: rank(own), by: "" };
  const group = forced ? (placeOf(forced.to)?.group ?? "") : groupOf(item);
  const others = rows.filter((r) => r.kind === "spends" && takes(r, first.key, group)).map((r) => ({ key: r.to, rank: rank(r.to), by: r.by }));
  return [first, ...others.filter((w, i) => others.findIndex((x) => x.key === w.key) === i)];
}

/**
 * What a use of an item is worth in points.
 * @param {any} item
 * @returns {Way[]}
 */
export const givenBy = (item) => ranksOn(item).filter((r) => r.kind === "points").map((r) => ({ key: r.to, rank: rankOf(item.parent, r.to) || r.n, by: "", n: r.n }));

/**
 * The ability a hero pays a point of another with: that one itself where it has points, else one an item lets stand in for it.
 * @param {any} actor
 * @param {string} key
 * @param {number} [least] the points it has to have
 * @returns {any} an ability item with points, or null
 */
export function payerOf(actor, key, least = 1) {
  const all = itemsOf(actor).filter((i) => isInvestigative(i) && int(i.system.pool) >= least).map((i) => ({ i, ways: waysOf(i) }));
  return (all.find((x) => x.ways[0].key === key && !x.ways[0].by) ?? all.find((x) => x.ways[0].key === key) ?? all.find((x) => x.ways.some((w) => w.key === key)))?.i ?? null;
}

/** The way an ability's point stands in for one of another; what it is without a choice where it does not. */
export const wayTo = (/** @type {any} */ item, /** @type {string} */ key) => waysOf(item).find((w) => w.key === key) ?? waysOf(item)[0];

/** The Repute an item gives while it is on, whatever the hero's Lifestyle; null without one. */
export function reputeWorn(/** @type {any} */ actor) {
  for (const item of itemsOf(actor)) {
    const row = rowsOn(item).find((r) => r.kind === "repute");
    if (row) return { item, n: row.n };
  }
  return null;
}

/**
 * What one of an item's rows changes, in words; "" for the kinds a use does.
 * @param {any} item
 * @param {import("./ranks-math.mjs").Row} r
 */
export function rowSays(item, r) {
  const name = (/** @type {string} */ key) => nameOf(item.parent, key);
  const from = groupIn(r.from) ? t("Any", { group: groupIn(r.from) }) : name(r.from);
  if (r.kind === "counts" || r.kind === "spends") return t(`Says.${r.kind}`, { from, to: name(r.to) });
  if (r.kind === "rank") return t("Says.rank", { to: name(r.to), n: r.n });
  return r.kind === "repute" ? t(r.n < 0 ? "Says.low" : "Says.high", { n: Math.abs(r.n) }) : "";
}

/**
 * What an item changes now, in words; "" where that is nothing. What a point may be spent as shows where it is spent.
 * @param {any} item
 */
export const wornSays = (item) => rowsOn(item).filter((r) => r.kind !== "spends").map((r) => rowSays(item, r)).filter(Boolean).join(", ");
