/**
 * What a ready-made effect does, as the changes of a Foundry Active Effect.
 * Each change writes under one path of the actor's flags, which Foundry works
 * out and never saves: the sheet's own numbers stay as typed, and the rules
 * read the two together (round-boost.mjs). Pure functions.
 */
import { mayHold } from "../find.mjs";
import { LETTERS, PRIME, START, mix } from "../hash.mjs";

/** The path the changes write under. */
export const NOW = "flags.sots-extras.now";

/** Foundry's name for this module's "at least": its own does nothing where no number stands yet. */
export const LEAST = "sotsextras.least";

/** What each pick of the table's Changes column writes; the ones with no number are on or off. */
const STATS = /** @type {Record<string, string[]>} */ ({
  armor: ["armor"],
  grit: ["grit"],
  soak: ["armor", "grit"],
  hitThreshold: ["hitThreshold"],
  moraleThreshold: ["moraleThreshold"],
  thresholds: ["hitThreshold", "moraleThreshold"],
  coverHealth: ["cover.health"],
  coverMorale: ["cover.morale"],
  surprised: ["surprised"],
  harder: ["harder"],
  climate: ["climate"],
  more: ["moreAny"],
  moreHealth: ["moreOn.health"],
  moreMorale: ["moreOn.morale"],
  dazed: ["dazed"],
  ward: ["ward"],
  alertness: ["alertness"],
  stealth: ["stealth"],
  damage: ["damage"],
  pierceArmor: ["pierce.health"],
  pierceGrit: ["pierce.morale"],
  harderFor: ["harderFor"],
  boost: ["boost"],
  nextStealth: ["nextStealth"],
  disguise: ["disguise"],
  nextResist: ["nextResist"],
  nextPrepared: ["nextPrepared"],
  ignoresArmor: ["frailty.health"],
  ignoresGrit: ["frailty.morale"],
  ignoresSoak: ["frailty.health", "frailty.morale"],
  opensFoe: ["open"],
  move: ["move"],
  bond: ["bond"],
  bleeds: ["bleeds"],
});
/** What an effect that takes Health again and again writes the minutes between two losses under. */
export const EVERY = `${NOW}.bleedEvery`;
const YES = ["hidden", "strangled", "talks", "solidAll", "badLuck", "half", "halfHealth", "halfMorale", "ready", "berserk", "possessed", "freeTrack", "spared", "untouched", "turnsArmor", "turnsGrit", "linger", "apart", "healsLess", "healsNone"];

/** Whether an effect of this kind is for one General ability, whose key it names. */
export const onAbility = (/** @type {string} */ stat) => ["twice", "harderFor", "boost"].includes(stat);

/** Whether each point spent on an effect of this kind adds its number again, to what is there already too. */
export const grows = (/** @type {string} */ stat) => ["harderFor", "nextResist", "wealth"].includes(stat);

/** Whom an effect of this kind is bought for: every foe, every hero, or whoever is picked. */
export const reaches = (/** @type {string} */ stat) => {
  if (stat === "harderFor") return "foes";
  return ["nextStealth", "crossesAll"].includes(stat) ? "party" : "";
};

/** Whether an effect of this kind holds against one foe, whose id it names. */
export const onFoe = (/** @type {string} */ stat) => stat.startsWith("ignores") || stat === "opensFoe";

/** Whether an effect of this kind is about one person, whose id it names. */
export const onPerson = (/** @type {string} */ stat) => stat === "knows";

/** Whether an effect of this kind is put on one foe, who is picked. */
export const takesFoe = (/** @type {string} */ stat) => ["talks", "solid", "solidAll"].includes(stat);

/** Whether a point's effect is for the table to tell: nothing goes on anyone. */
export const isTold = (/** @type {string} */ stat) => ["told", "wealth", "guard", "again", "wakes"].includes(stat);

/** The effect a purchase of this kind leaves on a hero, by its key: they are in the spirit world, or only see it; "" for any other kind. */
export const spiritSide = (/** @type {string} */ stat) => {
  if (["crosses", "crossesAll"].includes(stat)) return "spirit";
  return stat === "gaze" ? "spiritSeen" : "";
};

/**
 * The points a row of the table takes: its own, or for a kind with no number the rules value it names; null while that is blank.
 * @param {Record<string, any>} row
 * @param {Record<string, any>} rules
 * @returns {number|null}
 */
export function costOf(row, rules) {
  if (typeof row.points === "number") return row.points;
  if (row.stat === "gaze") return 0;
  const ruleOf = () => {
    if (row.stat === "twice") return "spendTwice";
    return counts(String(row.stat)) ? "" : row.rule;
  };
  const named = ruleOf();
  return named ? (Number(rules[named]) || null) : 1;
}

/** Whether an effect of this kind has a number. */
export const counts = (/** @type {string} */ stat) => stat in STATS || stat === "wealth" || stat === "hurts";

/**
 * An effect's way and number, one that takes away put as adding a number below 0.
 * @template {{how: string, n: number|null}} T
 * @param {T} effect
 * @returns {T}
 */
export const settled = (effect) => (effect.how === "less" ? { ...effect, how: "add", n: effect.n && -effect.n } : effect);

/** One change: what the effect sets, or adds to. */
const change = (/** @type {string} */ key, /** @type {string} */ type, /** @type {number|boolean} */ value) => ({ key: `${NOW}.${key}`, type, value });

/** What each kind of effect about one thing sets for it. */
const ABOUT = /** @type {Partial<Record<string, number|boolean>>} */ ({
  twice: true,
  // one rank of Liar's Tell, with them alone (core p. 121)
  knows: 1,
  solid: true,
});

/**
 * The changes an effect makes; one that is for a single ability names it by its key, one against a single foe by its id.
 * @param {{stat: string, how: string, n: number|null, every?: number|null, of?: string, harm?: {more: number, adds: number, lower: string[]}}} effect
 * @returns {{key: string, type: string, value: number|boolean}[]}
 */
export function changesOf({ stat, how, n, every = null, of, harm }) {
  if (stat === "harm") {
    const { more = 0, adds = 0, lower = [] } = harm ?? {};
    return [...(adds ? [change("harder", "add", adds)] : []), ...(more ? [change("more", "add", more)] : []), ...lower.map((key) => change(`lower.${key}`, "override", true))];
  }
  const about = mayHold(ABOUT, stat);
  if (about !== undefined) return of ? [change(`${stat}.${of}`, "override", about)] : [];
  if (YES.includes(stat)) return [change(stat, "override", true)];
  if (n === null) return [];
  const keys = mayHold(STATS, stat) ?? [];
  if (["harderFor", "boost"].includes(stat)) return of ? [change(`${stat}.${of}`, "add", n)] : [];
  if (onFoe(stat)) return of ? keys.map((key) => change(`${key}.${of}`, "override", n)) : [];
  return [...keys.map((key) => change(key, how === "add" ? "add" : LEAST, n)), ...(every === null ? [] : [{ key: EVERY, type: LEAST, value: every }])];
}

/**
 * What a row of the table stands for: its key, or its name where it has none, and its number, or the rules value it names.
 * @param {Record<string, any>} row
 * @param {Record<string, any>} rules
 * @returns {{id: string, name: string, icon: string, stat: string, how: string, n: number|null, lasts: string, every?: number|null}|null} every: the minutes between two losses, for bleeding alone; null while it has no name, or no number it needs
 */
export function readyMade(row, rules) {
  const name = String(row.name ?? "").trim();
  const stat = String(row.stat ?? "note");
  const n = row.n ?? rules[row.rule] ?? null;
  if (!name || (counts(stat) && typeof n !== "number")) return null;
  return settled({ id: String(row.key ?? "").trim() || name, name, icon: String(row.icon ?? ""), stat, how: String(row.how ?? "least"), n: counts(stat) ? n : null, lasts: String(row.lasts ?? "removed"), ...(stat === "bleeds" ? { every: rules.bleedEvery ?? null } : {}) });
}

/**
 * An effect's name without the number its data puts at the end: a list shows that itself.
 * @param {{name: string}} effect
 */
export const bareName = ({ name }) => name.replace(/ [+−-]?\d+$/u, "");

/** What the second half of an effect's id is mixed by, and how long each half is. */
const SECOND = 0x85_EB_CA_6B;
const HALF = 7;

/**
 * The id an effect always has on an actor, so the same one is never there twice, and Foundry's status icons know it.
 * @param {string} id
 */
export function fixedId(id) {
  let [a, b] = [START, PRIME];
  for (const c of id) {
    a = mix(a, Number(c.codePointAt(0)));
    b = mix(b, a, SECOND);
  }
  const half = (/** @type {number} */ n) => n.toString(LETTERS).padStart(HALF, "0");
  return `fx${half(a)}${half(b)}`;
}
