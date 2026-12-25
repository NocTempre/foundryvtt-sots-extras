/**
 * What the blank character sheet prints, as data: its ability groups, the
 * abilities in each, the Talent under each General ability, and the combat
 * abilities. These are the names the owner's exception ships (docs/IP.md):
 * printed on the blank sheet, so they need no import. Nothing here is a rule
 * or a value read off a page.
 *
 * Pure data and pure functions: the sheet, the pack builder and the unit tests
 * all read it.
 */

/** The investigative groups, in the sheet's reading order (three columns, two stacked). */
export const INVESTIGATIVE = [
  { group: "Social", abilities: ["Charm", "Command", "Intimidation", "Liar’s Tell", "Nobility", "Servility", "Taunt", "Trustworthy"] },
  { group: "Sentinel", abilities: ["Felonious Intent", "Laws & Traditions", "Spirit Sight", "Vigilance"] },
  { group: "Thief", abilities: ["City’s Secrets", "Ridiculous Luck", "Scurrilous Rumors", "Skulduggery"] },
  { group: "Sorcerer", abilities: ["Corruption", "Forgotten Lore", "Leechcraft", "Prophecy"] },
  { group: "Warrior", abilities: ["Know Monstrosities", "Spot Frailty", "Tactics of Death", "Wilderness Mastery"] },
];

/**
 * The General abilities, each with the Talent the sheet prints under its
 * eighth circle, and the part each plays in the module's rules: the tracks
 * its attacks hurt, the track it heals, what using its Talent does ("dodge"
 * answers a dodgeable hit; "heal" opens the healing dialog), and whether its
 * hits can be dodged. A printed Talent that names the hero as "she" has its
 * form for a male hero (`talentMale`). These roles go with an ability's key, never its name.
 */
export const GENERAL = [
  { name: "Athletics", talent: "Dodge", talentUse: "dodge" },
  { name: "Bind Wounds", talent: "Plenty of Leeches", heals: "health", talentUse: "heal" },
  { name: "Burglary", talent: "Fast Hands", talentUse: "pocket" },
  { name: "Preparedness", talent: "Flashback" },
  { name: "Stealth", talent: "Where’d She Go?", talentMale: "Where’d He Go?" },
  { name: "Sorcery", talent: "Blast", combat: true, hurts: ["health", "morale"], choose: true },
  { name: "Sway", talent: "Play to the Crowd", combat: true, hurts: ["morale"], heals: "morale" },
  { name: "Warfare", talent: "Cleave", combat: true, hurts: ["health"], dodgeable: true },
];

/** The sheet's M / F toggle; a hero starts as F, as the printed Talents are worded. */
export const GENDERS = ["m", "f"];

/**
 * A printed Talent's name worded for the hero; any other name, a GM's own, as it is.
 * @param {string} name
 * @param {string} gender
 * @returns {string}
 */
export function talentIn(name, gender) {
  return (gender === "m" && GENERAL.find((g) => g.talent === name)?.talentMale) || name;
}

/** The investigative ability whose pool is the hero's Corruption. */
export const CORRUPTION = "Corruption";

/** The abilities whose ranks bring languages. */
export const TEACHES = ["Forgotten Lore"];

/** The investigative abilities whose hero picks Health or Morale for them at creation, as the sheet prints. */
export const CHOOSES_TRACK = ["Spot Frailty"];

/**
 * What an ability does in the module's rules, as its item keeps it
 * (`flags.<module>.role`): the tracks its attacks hurt, the track it heals,
 * whether its hits can be dodged, whether its pool is the hero's Corruption,
 * whether its points can pay for a Lifestyle (`lives`), whether each spent
 * takes a rank off the track its hero picked (`wracks`),
 * what using its Talent does, and, for an ability the hero picks Health or
 * Morale for at creation (`choose`), the pick (`track`). How a hit's damage
 * lands: the pools it drains before the track takes the rest (`drain`, DRAINS
 * or an ability key), and the tags it carries (`tags`, for rules to check).
 * The GM edits it on the hero sheet; the printed abilities start with the role below.
 * @typedef {{hurts: ("health"|"morale")[], heals: ""|"health"|"morale", dodgeable: boolean, corruption: boolean, languages: boolean, opens: boolean, lives?: boolean, wracks?: boolean, talentUse: ""|"dodge"|"heal"|"pocket", choose: boolean, track: ""|"health"|"morale"} & Route} Role
 */

/**
 * How a hit's damage lands, on an ability's role or an attack item.
 * @typedef {{drain: string[], tags: string[]}} Route
 */

/** The pools a hit may drain that are picked when the damage lands, not named by key. */
export const DRAINS = ["highest-general"];

/**
 * A route made whole from whatever was stored.
 * @param {any} r
 * @returns {Route}
 */
export function routeFrom(r) {
  const words = (/** @type {unknown} */ v) => {
    const listed = () => {
      if (Array.isArray(v)) return v;
      return typeof v === "string" ? v.split(",") : [];
    };
    return listed().map((w) => String(w).trim()).filter(Boolean);
  };
  return { drain: words(r?.drain), tags: words(r?.tags) };
}

/**
 * A role made whole from whatever was stored or printed.
 * @param {any} r
 * @returns {Role}
 */
export function roleFrom(r) {
  const track = (/** @type {unknown} */ v) => (v === "health" || v === "morale" ? v : "");
  return {
    hurts: Array.isArray(r?.hurts) ? /** @type {("health"|"morale")[]} */ (r.hurts.filter((/** @type {unknown} */ v) => track(v))) : [],
    heals: track(r?.heals),
    dodgeable: Boolean(r?.dodgeable),
    corruption: Boolean(r?.corruption),
    languages: Boolean(r?.languages),
    opens: Boolean(r?.opens),
    ...(r?.lives ? { lives: true } : {}),
    ...(r?.wracks ? { wracks: true } : {}),
    talentUse: ["dodge", "heal", "pocket"].includes(r?.talentUse) ? r.talentUse : "",
    choose: Boolean(r?.choose),
    track: track(r?.track),
    ...routeFrom(r),
  };
}

/**
 * The tracks an ability's hits hurt: the one the hero picked, where it may
 * hurt that one, else every one it may hurt.
 * @param {Role} role
 * @returns {("health"|"morale")[]}
 */
export const hitTracks = (role) => (role.track && role.hurts.includes(role.track) ? [role.track] : role.hurts);

/** The two tracks, each a General ability linked to a resource of the same key. */
export const TRACKS = [
  { name: "Health", key: "health", threshold: "hitThreshold", soak: "armor", soakLabel: "Armor" },
  { name: "Morale", key: "morale", threshold: "moraleThreshold", soak: "grit", soakLabel: "Grit" },
];

/**
 * Whether a foe has no such track at all, as some are never shaken: nothing
 * hits it there, which a Threshold of 0 would say the opposite of.
 * @param {any} actor
 * @param {string} track
 */
export const lacksTrack = (actor, track) => Boolean(actor?.flags?.["sots-extras"]?.foe?.none?.[track]);

/** What a foe is printed with: its tracks and its stats, by their keys. */
export const FOE_NUMBERS = [...TRACKS.flatMap((x) => [x.key, x.threshold, x.soak]), "alertness", "stealth"];
/** What stands where a number nobody has filled in would. */
export const UNFILLED = "?";

/**
 * Whether nobody has filled in this number of a foe a book only names: it
 * reads as unknown, where a 0 typed for it is a 0.
 * @param {any} actor
 * @param {string} key a track's or a stat's
 */
export function isUnfilled(actor, key) {
  if (!actor?.flags?.["sots-extras"]?.unfilled?.[key]) return false;
  const { resources, stats } = actor.system;
  return ![resources?.[key]?.max, resources?.[key]?.value, stats?.[key]?.value ?? stats?.[key]].some(Number);
}

/**
 * The blank sheet's own groups as rows of the ability groups table: the seed
 * of the organization the GM may change (scripts/rules/tables/abilityGroups.mjs).
 * @returns {{key: string, name: string, kind: "investigative"|"general", color: string, icon: string, abilities: {key: string, name: string}[]}[]}
 */
export function groupRows() {
  const entry = (/** @type {string} */ name) => ({ key: keyOf(name), name });
  return [
    ...INVESTIGATIVE.map((g) => ({ key: keyOf(g.group), name: g.group, kind: /** @type {const} */ ("investigative"), color: GROUP_COLORS[keyOf(g.group)] ?? "", icon: GROUP_ICONS[keyOf(g.group)] ?? "", abilities: g.abilities.map(entry) })),
    { key: "general", name: "General", kind: /** @type {const} */ ("general"), color: GROUP_COLORS.general, icon: GROUP_ICONS.general, abilities: GENERAL.map((g) => entry(g.name)) },
  ];
}

/** Each printed group's starting colour, by its key; the GM changes them in the ability groups table. */
const GROUP_COLORS = /** @type {Record<string, string>} */ ({ social: "#a16cab", sentinel: "#189dc5", thief: "#0f6d7f", sorcerer: "#be7129", warrior: "#231f20", general: "#7c4606" });

/** Each printed group's starting icon, a game-icons name, by its key. */
const GROUP_ICONS = /** @type {Record<string, string>} */ ({ social: "drama-masks", sentinel: "shield-reflect", thief: "lock-picking", sorcerer: "pentacle", warrior: "crossed-swords", general: "battle-gear" });

/**
 * A route as a card keeps it: left off when it does nothing.
 * @param {any} from a role or an attack item's data
 * @returns {{route?: Route}}
 */
export function routed(from) {
  const route = routeFrom(from);
  return route.drain.length || route.tags.length ? { route } : {};
}

/** Circles the sheet prints: per investigative ability, per General ability, the track's ends, per Allegiance line. */
export const CIRCLES = { investigative: 5, general: 15, trackMin: -12, trackMax: 15, foeMin: 0, allegiance: 5, allegianceLines: 5, best: 3 };

/** The General circle the sheet marks with its Talent (1-based). */
export const TALENT_CIRCLE = 8;

/**
 * A stable key for a printed name: lower case ASCII, words joined by hyphens.
 * @param {string} name
 * @returns {string}
 */
export function keyOf(name) {
  return name
    .normalize("NFKD")
    .replaceAll(/[’']/gu, "")
    .replaceAll("&", "and")
    .replaceAll(/[^A-Za-z0-9]+/gu, "-")
    .replaceAll(/^-|-$/gu, "")
    .toLowerCase();
}

/**
 * Every ability the sheet prints, as the item data the GUMSHOE system stores
 * (its `investigativeAbility` and `generalAbility` schemas), with our key in a
 * flag so the sheet finds each one whatever it is renamed to.
 * @param {string} moduleId
 * @returns {{name: string, type: string, system: object, flags: object}[]}
 */
export function sheetAbilities(moduleId) {
  const flag = (/** @type {string} */ key, /** @type {object} */ more = {}) => ({ [moduleId]: { key, ...more } });
  const out = [];
  for (const { group, abilities } of INVESTIGATIVE) {
    for (const name of abilities) {
      out.push({
        name,
        type: "investigativeAbility",
        system: { categoryId: group, rating: 0, pool: 0, min: 0, max: CIRCLES.investigative, hideIfZeroRated: false },
        flags: flag(keyOf(name), { role: roleFrom({ corruption: name === CORRUPTION, languages: TEACHES.includes(name), choose: CHOOSES_TRACK.includes(name) }) }),
      });
    }
  }
  for (const { name, talent, ...printed } of GENERAL) {
    out.push({
      name,
      type: "generalAbility",
      system: {
        categoryId: "General",
        rating: 0,
        pool: 0,
        min: 0,
        max: CIRCLES.general,
        // the Talent's name only; what it does arrives by import
        unlocks: [{ id: keyOf(talent), rating: TALENT_CIRCLE, description: talent }],
      },
      flags: flag(keyOf(name), { role: roleFrom(printed) }),
    });
  }
  for (const { name, key } of TRACKS) {
    out.push({
      name,
      type: "generalAbility",
      system: {
        categoryId: "General",
        rating: 0,
        pool: 0,
        min: CIRCLES.trackMin,
        max: CIRCLES.trackMax,
        linkToResource: true,
        resourceId: key,
        excludeFromGeneralRefresh: true,
        hideIfZeroRated: false,
      },
      flags: flag(key, { track: true }),
    });
  }
  return out;
}

/**
 * The circles of a row, each with what it shows: filled (a point in the pool),
 * spent (rated but not in the pool), or open.
 * @param {number} count circles on the row
 * @param {number} rating
 * @param {number} pool
 * @returns {{n: number, state: "filled"|"spent"|"open"}[]}
 */
export function circles(count, rating, pool) {
  return Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    const whichState = () => {
      if (n <= Math.min(pool, rating)) return "filled";
      return n <= rating ? "spent" : "open";
    };
    const state = whichState();
    return { n, state };
  });
}

/**
 * The uses something has as pips, the ones gone struck through.
 * @param {number} most
 * @param {number} left
 */
export const useCircles = (most, left) => Array.from({ length: most }, (_, i) => ({ n: i + 1, state: i < left ? "is-use" : "is-use is-used" }));

/**
 * The track's circles from its own low end to its high end, further where the hero is past it: filled up to `current`,
 * which is marked, and `max` ringed. A track with no maximum yet is empty.
 * @param {number} current
 * @param {number} max
 * @param {number} low the lowest the track can fall
 * @returns {{n: number, held: boolean, current: boolean, max: boolean, below: boolean}[]}
 */
export function trackCircles(current, max, low) {
  const out = [];
  const top = Math.max(CIRCLES.trackMax, current, max);
  for (let n = Math.min(low, current); n <= top; n++) out.push({ n, held: max > 0 && n <= current, current: n === current, max: n === max, below: n < 0 });
  return out;
}

/**
 * A track as the quick views draw it: a bubble for each point it stands at and
 * none for what is lost, the last one carrying the number. Above 0 they are
 * bright; below it they stack up again, one a point, each in its band's shade.
 * At 0 one empty bubble says so.
 * @param {number} value
 * @param {(n: number) => number} [bandAt] the band a value sits in, once the book's are imported
 * @returns {{n: number, band: number, last: boolean, empty: boolean}[]}
 */
export function bubbles(value, bandAt = () => 1) {
  if (!value) return [{ n: 0, band: 0, last: true, empty: true }];
  const step = Math.sign(value);
  return Array.from({ length: Math.abs(value) }, (_, i) => {
    const n = (i + 1) * step;
    return { n, band: step > 0 ? 0 : Math.max(1, bandAt(n)), last: n === value, empty: false };
  });
}

/**
 * The value a click on circle `n` sets: the circle's number, or one less when
 * it is already the value, so a second click takes the point back.
 * @param {number} n the circle clicked (1-based)
 * @param {number} value the value now
 * @param {number} [floor]
 * @returns {number}
 */
export function clickValue(n, value, floor = 0) {
  return n === value ? Math.max(floor, n - 1) : n;
}
