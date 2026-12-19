/**
 * What one-of-a-kind gear does on an attack's card (cards.mjs draws it). A
 * weapon says it with its tags, each with its number: Surge adds to a hit,
 * Own Health trades the wielder's for the target's, Holds keeps the target in
 * place for points of Sorcery, Morale test shakes whoever is hit, Shatters
 * breaks the weapon that struck, Heals and Reward pay for a kill. Runes
 * trigger when Sway hits, and tokens soften a Maneuver. Each is offered to
 * whoever may use it, once a card.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { abilityKey } from "../sheet/abilities.mjs";
import { actorOf, current, hitTargets, hurt, outcome, trackTest, tracksOf } from "../sheet/cards.mjs";
import { lacksTrack } from "../sheet/layout.mjs";
import { rollOf } from "../sheet/rolls.mjs";
import { onRelay, relay } from "../relay.mjs";
import { mark } from "./defeat.mjs";
import { fight } from "./field.mjs";
import { hasTag, tagNumber } from "./fight-math.mjs";
import { injured, isBerserk } from "./frenzy.mjs";
import { mostOf } from "./power-math.mjs";
import { sayUse, useUp } from "./uses.mjs";
import { isWorn, readyFor, usesOf, wornFor } from "./worn.mjs";

/** @typedef {import("../sheet/cards.mjs").Card} Card */
/** @typedef {"health"|"morale"} Track */

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Power.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));
const int = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);
const HOLDS = "holds";
/** Foundry's own status for someone who cannot leave their place. */
const HELD = "restrain";

const attackerOf = (/** @type {any} */ message) => /** @type {any} */ (foundry.documents.ChatMessage.getSpeakerActor(message.speaker));
const cardOf = (/** @type {any} */ message) => /** @type {Card|undefined} */ (message?.getFlag(MODULE_ID, "card"));
const tagsOf = (/** @type {Card} */ card) => card.route?.tags ?? [];
const weaponIn = (/** @type {any} */ message, /** @type {Card} */ card) => (card.weapon ? (attackerOf(message)?.items?.get(card.weapon) ?? null) : null);
const shatters = (/** @type {any} */ item) => tagNumber([...(item.system?.tags ?? [])], "shatters");
/** What a target holds that breaks the weapon that struck it, while it has the points for it. */
const breakerOf = (/** @type {any} */ actor) => actor?.items?.find((/** @type {any} */ i) => shatters(i) > 0 && isWorn(i) && (usesOf(i)?.left ?? 0) >= shatters(i)) ?? null;

/** @typedef {{what: string, at: number, id: string, label: string, may: boolean}} Offer */
/** @typedef {{say: string, name?: string, item?: string, n?: number}} Did */

/**
 * What a card still offers.
 * @param {any} message
 * @param {Card} card
 * @returns {Offer[]}
 */
function offers(message, card) {
  const actor = attackerOf(message);
  const weapon = weaponIn(message, card);
  const done = card.powers ?? {};
  const hit = hitTargets(message, card).map((x) => card.targets.indexOf(x));
  /** @type {Offer[]} */
  const list = [];
  if (!hit.length || card.help) return list;
  const mine = Boolean(message.isOwner);
  const first = hit[0] ?? 0;
  const n = (/** @type {string} */ tag) => tagNumber(tagsOf(card), tag);
  const add = (/** @type {string} */ what, /** @type {number} */ at, /** @type {string} */ label, /** @type {boolean} */ may, id = "") => list.push({ what, at, id, label, may });
  for (const at of hit) {
    const { uuid, name } = /** @type {Card["targets"][number]} */ (card.targets[at]);
    const target = actorOf(uuid);
    if (card.maneuver) {
      if (!card.choices?.[at] && !card.guard?.[at]) for (const w of readyFor(target, "eases")) add("guard", at, t("Guard", { item: w.name, n: w.n }), target.isOwner, w.id);
      continue;
    }
    if (n("morale test") && !done[`test-${at}`] && !lacksTrack(target, "morale")) add("test", at, t("Test", { name, n: n("morale test"), loss: n("loss") }), target.isOwner);
    const breaker = card.ability === "warfare" && !done[`shatter-${at}`] ? breakerOf(target) : null;
    if (breaker) add("shatter", at, t("Shatter", { item: breaker.name, n: shatters(breaker) }), target.isOwner, breaker.id);
  }
  if (!card.maneuver) {
    if (n("surge") && weapon && usesOf(weapon)?.ready && card.damage && !done.surge && !Object.keys(card.applied ?? {}).length) add("surge", first, t("Surge", { item: weapon.name, n: n("surge") }), mine);
    if (hasTag(tagsOf(card), "own health") && !done.drink) add("drink", first, t("Drink", { item: weapon?.name ?? card.name ?? "" }), mine);
    if (n("holds") && fight() && !done.hold) add("hold", first, t("Hold", { name: card.targets[first]?.name ?? "", n: n("holds") }), mine);
  }
  if (card.ability === "sway") for (const w of readyFor(actor, "sway")) if (!done[`rune-${w.id}`]) add("rune", first, t("Rune", { item: w.name }), mine, w.id);
  return list;
}

/**
 * @param {any} message
 * @param {HTMLElement} html
 */
function render(message, html) {
  const card = cardOf(message);
  const box = html.querySelector(".sots-card-targets");
  if (!box || card?.kind !== "attack" || !message.rolls?.length) return;
  const said = Object.values(card.powers ?? {}).map((p) => t(`Did.${p.say}`, p));
  if (card.fury !== undefined) said.push(t("Did.fury", { n: card.fury }));
  const list = offers(message, card);
  if (!said.length && !list.length) return;
  const div = document.createElement("div");
  div.className = "sots-card-powers sots-card-tags";
  div.innerHTML = [...said.map((s) => `<span class="sots-card-done">${esc(s)}</span>`), ...list.map((o) => `<button type="button" data-sots-power="${o.what}" data-at="${o.at}" data-id="${esc(o.id)}" ${o.may ? "" : "disabled"}>${esc(o.label)}</button>`)].join(" ");
  box.append(div);
}

/**
 * Keeps on the card what was done, here or on the GM's client.
 * @param {any} message
 * @param {number} at the target's place on the card
 * @param {string} key
 * @param {Did} did
 */
async function keep(message, at, key, did) {
  if (message.isOwner) await message.setFlag(MODULE_ID, "card", { powers: { [key]: did }, ...(did.say === "guard" ? { guard: { [at]: int(did.n) } } : {}) });
  else await relay("power", { message: message.id, at, key, did });
}

/**
 * The hit grows by the weapon's number: more dice if it is a harder critical now, or more foes.
 * @param {any} message
 * @param {Card} card
 * @param {any} weapon
 */
async function surge(message, card, weapon) {
  const n = tagNumber(tagsOf(card), "surge");
  const struck = hitTargets(message, card);
  const critOf = (/** @type {Card} */ c) => Math.min(...struck.map((x) => Math.max(...tracksOf(c).map((track) => outcome(message, c, actorOf(x.uuid), track).crit))));
  // dice given up for another foe are not given back
  const more = Object.keys(card.own ?? {}).length ? 0 : critOf({ ...card, surge: n }) - critOf(card);
  let damage = card.damage;
  let fury = card.fury;
  if (damage && more > 0) {
    const rolled = await rollOf(`${more}d6`);
    const got = fury === undefined ? rolled : 6 * more;
    if (fury !== undefined && got > rolled) {
      fury += got - rolled;
      await hurt(attackerOf(message), "morale", got - rolled);
    }
    damage = { formula: `${damage.formula} + ${more}d6`, total: damage.total + got, crit: damage.crit ?? { formula: damage.formula, total: damage.total } };
  }
  await message.setFlag(MODULE_ID, "card", { surge: n, damage, ...(fury === undefined ? {} : { fury }), powers: { surge: { say: "surge", item: String(weapon.name), n } } });
  await useUp(weapon);
}

/**
 * The wielder gives Health, and the weapon takes as much from the target, past any Armor.
 * @param {any} message
 * @param {Card} card
 * @param {number} at
 */
async function drink(message, card, at) {
  const actor = attackerOf(message);
  const weapon = weaponIn(message, card);
  const own = current(actor, "health");
  const limit = tagNumber(tagsOf(card), "own health");
  // once it has drunk its fill for the day it will not be refused
  const least = limit && int(weapon?.getFlag(MODULE_ID, "drunk")) >= limit ? 1 : 0;
  const most = Math.max(0, own.value - own.min);
  const got = await foundry.applications.api.DialogV2.prompt(/** @type {any} */ ({
    window: { title: String(weapon?.name ?? card.name) },
    classes: ["sots-extras", "sots-roll-dialog"],
    content: `<div class="form-group"><label>${esc(t(least ? "GiveLeast" : "Give"))}</label><input type="number" name="n" min="${least}" max="${most}" step="1" value="1"></div>`,
    ok: { label: t("GiveOk"), callback: (/** @type {any} */ _e, /** @type {any} */ button) => button.form.elements.n.value },
    rejectClose: false,
  }));
  const n = Math.max(0, Math.min(most, int(got)));
  if (!n) return;
  await hurt(actor, "health", n);
  if (weapon) await weapon.setFlag(MODULE_ID, "drunk", int(weapon.getFlag(MODULE_ID, "drunk")) + n);
  await relay("drink", { message: message.id, at, n });
}

/**
 * Whoever is hit tests Morale, and loses some on a failure.
 * @param {any} message
 * @param {Card} card
 * @param {number} at
 * @param {any} target
 */
async function shake(message, card, at, target) {
  const loss = tagNumber(tagsOf(card), "loss");
  await trackTest(target, "morale", tagNumber(tagsOf(card), "morale test"), async (passed) => {
    if (cardOf(message)?.powers?.[`test-${at}`]) return;
    await keep(message, at, `test-${at}`, { say: passed ? "steady" : "shaken", name: String(card.targets[at]?.name ?? target.name), n: loss });
    if (!passed) await hurt(target, "morale", loss);
  });
}

/** @param {MouseEvent} event */
async function onClick(event) {
  const button = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-sots-power], [data-sots-hold]");
  if (!(button instanceof HTMLButtonElement) || button.disabled) return;
  const message = /** @type {any} */ (game.messages?.get(String(button.closest("[data-message-id]")?.getAttribute("data-message-id"))));
  if (!message) return;
  if (button.dataset.sotsHold) return holdOn(message, button.dataset.sotsHold);
  const card = cardOf(message);
  const offer = card ? offers(message, card).find((o) => o.what === button.dataset.sotsPower && o.at === int(button.dataset.at) && o.id === button.dataset.id) : undefined;
  if (!card || !offer?.may) return;
  // once a click: the card redraws when it is done
  button.disabled = true;
  const { what, at, id } = offer;
  const { uuid, name } = /** @type {Card["targets"][number]} */ (card.targets[at]);
  const target = actorOf(uuid);
  const actor = attackerOf(message);
  if (what === "surge") await surge(message, card, weaponIn(message, card));
  else if (what === "drink") await drink(message, card, at);
  else if (what === "test") await shake(message, card, at, target);
  else if (what === "hold") {
    if (await pay(actor, tagNumber(tagsOf(card), "holds"))) await relay("hold", { message: message.id, at });
  } else if (what === "rune") {
    const rune = actor.items.get(id);
    await useUp(rune);
    await keep(message, at, `rune-${id}`, { say: "rune", item: String(rune.name), name });
    await sayUse(rune, name);
  } else if (what === "guard") {
    const token = target.items.get(id);
    await useUp(token);
    await keep(message, at, `guard-${at}`, { say: "guard", item: String(token.name), n: wornFor(target, "eases").find((w) => w.id === id)?.n ?? 0 });
  } else if (what === "shatter") {
    const sword = target.items.get(id);
    await useUp(sword, shatters(sword));
    await keep(message, at, `shatter-${at}`, { say: "shatter", item: String(sword.name), name: String(message.speaker?.alias ?? actor?.name ?? "") });
  }
  if (button.isConnected) button.disabled = false;
}

/**
 * Takes the points a hold costs from Sorcery.
 * @param {any} actor
 * @param {number} n
 * @returns {Promise<boolean>} whether they were there
 */
async function pay(actor, n) {
  const item = actor?.items?.find((/** @type {any} */ i) => i.type === "generalAbility" && abilityKey(i, MODULE_ID) === "sorcery");
  if (!item || int(item.system.pool) < n) {
    ui.notifications?.info(t("NoSorcery", { n }));
    return false;
  }
  await item.update({ "system.pool": int(item.system.pool) - n });
  return true;
}

/** @typedef {{by: string, who: string, name: string, item: string, n: number, strain: number}} Hold by: the holder's uuid; who: the held one's; n: a round's price; strain: the Difficulty to move for a round */
const holdsOf = (/** @type {any} */ combat) => /** @type {Record<string, Hold>} */ (combat?.getFlag(MODULE_ID, HOLDS) ?? {});

/**
 * A new round: whoever holds someone pays again, or lets go.
 * @param {any} message
 * @param {string} what
 */
async function holdOn(message, what) {
  const flag = message.getFlag(MODULE_ID, "hold");
  const hold = holdsOf(fight())[flag?.id];
  const actor = /** @type {any} */ (hold ? foundry.utils.fromUuidSync(hold.by) : null);
  if (!hold || !actor?.isOwner || flag.done) return;
  if (what === "pay" && !(await pay(actor, hold.n))) return;
  await relay("held", { id: flag.id, message: message.id, go: what === "go" });
}

/**
 * Asks for each hold's price as a round begins.
 * @param {any} combat
 */
async function askHolds(combat) {
  for (const [id, h] of Object.entries(holdsOf(combat))) {
    const actor = /** @type {any} */ (foundry.utils.fromUuidSync(h.by));
    if (!actor) continue;
    await foundry.documents.ChatMessage.create(/** @type {any} */ ({
      speaker: foundry.documents.ChatMessage.getSpeaker({ actor }),
      content: `<div class="sots-extras sots-band-card"><p>${esc(t("Holding", { name: actor.name, who: h.name, item: h.item }))}${h.strain ? ` ${esc(t("Strain", { who: h.name, n: h.strain }))}` : ""}</p><button type="button" data-sots-hold="pay">${esc(t("Pay", { n: h.n }))}</button><button type="button" data-sots-hold="go">${esc(t("LetGo"))}</button></div>`,
      flags: { [MODULE_ID]: { hold: { id, by: h.by } } },
    }));
  }
}

/** @typedef {{formula: string, total: number, crit?: {formula: string, total: number}}} Damage */

/**
 * A berserk hit: every die a 6, the rest of it lost from Morale.
 * @param {any} actor
 * @param {Card} card
 * @param {Damage} damage
 * @returns {Promise<{damage: Damage, fury?: number}>} fury: the Morale it cost
 */
export async function raged(actor, card, damage) {
  if (card.ability !== "warfare" || !isBerserk(actor)) return { damage };
  const total = mostOf(damage.formula);
  const fury = Math.max(0, total - damage.total);
  if (fury) await hurt(actor, "morale", fury);
  return { damage: { ...damage, total, ...(damage.crit ? { crit: { ...damage.crit, total: mostOf(damage.crit.formula) } } : {}) }, fury };
}

/** Whether a track at this value has taken someone down. */
const down = (/** @type {number} */ value, /** @type {number} */ min) => value <= Math.min(0, min);

/** @typedef {{who: string, health: number, morale: number}} Paid what a hit cost whoever made it, below 0 what it gave them */

/**
 * A hit is about to be put on a foe: a critical that takes it down with the
 * right weapon is worth more Refresh tokens.
 * @param {Card} card
 * @param {any} actor the target
 * @param {Track} track
 * @param {number} n what the track loses
 */
export async function beforeHit(card, actor, track, n) {
  const reward = tagNumber(tagsOf(card), "reward");
  if (reward < 2 || !card.damage?.crit || actor.type !== "npc") return;
  const { value, min } = current(actor, track);
  if (!down(value, min) && down(Math.max(min, value - n), min)) await actor.setFlag(MODULE_ID, "foe", { reward });
}

/**
 * A hit was put on someone: what it does to whoever made it, and to a hero it wounded.
 * @param {any} message
 * @param {Card} card
 * @param {any} actor the target
 * @param {Track} track
 * @param {number} before the track before it
 * @returns {Promise<Paid|null>}
 */
export async function afterHit(message, card, actor, track, before) {
  const by = attackerOf(message);
  const now = current(actor, track);
  if (now.value >= before) return null;
  const paid = { who: String(by?.uuid ?? ""), health: 0, morale: 0 };
  const lose = async (/** @type {Track} */ on, /** @type {number} */ n) => {
    const was = current(by, on).value;
    await hurt(by, on, n);
    paid[on] += was - current(by, on).value;
  };
  const recoil = card.ability === "sorcery" && by ? (wornFor(actor, "recoil")[0]?.n ?? 0) : 0;
  if (recoil) for (const on of /** @type {Track[]} */ (["health", "morale"])) if (!lacksTrack(by, on)) await lose(on, recoil);
  const heals = tagNumber(tagsOf(card), "heals");
  if (heals && by && track === "health" && !down(before, now.min) && down(now.value, now.min)) {
    const own = current(by, "health");
    const n = Math.min(heals, int(own.item ? own.item.system.rating : by.system.resources?.health?.max) - own.value);
    if (n > 0) await lose("health", -n);
  }
  if (track === "health") await injured(actor);
  return paid.health || paid.morale ? paid : null;
}

/**
 * Takes back what a hit cost or gave whoever made it.
 * @param {Paid|undefined} paid
 * @param {any} actor the target
 */
export async function undoHit(paid, actor) {
  if (actor.getFlag(MODULE_ID, "foe")?.reward) await actor.setFlag(MODULE_ID, "foe", { reward: 0 });
  const by = /** @type {any} */ (paid ? foundry.utils.fromUuidSync(paid.who) : null);
  if (by && paid) for (const on of /** @type {Track[]} */ (["health", "morale"])) if (paid[on]) await hurt(by, on, -paid[on]);
}

/**
 * The card and its target a request names, when the asker owns that side of it.
 * @param {any} data
 * @param {string} userId
 * @param {"target"|"attacker"} side
 */
function asked(data, userId, side) {
  const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
  const card = cardOf(message);
  const at = int(data?.at);
  const one = card?.targets[at];
  const user = game.users?.get(userId);
  if (!card || !one || !user || !hitTargets(message, card).includes(one)) return null;
  const target = actorOf(one.uuid);
  return (side === "target" ? target : attackerOf(message))?.testUserPermission(user, "OWNER") ? { message, card, at, target, name: one.name } : null;
}

export function registerPowers() {
  Hooks.on("renderChatMessageHTML", (/** @type {any} */ message, /** @type {HTMLElement} */ html) => {
    render(message, html);
    const hold = message.getFlag(MODULE_ID, "hold");
    if (!hold) return;
    const actor = /** @type {any} */ (foundry.utils.fromUuidSync(hold.by));
    for (const b of /** @type {NodeListOf<HTMLButtonElement>} */ (html.querySelectorAll("[data-sots-hold]"))) b.disabled = Boolean(hold.done) || !actor?.isOwner;
  });
  Hooks.once("ready", () => document.body.addEventListener("click", (event) => void onClick(event)));
  // a target's owner did something about a card that is not theirs to write
  onRelay("power", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const got = asked(data, userId, "target");
    const key = String(data?.key);
    if (!got || !["test", "shatter", "guard"].some((k) => key === `${k}-${got.at}`) || got.card.powers?.[key]) return;
    const { say, name, item, n } = data.did ?? {};
    await keep(got.message, got.at, key, { say: String(say), name: String(name ?? ""), item: String(item ?? ""), n: Math.max(0, int(n)) });
  });
  onRelay("drink", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const got = asked(data, userId, "attacker");
    if (!got || !hasTag(tagsOf(got.card), "own health") || got.card.powers?.drink) return;
    const n = Math.max(0, int(data.n));
    await hurt(got.target, "health", n);
    await keep(got.message, got.at, "drink", { say: "drink", name: got.name, n });
  });
  onRelay("hold", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const got = asked(data, userId, "attacker");
    const n = got ? tagNumber(tagsOf(got.card), "holds") : 0;
    if (!got || !n || !fight() || got.card.powers?.hold) return;
    const item = String(weaponIn(got.message, got.card)?.name ?? got.card.name ?? "");
    await fight().setFlag(MODULE_ID, HOLDS, { [foundry.utils.randomID()]: { by: String(attackerOf(got.message).uuid), who: String(got.target.uuid), name: got.name, item, n, strain: tagNumber(tagsOf(got.card), "strain") } });
    await mark(got.target, HELD, true);
    await keep(got.message, got.at, "hold", { say: "hold", name: got.name });
  });
  onRelay("held", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const combat = fight();
    const id = String(data?.id);
    const hold = holdsOf(combat)[id];
    const user = game.users?.get(userId);
    const by = /** @type {any} */ (hold ? foundry.utils.fromUuidSync(hold.by) : null);
    if (!hold || !user || !by?.testUserPermission(user, "OWNER")) return;
    const message = /** @type {any} */ (game.messages?.get(String(data.message)));
    if (message?.getFlag(MODULE_ID, "hold")?.id === id) await message.setFlag(MODULE_ID, "hold", { done: true });
    if (!data.go) return;
    await combat.update({ [`flags.${MODULE_ID}.${HOLDS}.${id}`]: new (/** @type {any} */ (foundry).data.operators.ForcedDeletion)() });
    const held = foundry.utils.fromUuidSync(hold.who);
    if (held) await mark(held, HELD, false);
  });
  Hooks.on(/** @type {any} */ ("updateCombat"), (/** @type {any} */ combat, /** @type {any} */ changes) => {
    if (changes.round > 1 && game.users?.activeGM?.isSelf) void askHolds(combat);
  });
  // the fight over, no one is held any more
  Hooks.on(/** @type {any} */ ("deleteCombat"), (/** @type {any} */ combat) => {
    if (!game.users?.activeGM?.isSelf) return;
    for (const h of Object.values(holdsOf(combat))) {
      const held = foundry.utils.fromUuidSync(h.who);
      if (held) void mark(held, HELD, false);
    }
  });
}
