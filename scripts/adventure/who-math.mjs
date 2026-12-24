/** The order people stand in on a scene's bar. Pure, so the unit tests check it without Foundry. */

/**
 * A list with one of its entries put before another, or last.
 * @param {string[]} list
 * @param {string} id
 * @param {string} before the entry it goes before; one that is not there puts it last
 * @returns {string[]}
 */
export function moved(list, id, before) {
  if (!list.includes(id) || id === before) return list;
  const rest = list.filter((x) => x !== id);
  const at = rest.indexOf(before);
  return at < 0 ? [...rest, id] : rest.toSpliced(at, 0, id);
}

/**
 * A list with some of its entries in a new order; the others keep their places.
 * @param {string[]} all
 * @param {string[]} order
 * @returns {string[]}
 */
export function slotted(all, order) {
  const known = order.filter((x) => all.includes(x));
  let next = 0;
  return all.map((x) => (known.includes(x) ? (known[next++] ?? x) : x));
}
