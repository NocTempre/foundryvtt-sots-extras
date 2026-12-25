/**
 * What a foe's special does, as the rows of its own list: each names one
 * thing, by how much and for how long. A row with no number has it asked for
 * when the special is used. Pure functions.
 */
import { textOf } from "../text.mjs";
import { NOW, changesOf } from "./effect-math.mjs";

/**
 * @typedef {{stat: string, n: number|null, lasts: string, of: string}} Does of: the key of the ability it is for, where it is for one
 * @typedef {{most: number, back: string}} Allowed how often a special can be used, 0 for no limit, and when its uses come back
 */

const HOLDS = ["always", "round", "fight", "scene", "adventure", "removed"];
const AFTER = ["once", "scene", "adventure", "removed"];
const NEXT = ["each", "eachScene"];
/** How long what is lent to another may last: also through the round after this one. */
const LENT = ["round", "next", "fight", "scene", "removed"];

/** What a row may do. stands: it holds without being used, whatever its length; how: the temporary effect it is; lasts: the lengths it may have, none where it is done at once; plain: it has no number; whom: who it is done to, where that is not the foe. */
const KINDS = /** @type {Record<string, {how?: string, lasts?: string[], plain?: boolean, stands?: boolean, whom?: "hero"|"ally"}>} */ ({
  stealth: { how: "add", lasts: HOLDS },
  stealthPaid: { how: "add", lasts: HOLDS, plain: true },
  alertness: { how: "add", lasts: HOLDS },
  thresholds: { how: "add", lasts: HOLDS },
  hitThreshold: { how: "add", lasts: HOLDS },
  moraleThreshold: { how: "add", lasts: HOLDS },
  armor: { how: "least", lasts: HOLDS },
  grit: { how: "least", lasts: HOLDS },
  damage: { how: "add", lasts: HOLDS },
  pierceArmor: { how: "add", lasts: HOLDS },
  pierceGrit: { how: "add", lasts: HOLDS },
  half: { how: "least", lasts: HOLDS, plain: true },
  halfHealth: { how: "least", lasts: HOLDS, plain: true },
  halfMorale: { how: "least", lasts: HOLDS, plain: true },
  untouched: { how: "least", lasts: HOLDS, plain: true },
  turnsArmor: { how: "least", lasts: HOLDS, plain: true },
  turnsGrit: { how: "least", lasts: HOLDS, plain: true },
  linger: { how: "least", lasts: HOLDS, plain: true },
  apart: { how: "least", lasts: HOLDS, plain: true },
  healHealth: { lasts: NEXT },
  healMorale: { lasts: NEXT },
  giveHealth: { whom: "ally" },
  giveMorale: { whom: "ally" },
  giveMalus: { whom: "ally" },
  giveArmor: { whom: "ally", lasts: LENT },
  giveGrit: { whom: "ally", lasts: LENT },
  loseHealth: { whom: "hero" },
  loseMorale: { whom: "hero" },
  openHealth: { whom: "hero", lasts: ["round", "fight", "scene", "removed"] },
  testHealth: { whom: "hero", lasts: AFTER },
  testMorale: { whom: "hero", lasts: AFTER },
  testRounds: {},
  failOut: { plain: true },
  dazed: { whom: "hero", lasts: ["round", "fight", "scene", "removed"], plain: true },
  possess: { plain: true },
  both: { plain: true },
  turn: { plain: true },
  guard: { whom: "ally", plain: true },
  form: { plain: true },
  maneuver: { stands: true },
  test: { stands: true },
  dice: {},
  chase: {},
});

export const DOES = Object.keys(KINDS);
/** Every length a row may have. */
export const LASTS = [...new Set(["", ...HOLDS, ...AFTER, ...NEXT, ...LENT])];
/** When uses come back. */
export const BACK = ["hand", "round", "fight", "scene", "adventure"];

const kind = (/** @type {string} */ stat) => KINDS[stat] ?? {};
export const lastsOf = (/** @type {string} */ stat) => kind(stat).lasts ?? [];
export const numbered = (/** @type {string} */ stat) => !kind(stat).plain;
/** Whether a row is for one ability: a test, a chase's, or the attack that possesses. */
export const forAbility = (/** @type {string} */ stat) => ["chase", "test", "possess"].includes(stat);
/** Who a row is done to, where that is not the foe itself. */
export const whomOf = (/** @type {string} */ stat) => kind(stat).whom ?? "";
/** How an effect's number counts: added, or at least that much. */
export const howOf = (/** @type {string} */ stat) => kind(stat).how ?? "add";
/** What an ally is lent for a while, and the effect it is; "" for any other kind. */
export const lentOf = (/** @type {string} */ stat) => {
  if (stat === "giveArmor") return "armor";
  return stat === "giveGrit" ? "grit" : "";
};
export const isEffect = (/** @type {string} */ stat) => Boolean(kind(stat).how);

/**
 * A row made whole: a length its kind has, and no number where it takes none.
 * @param {{stat?: unknown, n?: unknown, lasts?: unknown, of?: unknown}} row
 * @returns {Does}
 */
export function wholeRow(row) {
  const stat = DOES.includes(String(row.stat)) ? String(row.stat) : DOES[0];
  const lasts = lastsOf(stat);
  const n = textOf(row.n).trim() === "" || !Number.isFinite(Number(row.n)) ? null : Math.trunc(Number(row.n));
  return { stat, n: numbered(stat) ? n : null, lasts: lasts.includes(String(row.lasts)) ? String(row.lasts) : (lasts.find((x) => x === "round") ?? lasts.at(0) ?? ""), of: forAbility(stat) ? textOf(row.of) : "" };
}

/**
 * The rows the fields of an older version come to: what it raised for the round, what it added in a chase, the points it took.
 * @param {any} system
 * @returns {Does[]}
 */
export function doesBefore({ round, bonus, ability = "", damage, tracks }) {
  const fixed = Number(damage?.fixed) || 0;
  return [
    ...(round?.threshold ? [{ stat: "thresholds", n: round.threshold, lasts: "round" }] : []),
    ...(round?.half ? [{ stat: "half", lasts: "round" }] : []),
    ...(bonus ? [{ stat: "chase", n: bonus, of: ability }] : []),
    ...(fixed ? [...(tracks ?? [])].map((track) => ({ stat: track === "health" ? "loseHealth" : "loseMorale", n: fixed })) : []),
  ].map(wholeRow);
}

/**
 * A foe that pays for what others are by nature has it only once it is used.
 * @param {Does[]} rows
 * @param {number} cost
 */
export const paidFor = (rows, cost) => (cost > 0 ? rows.map((r) => (r.lasts === "always" ? { ...r, lasts: "removed" } : r)) : rows);

/** The rows that hold without being used. */
export const standing = (/** @type {Does[]} */ rows) => rows.filter((r) => r.lasts === "always" || NEXT.includes(r.lasts) || kind(r.stat).stands);

/**
 * The rows that hold for a while once the special is used, by how long.
 * @param {Does[]} rows
 * @returns {[string, Does[]][]}
 */
export function held(rows) {
  /** @type {Map<string, Does[]>} */
  const by = new Map();
  for (const r of rows) if (isEffect(r.stat) && r.lasts !== "always") by.set(r.lasts, [...(by.get(r.lasts) ?? []), r]);
  return [...by];
}

/**
 * The changes a row makes, as an effect's.
 * @param {Does} row
 */
export const rowChanges = ({ stat, n }) => changesOf({ stat: stat === "stealthPaid" ? "stealth" : stat, how: howOf(stat), n });

/**
 * What is in effect with what always holds: what adds is added, of the rest the most counts.
 * @param {Record<string, any>} now what the effects on the foe come to
 * @param {Does[]} rows
 * @returns {Record<string, any>}
 */
export function withStanding(now, rows) {
  const out = structuredClone(now);
  for (const row of rows) {
    if (!isEffect(row.stat)) continue;
    for (const { key, type, value } of rowChanges(row)) {
      const path = key.slice(NOW.length + 1).split(".");
      const last = String(path.pop());
      let at = out;
      for (const p of path) {
        at[p] ??= {};
        at = at[p];
      }
      const was = Number(at[last]) || 0;
      const joinedUp = () => {
        if (value === true) return true;
        return type === "add" ? was + Number(value) : Math.max(was, Number(value));
      };
      at[last] = joinedUp();
    }
  }
  return out;
}

/** Whether the cost buys one of something, and more of it for as much again. */
export const byTheOne = (/** @type {Does[]} */ rows) => rows.some((r) => ["giveHealth", "giveMorale", "giveMalus", "dice"].includes(r.stat));

/**
 * The points each target loses, the tracks a loss of the same number may come off together.
 * @param {Does[]} rows
 * @returns {{n: number, tracks: ("health"|"morale")[]}[]}
 */
export function losses(rows) {
  /** @type {Map<number, ("health"|"morale")[]>} */
  const by = new Map();
  for (const r of rows) if ((r.stat === "loseHealth" || r.stat === "loseMorale") && r.n) by.set(r.n, [...(by.get(r.n) ?? []), r.stat === "loseHealth" ? "health" : "morale"]);
  return [...by].map(([n, tracks]) => ({ n, tracks }));
}
