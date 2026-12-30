/**
 * A foe's rolls: its attack, 1d6 plus the bonus its sheet holds, and its test of anything else.
 */
import { putsFields, readPuts } from "./maneuver-fields.mjs";
import { enemyFields, payEnemy, readEnemy } from "./enemy-point.mjs";
import { MODULE_ID } from "./pack.mjs";
import { defaultRole } from "./abilities.mjs";
import { boardAsked } from "./board.mjs";
import { hitTracks } from "./layout.mjs";
import { targetDifficulty } from "./card-hits.mjs";
import { targetsNow } from "./card-store.mjs";
import { howFlag } from "./how.mjs";
import { boardHead, damageRow, extra, extras, oddsBand, sumRow } from "./board-parts.mjs";
import { drawPieces, piecesOf, readPieces } from "./pieces.mjs";
import { save, savePieces, saveValue } from "./board-save.mjs";
import { signed, split, sumLine } from "./how-math.mjs";
import { bondOf } from "../rules/bond.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { paidFlag } from "../rules/undo.mjs";
import { blindField, blindPick } from "../rules/blind.mjs";
import { optionOn } from "../rules/option-on.mjs";
import { diceFor, diceOf, formulaOf } from "../rules/twice.mjs";
import { apartNow, damageNow } from "../rules/round-boost.mjs";
import { fieldPenalty, reachOf, thrownTo } from "../rules/field.mjs";
import { possessionBonus } from "../rules/last-band.mjs";
import { readyOn } from "../rules/does.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { ask, field } from "./ask.mjs";
import { labelled, noTarget, notesOf, oneTarget, ownCoverList, saveStood, saysNoTarget, stoodPieces } from "./board-says.mjs";
import { damageExtra, damageRows, fixedField, fixedTyped, hitRole, hurtsField, hurtsPicked } from "./damage-roll.mjs";
import { post } from "./roll-card.mjs";
import { payPool, payable, poolFields } from "./foe-pools.mjs";

const t = words("Roll");
const how = words("How");
const board = words("Board");

/** The dice a foe rolls for an ability: two while an effect says so, the better or the worse kept, or as many as an optional rule gives it. */
const foeDie = (/** @type {any} */ actor, /** @type {string} */ ability) => formulaOf(diceFor(actor, diceOf(actor, ability)));

/**
 * A foe's test of something other than an attack: 1d6 plus what the GM types and spends.
 * @param {{actor: any, name: string, ability?: string, difficulty: number, on?: import("./test-facts.mjs").On, typed?: Record<string, string>, flags?: Record<string, unknown>}} from on: what counts against the die, below 0 what helps it; typed: fields filled in as if by hand; flags: what its card carries besides
 * @returns {Promise<number|null>} the result, or null when the window is closed
 */
export async function rollFoeTest({ actor, name, ability = "", difficulty, on, typed: filled, flags = {} }) {
  const poolsWere = payable(actor, "general", ability);
  // what one of its specials adds to such a test, picked where it counts
  const own = readyOn(actor, "test", name);
  const held = piecesOf([...(on?.rows ?? []), ...fieldPenalty(actor, [], ability).filter((r) => r.key === "tactics")], { ...labelled(on), ...(own.length ? { special: { label: t("WithSpecial"), entries: own.map((x) => ({ ...x, n: -x.n })) } } : {}) });
  const got = await ask(`${actor.name}: ${name}`, `${oddsBand()}<input type="hidden" name="final" value="${difficulty}">${poolFields(actor, "general", ability)}${sumRow({ die: true, title: board("OnDie"), start: field(t("Bonus"), "bonus", 0, { type: "number", step: 1 }), pieces: drawPieces(held) + blindField(actor) })}`, board("RollOnce"), {}, { board: boardAsked(), typed: filled });
  if (!got) return null;
  const [typed, { spent, paid }, blind] = [int(got.bonus), await payPool(actor, got, "general", ability), blindPick(actor, got)];
  /** @type {import("./how-math.mjs").Row[]} */
  const rows = [
    ...(typed ? [{ n: typed, text: how("Own", { n: signed(typed), name: t("ByHand") }) }] : []),
    ...(spent ? [{ n: spent, text: how("Own", { n: signed(spent), name: poolsWere.find((p) => p.id === got.pool)?.name ?? "" }), uuid: actor.uuid, spentBy: actor.uuid }] : []),
    ...readPieces(held, got).map((r) => ({ ...r, n: -(r.n ?? 0) })),
    ...(blind ? [{ n: -blind.n, text: how("Against", { text: blind.why }) }] : []),
  ];
  const b = split(rows).up - split(rows).down;
  const roll = await new foundry.dice.Roll(b ? `${foeDie(actor, ability)} + ${b}` : foeDie(actor, ability)).evaluate();
  await roll.toMessage(/** @type {any} */ ({ speaker: foundry.documents.ChatMessage.getSpeaker({ actor }), flavor: t("FoeTest", { name, n: difficulty }), flags: { [MODULE_ID]: { ...flags, ...paidFlag(paid), ...howFlag({ line: sumLine("1d6", rows), rows }) } } }));
  return roll.total;
}

/** @typedef {"health"|"morale"} Track */

/** @typedef {{actor: any, item?: any, name: string, ability: string, bonus: number, modifier?: number, fixed?: number, tracks?: Track[], dodgeable?: boolean, ranges?: number[], route?: import("./layout.mjs").Route, possesses?: string, board?: boolean, aimed?: {uuid: string, name: string}[]}} From aimed: who it is for, where that is not everyone targeted; possesses: the Maneuver filled in, one that possesses its target; the bonus to hit; the damage a hit's damage roll offers: a modifier, or fixed damage; the tracks a hit hurts and whether it can be dodged, as the attack item says */

/**
 * What holds for a foe's attack before anything is picked.
 * @param {From} from
 */
function attackFacts(from) {
  const { actor, ability, tracks, ranges } = from;
  // the one hero this is for, or whoever is targeted by the time it is rolled
  const at = () => from.aimed ?? targetsNow();
  const target = oneTarget(at());
  const maneuvers = "maneuverLoss" in rulesValues() || optionOn("maneuverTest");
  // a bonded animal whose sheet has no Damage Modifier has the bond's
  const bond = from.modifier ? null : bondOf(actor);
  const lift = damageNow(actor, ability);
  return {
    ...from,
    at,
    target,
    both: tracks?.length ? tracks : hitTracks(defaultRole(ability)),
    held: piecesOf(fieldPenalty(actor, tracks ?? [], ability), ownCoverList()),
    maneuvers,
    aids: maneuvers ? readyOn(actor, "maneuver") : [],
    // a foe's pools may be spent on the attack, as a hero's ability is
    pools: payable(actor, "attack"),
    bond,
    lift,
    modifier: (from.modifier || (bond?.n ?? 0)) + lift,
    fixed: from.fixed ?? 0,
    possesses: from.possesses ?? "",
    broken: maneuvers ? possessionBonus(target) : 0,
    reach: ranges?.length ? ranges : reachOf(ability),
    most: thrownTo(from.route?.tags),
  };
}

/** @typedef {ReturnType<typeof attackFacts>} Facts */

/**
 * One target's Threshold, by what the attack hurts; null of several, as each has its own.
 * @param {Facts} facts
 * @param {Track} track
 */
const standsIn = ({ actor, ability, target, reach, most, at }, track) => (target ? targetDifficulty([track], actor, { ability, reach, most }, at()) : null);

/** The track an attack was picked to hurt. */
const trackIn = (/** @type {Facts} */ { both }, /** @type {Record<string, any>} */ got) => both.find((x) => x === got.track) ?? both[0];

/**
 * What the attack meets: one target's Threshold and what moves it, or a number that moves everyone's.
 * @param {Facts} facts
 */
function thresholdFields(facts) {
  const { ability, both, reach, most } = facts;
  const start = standsIn(facts, both[0]);
  if (!start) return facts.at().length ? field(t("AgainstAll"), "metAll", 0, { type: "number", step: 1 }) : "";
  const mets = Object.fromEntries(both.map((track) => {
    const stood = standsIn(facts, track);
    return [track, { "": { met: stood?.own ?? null, says: notesOf(stood), html: drawPieces(stoodPieces(stood, ability, reach, most)) } }];
  }));
  return `<span class="sots-roll-mets" hidden data-mets="${esc(JSON.stringify(mets))}"></span>${
    sumRow({
      title: board("Meet"),
      start: field(board("Threshold", { track: t(`Track.${both[0]}`) }), "difficulty", start.own, { type: "number", min: 0, step: 1 }),
      pieces: drawPieces(stoodPieces(start, ability, reach, most)),
      final: field(board("Meet"), "final", start.total, { "type": "number", "step": 1, "data-base": 0 }),
    })
  }<p class="sots-roll-met">${esc(notesOf(start))}</p>`;
}

/**
 * The box for a hero whose Morale is broken, easier to possess.
 * @param {Facts} facts
 */
const possessField = ({ broken, target, possesses }) => (broken ? `<div class="form-group"><label>${esc(game.i18n?.format("SOTS-EXTRAS.Defeat.Possession", { n: String(rulesValues().brokenBonus), name: target.name }) ?? "")}</label><input type="checkbox" name="possess" data-adds="${broken}" ${possesses ? "checked" : ""}></div>` : "");

/**
 * @param {Facts} facts
 */
function maneuverFields({ ability, maneuvers, possesses, aids }) {
  if (!maneuvers) return "";
  const aid = aids.length ? `<div class="form-group"><label>${esc(t("ManeuverAid"))}</label><select name="aid"><option value="">${esc(t("None"))}</option>${aids.map((x) => `<option value="${esc(x.id)}">${esc(`${x.name} (${signed(x.n)})`)}</option>`).join("")}</select></div>` : "";
  return field(t("Maneuver"), "maneuver", possesses, { type: "text", placeholder: t("ManeuverHint") }) + aid + putsFields(ability);
}

/**
 * The window of a foe's attack.
 * @param {Facts} facts
 * @param {boolean} missing whether it has nobody to meet
 */
function attackBoard(facts, missing) {
  const { actor, name, bonus, tracks, both, held, modifier, fixed, bond, maneuvers, possesses, target } = facts;
  return `${boardHead({ name, who: actor.name, track: tracks?.[0], attack: true })
    + saysNoTarget(missing)
    + oddsBand()
    + hurtsField(both)
    + poolFields(actor, "attack")
    + sumRow({
      die: true,
      title: board("OnDie"),
      start: field(t("Bonus"), "bonus", bonus, { type: "number", step: 1 }),
      pieces: drawPieces(held) + blindField(actor) + possessField(facts),
    })
    + thresholdFields(facts)
  }<div class="sots-roll-hurts">${damageRow(fixedField(fixed) + field(t("DamageModifier"), "damageModifier", modifier, { type: "number", step: 1 }))}${bond?.n ? `<p class="hint">${esc(game.i18n?.format("SOTS-EXTRAS.Bond.Hint", { n: signed(bond.n) }) ?? "")}</p>` : ""}</div>${
    extras([extra("maneuver", maneuverFields(facts), possesses ? "is-shown" : ""), extra("enemy", enemyFields(target, maneuvers ? ["raise", "die"] : ["die"]))])}`;
}

/**
 * What a changed value is saved to: the target's Threshold, the fight, the attack.
 * @param {Facts} facts
 * @param {Record<string, any>} now the window as it stands
 */
function attackSavers(facts, now) {
  const { actor, item, ability, target, held, bond, lift, modifier, reach, most } = facts;
  const track = trackIn(facts, now);
  const stood = standsIn(facts, track);
  const own = () => [
    ...saveValue(item, "system.bonus", now.bonus, t("Bonus")),
    // the bond's own is the bond's, not the attack's
    ...(bond && Number(now.damageModifier) === modifier ? [] : saveValue(item, "system.damage.modifier", int(now.damageModifier) - lift, t("DamageModifier"))),
    ...saveValue(item, "system.damage.fixed", now.fixed, board("Fixed")),
  ];
  return [
    ...saveStood(stood, track, now, target),
    ...savePieces([...stoodPieces(stood, ability, reach, most), ...held], now, { actor, target, track }),
    ...(item ? own() : []),
  ];
}

/**
 * What the roll adds; what counts against it is apart from this, and the card's sums are both.
 * @param {Facts} facts
 * @param {Partial<Record<string, string>>} got
 * @param {number} spent
 * @returns {import("./how-math.mjs").Row[]}
 */
function addsOf({ actor, name, bonus, pools, broken, target }, got, spent) {
  const typed = int(got.bonus);
  const spentRow = () => ({ n: spent, text: how("Own", { n: signed(spent), name: pools.find((p) => p.id === got.pool)?.name ?? "" }), ...(got.pool === "bond" ? { uuid: String(bondOf(actor)?.warfare?.uuid ?? "") } : { uuid: actor.uuid, spentBy: actor.uuid }) });
  return [
    { n: bonus, text: how("Own", { n: signed(bonus), name }), uuid: actor.uuid },
    ...(typed !== bonus ? [{ n: typed - bonus, text: how("Typed", { n: signed(typed), was: signed(bonus) }) }] : []),
    ...(spent ? [spentRow()] : []),
    ...(got.possess && broken ? [{ n: broken, text: how("Own", { n: signed(broken), name: target?.name ?? "" }) }] : []),
  ];
}

/**
 * How far the Threshold on the board is from the one each target has, by track; nothing where it was left alone.
 * @param {Facts} facts
 * @param {boolean} one whether the board had one target's
 * @param {Partial<Record<string, string>>} got
 */
function movedBy(facts, one, got) {
  const track = trackIn(facts, got);
  const from = () => {
    if (!one) return int(got.metAll);
    return got.final === "" ? 0 : Math.trunc(Number(got.final)) - Number(standsIn(facts, track)?.total);
  };
  const by = from();
  return by ? { moved: Object.fromEntries((one ? [track] : facts.both).map((x) => [x, by])) } : {};
}

/**
 * An Enemy's point on this attack, taken. It goes only where it does something: a Maneuver has no damage dice, a plain hit no Difficulty.
 * @param {Facts} facts
 * @param {Partial<Record<string, string>>} got
 * @param {string} maneuver
 */
async function enemyPoint({ target }, got, maneuver) {
  const grudge = readEnemy(got);
  if (!grudge || (grudge.use === "raise") !== Boolean(maneuver)) return null;
  await payEnemy(target, grudge.id);
  return grudge;
}

/**
 * How the attack was made, for its card.
 * @param {Facts} facts
 * @param {Partial<Record<string, string>>} got
 * @param {{adds: import("./how-math.mjs").Row[], hinder: import("./how-math.mjs").Row[]}} by
 * @returns {import("./how.mjs").How}
 */
function howAttacked({ actor, name, bond, modifier }, got, { adds, hinder }) {
  const plain = !(got.maneuver ?? "").trim() && !fixedTyped(got);
  const from = bond?.n ? (game.i18n?.localize("SOTS-EXTRAS.Bond.Title") ?? "") : name;
  return {
    line: sumLine("1d6", [...adds, ...hinder.map((r) => ({ ...r, n: -(r.n ?? 0) }))]),
    rows: [
      ...adds,
      ...hinder.map((r) => ({ ...r, text: how("Against", { text: r.text }) })),
      ...(plain ? damageRows({ name: from, uuid: actor.uuid }, modifier, int(got.damageModifier)) : []),
    ],
  };
}

/**
 * Rolls a foe's attack as the window was left, and posts it.
 * @param {Facts} facts
 * @param {boolean} one whether the board had one target's Threshold
 * @param {Partial<Record<string, string>>} got
 */
async function rollAttack(facts, one, got) {
  const { actor, name, ability, ranges, both, held, modifier, aids } = facts;
  const { spent, paid } = await payPool(actor, got, "attack");
  const blind = blindPick(actor, got);
  const maneuver = (got.maneuver ?? "").trim();
  const enemy = await enemyPoint(facts, got, maneuver);
  const adds = addsOf(facts, got, spent);
  const hinder = [...readPieces(held, got), ...(blind ? [{ n: blind.n, text: blind.why }] : [])];
  const b = split(adds).up - split(adds).down;
  const penalty = split(hinder).up - split(hinder).down;
  // what a special and an Enemy's point add to a Maneuver's Difficulty
  const raised = maneuver ? (aids.find((x) => x.id === got.aid)?.n ?? 0) + (enemy?.use === "raise" ? enemy.n : 0) : 0;
  await post(actor, b ? `${foeDie(actor, ability)} + ${b}` : foeDie(actor, ability), t("AttackFlavor", { name }), {
    kind: "attack",
    targets: facts.at(),
    ability,
    name,
    modifier,
    fixed: fixedTyped(got),
    ...movedBy(facts, one, got),
    ...(spent ? { spent } : {}),
    ...(ranges?.length ? { ranges } : {}),
    ...(penalty ? { penalty, penaltyWhy: hinder.map((r) => r.text).join(", ") } : {}),
    extra: { ...damageExtra(got, modifier), ...(enemy?.use === "die" ? { dice: enemy.n } : {}) },
    ...(raised ? { raised } : {}),
    ...(maneuver ? { maneuver, ...readPuts(got) } : {}),
    ...hitRole(actor, facts),
    ...hurtsPicked(both, got),
  }, { made: howAttacked(facts, got, { adds, hinder }), paid });
}

/**
 * A foe's attack: 1d6 plus the bonus the foe sheet holds, with any extra the
 * roller types; the table reads the result against the target's Threshold.
 * @param {From} from
 */
export async function rollFoeAttack(from) {
  const { actor, name, board: asked = boardAsked() } = from;
  const facts = attackFacts(from);
  const { at, target } = facts;
  const apart = () => at().length > 1 && apartNow(actor);
  // each has a board, a roll and a card of their own; one closed skips that one alone
  const forEach = async (/** @type {boolean} */ shown) => {
    for (const x of at()) await rollFoeAttack({ ...from, board: shown, aimed: [x] });
  };
  if (apart()) {
    await forEach(asked);
    return;
  }
  const missing = noTarget();
  const savers = (/** @type {Record<string, any>} */ now) => attackSavers(facts, now);
  const one = Boolean(standsIn(facts, facts.both[0]));
  const got = await ask(
    target ? t("AttackAt", { name, at: at()[0].name }) : name,
    attackBoard(facts, missing),
    board("RollOnce"),
    {},
    { board: asked || missing, savers },
  );
  if (!got) return;
  if (got.save) {
    await save(actor, savers(got));
    return;
  }
  // several picked only once the board was open: a board for each
  if (apart()) await forEach(true);
  else await rollAttack(facts, one, got);
}
