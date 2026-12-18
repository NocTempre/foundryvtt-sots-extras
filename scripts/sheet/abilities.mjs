/**
 * The ability registry: every ability the blank sheet prints, by its stable
 * key, with the part it plays in the module's rules. An ability item carries
 * its key in a flag; the rules read that key and nothing else, so a renamed
 * or translated ability keeps its rules, and a hand-made one gains them when
 * the GM gives it a key on the hero sheet.
 *
 * Pure data and pure functions, built from the sheet layout (layout.mjs, the
 * one keeper of the printed names and roles): the sheets, the rules, the
 * importer and the unit tests all read it.
 */
import { CHOOSES_TRACK, CORRUPTION, GENERAL, INVESTIGATIVE, TRACKS, keyOf, roleFrom } from "./layout.mjs";

/** @typedef {"health"|"morale"} Track */
/** @typedef {"investigative"|"general"|"track"} Kind */
/**
 * @typedef {object} Ability
 * @property {string} key the stable key the item's flag carries
 * @property {string} name the printed name
 * @property {Kind} kind which of the sheet's lists it sits in
 * @property {string} group the printed group: a Profession, "General", or the track's own name
 * @property {string} [talent] a General ability's Talent
 * @property {boolean} [combat] whether it is an attack ability
 * @property {Track[]} [hurts] the tracks its attacks hurt
 * @property {Track} [heals] the track it restores
 * @property {"dodge"|"heal"} [talentUse] what using its Talent does
 * @property {boolean} [dodgeable] whether its hits can be dodged
 * @property {boolean} [corruption] whether its pool is the hero's Corruption
 * @property {boolean} [choose] whether its hero picks Health or Morale for it
 */

/** @type {Ability[]} */
export const ABILITIES = [
  ...INVESTIGATIVE.flatMap((g) => g.abilities.map((name) => ({ key: keyOf(name), name, kind: /** @type {Kind} */ ("investigative"), group: g.group, ...(name === CORRUPTION ? { corruption: true } : {}), ...(CHOOSES_TRACK.includes(name) ? { choose: true } : {}) }))),
  ...GENERAL.map(({ name, ...roles }) => ({ key: keyOf(name), name, kind: /** @type {Kind} */ ("general"), group: "General", ...roles })),
  ...TRACKS.map(({ name, key }) => ({ key, name, kind: /** @type {Kind} */ ("track"), group: name })),
];

const BY_KEY = new Map(ABILITIES.map((a) => [a.key, a]));

/**
 * The registry's entry for a key.
 * @param {string} key
 * @returns {Ability|undefined}
 */
export const ability = (key) => BY_KEY.get(key);

/** Every key the registry holds. */
export const ABILITY_KEYS = new Set(BY_KEY.keys());

/**
 * The keys a GM may give an ability item of this system type: the printed
 * abilities of the matching kind.
 * @param {string} type the item's type, "investigativeAbility" or "generalAbility"
 * @returns {Ability[]}
 */
export const keysFor = (type) => ABILITIES.filter((a) => (type === "investigativeAbility" ? a.kind === "investigative" : a.kind === "general"));

/**
 * The key an ability item carries: its flag, else "" (an ability of the
 * hero's own with no part in the rules). Never read from the item's name.
 * @param {any} item
 * @param {string} moduleId
 * @returns {string}
 */
export function abilityKey(item, moduleId) {
  const key = item?.flags?.[moduleId]?.key;
  return typeof key === "string" ? key : "";
}

/**
 * The flags an ability item is born with when it arrives without them: the
 * GUMSHOE system copies a new hero's abilities from the compendium as name,
 * image, type and data only. The registry entry the copy was made from is
 * found once, here, by its exact printed name and its type; after that the key is the
 * item's own and the GM changes it on the hero sheet.
 * @param {{name?: string, type?: string, system?: any}} data the item's data
 * @returns {Record<string, unknown>|null} the flags to give it, or null for an ability of the hero's own
 */
export function birthFlags(data) {
  if (data.system?.linkToResource) {
    const track = ability(String(data.system.resourceId ?? ""));
    return track?.kind === "track" ? { key: track.key, track: true } : null;
  }
  const entry = keysFor(String(data.type)).find((a) => a.name === data.name);
  if (!entry) return null;
  return entry.kind === "general" ? { key: entry.key, talent: entry.talent, role: defaultRole(entry.key) } : { key: entry.key, role: defaultRole(entry.key) };
}

/**
 * The role a printed ability starts with; an unknown key has none.
 * @param {string} key
 * @returns {import("./layout.mjs").Role}
 */
export const defaultRole = (key) => roleFrom(ability(key) ?? {});

/**
 * What an ability item does in the rules: the role it keeps in its flags,
 * set at its birth and edited by the GM. Never read from its name or key.
 * @param {any} item
 * @param {string} moduleId
 * @returns {import("./layout.mjs").Role}
 */
export const roleOf = (item, moduleId) => roleFrom(item?.flags?.[moduleId]?.role);


