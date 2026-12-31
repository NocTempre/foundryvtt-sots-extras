/**
 * The GUMSHOE system's own tailoring, set for Swords of the Serpentine: a
 * preset (the system's PresetV1, installed through CONFIG.Investigator) and
 * the list of the system's compendia that belong to other GUMSHOE games.
 *
 * Every preset-controlled setting is named here, so applying the preset turns
 * off everything SotS does not use (Stability, Sanity, Bonds, Trauma, Network
 * contacts, cards, Dying Earth abilities, Fall of DELTA GREEN gunfire rules,
 * and what 10.135 added for Trail of Cthulhu; an older system skips those).
 * Names are the ones the blank character sheet prints, or GUMSHOE SRD terms
 * (docs/IP.md); no value read off a page: Thresholds and Grit start at 0 until
 * imported or typed.
 *
 * Bump PRESET_VERSION when the preset changes: worlds still on it get the new
 * values at the next GM load; worlds that chose another preset are left alone.
 */
import { CATEGORIES } from "./categories.mjs";
import { THEME_ID } from "./theme.mjs";

export const PRESET_ID = "sotsExtrasPreset";
export const PRESET_VERSION = 8;

/** @type {Record<string, unknown> & {schemaVersion: "v1", displayName: string}} */
export const PRESET = {
  schemaVersion: "v1",
  displayName: "Swords of the Serpentine (sots-extras)",
  defaultThemeName: THEME_ID,
  // Professions are the investigative categories; a hero shows only the ones they hold.
  investigativeAbilityCategories: ["Social", "Sentinel", "Sorcerer", "Thief", "Warrior"],
  showEmptyInvestigativeCategories: false,
  generalAbilityCategories: ["General"],
  combatAbilities: ["Warfare", "Sway", "Sorcery"],
  occupationLabel: "Profession",
  genericOccupation: "",
  personalDetails: [
    { name: "Adjectives", type: "text" },
    { name: "What is Best in Life?", type: "text" },
  ],
  longNotes: ["Gear", "Sorcerous Spheres", "Notes"],
  // A new hero gets every ability the blank sheet prints, Health and Morale included.
  newPCPacks: ["sots-extras.sheet-abilities"],
  newNPCPacks: [],
  useBoost: false,
  hideTestDifficulty: false,
  // GUMSHOE's own usual Difficulty (its SRD), no book's
  defaultTestDifficulty: 4,
  useMwStyleAbilities: false,
  mwUseAlternativeItemTypes: false,
  useMwInjuryStatus: false,
  mwHiddenShortNotes: [],
  // `hitThreshold` and `armor` are the keys the system's attack cards read; they are SotS's Health Threshold and Armor.
  pcStats: {
    hitThreshold: { name: "Health Threshold", default: 0, min: 0, placement: "combat" },
    armor: { name: "Armor", default: 0, min: 0, placement: "combat" },
    moraleThreshold: { name: "Morale Threshold", default: 0, min: 0, placement: "combat" },
    grit: { name: "Grit", default: 0, min: 0, placement: "combat" },
  },
  npcStats: {
    hitThreshold: { name: "Health Threshold", default: 0, min: 0 },
    armor: { name: "Armor", default: 0, min: 0 },
    moraleThreshold: { name: "Morale Threshold", default: 0, min: 0 },
    grit: { name: "Grit", default: 0, min: 0 },
    alertness: { name: "Alertness", default: 0 },
    stealth: { name: "Stealth", default: 0 },
  },
  useNpcCombatBonuses: true,
  useTurnPassingInitiative: true,
  useDamageApplication: true,
  // The system's critical rule is not this game's; off, and the module's own attack flow applies the imported rule.
  useCriticalHits: false,
  useGunfireOnHumans: false,
  useLethalityAndAutofire: false,
  useShotDryAndJams: false,
  useExtendedRange: false,
  useWalkingFire: false,
  // The system's fixed wound states are not this game's; off.
  useWoundStatusEffects: false,
  equipmentCategories: CATEGORIES,
  useStabilityRules: false,
  useSanityRules: false,
  useStabilityStates: false,
  useBonds: false,
  useTrauma: false,
  traumaTypes: [],
  useNetworkContacts: false,
  useCards: false,
  cardCategories: [],
  // none of these is a rule of this game: its own are in the module (Surprise, the bands, Talents, Thresholds, Refresh tokens)
  useExhaustion: false,
  useHurtPenalties: false,
  useSurprise: false,
  useDarkness: false,
  useMastery: false,
  useConsciousnessTests: false,
  useCalledShots: false,
  useStayDown: false,
  useEmptyGuns: false,
  useTwoPistols: false,
  useKillingFever: false,
  npcsDieBelowZero: false,
  hitThresholdAbility: "",
  havenRefreshCount: 0,
  usePillarsOfSanity: false,
  useRevelationLosses: false,
  useSourcesOfStability: false,
  useSourceTests: false,
};

/** The system's compendia that are not another game's: they stay where the system puts them. */
export const GENERIC_PACKS = ["srdAbilities", "srdWeapons", "opponentAbilities", "missingAbilitiesNote"];

/**
 * The system's packs that belong to other GUMSHOE games, from a list of pack ids.
 * @param {string[]} packIds such as "investigator.pathOfCthulhuAbilities"
 * @param {string} systemId
 */
export function otherGamePacks(packIds, systemId = "investigator") {
  return packIds.filter((id) => id.startsWith(`${systemId}.`) && !GENERIC_PACKS.includes(id.slice(systemId.length + 1)));
}

/** The first preset version that differs from today's only in its equipment categories, and in naming rules that are off unless a GM turned them on. */
const ONLY_CATEGORIES_SINCE = 4;

/**
 * Whether the GM's load should apply the preset.
 * @param {number} appliedVersion the version this world last had applied, 0 for never
 * @param {string} worldPreset the system's `systemPreset` setting
 * @returns {"apply"|"categories"|"leave"} categories: the world has all of ours but the equipment categories, which are added to its own, so no setting the GM changed since is put back
 */
export function presetAction(appliedVersion, worldPreset) {
  if (!appliedVersion) return "apply";
  if (worldPreset !== PRESET_ID) return "leave";
  if (appliedVersion >= PRESET_VERSION) return "leave";
  return appliedVersion >= ONLY_CATEGORIES_SINCE ? "categories" : "apply";
}
