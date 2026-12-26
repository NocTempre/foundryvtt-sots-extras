/**
 * Damage rolls: a hit's, or one rolled alone, with the dice the attacker buys for it.
 */
import { defaultRole } from "./abilities.mjs";
import { boardAsked } from "./board.mjs";
import { hitTracks } from "./layout.mjs";
import { targetsNow } from "./cards.mjs";
import { howFlag } from "./how.mjs";
import { damageRow, extra, extras } from "./board-parts.mjs";
import { save, saveValue } from "./board-save.mjs";
import { signed } from "./how-math.mjs";
import { damageFormula, liftOf } from "./damage-math.mjs";
import { withTerm } from "./best-thing.mjs";
import { formulaOf } from "../rules/corruption-math.mjs";
import { bondOf } from "../rules/bond.mjs";
import { rulesNames, rulesValues } from "../rules/rules.mjs";
import { isCorruption } from "../rules/corruption.mjs";
import { buyCorruption, corruptionFields, corruptionSpend, strikeArea } from "../rules/area.mjs";
import { paidFlag, spendPoints } from "../rules/undo.mjs";
import { optionOn } from "../rules/options.mjs";
import { piercing } from "../rules/round-boost.mjs";
import { esc, textOf, words } from "../text.mjs";
import { int, whole } from "../numbers.mjs";
import { ask, field } from "./ask.mjs";

const t = words("Roll");
const how = words("How");
const board = words("Board");

/**
 * What a hit adds to its damage: the weapon's own, and what was typed over it.
 * @param {any} weapon
 * @param {number} own
 * @param {number} typed
 * @param {{n: number, item: any}|null} [more] what an ability adds besides
 * @returns {import("./how.mjs").Row[]}
 */
export const damageRows = (weapon, own, typed, more = null) => [
  ...(own ? [{ text: how("Damage", { n: signed(own), name: weapon?.name ?? how("Unranked") }), ...(weapon?.uuid ? { uuid: String(weapon.uuid) } : {}) }] : []),
  ...(more ? [{ text: how("Damage", { n: signed(more.n), name: more.item.name }), uuid: String(more.item.uuid) }] : []),
  ...(typed !== own + (more?.n ?? 0) ? [{ text: how("DamageTyped", { n: signed(typed), was: signed(own + (more?.n ?? 0)) }) }] : []),
];

/**
 * Which of the two an attack that may hurt either hurts this time; nothing to ask when it hurts one.
 * @param {("health"|"morale")[]} tracks
 */
export const hurtsField = (tracks) => (tracks.length > 1 ? `<div class="form-group"><label>${esc(t("Hurts"))}</label><select name="track">${tracks.map((x) => `<option value="${x}">${esc(t(`Track.${x}`))}</option>`).join("")}</select></div>` : "");

/**
 * @param {("health"|"morale")[]} tracks
 * @param {any} got the dialog's answer
 * @returns {{tracks?: ("health"|"morale")[]}} the one picked, or nothing where there was no choice
 */
export const hurtsPicked = (tracks, got) => (tracks.length > 1 ? { tracks: [tracks.find((x) => x === got.track) ?? tracks[0]] } : {});

/** The points an attack spent as its die's floor; an optional rule lifts the lowest die by them instead, once it is rolled. */
const floorOf = (/** @type {number} */ n) => (optionOn("raiseLowest") ? 0 : n);

/**
 * What an attack item says of a hit, for its card: only what it does say.
 * @param {any} actor
 * @param {{tracks?: ("health"|"morale")[], dodgeable?: boolean, route?: import("./layout.mjs").Route}} says
 */
export function hitRole(actor, { tracks, dodgeable, route }) {
  const pierces = piercing(actor, route);
  return { ...(tracks ? { tracks } : {}), ...(dodgeable !== undefined ? { dodgeable } : {}), ...(pierces ? { route: pierces } : {}) };
}

/**
 * Damage the roller set as a number, in place of dice; null when dice are rolled.
 * @param {Record<string, any>} got the window's answers
 * @param {number} fixed the foe's own
 * @returns {{n: number, net: boolean, rows: import("./how.mjs").Row[]}|null}
 */
function setDamage(got, fixed) {
  const { effect } = damageExtra(got);
  if (effect !== undefined) return { n: effect, net: true, rows: [{ text: t("ByHand") }] };
  const n = fixedTyped(got);
  return n ? { n, net: false, rows: n === fixed || !fixed ? [] : [{ text: how("Typed", { n, was: fixed }) }] } : null;
}

/**
 * The dice of a damage roll: those typed by hand stand as typed, the ones offered take the floor said.
 * @param {Record<string, any>} got the window's answers
 * @param {string} earned the ones offered
 * @param {number} crit
 */
function diceSaid(got, earned, crit) {
  const typed = String(got.dice).trim();
  return typed && typed !== earned && foundry.dice.Roll.validate(typed) ? typed : damageFormula({ spent: floorOf(int(got.spent)), crit, extraDice: 0, modifier: 0 });
}

/** @typedef {{actor: any, item?: any, name: string, ability: string, modifier?: number, fixed?: number, targets?: {uuid: string, name: string}[], spent?: number, crit?: number, tracks?: ("health"|"morale")[], dodgeable?: boolean, route?: import("./layout.mjs").Route, board?: boolean}} From who rolls, for which attack (its name and key), the modifier to offer, a foe's fixed damage, offered to be typed over, whom it hurts (the roller's targets unless an attack card names the ones it hit), what the attack earned: points spent, a critical; and, from an attack item, the tracks it hurts and whether it can be dodged */

/**
 * A damage roll of typed dice and modifier, posted to chat for the table to apply.
 * @param {From} from
 */
export async function rollDamage(from) {
  const { actor, item, name, ability, tracks } = from;
  const [fixed, spent, crit] = [int(from.fixed), int(from.spent), int(from.crit)];
  const both = tracks?.length ? tracks : hitTracks(defaultRole(ability));
  const modifier = from.modifier || (bondOf(actor)?.n ?? 0);
  const savers = (/** @type {Record<string, any>} */ now) => (item ? [...saveValue(item, "system.damage.modifier", now.modifier, t("Modifier")), ...saveValue(item, "system.damage.fixed", now.fixed, board("Fixed"))] : []);
  // the dice a hit earned: the attack's spend sets the die's floor, a critical adds its dice
  const earned = damageFormula({ spent: floorOf(spent), crit, extraDice: 0, modifier: 0 });
  const got = await ask(
    t("DamageTitle", { name }),
    hurtsField(both)
    + field(t("AttackSpend"), "spent", spent, { type: "number", min: 0, step: 1 })
    + damageRow(fixedField(fixed) + field(t("Dice"), "dice", earned, { type: "text" }) + field(t("Modifier"), "modifier", modifier, { type: "number", step: 1 }))
    + extras([extra("bought", boughtFields(actor))]),
    board("RollOnce"),
    {},
    { board: from.board ?? boardAsked(), savers },
  );
  if (!got) return;
  if (got.save) {
    await save(actor, savers(got));
    return;
  }
  const flavor = t("DamageFlavor", { name });
  /** @type {CardMade} */
  const card = { kind: "damage", ability, targets: from.targets, ...hitRole(actor, from), ...hurtsPicked(both, got) };
  const set = setDamage(got, fixed);
  if (set) {
    await post(actor, String(set.n), flavor, { ...card, ...(set.net ? { net: true } : {}) }, { made: { line: how("Fixed", { n: set.n }), rows: set.rows } });
    return;
  }
  await rollDice(from, got, { card, flavor, earned, modifier, both });
}

/**
 * Rolls the dice a damage window was left with, and those bought besides.
 * @param {From} from
 * @param {Record<string, any>} got the window's answers
 * @param {{card: CardMade, flavor: string, earned: string, modifier: number, both: ("health"|"morale")[]}} offered what the window offered: the dice earned and the modifier; both: the tracks the attack may hurt
 */
async function rollDice(from, got, { card, flavor, earned, modifier, both }) {
  const { actor, name } = from;
  const { dice: more, flat, area } = await buyDice(actor, damageExtra(got));
  const dice = diceSaid(got, earned, int(from.crit)) + (more ? ` + ${more}d6` : "");
  const mod = int(got.modifier) + flat;
  const targets = from.targets ?? targetsNow();
  const floored = Boolean(floorOf(1));
  await post(actor, mod ? `${dice} + ${mod}` : dice, flavor, { ...card, targets }, {
    made: {
      line: how("Dice", { formula: mod ? `${dice} ${signed(mod)}` : dice }),
      rows: [
        ...(Number(got.spent) > 0 ? [{ text: how(floored ? "Floored" : "Lifted", { n: Math.trunc(Number(got.spent)) }) }] : []),
        ...damageRows({ name }, modifier, mod - flat),
        ...(flat ? [{ text: how("Damage", { n: signed(flat), name: t("ByHand") }) }] : []),
      ],
    },
    spent: floored ? 0 : int(got.spent),
  });
  if (area) await strikeArea(actor, area, targets[0], hurtsPicked(both, got).tracks ?? both);
}

/**
 * The points a hero may put into damage: Investigative ones for dice, when
 * they can say how the ability hurts the target, and Corruption.
 * @param {any} actor
 * @returns {string}
 */
export function boughtFields(actor) {
  const per = rulesValues().spendDice;
  const boosts = typeof per === "number" ? (actor?.items ?? []).filter((/** @type {any} */ i) => i.type === "investigativeAbility" && !isCorruption(i) && Number(i.system.pool) > 0) : [];
  return (
    `${(boosts.length
      ? `<div class="form-group"><label>${esc(t("Boost", { n: per }))}</label><select name="boost"><option value="">${esc(t("None"))}</option>${boosts.map((/** @type {any} */ i) => `<option value="${esc(i.id)}">${esc(i.name)} (${i.system.pool})</option>`).join("")}</select></div>${field(t("BoostPoints"), "boostPoints", 1, { type: "number", min: 1, step: 1 })}`
      : "") + corruptionFields(actor)}<p class="sots-roll-one-ability" hidden>${esc(t("OneAbility"))}</p>`
  );
}

/**
 * @param {Record<string, any>} got the dialog's answers
 * @param {number} [own] what the weapon or the foe's attack adds by itself, which the field showed
 * @returns {Extra}
 */
export const damageExtra = (got, own = 0) => ({ modifier: int(got.damageModifier) - own, boost: String(got.boost ?? ""), boostPoints: whole(got.boostPoints), corruption: corruptionSpend(got), ...(String(got.effect ?? "").trim() === "" ? {} : { effect: whole(got.effect) }) });

/**
 * The damage a hit does, rolled with the attack. Spends the points the
 * attacker chose for it, now that it hit.
 * @param {any} actor
 * @param {{spent: number, crit: number, modifier?: number, fixed?: number, dice?: string, extra?: Extra}} hit crit: the dice a critical adds; dice: in place of the ordinary die
 * @returns {Promise<Damage & {area?: import("../rules/area.mjs").Area|null}>} area: what Corruption does around the target, beside it
 */
export async function hitDamage(actor, { spent, crit, modifier = 0, fixed = 0, dice: base, extra: added }) {
  const typed = added?.effect;
  if (fixed > 0 && typeof typed !== "number") return { formula: String(fixed), total: fixed };
  const bought = await buyDice(actor, added);
  if (typeof typed === "number") return { formula: String(typed), total: typed, net: true, area: bought.area };
  const lifts = optionOn("raiseLowest");
  const dice = damageFormula({ spent: lifts ? 0 : spent, crit: 0, extraDice: 0, modifier: modifier + (added?.modifier ?? 0), base }) + (bought.dice ? ` + ${bought.dice}d6` : "") + (bought.flat ? ` + ${bought.flat}` : "");
  const [roll, more] = await Promise.all([rolled(dice), crit > 0 ? rolled(`${crit}d6`) : null]);
  const own = lifts ? liftOf(facesOf([roll]), spent) : 0;
  // a critical's dice are kept apart: they are given up for an extra foe
  if (!more) return { ...lifted(dice, roll.total, own), area: bought.area };
  return { ...lifted(`${dice} + ${crit}d6`, roll.total + more.total, lifts ? liftOf(facesOf([roll, more]), spent) : 0), crit: lifted(dice, roll.total, own), critDice: crit, area: bought.area };
}

/**
 * A foe's fixed damage, to type over; blank rolls the dice instead (core p. 158: a die may be rolled for it).
 * @param {number} fixed
 */
export const fixedField = (fixed) => (fixed > 0 ? field(t("FixedDamage"), "fixed", fixed, { type: "number", min: 0, step: 1 }) : "");

/** The damage dice of an ability that is no attack of its own: the rules value, else the ordinary die. */
export const ordinaryDice = () => (rulesNames().generalDamage ?? damageFormula({ spent: 0, crit: 0, extraDice: 0, modifier: 0 }));

/** @param {unknown} typed the damage dice as typed; what is no roll goes back to the ordinary ones */
export const diceTyped = (typed) => [textOf(typed).trim(), ordinaryDice()].find((x) => x && foundry.dice.Roll.validate(x));

/** @param {Record<string, any>} got the dialog's answers */
export const fixedTyped = (got) => whole(got.fixed);

/** @typedef {{effect?: number, dice?: number, modifier: number, boost: string, boostPoints: number, corruption: import("../rules/area.mjs").Spend}} Extra */
/** @typedef {{net?: boolean, formula: string, total: number, lift?: number, crit?: {formula: string, total: number}, critDice?: number}} Damage crit: the same damage without the critical's dice; critDice: how many those are; lift: what the points spent added to the lowest die; net: a number the roller set, that no Armor or Grit is taken off */

const rolled = async (/** @type {string} */ formula) => /** @type {any} */ (await new foundry.dice.Roll(formula).evaluate());

/** What each die of some rolls shows. */
const facesOf = (/** @type {any[]} */ rolls) => rolls.flatMap((r) => r.dice.flatMap((/** @type {any} */ d) => d.results.map((/** @type {any} */ x) => ({ shows: Number(x.result), faces: Number(d.faces) }))));

/** A damage roll whose lowest die the points spent raised by so much. */
const lifted = (/** @type {string} */ formula, /** @type {number} */ total, /** @type {number} */ by) => ({ formula, total: total + by, ...(optionOn("raiseLowest") ? { lift: by } : {}) });

/**
 * Rolls dice and gives their total.
 * @param {string} formula
 */
export const rollOf = async (formula) => Number((await rolled(formula)).total);

/**
 * Spends the points the attacker chose for damage, and says what they give.
 * @param {any} actor
 * @param {Extra} [dice]
 * @returns {Promise<{dice: number, flat: number, area: import("../rules/area.mjs").Area|null}>}
 */
export async function buyDice(actor, dice) {
  const per = rulesValues().spendDice;
  const boost = dice?.boost ? actor?.items?.get(dice.boost) : null;
  const bought = boost && typeof per === "number" ? Math.min(Number(boost.system.pool), dice?.boostPoints ?? 0) : 0;
  if (bought) await spendPoints(boost, bought, { told: { text: words("Area")("Adds", { formula: formulaOf({ dice: bought * (per ?? 0), flat: 0 }) }) } });
  const corrupted = await buyCorruption(actor, dice?.corruption);
  return { dice: bought * (per ?? 0) + corrupted.dice + Math.max(0, Number(dice?.dice) || 0), flat: corrupted.flat, area: corrupted.area };
}

/** @typedef {{kind: "attack"|"damage", ability: string, name?: string, modifier?: number, fixed?: number, moved?: Partial<Record<"health"|"morale", number>>, spent?: number, raised?: number, targets?: {uuid: string, name: string}[], maneuver?: string, extra?: any, net?: boolean, tracks?: ("health"|"morale")[], dodgeable?: boolean, ranges?: number[], penalty?: number, penaltyWhy?: string, route?: import("./layout.mjs").Route}} CardMade */

/**
 * Rolls, and posts the result with its card.
 * @param {any} actor
 * @param {string} formula
 * @param {string} flavor
 * @param {CardMade} card
 * @param {{made?: import("./how.mjs").How, paid?: import("../rules/undo.mjs").Change[], spent?: number}} [by] made: how it was worked out; paid: the points it took; spent: what its lowest die is raised to
 */
export async function post(actor, formula, flavor, card, { made, paid = [], spent = 0 } = {}) {
  const fell = await rolled(formula);
  const by = liftOf(facesOf([fell]), spent);
  const roll = by ? withTerm(fell, by) : fell;
  await roll.toMessage(/** @type {any} */ ({ speaker: foundry.documents.ChatMessage.getSpeaker({ actor }), flavor, flags: { "sots-extras": { ...(made ? howFlag(made) : {}), ...paidFlag(paid), card: { ...card, targets: card.targets ?? targetsNow() } } } }));
}
