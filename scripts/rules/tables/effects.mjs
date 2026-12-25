/** The ready-made effects: what each changes and by how much, how long it lasts. A blank number is the rules value the row names. A point of the ability it is bought with puts it on: "any" for every one, blank for none, and its points are what that takes, 1 where blank; "maneuver" is what a maneuver may leave its target with, and a test of the ability it ends with frees them. What asks may be refused by the GM, which gives its points back; for what is open the GM says how many points it takes. What is for a foe is put on the one picked. One with no number of its own takes the points the rules value it names says. */
export default {
  id: "effects",
  page: "SotS p. 51",
  columns: ["key:string", "name:string", "icon:string", "stat:choice", "how:choice", "n:integer", "rule:choice", "lasts:choice", "by:string", "points:integer", "ends:string", "asks:boolean", "open:boolean", "foe:boolean"],
  choices: {
    stat: ["armor", "grit", "soak", "hitThreshold", "moraleThreshold", "thresholds", "coverHealth", "coverMorale", "surprised", "harder", "climate", "dazed", "ward", "alertness", "stealth", "damage", "pierceArmor", "pierceGrit", "untouched", "turnsArmor", "turnsGrit", "linger", "apart", "move", "bond", "harderFor", "boost", "nextStealth", "disguise", "nextResist", "nextPrepared", "ignoresArmor", "ignoresGrit", "ignoresSoak", "opensFoe", "twice", "hidden", "talks", "knows", "solid", "solidAll", "strangled", "half", "halfHealth", "halfMorale", "ready", "berserk", "possessed", "freeTrack", "spared", "note", "told", "gaze", "crosses", "crossesAll", "wealth", "cures", "badLuck", "guard", "again", "wakes", "hurts", "more", "moreHealth", "moreMorale", "healsLess", "healsNone", "bleeds"],
    how: ["least", "add", "less"],
    rule: ["spendSoak", "spendSoakScene", "spendThreshold", "spendAlert", "rank", "frailtyRank", "maneuverDaze", "tacticsLoss", "spendStealth", "spendCure", "spendCrossParty", "spendSolidAll", "spendPrepared", "spendBlackmail", "gearTrackers", "gearDisguise", "poisonRound", "poisonMoreLow", "poisonHarder", "poisonNoHeal", "coverMost", "coverExposed", "surpriseRaise", "hurtRaise", "airDazed", "moveRanges", "bondDamage", "chaseMalus", "bleedLoss"],
    lasts: ["attack", "round", "next", "fight", "scene", "adventure", "removed"],
  },
};
