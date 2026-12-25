/**
 * What a stat block writes: the foe sheet's own fields, from the values read
 * at its places. Pure, so the unit tests check it without Foundry. A field the
 * book did not yield (a miss) is left out, never defaulted.
 */
import { ABILITIES } from "../sheet/abilities.mjs";
import { CIRCLES, keyOf, TRACKS } from "../sheet/layout.mjs";

/**
 * A foe as the foe sheet's own fields. A track the book says the foe has none
 * of is marked so, which is not a track of 0; one whose size was not found is
 * a miss and stays unwritten.
 * @param {ReturnType<typeof import("./foes.mjs").foeAt>} foe
 * @returns {{update: Record<string, unknown>, specials: (import("./foes.mjs").Special & {pool: string})[], attacks: import("./foes.mjs").Attack[], misses: string[]}}
 */
export function foeFields(foe) {
  const misses = [...foe.misses];
  const miss = (/** @type {string} */ field) => {
    if (!misses.includes(field)) misses.push(field);
  };
  /** @type {Record<string, unknown>} */
  const update = {
    "name": foe.name,
    "system.stats.alertness": foe.alertness,
    "system.stats.stealth": foe.stealth,
    "system.notes": foe.notes.join("\n\n"),
    "flags.sots-extras.foe.tagline": foe.tagline,
  };
  if (!foe.name) miss("name");
  // the players read a token's name, so one in disguise goes by its guise there
  if (foe.guise) update["prototypeToken.name"] = foe.guise;
  for (const { key, threshold, soak } of TRACKS) {
    const track = foe[key];
    update[`flags.sots-extras.foe.none.${key}`] = track.none;
    update[`flags.sots-extras.foe.perHero.${key}`] = track.perHero;
    update[`system.stats.${soak}`] = track.soak;
    // the numbers it has only at times; whether they hold is the GM's to say, so a re-import leaves that
    for (const [stat, alt] of /** @type {const} */ ([[threshold, track.alt.threshold], [soak, track.alt.soak]])) if (alt) Object.assign(update, { [`flags.sots-extras.foe.alt.${stat}.n`]: alt.n, [`flags.sots-extras.foe.alt.${stat}.when`]: alt.when, ...(alt.hits === undefined ? {} : { [`flags.sots-extras.foe.alt.${stat}.hits`]: alt.hits }) });
    if (track.threshold !== null) update[`system.stats.${threshold}`] = track.threshold;
    else if (!track.none) miss(threshold);
    // a foe starts unhurt: its track full, and it is out of the fight at 0
    if (track.max !== null) Object.assign(update, { [`system.resources.${key}.min`]: CIRCLES.foeMin, [`system.resources.${key}.max`]: track.max, [`system.resources.${key}.value`]: track.max });
    else if (!track.none) miss(key);
  }
  // whether it is found or broken yet is play's to say
  if (foe.ends) Object.assign(update, { "flags.sots-extras.foe.ends.name": foe.ends.name, "flags.sots-extras.foe.ends.hit": foe.ends.hit, "flags.sots-extras.foe.ends.maneuver": foe.ends.maneuver });
  if (foe.refresh === null) miss("refresh");
  else if (foe.refresh !== undefined) update["flags.sots-extras.foe.refresh"] = foe.refresh;
  const pools = foe.pools.map(({ name, n }, i) => {
    const key = ABILITIES.find((a) => a.kind === "general" && a.key === keyOf(name))?.key;
    return { id: i ? `imported${i + 1}` : "imported", name, value: n, max: n, ...(key ? { key } : {}) };
  });
  update["flags.sots-extras.foe.pools"] = pools;
  // the foe's own pool pays for its specials, not an ability it ranks
  const payer = pools.find((p) => !ABILITIES.some((a) => a.key === keyOf(p.name)))?.id ?? "";
  if (foe.vehicle) update["flags.sots-extras.vehicle"] = true;
  else if (!foe.attacks.length) miss("attacks");
  return { update, specials: foe.specials.map((s) => ({ ...s, pool: s.besides ? "" : payer })), attacks: foe.attacks, misses };
}
