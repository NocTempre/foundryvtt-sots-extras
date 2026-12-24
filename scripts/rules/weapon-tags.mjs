/**
 * The tags a weapon's sheet offers to add: the ones the module acts on, and
 * two the table judges by, each with whether a number goes with it. Any other word may still be typed: a
 * damage type, or what a foe's other number names (foe-alt.mjs).
 */

/** @type {readonly {word: string, number?: boolean}[]} */
export const WEAPON_TAGS = Object.freeze([
  { word: "Armor-piercing", number: true },
  { word: "Grit-piercing", number: true },
  { word: "Stun", number: true },
  { word: "Reload", number: true },
  { word: "Loud" },
  { word: "Obvious" },
  { word: "Thrown", number: true },
  { word: "Exposed", number: true },
  { word: "Uses", number: true },
  { word: "Once a scene" },
  { word: "Renews" },
  { word: "Recharge", number: true },
  { word: "Critical step", number: true },
  { word: "Surge", number: true },
  { word: "Holds", number: true },
  { word: "Strain", number: true },
  { word: "Chokes" },
  { word: "Heals", number: true },
  { word: "Own Health", number: true },
  { word: "Morale test", number: true },
  { word: "Loss", number: true },
  { word: "Reward", number: true },
  { word: "Shatters", number: true },
  { word: "Berserk", number: true },
  { word: "Calms", number: true },
]);
