/**
 * True names, and what a glyph takes to pass. Pure, so the unit tests check
 * them without Foundry.
 */

const plain = (/** @type {unknown} */ s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * Whether one who wrote down these names, a line each and whatever else the
 * line says, knows this one.
 * @param {unknown} known
 * @param {unknown} own
 */
export function knows(known, own) {
  const name = plain(own);
  return Boolean(name) && String(known ?? "").split("\n").some((line) => ` ${plain(line)} `.includes(` ${name} `));
}

/**
 * The Difficulties a glyph of this power has: to spot it, to pass it for a
 * scene, and to undo it. One is left out while its rule is unset.
 * @param {number} power
 * @param {{glyphSpot?: number, glyphBypass?: number, glyphDisarm?: number}} rules
 * @returns {{key: "spot"|"bypass"|"disarm", n: number}[]}
 */
export function glyphTests(power, { glyphSpot, glyphBypass, glyphDisarm }) {
  const more = Math.max(0, Math.trunc(Number(power) || 0));
  return /** @type {{key: "spot"|"bypass"|"disarm", n: number}[]} */ ([
    { key: "spot", n: glyphSpot },
    { key: "bypass", n: typeof glyphBypass === "number" ? glyphBypass + more : undefined },
    { key: "disarm", n: typeof glyphDisarm === "number" ? glyphDisarm + more : undefined },
  ].filter((x) => typeof x.n === "number"));
}
