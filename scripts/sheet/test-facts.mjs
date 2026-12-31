/**
 * What holds for a General test before anything is picked: what the hero, their gear
 * and their target bring to it. The window is drawn from these, and the roll made from them.
 */
import { hallFor, hallPoints, hallSpheres } from "../rules/sanctum.mjs";
import { MODULE_ID } from "./pack.mjs";
import { abilityKey } from "./abilities.mjs";
import { weaponOf, weaponsOf } from "./ability-item.mjs";
import { affliction, ails } from "./afflictions.mjs";
import { damageModifierOf, targetDifficulty } from "./card-hits.mjs";
import { targetsNow } from "./card-store.mjs";
import { abilityOf } from "./ability-groups.mjs";
import { piecesOf } from "./pieces.mjs";
import { signed } from "./how-math.mjs";
import { unusedBest } from "./best-thing.mjs";
import { read } from "./lists.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { seesFoe } from "../rules/sees.mjs";
import { bandEntries, heroPenalty } from "../rules/hero-bands.mjs";
import { cureFor, lent, maneuverHelp, readyFor, spheresLent, usesOf, wornFor } from "../rules/worn.mjs";
import { nameOf, rankOf } from "../rules/ranks.mjs";
import { isBerserk, rageOf } from "../rules/berserk.mjs";
import { isCorruption } from "../rules/corruption-cost.mjs";
import { optionOn } from "../rules/option-on.mjs";
import { nowOf } from "../rules/effects.mjs";
import { diceOf, manyDice } from "../rules/twice.mjs";
import { watchNow } from "../rules/round-boost.mjs";
import { fieldPenalty, fight, reachOf, thrownTo } from "../rules/field.mjs";
import { affects, opensSorcery, trackChoice } from "../rules/sorcery-track.mjs";
import { toLoad } from "../rules/loading.mjs";
import { isFoe } from "../rules/sides.mjs";
import { needsLeave, unratedLoss } from "../rules/unrated.mjs";
import { words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { roleFor } from "./any-ability.mjs";
import { inWords, labelled, oneTarget, ownCoverList, stoodPieces, usualDifficulty } from "./board-says.mjs";

const t = words("Roll");
const how = words("How");

/**
 * @typedef {{difficulty?: number, help?: {bonus: number, raise: number, paid?: import("../rules/undo.mjs").Change[]}, disease?: boolean, resist?: boolean, noticed?: boolean, retry?: import("../rules/retry-note.mjs").Retry, spell?: {maneuver: string, point: string}, board?: boolean, menu?: any[], missing?: boolean, out?: boolean, called?: boolean, typed?: Record<string, string>, on?: On, any?: import("./any-ability.mjs").Any, words?: string, pointless?: boolean, answered?: () => boolean}} TestOptions a Difficulty to offer instead, what the others in on it do to the test, whether it resists a disease, or anything that ails, the failed test it tries again, and the spell it casts: its words as the Maneuver, and its Corruption as the point picker names it; board: whether to open the window; menu: what else the window's menu offers; missing: nobody is targeted; out: the hero is defeated; called: the GM or the rules asked for it, though no Difficulty is given; typed: fields filled in as if by hand; on: what else it stands at; any: the window's own choice of ability; words: all a player is told of the Difficulty given, where the GM keeps the number; pointless: whether no Investigative point may go on it, as where a side has spent its one; answered: whether what asked for it has its answer, looked at again as the board is pressed
 */

/** @typedef {{label: string, rows: import("./how-math.mjs").Row[], offers?: Record<string, {label: string, entries: import("../pick-math.mjs").Entry[]}>, says?: string, what?: import("./how-math.mjs").Row}} On what: what the test is for, a line on its card; values of whoever asks for the roll, each with a key of its own: a pick on the board like any other; offers: picks that start off; says: a line of its own on the board */

/**
 * A hero's ranks in an Investigative ability, by its key; null without any.
 * @param {any} actor
 * @param {string} key
 */
export function rankedIn(actor, key) {
  const n = rankOf(actor, key);
  return n ? { name: nameOf(actor, key), uuid: String(abilityOf(actor, key)?.uuid ?? ""), n } : null;
}

/** The points a test may take from an ability now: a track's down to its least. */
export const poolNow = (/** @type {any} */ item) => Math.max(0, Number(item.system.pool ?? 0) - (item.system.linkToResource ? Number(item.system.min) || 0 : 0));

/**
 * What a hero's Vigilance takes off the Difficulty of noticing something: its ranks, and what a point bought for the scene.
 * @param {any} actor
 */
export const alertOf = (actor) =>
  int(rulesValues().alertRank) * rankOf(actor, "vigilance") + int(nowOf(actor).alertness);

/**
 * The foes whose Alertness or Stealth a test may meet: a Stealth test sneaks
 * past one or spots one, a Burglary test finds a hidden trap. They are the ones
 * targeted, else, for the GM alone, the ones on the viewed scene, whose sheet
 * has a number there: a player is not told who on the scene is in hiding.
 * @param {("alertness"|"stealth")[]} stats
 * @returns {{id: string, n: number, label: string}[]}
 */
function watchers(stats) {
  const targeted = targetsNow().map((x) => /** @type {any} */ (foundry.utils.fromUuidSync(x.uuid)));
  const placed = /** @type {any[]} */ (!game.user?.isGM ? [] : /** @type {any} */ (game.scenes).viewed?.tokens?.contents ?? []).filter((x) => !x.hidden && isFoe(x));
  const foes = new Map((targeted.length ? targeted : placed).filter((/** @type {any} */ x) => x?.actor?.type === "npc").map((/** @type {any} */ x) => [x.name, x]));
  return [...foes.values()].flatMap((token) => stats.flatMap((what) => {
    const n = watchNow(token.actor, what);
    return n ? [{ id: `${token.id}:${what}`, n, label: t(`Watch.${what}`, { name: token.name, n: signed(n) }) }] : [];
  }));
}

/** @typedef {"health"|"morale"} Track */

/**
 * Whether a test the hero's player makes unasked waits for the GM's leave: one asked for, tried again or made as an attack does not.
 * @param {any} item
 * @param {TestOptions} options
 */
export const waitsForLeave = (item, options) =>
  needsLeave(item) && !options.called && !options.retry && !options.help && !options.words && typeof options.difficulty !== "number" && !roleFor(item, options.any).hurts.length;

/** Whether a weapon still has to be loaded. */
export const unloaded = (/** @type {any} */ w) => toLoad(w) > 0;

/**
 * Who rolls, and as what.
 * @param {any} item
 * @param {TestOptions} options
 */
function rollerOf(item, options) {
  const role = roleFor(item, options.any);
  return {
    item,
    options,
    actor: item.parent,
    key: abilityKey(item, MODULE_ID),
    role,
    // a combat test against one target rolls against that target's Threshold
    combat: role.hurts.length > 0,
    linked: Boolean(item.system.linkToResource),
    rating: Number(item.system.rating ?? 0),
    rules: rulesValues(),
    help: options.help ?? { bonus: 0, raise: 0, paid: [] },
    usual: usualDifficulty(),
    least: options.retry?.least ?? 0,
    // a Difficulty the GM asked for in words is told in words
    asked: options.words && !game.user?.isGM ? how("InWords", { than: options.words }) : "",
  };
}

/** @typedef {ReturnType<typeof rollerOf>} Roller */

/**
 * What a hero attacks with, and which track that may hurt.
 * @param {Roller} at
 */
function attackWith({ item, options, actor, key, role, combat }) {
  // each weapon the hero may attack with, and the Threshold met with it: the field's distance and cover are in it
  const weapons = combat ? weaponsOf(actor, key) : [];
  // one attack hurts Health or Morale: the hero's pick first, the other where the rules let them have it
  const may = options.any ? { all: role.hurts, open: role.hurts, price: null, corruption: null } : trackChoice(item);
  // with no Sorcery to attack with, Warfare and Sway do what the hero's Spheres can
  const instead = combat && key !== "sorcery" && optionOn("noSorcery");
  const ownSpheres = key === "sorcery" || instead ? [...read("spheres", actor?.getFlag(MODULE_ID, "sheet")?.spheres), ...hallSpheres(actor)].filter((s) => s.name && (!instead || affects(s).some((x) => may.open.includes(x)))) : [];
  // the first Sphere that can do what the hero may is the one offered
  const firstSphere = instead ? undefined : ownSpheres.find((s) => affects(s).some((x) => may.open.includes(x))) ?? ownSpheres[0];
  const first = may.all.find((x) => !firstSphere || affects(firstSphere).includes(x)) ?? may.all[0];
  const strongest = weaponOf(actor, key);
  const held = unloaded(strongest) ? (weapons.find((w) => !unloaded(w)) ?? null) : strongest;
  return { weapons, may, instead, ownSpheres, firstSphere, first, held };
}

/**
 * What a blow from hiding adds, for someone skilled at it.
 * @param {Roller} at
 */
function ambushOf({ actor, key, rules }) {
  const sly = key === "warfare" ? rankedIn(actor, "skulduggery") : null;
  const ambush = sly && Number(rules.hiddenDamage) > 0 ? { item: sly, n: Number(rules.hiddenDamage) * sly.n } : null;
  return { ambush, fromHiding: Boolean(ambush && nowOf(actor).hidden) };
}

/**
 * What no ranks cost, and the best things in life that may help.
 * @param {Roller} at
 */
function bestOf({ actor, combat, linked, rating }) {
  const loss = combat ? unratedLoss(actor, rating) : 0;
  // an ability with no ranks may be tried by checking off a best thing in life (core p. 17), an attack with one made without its drawbacks (p. 70)
  const tries = (combat ? loss > 0 : !linked && !(rating > 0)) ? unusedBest(actor) : [];
  // any other roll may take its bonus on the die
  return { loss, tries, things: tries.length || optionOn("bestReroll") ? [] : unusedBest(actor) };
}

/**
 * The points besides the ability's own that a test may take: Investigative ones, those an item lends, and a sanctum's.
 * @param {Roller} at
 */
function pointsOf({ item, actor, key, combat, rules, options }) {
  const items = /** @type {any[]} */ (actor?.items ?? []);
  // the bonuses an attack may take, each offered once its rules value is set
  const pointBonus = combat ? rules.attackSpendBonus : rules.generalSpendBonus;
  const set = typeof pointBonus === "number" && !options.pointless;
  // an item that opens Spheres answers only to someone Corruption has a hold on
  const corrupted = key === "sorcery" && items.some((i) => isCorruption(i) && Number(i.system.rating) > 0);
  return {
    pointBonus,
    points: set ? items.filter((i) => i.type === "investigativeAbility" && Number(i.system.pool) > 0) : [],
    gives: corrupted || items.some((i) => opensSorcery(i) && Number(i.system.rating) > 0),
    spheres: corrupted ? spheresLent(actor) : [],
    lends: key === "sorcery" && set ? lent(actor).filter((w) => corrupted || !actor.items.get(w.id).system.fields.spheres) : [],
    // what the sanctum adds, to this ability and of the Investigative points behind an attack
    hall: optionOn("pointsAfter") ? null : hallFor(item),
    halls: set ? hallPoints(actor) : [],
  };
}

/**
 * What someone's point put on for the next test of this kind: used up by it.
 * @param {Roller} at
 */
function nextOf({ options, actor, key, linked }) {
  const heldBonus = () => {
    if (key === "stealth") return "nextStealth";
    if (key === "preparedness") return "nextPrepared";
    return linked ? "nextResist" : "";
  };
  const kind = heldBonus();
  return kind && Number(nowOf(actor)[kind]) ? { kind, n: Number(nowOf(actor)[kind]), on: kind !== "nextResist" || Boolean(options.resist) } : null;
}

/**
 * What the hero's gear does here: points to draw, a cure, weight in the water, help with a Maneuver.
 * @param {Roller} at
 * @param {any[]} weapons
 */
function gearOf({ options, actor, key, combat, rules }, weapons) {
  const well = key === "sorcery" ? readyFor(actor, "pool")[0] : undefined;
  const maneuvers = combat && ("maneuverLoss" in rules || optionOn("maneuverTest"));
  return {
    well,
    inWell: well ? (usesOf(actor.items.get(well.id))?.left ?? 0) : 0,
    cure: options.disease ? cureFor(actor) : null,
    swim: key === "athletics" ? wornFor(actor, "swim")[0] : undefined,
    maneuvers,
    aids: maneuvers ? maneuverHelp(actor, weapons) : [],
    rage: combat && key === "warfare" && fight() && !isBerserk(actor) ? rageOf(actor) : null,
  };
}

/**
 * What a disease's stage adds to tests of this ability, for what its item says they are to do.
 * @param {Roller} at
 * @returns {any[]}
 */
const illsOf = ({ item, actor, combat }) => (combat ? [] : (actor?.items ?? []).filter(ails).map((/** @type {any} */ i) => ({ name: i.name, ...affliction(i).raises })).filter((/** @type {any} */ r) => r.n && r.on.toLowerCase() === item.name.toLowerCase()));

/**
 * What the hero senses, and who senses them.
 * @param {Roller} at
 */
function sensesOf({ options, actor, key, combat, linked, rules }) {
  // a sense of disaster, for whoever looks for traps
  const seer = key === "burglary" ? rankedIn(actor, "prophecy") : null;
  const watchedBy = () => {
    if (key === "stealth") return watchers(["alertness", "stealth"]);
    return key === "burglary" ? watchers(["stealth"]) : [];
  };
  return {
    seer,
    sensed: seer ? (Number(rules.trapSense) || 0) * seer.n : 0,
    // in disguise all scene, but only against being recognized (core p. 135)
    disguise: key === "stealth" ? Number(nowOf(actor).disguise) || 0 : 0,
    // a foe's senses against one who sneaks, its stealth against one who looks for it, and the hero's own Alertness
    watched: watchedBy(),
    alert: combat || options.noticed || linked ? 0 : alertOf(actor),
  };
}

/**
 * All that holds for a test before anything is picked.
 * @param {any} item a General ability
 * @param {TestOptions} options
 */
export function testFacts(item, options) {
  const at = rollerOf(item, options);
  const { actor, key } = at;
  const armed = attackWith(at);
  return {
    ...at,
    // what may be spent: a hero strains Health and Morale below 0 on their own tests, down to the track's Min (core pp. 77 and 81)
    pool: poolNow(item),
    ...armed,
    // the hero's bands raise every General test but Health's and Morale's own; the dialog says by how much
    bands: at.linked ? [] : heroPenalty(actor),
    ...ambushOf(at),
    ...bestOf(at),
    ...pointsOf(at),
    ...gearOf(at, armed.weapons),
    ...sensesOf(at),
    next: nextOf(at),
    leave: waitsForLeave(item, options),
    ills: illsOf(at),
    dice: diceOf(actor, key),
    many: manyDice(actor),
    difficulty: startsWith({ ...at, ...armed }),
    // a Threshold the roller may not see is met all the same: the board and the card say it in words
    unseen: Boolean(at.asked) || (Boolean(standsIn({ ...at, ...armed }, armed.held, armed.first)) && !seesFoe(oneTarget(), "threshold")),
  };
}

/** @typedef {ReturnType<typeof testFacts>} Facts */

/**
 * The Threshold met with this weapon by an attack on this track; null where it is no attack, or nobody's to meet.
 * @param {Pick<Roller, "actor"|"combat"|"key">} at
 * @param {any} weapon
 * @param {Track} track
 */
const meets = ({ actor, combat, key }, weapon, track) => (combat ? targetDifficulty([track], actor, { ability: key, reach: reachOf(key, weapon), most: thrownTo(weapon?.system.tags) }) : null);

/**
 * The same, but for a Difficulty given beforehand: what the target stands behind is not in that.
 * @param {Pick<Roller, "actor"|"combat"|"key"|"options">} at
 * @param {any} weapon
 * @param {Track} track
 */
export const standsIn = (at, weapon, track) => (typeof at.options.difficulty === "number" || at.options.retry ? null : meets(at, weapon, track));

/**
 * The Difficulty the window starts with; blank where the system has none, so the GM sets it.
 * @param {Roller & ReturnType<typeof attackWith>} at
 * @returns {number|string}
 */
function startsWith(at) {
  // another try meets the same Difficulty, for more points
  if (at.options.retry) return at.options.retry.typed ?? "";
  if (typeof at.options.difficulty === "number") return at.options.difficulty;
  return meets(at, at.held, at.first)?.own ?? at.usual;
}

/**
 * What stands before anything is picked, for the track the attack hurts.
 * @param {Facts} at
 * @param {Track|undefined} track
 */
const standing = ({ options, actor, key, linked, bands, help }, track) => [...(options.on?.rows ?? []), ...bands, ...(linked ? [] : fieldPenalty(actor, track ? [track] : [], key)), ...(help.raise ? [{ key: "others", n: help.raise, text: how("Eases", { n: signed(help.raise), name: t("Others") }) }] : [])];

/**
 * The picks of the Difficulty: the target's cover and range, then what holds the roller back.
 * @param {Facts} at
 * @param {any} weapon
 * @param {Track} track
 */
export function piecesFor(at, weapon, track) {
  const stood = standsIn(at, weapon, track);
  const label = labelled(at.options.on);
  return {
    stood,
    met: stoodPieces(stood, at.key, reachOf(at.key, weapon), thrownTo(weapon?.system.tags)),
    held: piecesOf(standing(at, track), at.linked ? label : { ...label, band: { label: how("Piece.band"), entries: bandEntries() }, ...(at.combat ? ownCoverList() : {}) }),
  };
}

/**
 * The damage a hit adds before anything typed: the weapon's, less for an ability with no rank.
 * @param {Facts} at
 * @param {any} weapon
 * @param {boolean} [ready] whether a best thing in life sets that aside for the round
 */
export const weaponDamage = ({ actor, key, rating }, weapon, ready = false) => damageModifierOf(weapon, ready ? 1 : rating, actor, key);

/**
 * What the roller is told of a Threshold they may not see.
 * @param {Facts} at
 * @param {import("./board-says.mjs").Stood|null} stood
 * @param {Track} track
 */
export const toldOfIt = ({ asked, usual }, stood, track) => asked || inWords(stood?.own, track, usual);
