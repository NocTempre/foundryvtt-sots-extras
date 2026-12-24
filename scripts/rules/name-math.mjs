/**
 * True names, and what a glyph takes to pass. Pure, so the unit tests check
 * them without Foundry.
 */
import { whole } from "../numbers.mjs";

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
 * What a glyph of this power comes to: the level of what it does, and the
 * Difficulties to spot it, to pass it for a
 * scene, and to undo it. One is left out while its rule is unset.
 * @param {number} power
 * @param {{glyphLevel?: number, glyphSpot?: number, glyphBypass?: number, glyphDisarm?: number}} rules
 * @returns {{key: "level"|"spot"|"bypass"|"disarm", n: number}[]}
 */
export function glyphTests(power, { glyphLevel, glyphSpot, glyphBypass, glyphDisarm }) {
  const more = whole(power);
  return /** @type {{key: "level"|"spot"|"bypass"|"disarm", n: number}[]} */ ([
    { key: "level", n: typeof glyphLevel === "number" ? Math.max(0, more - glyphLevel) : undefined },
    { key: "spot", n: glyphSpot },
    { key: "bypass", n: typeof glyphBypass === "number" ? glyphBypass + more : undefined },
    { key: "disarm", n: typeof glyphDisarm === "number" ? glyphDisarm + more : undefined },
  ].filter((x) => typeof x.n === "number"));
}
