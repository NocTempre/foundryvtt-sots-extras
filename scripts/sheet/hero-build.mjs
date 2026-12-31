/**
 * A hero being made, read off its sheet: the points its ranks come to beside
 * what the rules give, and the facts each step of making a hero is checked
 * by. The walk through the steps reads it here.
 */
import { ability, abilityKey, roleOf } from "./abilities.mjs";
import { abilityOf, addedAbilities } from "./ability-groups.mjs";
import { isGear } from "./afflictions.mjs";
import { bonusFor, pointsFor, ruledOut, tally } from "./build.mjs";
import { thresholdFor } from "./foe-build.mjs";
import { advancement, sheetOf, wealthOf } from "./homes.mjs";
import { TRACKS, keyOf } from "./layout.mjs";
import { ownRepute } from "./life.mjs";
import { counted, read } from "./lists.mjs";
import { changedInto, grantedBy, originOf } from "./origin.mjs";
import { MODULE_ID } from "./pack.mjs";
import { allegianceKey } from "./allegiance-key.mjs";
import { temporaryOf } from "./temporary.mjs";
import { PRESET } from "../gumshoe/preset.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { optionOn } from "../rules/option-on.mjs";
import { outOfPlay } from "../rules/options.mjs";
import { wornOff } from "../rules/wracks.mjs";
import { opensSorcery, pickedTracks } from "../rules/sorcery-track.mjs";
import { getTable } from "../rules/table-store.mjs";
import { words } from "../text.mjs";
import { whole } from "../numbers.mjs";
import { trackItem } from "./tracks.mjs";

const rating = (/** @type {any} */ i) => Number(i?.system.rating) || 0;
const label = words("Homes.Build");

/**
 * The system keeps the occupation as a personal detail item (slot -1) named
 * after the preset's label until it is typed; the sheet shows it blank then.
 * @param {any} actor
 * @returns {any}
 */
export const occupation = (actor) => actor.items.find((/** @type {any} */ i) => i.type === "personalDetail" && i.system.slotIndex === -1);

/**
 * A hero's Profession as typed, or blank.
 * @param {any} actor
 * @returns {string}
 */
export const professionOf = (actor) => {
  const name = String(occupation(actor)?.name ?? "");
  return name === PRESET.occupationLabel ? "" : name;
};

/**
 * Writes a hero's Profession as text; blank takes it off.
 * @param {any} actor
 * @param {string} typed
 */
export function typeProfession(actor, typed) {
  const name = typed.trim() || PRESET.occupationLabel;
  const item = occupation(actor);
  return item ? item.update({ name }) : actor.createEmbeddedDocuments("Item", [{ type: "personalDetail", name, system: { slotIndex: -1 } }]);
}

/** The ability whose hero picks what it hurts, or none. */
export const sorceryOf = (/** @type {any} */ actor) => actor.items.find((/** @type {any} */ i) => {
  const r = roleOf(i, MODULE_ID);
  return r.choose && r.hurts.length > 1;
}) ?? null;

/**
 * What each language a hero has asks for and does not find: the ranks of its
 * ability and of its Ally together, by the languages table.
 * @param {any} actor
 * @returns {Record<string, {need: number, have: number, from: string}>} by the line's id
 */
function languagesShort(actor) {
  const sheet = sheetOf(actor);
  const rows = getTable("languages");
  const allies = read("allegiances", sheet.allegiances).filter((a) => a.side === "for");
  /** @type {Record<string, {need: number, have: number, from: string}>} */
  const short = {};
  for (const line of read("languages", sheet.languages)) {
    const row = rows.find((r) => String(r.name ?? "").trim() === line.name.trim() && Number(r.ranks) > 0);
    if (!row) continue;
    const [named, ally] = [String(row.ability ?? "").trim(), String(row.ally ?? "").trim()];
    const ranks = [
      ...actor.items.filter((/** @type {any} */ i) => named && i.type.endsWith("Ability") && !temporaryOf(i) && (abilityKey(i, MODULE_ID) || keyOf(i.name)) === keyOf(named)).map(rating),
      ...allies.filter((a) => ally && allegianceKey(a.name) === allegianceKey(ally)).map((a) => a.rating),
    ];
    const have = ranks.reduce((n, r) => n + r, 0);
    if (have < Number(row.ranks)) short[line.id] = { need: Number(row.ranks), have, from: [named, ally].filter(Boolean).join(" + ") };
  }
  return short;
}

/**
 * Each ability that gives the hero Sorcery.
 * @param {any} actor
 * @returns {import("./build.mjs").Gives[]}
 */
export const opensOf = (actor) => actor.items.filter((/** @type {any} */ i) => !temporaryOf(i) && !outOfPlay(i) && opensSorcery(i)).map((/** @type {any} */ i) => {
  const { corruption, wracks } = roleOf(i, MODULE_ID);
  return { rank: rating(i), corruption, wracks: Boolean(wracks) };
});

/** Those ranks in all. */
export const sorceryRanks = (/** @type {any} */ actor) => opensOf(actor).reduce((n, x) => n + x.rank, 0);

/** The ranks that give a Sphere each: those of Sorcery, and Spirit Sight's where an optional rule says so. */
export const sphereRanks = (/** @type {any} */ actor) => sorceryRanks(actor) + (optionOn("sightSpheres") ? rating(abilityOf(actor, "spirit-sight")) : 0);

/** The most ranks an Investigative ability may have without the GM's word: its own, else the rules'; null while neither says. */
export const capOf = (/** @type {any} */ item) => item.getFlag(MODULE_ID, "cap") ?? rulesValues().investigativeCap ?? null;

/** The most best things in life a hero has: their own number, else the rules'; null while neither says. */
export const bestMost = (/** @type {any} */ actor) => sheetOf(actor).bestMost ?? rulesValues().buildDrives ?? null;

/** What a mark on such a language says. */
const saysShort = (/** @type {{need: number, have: number, from: string}} */ s) => game.i18n?.format("SOTS-EXTRAS.Sheet.LanguageShort", s) ?? "";

/**
 * The Spheres and the languages a hero has, beside how many the rules give for their ranks.
 * @param {any} actor
 */
export function countsOf(actor) {
  const sheet = sheetOf(actor);
  const [spheres, born, more] = ["buildSpheres", "languageBorn", "languageRanks"].map(said);
  const teaches = actor.items.filter((/** @type {any} */ i) => i.type.endsWith("Ability") && !temporaryOf(i) && roleOf(i, MODULE_ID).languages).reduce((/** @type {number} */ n, /** @type {any} */ i) => n + rating(i), 0);
  const short = languagesShort(actor);
  return {
    short: Object.fromEntries(Object.entries(short).map(([id, s]) => [id, saysShort(s)])),
    spheres: counted(read("spheres", sheet.spheres), spheres === null ? null : spheres * sphereRanks(actor)),
    languages: counted(read("languages", sheet.languages), more === null ? null : Number(born) + more * teaches),
  };
}

const isTrack = (/** @type {any} */ i) => i.type === "generalAbility" && i.system.linkToResource && TRACKS.some((x) => x.key === i.system.resourceId);

/** Whether a hero has gained or spent Advancement points, and so is past being made. */
export function advanced(/** @type {any} */ actor) {
  const { earned, advances } = advancement(sheetOf(actor));
  return Boolean(earned || advances.length);
}

/**
 * The points a new hero is built from beside its ranks; null once it has
 * advanced, or while the rules say nothing of them.
 * @param {any} actor
 */
export function buildOf(actor) {
  const sheet = sheetOf(actor);
  if (advanced(actor)) return null;
  const items = /** @type {any[]} */ (actor.items.contents).filter((i) => !temporaryOf(i) && !outOfPlay(i));
  const sides = read("allegiances", sheet.allegiances);
  const origin = originOf(actor);
  const bought = items.filter((i) => i.type === "investigativeAbility" && rating(i) > 0);
  // one who changed in play has what both of them grant
  const grants = [origin, changedInto(actor)].map((o) => grantedBy(o, bought));
  const ranks = {
    ancestry: origin?.system.kind === "ancestry",
    general: items.filter((i) => i.type === "generalAbility" && !i.system.linkToResource).map(rating),
    tracks: items.filter(isTrack).map((i) => rating(i) + wornOff(i)),
    investigative: items.filter((i) => i.type === "investigativeAbility").map((i) => ({ group: ability(String(i.getFlag(MODULE_ID, "key") ?? ""))?.group ?? String(i.system.categoryId), rating: rating(i), granted: grants.some((granted) => granted(i)) })),
    allies: sides.filter((a) => a.side === "for").map((a) => a.rating),
    enemies: sides.filter((a) => a.side === "against").map((a) => a.rating),
    spheres: read("spheres", sheet.spheres).filter((x) => String(x.name).trim()).length,
    opens: opensOf(actor),
    sight: sphereRanks(actor) - sorceryRanks(actor),
    drives: read("best", sheet.best).filter((x) => String(x.text ?? "").trim()).length,
    gear: items.filter((i) => isGear(i) && i.getFlag(MODULE_ID, "iconic")).length,
    grit: Number(actor.system.stats?.grit) || 0,
  };
  const seats = Math.max(1, game.users?.filter((u) => !u.isGM).length ?? 1);
  const players = whole(rulesValues().buildPlayers) || seats;
  const tiers = getTable("heroTiers").filter((r) => r.name).map((r) => ({ ...r, picked: r.name === sheet.tier }));
  const lines = tally(ranks, { ...rulesValues(), buildDrives: bestMost(actor) ?? undefined }, pointsFor(getTable("buildPoints"), players), tiers.find((r) => r.picked), { players, added: addedAbilities(), printed: Number(sheet.printed) || 0, given: sheet.given });
  return lines.length ? { lines: lines.map((l) => ({ ...l, over: l.both || l.top > 0 || (l.have > l.of && l.key !== "gear"), label: label(l.key) })), players, tiers, bonus: Number(sheet.printed) ? 0 : bonusFor(ranks, rulesValues()) } : null;
}

/**
 * The value of a rule the sheet's own should match, null while the rules say nothing.
 * @param {string} key
 */
const said = (key) => {
  const v = rulesValues()[key];
  return typeof v === "number" ? v : null;
};

/**
 * What the steps' checks read off a hero's sheet.
 * @param {any} actor
 * @returns {import("./hero-steps.mjs").Facts}
 */
export function factsOf(actor) {
  const sheet = sheetOf(actor);
  const repute = ownRepute(actor);
  const stats = actor.system.stats ?? {};
  const { spheres, languages, short } = countsOf(actor);
  const sorcery = sorceryOf(actor);
  const casts = abilityOf(actor, "sorcery");
  const labels = /** @type {Partial<Record<string, string>>|undefined} */ (CONFIG.Actor.typeLabels);
  const origin = game.i18n?.localize(labels?.pc ?? "") ?? "";
  const name = String(actor.name ?? "").trim();
  return {
    profession: professionOf(actor),
    adjectives: String(sheet.adjectives ?? ""),
    // the name Foundry gives a new actor is not one the player chose
    named: Boolean(name) && name !== origin && !(name.startsWith(`${origin} (`) && name.endsWith(")")),
    sorcery: { ranks: sorceryRanks(actor), both: ruledOut(opensOf(actor)), cast: casts && !outOfPlay(casts) ? rating(casts) : 0, spheres, aimed: !sorcery || pickedTracks(sorcery).length === 1, learned: Boolean(String(sheet.learned ?? "").trim()) },
    languages: { ...languages, unmet: Object.keys(short).length },
    thresholds: TRACKS.map(({ key, threshold }) => {
      const track = trackItem(actor, key);
      return { key: threshold, now: Number(stats[threshold]) || 0, book: track && !sheet.ownThreshold?.[key] ? thresholdFor(rating(track), rulesValues()) : null };
    }),
    grit: [{ key: "grit", now: Number(stats.grit) || 0, book: said("buildGrit") }],
    start: [
      { key: "wealth", now: wealthOf(sheet.wealth), book: said("buildWealth") },
      { key: "repute", now: repute.kind === "low" ? -repute.most : repute.most, book: said("buildRepute") },
    ],
  };
}

/**
 * Whether anything a hero is made of stands on the sheet already.
 * @param {any} actor
 */
export function started(actor) {
  const sheet = sheetOf(actor);
  return Boolean(professionOf(actor) || String(sheet.adjectives ?? "").trim() || actor.items.some((/** @type {any} */ i) => (i.type.endsWith("Ability") && rating(i) > 0) || isGear(i)) || ["best", "allegiances", "spheres", "languages"].some((l) => read(/** @type {any} */ (l), sheet[l]).length));
}
