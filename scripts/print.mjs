/** Data as text, to tell whether two values are the same. Pure, so the unit tests check it without Foundry. */

/**
 * A value as one string, the same whatever order its keys were stored in.
 * @param {unknown} v
 * @returns {string}
 */
export function print(v) {
  if (Array.isArray(v)) return `[${v.map(print).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${JSON.stringify(k)}:${print(x)}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}
