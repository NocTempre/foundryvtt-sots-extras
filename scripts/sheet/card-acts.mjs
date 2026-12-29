/**
 * What a press on a card with targets does, and who may have it done: whoever
 * rolled the card, the target's owner, or a GM. A player who may not write the
 * card or its target has the active GM's client make the change (relay.mjs),
 * and the card records it once.
 */
import { onPress } from "../chat.mjs";
import { MODULE_ID } from "./pack.mjs";
import { actorOf, current, trackFrom } from "./tracks.mjs";
import { onRelay, relay } from "../relay.mjs";
import { CARD, appliedKey, attackTotal, cardOf, cardTotal, noteCard, tracksOf } from "./card-store.mjs";
import { dodgeAt, dodger, easers, grudged, hitTargets, mayStandIn, moreFoes, outcome, refused, refusedSoak, resistedAt, shotOf, takenBy, turnedBack } from "./card-hits.mjs";
import { lacksTrack } from "./layout.mjs";
import { hurt, trackTest } from "./track-test.mjs";
import { breakFree, putManeuver, wasHurt } from "./maneuver-effects.mjs";
import { change, mayUndo, spendPoints } from "../rules/undo.mjs";
import { inTurn, removal } from "./writes.mjs";
import { esc, words } from "../text.mjs";
import { charmOver } from "../rules/worn.mjs";
import { drawOn, wardsOver } from "../rules/wards.mjs";
import { int } from "../numbers.mjs";
import { giveBack, useUp } from "../rules/uses.mjs";
import { attackOutcome, damageTaken, drainSteps } from "./damage-math.mjs";
import { afterHit, beforeHit, raged, takeBack, undoHit } from "../rules/powers.mjs";
import { thresholdAgainst } from "../rules/field.mjs";
import { steppedRules } from "../rules/power-math.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { ask, hitDamage } from "./rolls.mjs";
import { boardHead } from "./board-parts.mjs";
import { enemyFields, payEnemy, readEnemy } from "./enemy-point.mjs";
import { optionOn } from "../rules/option-on.mjs";
import { answersFor, followTest, onFollowed } from "../rules/follow.mjs";
import { reload } from "../rules/loading.mjs";

/** @typedef {import("./card-store.mjs").Card} Card */
/** @typedef {import("./tracks.mjs").Track} Track */

const t = words("Card");

/**
 * Marks a target as having dodged the attack.
 * @param {any} message the attack card
 * @param {number} at the target's place on the card
 */
async function markDodged(message, at) {
  const card = cardOf(message);
  if (card?.kind !== "attack" || !card.targets[at]) return;
  await noteCard(message, { ...card, dodged: { ...card.dodged, [at]: true } });
}

/**
 * Puts what was turned back on the attacker.
 * @param {any} message
 * @param {number} at the target's place on the card
 * @param {"health"|"morale"} track
 */
async function turnBack(message, at, track) {
  const card = cardOf(message);
  const actor = actorOf(card?.targets[at]?.uuid ?? "");
  const attacker = foundry.documents.ChatMessage.getSpeakerActor(message.speaker);
  const key = appliedKey(at, track);
  if (!card || !actor || !attacker || card.turned?.[key] || !hitTargets(message, card).includes(card.targets[at])) return;
  const total = cardTotal(message, card, at);
  const n = card.back?.[key] ?? turnedBack(card, actor, track, takenBy({ message, card, actor, track }, total).soak, total);
  if (!n || lacksTrack(attacker, track)) return;
  const before = current(attacker, track).value;
  await hurt(attacker, track, n);
  await wasHurt(attacker);
  await message.update({ [`${CARD}.turned.${key}`]: { n, rest: before - current(attacker, track).value } });
}

/**
 * Takes back what was turned back, the GM's undo.
 * @param {any} message
 * @param {number} at
 * @param {"health"|"morale"} track
 */
async function undoTurned(message, at, track) {
  const key = appliedKey(at, track);
  const turned = cardOf(message)?.turned?.[key];
  const attacker = foundry.documents.ChatMessage.getSpeakerActor(message.speaker);
  if (!mayUndo(game.user) || !turned || !attacker) return;
  if (turned.rest) await hurt(attacker, track, -turned.rest);
  await message.update({ [`${CARD}.turned.${key}`]: removal() });
}

/** The target a hit is to be put on, on a track it hurts and has not been put on; null where it can't be. */
function spotFor(/** @type {any} */ message, /** @type {string} */ uuid, /** @type {Track} */ track) {
  const card = cardOf(message);
  const actor = actorOf(uuid);
  const at = card?.targets.findIndex((x) => x.uuid === uuid) ?? -1;
  if (!card || !actor || at < 0) return null;
  if (card.kind === "attack" && (!card.damage || hitTargets(message, card).every((x) => x.uuid !== uuid))) {
    ui.notifications?.warn(t("NoHit", { name: actor.name }), { console: false });
    return null;
  }
  if (!tracksOf(card).includes(track) || lacksTrack(actor, track) || card.applied?.[appliedKey(at, track)] !== undefined) return null;
  return { message, card, at, actor, track };
}

/** What a target draws on against a hit; "" for a ward that ran out since the card was drawn. */
function drawsOn(/** @type {any} */ actor, /** @type {string} */ ward) {
  if (ward && charmOver(actor)?.id === ward) return "charm";
  return ward && wardsOver(actor).some((w) => w.id === ward) ? "ward" : "";
}

/** Takes what the route drains first out of a target's pools. */
async function drain(/** @type {any} */ actor, /** @type {{id: string, n: number}[]} */ steps) {
  const drained = [];
  for (const step of steps) {
    const item = actor.items.get(step.id);
    await item.update({ "system.pool": int(item.system.pool) - step.n });
    drained.push({ name: String(item.name), n: step.n });
  }
  return drained;
}

/**
 * Makes the write: here when this user may, or on the GM's client for a player; one at a time for a card, so the same hit asked for twice lands once.
 * @param {any} message
 * @param {string} uuid the target token
 * @param {"health"|"morale"} track
 * @param {string} [ward] the ward it draws on, by its id; on the GM's client
 */
const write = (message, uuid, track, ward = "") => inTurn(message, async () => {
  const spot = spotFor(message, uuid, track);
  if (!spot) return;
  const { card, at, actor } = spot;
  const by = drawsOn(actor, ward);
  if (ward && !by) return;
  const total = cardTotal(message, card, at);
  const { n: taken, soak } = takenBy(spot, total, by);
  const back = turnedBack(card, actor, track, soak, total);
  // its last use may have gone to another hit just now
  if (by === "ward" && !(await drawOn(ward, -1))) return;
  if (by === "charm") await useUp(actor.items.get(ward));
  // the pools the route drains first, then the track takes the rest
  const { steps, rest } = drainSteps(taken, card.route?.drain ?? [], poolsOf(actor));
  const drained = await drain(actor, steps);
  const before = current(actor, track).value;
  if (rest) await beforeHit(card, actor, track, rest);
  if (rest) await hurt(actor, track, rest);
  if (rest) await wasHurt(actor);
  const paid = await afterHit(message, card, actor, track, before);
  // the card remembers what was applied where its author or a GM can write it;
  // keyed by the target's place on the card, since a uuid's dots would nest
  const key = appliedKey(at, track);
  // what the track lost, which a floor may have made less than the rest: the undo gives back only that
  const undo = { who: uuid, rest: before - current(actor, track).value, pools: steps, ...(by ? { ward } : {}), ...(paid ? { paid } : {}) };
  await noteCard(message, { ...card, applied: { ...card.applied, [key]: taken }, undo: { ...card.undo, [key]: undo }, ...(drained.length ? { drained: { ...card.drained, [key]: drained } } : {}), ...(back ? { back: { ...card.back, [key]: back } } : {}) });
});

/**
 * Has someone take the place of a target an attack hit. The damage is on the
 * card from the moment it hits; until it is applied, whose it is can change.
 * @param {any} message the attack's card, one this user may write
 * @param {number} at the target's place on the card
 * @param {{uuid: string, name: string}} by who steps in
 * @param {boolean} [anew] whether the attack is weighed again against who steps in, and may miss; else it hits them as it hit
 * @returns {Promise<import("../rules/undo.mjs").Change[]>} for the Undo of the line that says so; none when it could not be done
 */
export async function standIn(message, at, by, anew = false) {
  const card = /** @type {Card} */ (cardOf(message));
  const actor = actorOf(by.uuid);
  if (!actor || !mayStandIn(message, at) || card.targets.some((x) => actorOf(x.uuid) === actor)) return [];
  const path = CARD;
  const swapped = (/** @type {any[]|undefined} */ list, /** @type {any} */ one) => card.targets.map((_, i) => (i === at ? one : list?.[i] ?? null));
  /** @type {Record<string, unknown>} */
  const update = { [`${path}.targets`]: swapped(card.targets, { uuid: by.uuid, name: by.name }), [`${path}.stood.${at}`]: { name: card.targets[at].name } };
  if (anew) {
    const shot = shotOf(card);
    const attacker = foundry.documents.ChatMessage.getSpeakerActor(message.speaker);
    const met = Object.fromEntries(/** @type {const} */ (["health", "morale"]).map((track) => [track, thresholdAgainst(actor, track, attacker, shot)]));
    update[`${path}.thresholds`] = swapped(card.thresholds, { health: met.health.total, morale: met.morale.total });
    update[`${path}.why`] = swapped(card.why ?? card.targets.map(() => ({ health: "", morale: "" })), { health: met.health.parts.join(", "), morale: met.morale.parts.join(", ") });
    // one harder to hit may take the critical's dice off it
    if (card.damage?.crit && !attackOutcome(attackTotal(message, card), met.health.total, int(card.rating), steppedRules(rulesValues(), card.route?.tags ?? [])).crit) update[`${path}.damage`] = withoutCrit(card);
  }
  return change(message, update);
}

/**
 * Takes an applied hit back, the GM's undo: the track and any drained pools
 * get their points again, and the target's Apply button returns.
 * @param {any} message
 * @param {number} at the target's place on the card
 * @param {"health"|"morale"} track
 */
async function undoApply(message, at, track) {
  const card = cardOf(message);
  const key = appliedKey(at, track);
  const undo = card?.undo?.[key];
  const actor = card ? actorOf(undo?.who ?? card.targets.at(at)?.uuid ?? "") : null;
  if (!mayUndo(game.user) || !card || !undo || !actor) return;
  if (undo.rest) await hurt(actor, track, -undo.rest);
  for (const step of undo.pools) {
    const item = actor.items.get(step.id);
    if (item) await item.update({ "system.pool": int(item.system.pool) + step.n });
  }
  const charm = undo.ward ? actor.items.get(undo.ward) : null;
  if (charm) await giveBack(charm);
  else if (undo.ward) await drawOn(undo.ward, 1);
  await undoHit(undo.paid, actor);
  const gone = removal();
  const path = CARD;
  await message.update({ [`${path}.applied.${key}`]: gone, [`${path}.undo.${key}`]: gone, [`${path}.drained.${key}`]: gone, [`${path}.back.${key}`]: gone });
}

/**
 * The attack's damage without its critical's dice.
 * @param {Card} card
 * @returns {import("./damage-roll.mjs").Damage}
 */
const plainOf = (card) => {
  const { formula, total } = /** @type {import("./damage-roll.mjs").Damage} */ (card.damage?.crit ?? card.damage);
  return { formula, total };
};

/** That damage as the card keeps it, in place of what it held. */
const withoutCrit = (/** @type {Card} */ card) => new (/** @type {any} */ (foundry).data.operators.ForcedReplacement)(plainOf(card));

/**
 * Gives the critical's dice up for the foes the attack may also strike, then applies the hit without them.
 * @param {any} message
 * @param {string} uuid
 * @param {"health"|"morale"} track
 */
async function applyPlain(message, uuid, track) {
  const card = cardOf(message);
  if (!card?.damage?.crit || !message.isOwner) return;
  await message.update({ [`${CARD}.damage`]: withoutCrit(card) });
  await perform("apply", message, { uuid, track });
}

/**
 * Strikes one more foe with the same attack: base damage of its own, and the
 * first hit's critical dice given up.
 * @param {any} message
 * @param {string} uuid the foe's token
 * @param {number} [flat] damage given in place of a roll
 */
async function strikeAlso(message, uuid, flat = 0) {
  const card = /** @type {Card} */ (cardOf(message));
  const foe = moreFoes(message, card).find((x) => x.uuid === uuid);
  if (!foe || !card.damage) return;
  // struck before and taken back: the dice stay as they fell
  const fell = card.kept?.foes?.find((x) => x.uuid === uuid);
  const { formula, total } = flat > 0 ? { formula: String(flat), total: flat } : fell ?? await hitDamage(null, { spent: 0, crit: 0, modifier: card.modifier ?? 0, fixed: card.fixed ?? 0, dice: card.dice });
  const attacker = foundry.documents.ChatMessage.getSpeakerActor(message.speaker);
  const { damage, fury, changes = [] } = await raged(attacker, card, { formula, total });
  const at = card.targets.length;
  const shot = shotOf(card);
  const met = Object.fromEntries(/** @type {const} */ (["health", "morale"]).map((track) => [track, thresholdAgainst(actorOf(uuid), track, attacker, shot)]));
  const targets = [...card.targets, { uuid, name: foe.name }];
  const line = (/** @type {any[]|undefined} */ kept, /** @type {any} */ none, /** @type {any} */ one) => targets.map((_, i) => (i === at ? one : kept?.[i] ?? none));
  const thresholds = line(card.thresholds, { health: 0, morale: 0 }, { health: met.health.total, morale: met.morale.total });
  const why = line(card.why, { health: "", morale: "" }, { health: met.health.parts.join(", "), morale: met.morale.parts.join(", ") });
  const path = CARD;
  await message.update({ [`${path}.targets`]: targets, [`${path}.thresholds`]: thresholds, [`${path}.why`]: why, [`${path}.own.${at}`]: damage, [`${path}.damage`]: withoutCrit(card), ...(fury === undefined ? {} : { [`${path}.fury`]: int(card.fury) + fury }), [`${path}.powers.strike-${at}`]: { say: "strike", name: foe.name, undo: { ...takeBack(card, plainOf(card)), changes, foe: flat > 0 ? null : { uuid, formula, total } } } });
}

/**
 * Asks the target which point it spends against a maneuver, and takes it off.
 * @param {any} message
 * @param {string} uuid the target's token
 */
async function ease(message, uuid) {
  const actor = actorOf(uuid);
  const points = easers(actor);
  if (!actor?.isOwner || !points.length) return;
  const id = await foundry.applications.api.DialogV2.prompt(/** @type {any} */ ({
    window: { title: t("EaseTitle", { name: actor.name }) },
    classes: ["sots-extras", "sots-roll-dialog", "sots-board"],
    content: `${boardHead({ name: t("EaseTitle", { name: actor.name }) })}<div class="form-group"><label>${esc(t("EasePoint"))}</label><select name="point">${points.map((i) => `<option value="${esc(i.id)}">${esc(i.name)} (${int(i.system.pool)})</option>`).join("")}</select></div>`,
    ok: { label: t("Ease", { n: int(rulesValues().maneuverEase) }), callback: (/** @type {any} */ _e, /** @type {any} */ button) => button.form.elements.point.value },
    rejectClose: false,
  }));
  const item = actor.items.get(String(id ?? ""));
  if (!item || int(item.system.pool) < 1) return;
  const at = cardOf(message)?.targets.findIndex((/** @type {any} */ x) => x.uuid === uuid) ?? -1;
  await spendPoints(item, 1, { changes: [{ uuid: message.uuid, path: `${CARD}.eased.${at}`, was: 0, now: 1 }] });
  await perform("ease", message, { uuid });
}

/**
 * An Enemy's point makes a hero's maneuver easier to survive.
 * @param {any} message
 * @param {string} uuid the target's token
 */
async function begrudge(message, uuid) {
  const hero = grudged(message);
  if (!hero) return;
  const got = readEnemy((await ask(t("Grudge"), `${boardHead({ name: t("Grudge"), who: hero.name })}${enemyFields(hero, ["ease"])}`, t("Grudge"))) ?? {});
  const card = cardOf(message);
  const at = card?.targets.findIndex((x) => x.uuid === uuid) ?? -1;
  if (!got || !card?.maneuver || at < 0 || card.choices?.[at]) return;
  await payEnemy(hero, got.id);
  await noteCard(message, { grudge: { [at]: int(card.grudge?.[at]) + got.n } });
}

/**
 * Counts a point spent against a maneuver on its card.
 * @param {any} message
 * @param {string} uuid
 */
async function softened(message, uuid) {
  const card = cardOf(message);
  const at = card?.targets.findIndex((x) => x.uuid === uuid) ?? -1;
  if (card?.maneuver && at >= 0 && !card.choices?.[at]) await noteCard(message, { eased: { [at]: int(card.eased?.[at]) + 1 } });
}

/**
 * A target's rated pools a hit may drain: every ability with a pool but its tracks.
 * @param {any} actor
 */
const poolsOf = (actor) =>
  /** @type {any[]} */ (actor.items?.contents ?? [])
    .filter((i) => (i.type === "generalAbility" || i.type === "investigativeAbility") && !i.system?.linkToResource)
    .map((i) => ({ id: String(i.id), key: String(i.getFlag(MODULE_ID, "key") ?? ""), pool: int(i.system.pool), general: i.type === "generalAbility" }));

/**
 * A maneuver's defender chooses: accept its effect, or take damage of the
 * attack's result less the rules' value, on the track the attack hit.
 * @param {any} message
 * @param {string} uuid the defender's token
 * @param {"health"|"morale"} track
 * @param {boolean} accept
 * @param {{typed?: number, tested?: boolean}} [how] typed: what refusing costs when it was typed over, as for Armor or Grit; tested: whether a test decided it, so that it costs nothing more
 */
async function chooseManeuver(message, uuid, track, accept, { typed, tested = false } = {}) {
  const card = cardOf(message);
  const actor = actorOf(uuid);
  const at = card?.targets.findIndex((x) => x.uuid === uuid) ?? -1;
  if (!card?.maneuver || !actor || at < 0 || card.choices?.[at] || (!tested && typeof rulesValues().maneuverLoss !== "number")) return;
  if (!tracksOf(card).includes(track) || !outcome(message, card, actor, track).hit) return;
  const takesNow = () => {
    if (accept || tested) return 0;
    return typeof typed === "number" && Number.isFinite(typed) ? Math.max(0, Math.trunc(typed)) : damageTaken(refused(message, card, at), refusedSoak(card, actor, track));
  };
  const n = takesNow();
  if (n) await hurt(actor, track, n);
  if (accept && card.puts) await putManeuver(actor, card.puts, foundry.documents.ChatMessage.getSpeakerActor(message.speaker), resistedAt(message, card, at));
  await noteCard(message, { ...card, choices: { ...card.choices, [at]: { accept, n, ...(tested ? { tested } : {}) } } });
}

/**
 * A maneuver's target tests the track it goes for against the attack: a hero
 * by the ability, a foe by a die and the points the GM spends off the track.
 * @param {any} message
 * @param {string} uuid the target's token
 * @param {"health"|"morale"} track
 */
async function resistManeuver(message, uuid, track) {
  const card = cardOf(message);
  const actor = actorOf(uuid);
  if (!card?.maneuver || !actor?.isOwner || !optionOn("maneuverTest")) return;
  const difficulty = resistedAt(message, card, card.targets.findIndex((x) => x.uuid === uuid));
  await trackTest(actor, track, difficulty, { kind: "maneuver", card: message.id, uuid, track });
}

/** Rolls the test that dodges an attack: its result must beat the attack, a Difficulty one higher, unless a shield makes meeting it enough. */
function rollDodge(/** @type {HTMLButtonElement} */ button, /** @type {any} */ message) {
  const card = /** @type {Card} */ (cardOf(message));
  const at = Number(button.dataset.sotsDodge);
  const item = dodger(actorOf(card.targets[at]?.uuid ?? ""));
  if (item?.isOwner) void followTest(item, dodgeAt(item.parent, attackTotal(message, card)), { kind: "dodge", card: message.id, at });
}

/**
 * By how much a user's own test for an actor of theirs beat its Difficulty, below 0 for a failure; null where it is no such test.
 * @param {any} test the test's message
 * @param {any} actor
 * @param {string} userId
 */
function testedBy(test, actor, userId) {
  const user = game.users?.get(userId);
  const base = test?.system?.difficulty?.base;
  if (!user || !answersFor(user, test) || !actor.testUserPermission(user, "OWNER") || typeof base !== "number") return null;
  return int(test.rolls?.[0]?.total) - base;
}

/** @typedef {{message: any, user: any, data: any, actor: any}} Asked an act someone asks for; actor: the target it is about */

const owns = (/** @type {Asked} */ { user, actor }) => Boolean(actor?.testUserPermission(user, "OWNER"));
/** How a defender's own test, that the act names, came out. */
const byTest = (/** @type {Asked} */ { user, data, actor }) => (actor ? testedBy(game.messages?.get(String(data.test)), actor, user.id) : null);
/** Whether the test was made with an ability of the defender's. */
const ownTest = (/** @type {Asked} */ { data, actor }) => /** @type {any} */ (foundry.utils.fromUuidSync(String(/** @type {any} */ (game.messages?.get(String(data.test)))?.system?.abilityUuid)))?.parent === actor;

/**
 * What can be done to a card by someone who may not write it, each in one row.
 * here: whether this user's own client writes it, where owning the card is not
 * enough; at: whether it names its target by its place on the card, not by its
 * uuid, so that whom `may` checks is whom `run` changes; may: whether the one who asks may have the GM's client write it,
 * which checks it there; run: the change. A name is what clients send each
 * other (relay.mjs).
 * @type {Record<"apply"|"turned"|"maneuver"|"ease"|"dodge"|"resisted", {at?: boolean, here?: (asked: Asked) => boolean, may: (asked: Asked) => boolean, run: (asked: Asked) => Promise<void>|void}>}
 */
const ACTS = {
  // the card's roller, or the target's owner
  apply: {
    here: ({ actor, user, data }) => Boolean(actor?.isOwner) && (!data.ward || user.isGM),
    may: (asked) => asked.user.isGM || asked.message.author?.id === asked.user.id || owns(asked),
    run: ({ message, data }) => write(message, String(data.uuid), trackFrom(data.track), String(data.ward ?? "")),
  },
  // the attacker's player: it is on them that it is turned back
  turned: {
    at: true,
    may: ({ message, user }) => user.isGM || Boolean(foundry.documents.ChatMessage.getSpeakerActor(message.speaker)?.testUserPermission(user, "OWNER")),
    run: ({ message, data }) => turnBack(message, int(data.at), trackFrom(data.track)),
  },
  // the defender's choice
  maneuver: {
    here: ({ actor }) => Boolean(actor?.isOwner),
    may: (asked) => Boolean(asked.actor) && (asked.user.isGM || owns(asked)),
    run: ({ message, data }) => chooseManeuver(message, String(data.uuid), trackFrom(data.track), Boolean(data.accept), typeof data.n === "number" ? { typed: data.n } : {}),
  },
  ease: { may: owns, run: ({ message, data }) => softened(message, String(data.uuid)) },
  // the GM checks the test was the defender's own, and that it reached the Difficulty it was rolled against
  dodge: {
    at: true,
    may: (asked) => (byTest(asked) ?? -1) >= 0,
    run: ({ message, data }) => markDodged(message, Number(data.at)),
  },
  // what a defender's own test came to
  resisted: {
    may: (asked) => optionOn("maneuverTest") && byTest(asked) !== null && ownTest(asked),
    run: (asked) => chooseManeuver(asked.message, String(asked.data.uuid), trackFrom(asked.data.track), Number(byTest(asked)) < 0, { tested: true }),
  },
};

/** What someone asks for, as the rows read it. */
const askedOf = (/** @type {{at?: boolean}} */ { at }, /** @type {any} */ message, /** @type {any} */ user, /** @type {any} */ data) => ({ message, user, data, actor: actorOf(String((at ? cardOf(message)?.targets[Number(data.at)]?.uuid : data.uuid) ?? "")) });

/**
 * Does it here where this user may write what it writes, else on the GM's client.
 * @param {keyof typeof ACTS} name
 * @param {any} message
 * @param {Record<string, unknown>} data
 */
async function perform(name, message, data) {
  const { here = () => true, run } = ACTS[name];
  const asked = askedOf(ACTS[name], message, game.user, data);
  if (message.isOwner && here(asked)) await run(asked);
  else await relay(name, { ...data, message: message.id });
}

/**
 * The buttons of a card, by what each is marked with; once: pressed once, for the card redraws when it is done.
 * @type {Record<string, {once?: boolean, press: (button: HTMLButtonElement, message: any) => unknown}>}
 */
const PRESSES = {
  sotsEase: { press: ({ dataset }, message) => ease(message, String(dataset.sotsEase)) },
  sotsGrudge: { press: ({ dataset }, message) => begrudge(message, String(dataset.sotsGrudge)) },
  sotsAlso: { once: true, press: ({ dataset }, message) => strikeAlso(message, String(dataset.sotsAlso), int(dataset.flat)) },
  sotsDodge: { press: rollDodge },
  sotsResist: { press: ({ dataset }, message) => resistManeuver(message, String(dataset.sotsResist), trackFrom(dataset.track)) },
  sotsManeuver: { once: true, press: ({ dataset, parentElement }, message) => {
    const takes = /** @type {HTMLInputElement|null} */ (parentElement?.querySelector("[data-sots-takes]") ?? null);
    return perform("maneuver", message, { uuid: String(dataset.uuid), track: trackFrom(dataset.track), accept: dataset.sotsManeuver === "accept", n: takes ? Number(takes.value) : undefined });
  } },
  sotsUndo: { once: true, press: ({ dataset }, message) => undoApply(message, Number(dataset.at), trackFrom(dataset.sotsUndo)) },
  sotsTurned: { once: true, press: ({ dataset }, message) => {
    const [at, track] = [Number(dataset.at), trackFrom(dataset.track)];
    return dataset.sotsTurned === "undo" ? undoTurned(message, at, track) : perform("turned", message, { at, track });
  } },
  sotsApply: { once: true, press: ({ dataset }, message) => {
    const track = trackFrom(dataset.sotsApply);
    return dataset.plain ? applyPlain(message, String(dataset.uuid), track) : perform("apply", message, { uuid: String(dataset.uuid), track, ward: dataset.ward ?? "" });
  } },
};

/**
 * One listener for every card, wherever it is shown (the log, a popout, a
 * notification).
 * @param {HTMLButtonElement} button
 * @param {any} message
 */
function onClick(button, message) {
  if (button.dataset.sotsReload !== undefined) {
    const weapon = /** @type {any} */ (foundry.utils.fromUuidSync(button.dataset.sotsReload));
    if (weapon?.isOwner) void reload(weapon);
    return;
  }
  const { once, press } = Object.entries(PRESSES).find(([mark]) => mark in button.dataset)?.[1] ?? {};
  if (!message || !press) return;
  if (once) button.disabled = true;
  press(button, message);
}

/** @param {HTMLButtonElement} button */
function onFree(button) {
  const actor = actorOf(String(button.dataset.uuid));
  if (actor) void breakFree(actor, String(button.dataset.sotsFree));
}

export function registerCardActs() {
  for (const [name, act] of Object.entries(ACTS)) {
    onRelay(name, (/** @type {any} */ data, /** @type {string} */ userId) => {
      const [message, user] = [game.messages?.get(String(data?.message)), game.users?.get(userId)];
      const asked = message && user ? askedOf(act, message, user, data) : null;
      return asked && act.may(asked) ? act.run(asked) : undefined;
    });
  }
  // a dodge that succeeded marks the attack card; through the GM when the card is not the dodger's
  onFollowed("dodge", ({ card, at }, { passed, message: test }) => {
    const message = game.messages?.get(card);
    return passed && message ? perform("dodge", message, { at, test: test.id }) : undefined;
  });
  onFollowed("maneuver", ({ card, uuid, track }, { passed, message: test }) => {
    const message = game.messages?.get(card);
    // a foe's own die is no test the GM's client could look up
    if (message?.isOwner) return chooseManeuver(message, uuid, track, !passed, { tested: true });
    return relay("resisted", { message: card, uuid, track, test: test?.id });
  });
  onPress("[data-sots-reload], [data-sots-also], [data-sots-ease], [data-sots-grudge], [data-sots-dodge], [data-sots-resist], [data-sots-maneuver], [data-sots-undo], [data-sots-turned], [data-sots-apply]", onClick);
  onPress("[data-sots-free]", onFree);
  // what refusing a maneuver costs, typed over or with Armor or Grit left out: its button says so
  document.addEventListener("input", (event) => {
    const box = /** @type {HTMLInputElement} */ (event.target);
    const typed = "sotsSoaked" in box.dataset ? /** @type {HTMLInputElement|null} */ (box.closest(".sots-card-target")?.querySelector("[data-sots-takes]") ?? null) : null;
    if (typed) typed.value = String(box.checked ? box.dataset.sotsSoaked : box.dataset.full);
    const input = typed ?? box;
    const button = "sotsTakes" in input.dataset ? /** @type {HTMLElement|null} */ (input.parentElement?.querySelector("[data-sots-maneuver=take]") ?? null) : null;
    if (button) button.textContent = t("Take", { n: int(input.value), track: t(String(button.dataset.track)) });
  });
}
