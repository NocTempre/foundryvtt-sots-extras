/**
 * The equipment categories the game's things fall into, in the GUMSHOE
 * system's own shape, so the GM renames, adds or removes them in its settings.
 * They ship empty: no item, no value. Pure, so the unit tests check it.
 */

/** @typedef {{name: string, type: "string"|"number"|"checkbox", default: string|number|boolean, min?: number}} Field */
/** @typedef {{name: string, fields: Record<string, Field>}} Category */

const text = (/** @type {string} */ name) => /** @type {Field} */ ({ name, type: "string", default: "" });
const number = (/** @type {string} */ name) => /** @type {Field} */ ({ name, type: "number", default: 0, min: 0 });
const toggle = (/** @type {string} */ name) => /** @type {Field} */ ({ name, type: "checkbox", default: false });

const carried = () => ({ cost: text("Cost"), kind: text("Kind"), location: text("Location") });
/** What gear gives while it is on (scripts/rules/worn.mjs). */
const guards = () => ({ armor: number("Armor"), grit: number("Grit"), exposed: number("Lowers Health Threshold by"), swim: number("Raises tests to swim by"), meets: toggle("A dodge need only meet the attack") });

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
  uses: number("Uses (0: no limit)"),
  scene: toggle("Once a scene"),
  renews: toggle("Uses come back each adventure"),
});

/** @type {Record<string, Category>} by id; `general` is the one the system starts with */
export const CATEGORIES = {
  general: { name: "Gear", fields: carried() },
  protective: { name: "Protective Gear", fields: { ...carried(), ...guards() } },
  sorcerous: { name: "Sorcerous Gear", fields: { ...carried(), ...guards(), corruption: number("Corruption points it lends"), maneuver: number("Raises a Maneuver's Difficulty by"), ...powers() } },
  poison: { name: "Poison", fields: { cost: text("Cost"), onset: text("Onset"), test: text("Test"), minor: text("Minor"), severe: text("Severe") } },
  disease: {
    name: "Disease",
    fields: { difficulty: number("Difficulty"), resist: text("Resist"), stage1: text("Stage 1"), stage2: text("Stage 2"), stage3: text("Stage 3"), stage4: text("Stage 4"), stage5: text("Stage 5"), special: text("Special") },
  },
  curse: { name: "Curse", fields: { power: number("Power"), effect: text("Effect"), duration: text("Duration"), escape: text("Escape clause") } },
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
    out[id] = { name: out[id]?.name ?? name, fields: { ...structuredClone(fields), ...out[id]?.fields } };
  }
  return out;
}
