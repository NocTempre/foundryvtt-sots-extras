/**
 * The rules values table's schema (docs/TABLES.md): each value's key, the
 * group the form shows it in, the printed page it comes from, and whether it
 * is a name rather than a number. Literal only: no values ship (docs/IP.md).
 */

/**
 * The schema: every value an automation may read, in the order the form shows them.
 * @type {{key: string, group: string, page: string, text?: boolean}[]}
 */
export const RULES = [
  { key: "critMargin", group: "attack", page: "LF p. 3" },
  { key: "critStep", group: "attack", page: "SotS p. 68" },
  { key: "bestBonus", group: "attack", page: "LF p. 3" },
  { key: "attackSpendBonus", group: "attack", page: "LF p. 3" },
  { key: "cleaveRank", group: "attack", page: "LF p. 3" },
  { key: "cleaveStep", group: "attack", page: "LF p. 3" },
  { key: "cleaveRange", group: "attack", page: "SotS p. 69" },
  { key: "teamDice", group: "attack", page: "SotS p. 69" },
  { key: "spendDice", group: "attack", page: "LF p. 4" },
  { key: "unratedDamage", group: "attack", page: "SotS p. 70" },
  { key: "rangeRaise", group: "field", page: "SotS p. 64" },
  { key: "swayRange", group: "field", page: "SotS p. 63" },
  { key: "sorceryRange", group: "field", page: "SotS p. 65" },
  { key: "coverExposed", group: "field", page: "SotS p. 75" },
  { key: "coverMost", group: "field", page: "SotS p. 74" },
  { key: "surpriseRaise", group: "field", page: "SotS p. 77" },
  { key: "wardDivisor", group: "field", page: "SotS p. 76" },
  { key: "generalSpendBonus", group: "abilities", page: "LF p. 4" },
  { key: "spendSoak", group: "abilities", page: "LF p. 4" },
  { key: "spendThreshold", group: "abilities", page: "LF p. 4" },
  { key: "talentRank", group: "abilities", page: "LF p. 7" },
  { key: "refreshRate", group: "abilities", page: "LF p. 7" },
  { key: "healOther", group: "abilities", page: "LF p. 7" },
  { key: "healSelf", group: "abilities", page: "LF p. 7" },
  { key: "healDivisor", group: "abilities", page: "LF p. 9" },
  { key: "maneuverLoss", group: "maneuver", page: "LF p. 7" },
  { key: "maneuverEase", group: "maneuver", page: "SotS p. 72" },
  { key: "corruptionBonus", group: "corruption", page: "LF p. 8" },
  { key: "internalBase", group: "corruption", page: "LF p. 8" },
  { key: "internalStep", group: "corruption", page: "LF p. 8" },
  { key: "externalBase", group: "corruption", page: "LF p. 8" },
  { key: "externalLoss", group: "corruption", page: "LF p. 8" },
  { key: "healthTest", group: "health", page: "LF p. 9" },
  { key: "healthLasting", group: "health", page: "LF p. 9" },
  { key: "moraleTest", group: "morale", page: "LF p. 9" },
  { key: "moraleLasting", group: "morale", page: "LF p. 9" },
  { key: "buildGeneral", group: "build", page: "SotS p. 11" },
  { key: "buildTracks", group: "build", page: "SotS p. 11" },
  { key: "buildTrackMin", group: "build", page: "SotS p. 11" },
  { key: "buildAllies", group: "build", page: "SotS p. 11" },
  { key: "buildEnemies", group: "build", page: "SotS p. 11" },
  { key: "advanceGeneral", group: "advance", page: "SotS p. 98" },
  { key: "advanceTrack", group: "advance", page: "SotS p. 98" },
  { key: "advanceInvestigative", group: "advance", page: "SotS p. 98" },
  { key: "advanceAlly", group: "advance", page: "SotS p. 98" },
  { key: "advanceEnemy", group: "advance", page: "SotS p. 98" },
  { key: "thresholdRank", group: "foes", page: "SotS p. 155" },
  { key: "thresholdHigh", group: "foes", page: "SotS p. 155" },
  { key: "thresholdLow", group: "foes", page: "SotS p. 155" },
  { key: "refreshTokens", group: "foes", page: "SotS p. 155", text: true },
];
