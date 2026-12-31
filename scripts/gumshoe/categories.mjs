/**
 * The equipment categories the game's things fall into, in the GUMSHOE
 * system's own shape, so the GM renames, adds or removes them in its settings.
 * They ship empty: no item, no value. Pure, so the unit tests check it.
 */
import { mayHold } from "../find.mjs";

/** @typedef {{name: string, type: "string"|"number"|"checkbox", default: string|number|boolean, min?: number}} Field */
/** @typedef {{name: string, fields: Record<string, Field>}} Category */

const text = (/** @type {string} */ name) => /** @type {Field} */ ({ name, type: "string", default: "" });
const number = (/** @type {string} */ name) => /** @type {Field} */ ({ name, type: "number", default: 0, min: 0 });
const toggle = (/** @type {string} */ name) => /** @type {Field} */ ({ name, type: "checkbox", default: false });

const carried = () => ({ cost: text("Cost"), kind: text("Kind"), location: text("Location"), favor: number("Favor points it lends (the GM's number)"), rolls: text("Rolls when used (such as 1-6 minutes)") });
/** What gear gives while it is on (scripts/rules/worn.mjs). */
const guards = () => ({ armor: number("Armor"), grit: number("Grit"), exposed: number("Lowers Health Threshold by"), swim: number("Raises tests to swim by"), meets: toggle("A dodge need only meet the attack") });

/** How often it works. */
const limits = () => ({ uses: number("Uses (0: no limit)"), scene: toggle("Once a scene"), renews: toggle("Uses come back each adventure") });

/** What a one-of-a-kind item gives while it is on, and how often it works. */
const powers = () => ({
  spheres: text("Spheres it opens"),
  hurts: text("Its Spheres hurt (Health or Morale)"),
  modifier: number("Damage modifier of its Spheres"),
  possession: number("Difficulty to resist being possessed"),
  possessionLoss: number("Morale lost to resist it"),
  pool: number("Sorcery points it lends, each for a Morale"),
  eases: number("Lowers a Maneuver's Difficulty against you by"),
  sway: toggle("Triggers when Sway hits"),
  half: toggle("Halves one hit, one such item an adventure"),
  recoil: number("Health and Morale a sorcerer who hurts you loses"),
  cures: text("Bonuses to resist a disease, one a use"),
  ...limits(),
  wealth: number("Wealth given away that recharges it (one use, unless Uses says more)"),
});

/** As many stages as the core book's diseases have. */
const MOST_STAGES = 5;
/** The fields of what a disease or a curse does as it gets worse, a stage a field. */
export const STAGES = Array.from({ length: MOST_STAGES }, (_, i) => `stage${i + 1}`);
const stages = () => Object.fromEntries(STAGES.map((id, i) => [id, text(`Stage ${i + 1}`)]));

/** What one of a poison's effects goes on doing (scripts/rules/harm.mjs). */
const harms = (/** @type {string} */ key, /** @type {string} */ name) => ({
  [`${key}Harm`]: text(`${name}: Health lost each round (a number or dice)`),
  [`${key}Rounds`]: number(`${name}: for how many rounds (0: the scene)`),
  [`${key}Long`]: toggle(`${name}: for the adventure`),
  [`${key}More`]: number(`${name}: more from every loss of Health`),
  [`${key}Lower`]: text(`${name}: abilities tested with the worse of two dice`),
  [`${key}Adds`]: number(`${name}: adds to General tests' Difficulty`),
});

/** @type {Record<string, Category>} by id; `general` is the one the system starts with */
export const CATEGORIES = {
  general: { name: "Gear", fields: carried() },
  protective: { name: "Protective Gear", fields: { ...carried(), ...guards(), ...limits() } },
  sorcerous: { name: "Sorcerous Gear", fields: { ...carried(), ...guards(), corruption: number("Corruption points it lends"), maneuver: number("Raises a Maneuver's Difficulty by"), ...powers() } },
  poison: { name: "Poison", fields: { cost: text("Cost"), onset: text("Onset"), test: text("Test"), minor: text("Minor"), severe: text("Severe"), ...harms("minor", "Minor"), ...harms("severe", "Severe"), severeWakes: number("Severe: Difficulty of a Morale test when it ends (0: none)"), antidotes: number("Antidotes to it at hand") } },
  disease: {
    name: "Disease",
    fields: { difficulty: number("Difficulty"), resist: text("Resist"), ...stages(), special: text("Special"),
      moves: text("Moves a stage every (scene, day, adventure...)"), harder: number("Its harder Difficulty"), harderWhen: text("Harder when"), holds: toggle("Never better by its test: passing only holds it"),
      caught: number("Difficulty not to catch it, by chance"), tainted: number("Difficulty not to catch it, when meant"),
      raises: text("Adds to tests, stage by stage (0, 2, 4)"), raisesOn: text("The ability those tests use"), raisesWhen: text("Those tests are to"),
      breath: text("Adds to tests without air, stage by stage"), dice: text("Dice lost as a scene starts, stage by stage"), diceOn: text("Those dice come off (Health or Morale; Health when blank)"),
      commands: text("Difficulty of its commands, stage by stage"), refuse: text("Morale lost to refuse one, stage by stage"),
    },
  },
  curse: { name: "Curse", fields: { power: number("Power"), effect: text("Effect"), ...stages(), duration: text("Duration"), escape: text("Escape clause"), showsStages: toggle("Players see its stages so far"), showsEscape: toggle("Players see its escape clause") } },
  glyph: { name: "Glyph", fields: { trigger: text("Trigger"), effect: text("Effect"), power: number("Power"), attack: number("Sorcery result"), lasts: toggle("Outlasts the adventure") } },
  sphere: { name: "Sphere", fields: { health: toggle("Health"), morale: toggle("Morale") } },
};

/** Categories a hero carries: the gear list shows these and any the GM made, not a disease or a Sphere. */
const NOT_CARRIED = new Set(["disease", "curse", "glyph", "sphere"]);
export const isCarried = (/** @type {string} */ categoryId) => !NOT_CARRIED.has(categoryId);

/**
 * A world's categories with the missing ones added. What the GM has made or
 * renamed stays as it is.
 * @param {Record<string, Category>} now
 * @returns {Record<string, Category>}
 */
export function withCategories(now) {
  const out = structuredClone(now);
  for (const [id, { name, fields }] of Object.entries(CATEGORIES)) {
    out[id] = { name: mayHold(out, id)?.name ?? name, fields: { ...structuredClone(fields), ...mayHold(out, id)?.fields } };
  }
  return out;
}
