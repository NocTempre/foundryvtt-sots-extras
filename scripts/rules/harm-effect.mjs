/** What goes on hurting someone, as the effect that says so. */
import { putOn } from "./effects.mjs";
import { keyOf } from "../sheet/layout.mjs";
import { int } from "../numbers.mjs";
import { harmFormula } from "./harm-math.mjs";
import { esc, words } from "../text.mjs";

/** @typedef {import("./harm-math.mjs").Harm} Harm */

const t = words("Harm");

/** The id of the effect something leaves, which is there once for each thing. */
export const harmId = (/** @type {string} */ from) => `harm-${from}`;

/**
 * Puts on what goes on hurting someone.
 * @param {any} actor
 * @param {{from: string, name: string, icon?: string, harm: Harm, track?: "health"|"morale", bare?: boolean, out?: {difficulty: number, ability: string}, wakes?: number, test?: import("./called-test.mjs").Called}} what test: the one each round asks for; from: the thing's own id; out: the test that ends it; wakes: the Difficulty of a Morale test to make once it is over
 * @returns {Promise<any>} the effect
 */
export const putHarm = (actor, { from, name, icon = "icons/svg/poison.svg", harm, track = "health", bare = false, out, wakes = 0, test }) => {
  const whichLasts = () => {
    if (harm.rounds) return "removed";
    if (harm.long) return "adventure";
    return out || wakes ? "removed" : "scene";
  };
  return putOn(actor, {
    id: harmId(from), name, icon, stat: "harm", how: "add", n: null,
    lasts: whichLasts(),
    harm: { more: harm.more, adds: harm.adds, lower: harm.lower.map(keyOf) },
  }, { goes: { formula: harm.formula, left: harm.rounds, track, bare, ...(test ? { test } : {}) }, ...(out ? { difficulty: out.difficulty, ends: out.ability } : {}), ...(wakes ? { wakes } : {}) });
};

/** The burns the GM's table has, as a pick reads them. */
export const burnsOf = (/** @type {Record<string, any>[]} */ rows) => rows.filter((r) => String(r.name ?? "").trim()).map((r) => ({ key: String(r.key ?? ""), name: String(r.name), difficulty: int(r.difficulty), rounds: harmFormula(r.rounds), modifier: int(r.modifier) }));

/** A line for a board: what stays on whoever is in it. */
export const staysSays = (/** @type {string} */ n) => (n ? t("For", { n: esc(n) }) : t("Until"));
