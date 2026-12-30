/**
 * What an action changed, value by value: each as it was before, and as it is
 * after. An Undo writes the befores back, the last first, and touches nothing
 * else. Works on plain copies of what a document stores (undo.mjs).
 */

/** @typedef {{path: string, was?: any, now?: any, row?: string, field?: string, at?: number, under?: string}} Part one value; none for one that was not there; row: in the entry of a list with this id, of which field: the one value, or the entry whole; at: where an entry taken out stood; under: the highest thing around it that was not there either, which goes with the last of what is in it */

const isPlain = (/** @type {any} */ x) => Boolean(x) && typeof x === "object" && !Array.isArray(x);
const isList = (/** @type {any} */ x) => Array.isArray(x) && x.every((e) => isPlain(e) && typeof e.id === "string") && new Set(x.map((e) => e.id)).size === x.length;
const keysOf = (/** @type {any} */ a, /** @type {any} */ b) => [...new Set([...Object.keys(a), ...Object.keys(b)])];

/** Whether two values are stored alike. */
export function same(/** @type {any} */ a, /** @type {any} */ b) {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (isPlain(a) && isPlain(b)) return keysOf(a, b).every((k) => k in a === k in b && same(a[k], b[k]));
  return a === b;
}

const at = (/** @type {any} */ source, /** @type {string[]} */ keys) => keys.reduce((o, k) => (isPlain(o) ? o[k] : undefined), source);

/** The entries both lists have, in the order of the first. */
const shared = (/** @type {any[]} */ a, /** @type {any[]} */ b) => a.filter((e) => b.some((x) => x.id === e.id)).map((e) => e.id);

/** What changed from one list to the next, entry by entry: those taken out from the last, then those put in, then the rest. */
function rows(/** @type {string} */ path, /** @type {any[]} */ was, /** @type {any[]} */ now) {
  const had = new Map(was.map((e) => [e.id, e]));
  return [
    ...was.map((e, i) => ({ path, row: e.id, was: e, at: i })).filter((c) => now.every((e) => e.id !== c.row)).reverse(),
    ...now.filter((e) => !had.has(e.id)).map((e) => ({ path, row: e.id, now: e })),
    ...now.filter((e) => had.has(e.id)).flatMap((e) => keysOf(had.get(e.id), e).filter((k) => !same(had.get(e.id)[k], e[k])).map((field) => ({ path, row: e.id, field, was: had.get(e.id)[field], now: e[field] }))),
  ];
}

/** @returns {Part[]} */
function parts(/** @type {string} */ path, /** @type {any} */ was, /** @type {any} */ now) {
  if (same(was, now)) return [];
  if (isPlain(was) && isPlain(now) && keysOf(was, now).every((k) => !k.includes("."))) return keysOf(was, now).flatMap((k) => parts(`${path}.${k}`, was[k], now[k]));
  if (isList(was) && isList(now) && same(shared(was, now), shared(now, was))) return rows(path, was, now);
  return [{ path, was, now }];
}

/** The highest thing around a value that is not there, by its path; none for a value something stands around. */
function around(/** @type {any} */ source, /** @type {string[]} */ keys) {
  const none = keys.findIndex((_, i) => at(source, keys.slice(0, i + 1)) === undefined);
  return none >= 0 && none < keys.length - 1 ? { under: keys.slice(0, none + 1).join(".") } : {};
}

/** A value as it stands, before something whose writes nobody can wait for. */
export const asNow = (/** @type {any} */ source, /** @type {string} */ path) => ({ path, was: at(source, path.split(".")), ...around(source, path.split(".")) });

/**
 * What changed at some paths of what a document stores.
 * @param {any} old
 * @param {any} next
 * @param {string[]} paths
 * @returns {Part[]}
 */
export function written(old, next, paths) {
  return paths.flatMap((path) => {
    const keys = path.split(".");
    const [was, now] = [at(old, keys), at(next, keys)];
    if (was !== undefined || now === undefined) return parts(path, was, now);
    // a list's first entries are entries like those that come later
    const list = isList(now) && now.length > 0;
    const under = { ...(list ? { under: path } : {}), ...around(old, keys) };
    return (list ? rows(path, [], now) : [{ path, now }]).map((c) => ({ ...c, ...under }));
  });
}

/** One entry of a list as it was before; what is no longer in the list stays out of it. */
function rowBack(/** @type {any[]} */ list, /** @type {Part} */ { row, field, was, at: place = list.length }) {
  const i = list.findIndex((e) => e.id === row);
  if (field) {
    if (i < 0) return;
    if (was === undefined) Reflect.deleteProperty(list[i], field);
    else list[i][field] = structuredClone(was);
  } else if (was === undefined) {
    if (i >= 0) list.splice(i, 1);
  } else list.splice(i < 0 ? place : i, i < 0 ? 0 : 1, structuredClone(was));
}

/** Takes away what a change made around its value, once nothing is left in it. */
function prune(/** @type {any} */ source, /** @type {string[]} */ keys, /** @type {number} */ from) {
  for (let n = keys.length; n >= from; n--) {
    const [parent, key] = [at(source, keys.slice(0, n - 1)), keys[n - 1]];
    const value = parent?.[key];
    if (value !== undefined && (typeof value !== "object" || Object.keys(value ?? {}).length > 0)) return;
    if (isPlain(parent)) Reflect.deleteProperty(parent, key);
  }
}

/**
 * What a document stores, with every value of a record as it was before; what
 * was in something that is gone since stays gone.
 * @param {any} source
 * @param {Part[]} changes in the order they were made
 * @returns {any} a copy
 */
export function before(source, changes) {
  const copy = structuredClone(source);
  for (const c of changes.toReversed()) {
    const keys = c.path.split(".");
    const [parent, key] = [at(copy, keys.slice(0, -1)), String(keys.at(-1))];
    if (!isPlain(parent)) continue;
    if (c.row === undefined) {
      if (c.was === undefined) Reflect.deleteProperty(parent, key);
      else parent[key] = structuredClone(c.was);
    } else {
      if (!c.field && c.was !== undefined) parent[key] ??= [];
      if (Array.isArray(parent[key])) rowBack(parent[key], c);
    }
    if (c.under) prune(copy, keys, c.under.split(".").length);
  }
  return copy;
}

/**
 * The update that makes what a document stores into something else.
 * @param {any} from
 * @param {any} to
 * @param {() => unknown} gone what an update gives a key that is to go
 * @returns {Record<string, unknown>} nested; empty where they are alike
 */
export const updateTo = (from, to, gone) => Object.fromEntries(keysOf(from, to).filter((k) => !same(from[k], to[k])).map((k) => {
  if (to[k] === undefined) return [k, gone()];
  return [k, isPlain(from[k]) && isPlain(to[k]) ? updateTo(from[k], to[k], gone) : to[k]];
}));
