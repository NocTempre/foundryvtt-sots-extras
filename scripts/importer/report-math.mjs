/**
 * What the importer's report is made of: how far an import is, which rows a
 * new one replaces, and what a document held before the book's word went over
 * it. Pure, so the unit tests check it without Foundry.
 */
import { hash } from "../hash.mjs";
import { typeless } from "../sheet/art-math.mjs";
import { print } from "./keep-math.mjs";
import { isObject } from "./take-out-math.mjs";

/** @typedef {{path: string[], value?: unknown, is: string}} Was what stood at a path, no value: nothing did; is: a mark of what stands there after */
/** @typedef {{set: Was[], items: {id: string, set: Was[]}[], made: {id: string, is: string}[], gone: Record<string, unknown>[]}} Back set: the document's own values; items: those of its items; made: items to delete again; gone: items to make again */

/** What says nothing of a document's content. */
const NOISE = new Set(["_stats"]);

/** A short mark of a value, to tell later whether it still stands. A picture whose file has another type now is still that picture. */
export const mark = (/** @type {unknown} */ v) => hash(typeless(print(v)));

/** Whether a mark is this value's: up to 2026.12.23 a picture's file type was part of it. */
export const isMarkOf = (/** @type {string|undefined} */ left, /** @type {unknown} */ v) => left === mark(v) || left === hash(print(v));

/**
 * What stood where two versions of some data differ, as deep as they both go.
 * @param {Record<string, unknown>} before
 * @param {Record<string, unknown>} after
 * @param {string[]} [path]
 * @returns {Was[]}
 */
export function changesIn(before, after, path = []) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((key) => !NOISE.has(key)).flatMap((key) => {
    const at = [...path, key];
    const was = before[key];
    const is = after[key];
    if (isObject(was) && isObject(is)) return changesIn(was, is, at);
    if (print(was) === print(is)) return [];
    return [{ path: at, ...(was === undefined ? {} : { value: was }), is: mark(is) }];
  });
}

/** What an item's mark is made of: all of it but what Foundry notes of its making. */
const wholeItem = (/** @type {Record<string, unknown>} */ item) => Object.entries(item).filter(([key]) => !NOISE.has(key));

/**
 * The way back to what a document was.
 * @param {Record<string, unknown>} before its data, items and all
 * @param {Record<string, unknown>} after
 * @returns {Back}
 */
export function wayBack(before, after) {
  const { items: had = [], ...old } = /** @type {{items?: Record<string, unknown>[]}} */ (before);
  const { items: has = [], ...now } = /** @type {{items?: Record<string, unknown>[]}} */ (after);
  const byId = new Map(has.map((i) => [String(i._id), i]));
  const ids = new Set(had.map((i) => String(i._id)));
  return {
    set: changesIn(old, now),
    items: had.flatMap((i) => {
      const id = String(i._id);
      const other = byId.get(id);
      const set = other ? changesIn(i, other) : [];
      return set.length ? [{ id, set }] : [];
    }),
    made: [...byId].filter(([id]) => !ids.has(id)).map(([id, item]) => ({ id, is: mark(wholeItem(item)) })),
    gone: had.filter((i) => !byId.has(String(i._id))),
  };
}

/** What stands at a path. */
const standing = (/** @type {unknown} */ data, /** @type {string[]} */ path) => path.reduce((/** @type {any} */ v, key) => v?.[key], data);

/**
 * The part of a way back that nobody has written over since.
 * @param {Back} back
 * @param {Record<string, unknown>} now the document's data, items and all
 * @returns {Back}
 */
export function untouched(back, now) {
  const items = new Map((/** @type {{items?: Record<string, unknown>[]}} */ (now).items ?? []).map((i) => [String(i._id), i]));
  const stands = (/** @type {unknown} */ data) => (/** @type {Was} */ was) => isMarkOf(was.is, standing(data, was.path));
  return {
    set: back.set.filter(stands(now)),
    items: back.items.map((i) => ({ id: i.id, set: i.set.filter(stands(items.get(i.id))) })).filter((i) => items.has(i.id) && i.set.length),
    made: back.made.filter((i) => isMarkOf(i.is, wholeItem(items.get(i.id) ?? {}))),
    gone: back.gone.filter((i) => !items.has(String(i._id))),
  };
}

/**
 * The update that puts values back where they stood.
 * @param {{path: string[], value?: unknown}[]} set
 * @param {() => unknown} none what an update gives a key that is to go
 * @returns {Record<string, unknown>}
 */
export function updateOf(set, none) {
  /** @type {Record<string, unknown>} */
  const update = {};
  for (const was of set) {
    let branch = update;
    for (const key of was.path.slice(0, -1)) {
      branch[key] ??= {};
      branch = /** @type {Record<string, unknown>} */ (branch[key]);
    }
    branch[String(was.path.at(-1))] = "value" in was ? was.value : none();
  }
  return update;
}

/**
 * A report's rows with those of the sources just brought in again replaced: the
 * other sources' stay, but for one the new rows tell of too. Of two new rows on
 * the same thing the last one counts.
 * @template {{id: string, source: string}} T
 * @param {T[]} old
 * @param {string[]} sources
 * @param {T[]} fresh
 * @returns {T[]}
 */
export function replaced(old, sources, fresh) {
  const now = new Map(fresh.map((row) => [row.id, row]));
  return [...old.filter((row) => !sources.includes(row.source) && !now.has(row.id)), ...now.values()];
}

/**
 * How far an import is, from 0 to 100: each source counts for as many entries as it has.
 * @param {number[]} sizes
 * @param {number} at the source it is on; as many as there are once it is done
 * @param {number} part how much of that one is done, from 0 to 1
 */
export function percentOf(sizes, at, part) {
  const whole = sizes.reduce((sum, n) => sum + n, 0);
  const done = sizes.slice(0, at).reduce((sum, n) => sum + n, 0) + (sizes[at] ?? 0) * Math.min(1, Math.max(0, part));
  return whole ? Math.floor((100 * done) / whole) : 100;
}
