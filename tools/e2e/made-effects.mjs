/**
 * Ready-made effects for the specs, with names of our own: a world has none
 * until a book is imported. whole-rules.mjs lays them out, beside the ones the
 * module's rules put on, for every spec that writes rules and says nothing of
 * effects. A key says what a spec wants the effect for.
 */

const TICKS = { asks: false, open: false, foe: false };
const ASKS = { ...TICKS, asks: true };
const OPEN = { ...TICKS, open: true };
const POISON = { ...TICKS, asks: true, foe: true };

/** @type {[key: string, name: string, stat: string, how: string|null, rule: string|null, lasts: string, by: string|null, more?: Record<string, unknown>][]} */
const ROWS = [
  ["armor", "Armor", "armor", "least", "spendSoak", "round", "any"],
  ["grit", "Grit", "grit", "least", "spendSoak", "round", "any"],
  ["hitThreshold", "Health Threshold", "hitThreshold", "add", "spendThreshold", "attack", "any"],
  ["moraleThreshold", "Morale Threshold", "moraleThreshold", "add", "spendThreshold", "attack", "any"],
  ["gritHeld", "Made-up calm", "grit", "least", "spendSoakScene", "scene", "trustworthy"],
  ["ward", "Made-up circle", "ward", "least", "rank", "scene", "spirit-sight"],
  ["alertness", "Made-up keen ears", "alertness", "add", "spendAlert", "scene", "vigilance"],
  ["parley", "Made-up truce", "talks", null, null, "fight", "trustworthy", ASKS],
  ["fact", "Example lore", "told", null, null, "removed", "forgotten-lore", ASKS],
  ["solidAll", "Made-up weight", "solidAll", null, "spendSolidAll", "scene", "spirit-sight"],
  ["gaze", "Made-up long look", "gaze", null, null, "removed", "spirit-sight"],
  ["crossing", "Made-up doorway", "crosses", null, null, "scene", "spirit-sight", ASKS],
  ["crossParty", "Made-up wide doorway", "crossesAll", null, "spendCrossParty", "scene", "spirit-sight", ASKS],
  ["contact", "Made-up friend", "told", null, null, "removed", "felonious-intent"],
  ["bodyguard", "Made-up shield bearer", "guard", null, null, "removed", "felonious-intent"],
  ["strings", "Made-up favour", "told", null, null, "removed", "laws-and-traditions", OPEN],
  ["coincidence", "Made-up chance", "told", null, null, "removed", "ridiculous-luck"],
  ["rumor", "Made-up talk", "told", null, null, "removed", "scurrilous-rumors"],
  ["hideToo", "Made-up quick step", "again", null, null, "removed", "skulduggery"],
  ["smash", "Made-up crash", "told", null, null, "removed", "spot-frailty", OPEN],
  ["strikeToo", "Made-up quick blow", "again", null, null, "removed", "tactics-of-death"],
  ["tamed", "Made-up goat", "told", null, null, "removed", "wilderness-mastery"],
  ["companion", "Made-up porter", "told", null, null, "removed", "high-repute"],
  ["wake", "Made-up smelling salts", "wakes", null, null, "removed", "leechcraft"],
  ["poisonRounds", "Made-up slow burn", "hurts", "least", "poisonRound", "scene", "leechcraft", POISON],
  ["poisonMore", "Made-up thin skin", "more", "add", "poisonMoreLow", "scene", "leechcraft", POISON],
  ["poisonTests", "Made-up shakes", "harder", "add", "poisonHarder", "scene", "leechcraft", POISON],
  ["poisonHeals", "Made-up slow mending", "healsLess", null, null, "scene", "leechcraft", POISON],
  ["poisonNoHeals", "Made-up open wound", "healsNone", null, "poisonNoHeal", "scene", "leechcraft", POISON],
  ["poisonHurt", "Made-up fever", "climate", "add", "hurtRaise", "scene", "leechcraft", POISON],
  ["poisonMemory", "Made-up fog", "note", null, null, "scene", "leechcraft", POISON],
  ["frailty", "Made-up weak spot", "ignoresSoak", "add", "frailtyRank", "scene", "spot-frailty"],
  ["tactics", "Made-up high ground", "harderFor", "add", "tacticsLoss", "scene", "tactics-of-death"],
  ["unseen", "Made-up quiet hour", "nextStealth", "add", "spendStealth", "scene", "prophecy"],
  ["treasure", "Made-up buried jar", "told", null, null, "removed", "prophecy"],
  ["flashback", "Made-up plan", "note", null, null, "scene", "prophecy"],
  ["foreseen", "Made-up spare rope", "nextPrepared", "add", "spendPrepared", "scene", "prophecy"],
  ["blackmail", "Made-up letters", "wealth", "add", "spendBlackmail", "removed", "skulduggery"],
  ["antidote", "Made-up tonic", "cures", null, null, "removed", "leechcraft"],
  ["badLuck", "Made-up black cat", "badLuck", null, null, "scene", null],
  ["knowsName", "Made-up name", "knows", null, null, "removed", null],
  ["dulled", "Made-up dull nose", "alertness", "less", "gearTrackers", "scene", null],
  ["disguised", "Made-up beard", "disguise", "add", "gearDisguise", "scene", null],
  ["cure", "Made-up poultice", "nextResist", "add", "spendCure", "removed", "leechcraft"],
  ["blinded", "Made-up dust", "note", null, null, "next", "maneuver"],
  ["stunned", "Made-up ringing", "harder", "add", "maneuverDaze", "next", "maneuver"],
  ["held", "Made-up grip", "note", null, null, "removed", "maneuver", { ...TICKS, ends: "athletics" }],
  ["strangled", "Made-up choke", "strangled", null, null, "removed", "maneuver", { ...TICKS, ends: "athletics" }],
  ["prone", "Example tumble", "note", null, null, "next", "maneuver"],
  ["swift", "Made-up sprint", "move", "add", "moveRanges", "round", "citys-secrets"],
  ["bond", "Made-up hound", "bond", "add", "bondDamage", "adventure", "wilderness-mastery"],
  ["twice", "Made-up second chance", "twice", null, null, "scene", "prophecy"],
];

/** The rows as the effects table keeps them. */
export const madeEffects = () => ROWS.map(([key, name, stat, how, rule, lasts, by, more]) => ({ key, name, icon: "icons/svg/aura.svg", stat, how, n: null, rule, lasts, by, points: null, ends: null, ...TICKS, ...more }));
