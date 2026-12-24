/**
 * What a register's `foe` entry writes: the foe sheet's own fields, from the
 * values the ops read. Pure, so the unit tests check it without Foundry. A
 * field the book did not yield (a miss) is left out, never defaulted.
 */
import { poolOf, specialRows } from "../rules/specials.mjs";
import { ABILITIES } from "../sheet/abilities.mjs";
import { CIRCLES, keyOf, TRACKS } from "../sheet/layout.mjs";
import { besideOf, besidesOf, lossIn } from "./foes.mjs";
import { int } from "../numbers.mjs";

/** Register fields that make a foe's attacks: the combat ability and what of the attack each fills. */
const ATTACK = /** @type {Record<string, [string, "bonus"|"modifier"|"fixed"]>} */ ({
  warfareBonus: ["warfare", "bonus"],
  warfareDamage: ["warfare", "modifier"],
  warfareFixed: ["warfare", "fixed"],
  sorceryBonus: ["sorcery", "bonus"],
  sorceryDamage: ["sorcery", "modifier"],
  sorceryFixed: ["sorcery", "fixed"],
  swayBonus: ["sway", "bonus"],
  swayDamage: ["sway", "modifier"],
  swayFixed: ["sway", "fixed"],
});

const numberOr = (/** @type {unknown} */ v) => (typeof v === "number" ? v : null);

/** Register field to the actor path it fills. */
const PATHS = {
  name: "name",
  hitThreshold: "system.stats.hitThreshold",
  armor: "system.stats.armor",
  moraleThreshold: "system.stats.moraleThreshold",
  grit: "system.stats.grit",
  stealth: "system.stats.stealth",
  alertness: "system.stats.alertness",
  healthPerHero: "flags.sots-extras.foe.perHero.health",
  moralePerHero: "flags.sots-extras.foe.perHero.morale",
  refresh: "flags.sots-extras.foe.refresh",
};

/**
 * @param {Record<string, string|number|boolean|null>} values what the ops read, by register field
 * @returns {{update: Record<string, unknown>, specials: ({name: string, cost: number, pool: string, note: string} & ReturnType<typeof besideOf>)[], attacks: {ability: string, bonus: number, modifier: number, fixed: number}[], misses: string[]}} the actor update, flat paths; the foe's specials and attacks, for its ability items; and the fields the book did not yield
 */
export function foeUpdate(values) {
  /** @type {Record<string, unknown>} */
  const update = {};
  const misses = [];
  /** @type {{name: string, cost: number, pool: string, note: string}[]} */
  let specials = [];
  /** @type {Record<string, {ability: string, bonus: number, modifier: number, fixed: number}>} */
  const attacks = {};
  // the specials pay from the imported pool, when the book gave one
  const payer = values.pool !== null && values.pool !== undefined && poolOf(String(values.pool)) ? "imported" : "";
  for (const [field, value] of Object.entries(values)) {
    if (value === null) {
      misses.push(field);
      continue;
    }
    if (field === "health" || field === "morale") {
      // a foe starts unhurt: its track full, and it is out of the fight at 0
      update[`system.resources.${field}.min`] = CIRCLES.foeMin;
      update[`system.resources.${field}.max`] = value;
      update[`system.resources.${field}.value`] = value;
    } else if (field === "name") update.name = String(value).replace(/\s*\n\s*/g, " ");
    else if (field === "tagline") update["flags.sots-extras.foe.tagline"] = String(value).replace(/\s*\n\s*/g, " ");
    else if (field === "pool") {
      // the pool the foe's specials cost: the imported one, full
      const pool = poolOf(String(value));
      // a pool the book names after a General ability is that ability, by its key
      const key = ABILITIES.find((a) => a.kind === "general" && a.key === keyOf(pool?.name ?? ""))?.key;
      if (pool) update["flags.sots-extras.foe.pools"] = [{ id: "imported", name: pool.name, value: pool.value, max: pool.value, ...(key ? { key } : {}) }];
      else misses.push(field);
    } else if (field === "specials") {
      specials = specialRows(String(value).replace(/\s*\n\s*/g, " ").replace(/^[^:]*:\s*/, ""), payer);
    } else if (field in ATTACK) {
      const [key, part] = ATTACK[field];
      attacks[key] ??= { ability: key, bonus: 0, modifier: 0, fixed: 0 };
      attacks[key][part] = int(value);
    } else if (field in PATHS) update[PATHS[/** @type {keyof typeof PATHS} */ (field)]] = value;
    else misses.push(field);
  }
  const most = { health: numberOr(update["system.resources.health.max"]), morale: numberOr(update["system.resources.morale.max"]), modifier: attacks.warfare?.modifier ?? 0 };
  return { update, specials: specials.map((s) => ({ ...s, ...besideOf(s.name, s.note, most) })), attacks: Object.values(attacks), misses };
}

/**
 * A foe read whole from its stat block, as the foe sheet's own fields. A track
 * the book says the foe has none of is marked so, which is not a track of 0;
 * one whose size the reader could not find is a miss and stays unwritten.
 * @param {ReturnType<typeof import("./foes.mjs").foeOf>} foe
 * @returns {{update: Record<string, unknown>, specials: {name: string, cost: number|null, pool: string, note: string, asks?: boolean, does?: Partial<import("../rules/does-math.mjs").Does>[], uses?: import("../rules/does-math.mjs").Allowed, together?: number, lasts?: string, besides?: boolean}[], attacks: {ability: string, bonus: number, modifier: number, fixed: number, tracks: string[], note: string}[], misses: string[]}}
 */
export function foeFields(foe) {
  /** @type {string[]} */
  const misses = [];
  /** @type {Record<string, unknown>} */
  const update = {
    name: foe.name,
    "system.stats.alertness": foe.alertness,
    "system.stats.stealth": foe.stealth,
    "system.notes": foe.notes.join("\n\n"),
    "flags.sots-extras.foe.tagline": foe.tagline,
  };
  if (!foe.name) misses.push("name");
  for (const { key, threshold, soak } of TRACKS) {
    const track = foe[key];
    update[`flags.sots-extras.foe.none.${key}`] = track.none;
    update[`flags.sots-extras.foe.perHero.${key}`] = track.perHero;
    update[`system.stats.${soak}`] = track.soak;
    // the numbers it has only at times; whether they hold is the GM's to say, so a re-import leaves that
    for (const [stat, alt] of /** @type {const} */ ([[threshold, track.alt?.threshold], [soak, track.alt?.soak]])) if (alt) Object.assign(update, { [`flags.sots-extras.foe.alt.${stat}.n`]: alt.n, [`flags.sots-extras.foe.alt.${stat}.when`]: alt.when });
    if (track.threshold !== null) update[`system.stats.${threshold}`] = track.threshold;
    else if (!track.none) misses.push(threshold);
    // a foe starts unhurt: its track full, and it is out of the fight at 0
    if (track.max !== null) Object.assign(update, { [`system.resources.${key}.min`]: CIRCLES.foeMin, [`system.resources.${key}.max`]: track.max, [`system.resources.${key}.value`]: track.max });
    else if (!track.none) misses.push(key);
  }
  if (foe.refresh === null) misses.push("refresh");
  else update["flags.sots-extras.foe.refresh"] = foe.refresh;
  const pools = foe.pools.map(({ name, n }, i) => {
    const key = ABILITIES.find((a) => a.kind === "general" && a.key === keyOf(name))?.key;
    return { id: i ? `imported${i + 1}` : "imported", name, value: n, max: n, ...(key ? { key } : {}) };
  });
  update["flags.sots-extras.foe.pools"] = pools;
  // the foe's own pool pays for its specials, not an ability it ranks
  const payer = pools.find((p) => !ABILITIES.some((a) => a.key === keyOf(p.name)))?.id ?? "";
  if (!foe.attacks.length) misses.push("attacks");
  // a block that leaves a cost open has it asked for, whatever the book's list says
  const openCost = (/** @type {number|null} */ cost, /** @type {string} */ note) => (cost === null && /\bcost\b/i.test(note) ? { asks: true } : {});
  // the special the book gives no other name than that is the one its notes tell of
  const taken = lossIn(foe.notes);
  const loss = taken && { does: taken.tracks.map((track) => ({ stat: track === "health" ? "loseHealth" : "loseMorale", n: taken.damage.fixed })) };
  const most = { health: foe.health.max, morale: foe.morale.max, modifier: foe.attacks.find((a) => a.ability === "warfare")?.modifier ?? 0 };
  const besides = besidesOf([...foe.attacks.map((a) => a.note), ...foe.notes]).map((s) => ({ ...s, cost: 0, pool: "", note: "", besides: true }));
  return { update, specials: [...foe.specials.map(({ name, cost, note }) => ({ name, cost, pool: payer, note, ...openCost(cost, note), ...besideOf(name, note, most), ...(loss && name === "Special" ? loss : {}) })), ...besides], attacks: foe.attacks, misses };
}

/**
 * Whether an adventure's foe is one person and not a sort of which several
 * stand on the map: the book sets how many, or that the GM picks, in brackets
 * after the name, and a foe who falls to a single hit comes in numbers.
 * @param {Record<string, any>} update the fields the book gave the foe
 * @returns {boolean}
 */
export function oneOfAKind(update) {
  return !/[([]/.test(String(update.name ?? "")) && Number(update["system.resources.health.max"] ?? 0) !== 1;
}
