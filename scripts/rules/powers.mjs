/**
 * What one-of-a-kind gear does on an attack's card (card-draw.mjs draws it). A
 * weapon says it with its tags, each with its number: Surge adds to a hit,
 * Own Health trades the wielder's for the target's, Holds keeps the target in
 * place for points of Sorcery, Chokes takes the target's air, Morale test shakes whoever is hit, Shatters
 * breaks the weapon that struck, Heals and Reward pay for a kill. Runes
 * trigger when Sway hits, and tokens soften a Maneuver. Each is offered to
 * whoever may use it, once a card.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { abilityKey } from "../sheet/abilities.mjs";
import { actorOf, current } from "../sheet/tracks.mjs";
import { hitTargets, outcome } from "../sheet/card-hits.mjs";
import { hurt, trackTest } from "../sheet/track-test.mjs";
import { CARD, cardOf, noteCard, tracksOf } from "../sheet/card-store.mjs";
import { lacksTrack } from "../sheet/layout.mjs";
import { rollOf } from "../sheet/damage-roll.mjs";
import { spentHtml } from "../sheet/bought.mjs";
import { change, mayUndo, revert, tell } from "./undo.mjs";
import { onRelay, relay } from "../relay.mjs";
import { inTurn, removal } from "../sheet/writes.mjs";
import { mark } from "./status-mark.mjs";
import { fight } from "./field.mjs";
import { hasTag, tagNumber } from "./fight-math.mjs";
import { onFollowed } from "./follow.mjs";
import { injured } from "./frenzy.mjs";
import { isBerserk } from "./berserk.mjs";
import { airOffered, isAirless, startAir } from "./air.mjs";
import { mostOf } from "./power-math.mjs";
import { sayUse, useUp } from "./uses.mjs";
import { isWorn, readyFor, usesOf, wornFor } from "./worn.mjs";
import { boardHead, pointsRow } from "../sheet/board-parts.mjs";
import { paletteColor } from "./table-store.mjs";
import { onCard, onPress, postCard } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { int, FACES } from "../numbers.mjs";

/** @typedef {import("../sheet/card-store.mjs").Card} Card */
/** @typedef {"health"|"morale"} Track */

const t = words("Power");
const HOLDS = "holds";
/** Foundry's own status for someone who cannot leave their place. */
const HELD = "restrain";

const attackerOf = (/** @type {any} */ message) => /** @type {any} */ (foundry.documents.ChatMessage.getSpeakerActor(message.speaker));
const tagsOf = (/** @type {Card} */ card) => card.route?.tags ?? [];
const weaponIn = (/** @type {any} */ message, /** @type {Card} */ card) => (card.weapon ? (attackerOf(message)?.items?.get(card.weapon) ?? null) : null);
const shatters = (/** @type {any} */ item) => tagNumber([...(item.system?.tags ?? [])], "shatters");
/** What a target holds that breaks the weapon that struck it, while it has the points for it. */
const breakerOf = (/** @type {any} */ actor) => actor?.items?.find((/** @type {any} */ i) => shatters(i) > 0 && isWorn(i) && (usesOf(i)?.left ?? 0) >= shatters(i)) ?? null;

/** @typedef {{what: string, at: number, id: string, label: string, may: boolean}} Offer */
/** @typedef {{formula: string, total: number, crit?: {formula: string, total: number}}} Damage */
/** @typedef {{changes: import("./undo.mjs").Change[], made?: string[], order?: number, back?: {damage?: Damage, fury?: number|null}, now?: Damage, dice?: {more: number, n: number}|null, foe?: {uuid: string, formula: string, total: number}|null}} Taken what it took and made; for what changed the hit: order: which came later; back and now: the hit before and after; dice and foe: what was rolled for it */
/** @typedef {{say: string, name?: string, item?: string, n?: number, undo?: Taken}} Did */
/** @typedef {{dice?: {more: number, n: number}, foes?: {uuid: string, formula: string, total: number}[]}} Kept what was rolled for something taken back: the dice stay as they fell */

const same = (/** @type {Damage|undefined} */ a, /** @type {Damage|undefined} */ b) => a?.formula === b?.formula && a?.total === b?.total && a?.crit?.total === b?.crit?.total;

/**
 * What a change to the hit is taken back with.
 * @param {Card} card the card before it
 * @param {Damage} now the damage after it
 * @returns {Taken}
 */
export const takeBack = (card, now) => ({ changes: [], order: Math.max(0, ...Object.values(card.powers ?? {}).map((d) => int(d.undo?.order))) + 1, back: { damage: card.damage, fury: card.fury ?? null }, now });

/** Whether a hold an Undo would end was let go already. */
const letGo = (/** @type {import("./undo.mjs").Change[]} */ changes) => changes.some((c) => c.now === null || (c.path.includes(`.${HOLDS}.`) && !(String(c.path.split(".").at(-1)) in holdsOf(fight()))));

/** Whether a foe struck as well has met the hit, or another was struck after it. */
const wentOn = (/** @type {Card} */ card, /** @type {string} */ at) => card.targets.length > int(at) + 1 || Boolean(card.aid?.[at]) || Boolean(card.dodged?.[at]);

/**
 * Whether something done on a card can be taken back now: "" where it holds no
 * Undo or is over, "first" where something that came after it stands.
 * @param {Card} card
 * @param {string} key
 * @returns {""|"first"|"yes"}
 */
function undoable(card, key) {
  const did = card.powers?.[key];
  if (!did?.undo) return "";
  const [what, at] = [key.split("-", 1)[0], key.split("-", 2)[1] ?? ""];
  // a hold already let go is over
  if (what === "hold" && letGo(did.undo.changes)) return "";
  if (what === "guard") return card.choices?.[at] ? "" : "yes";
  if (!did.undo.back) return "yes";
  const later = Object.values(card.powers ?? {}).some((d) => int(d.undo?.order) > int(did.undo?.order));
  const met = what === "strike" && wentOn(card, at);
  return later || met || Object.keys(card.applied ?? {}).length || !same(card.damage, did.undo.now) ? "first" : "yes";
}

/**
 * Takes back what was done on a card, on the GM's client: the use or the
 * points, what it made, and what it did to the hit.
 * @param {any} message
 * @param {string} key
 */
async function takeOff(message, key) {
  const card = /** @type {Card} */ (cardOf(message));
  const undo = card.powers?.[key]?.undo;
  if (!undo) return;
  const [actor, targets] = [attackerOf(message), card.targets.map((x) => actorOf(x.uuid))];
  // the card is its player's to write: only what the attack was about is put back
  const near = [actor, fight(), ...targets].filter(Boolean).map((d) => String(d.uuid));
  const about = (/** @type {string} */ uuid) => near.some((u) => uuid === u || uuid.startsWith(`${u}.`));
  // the line that said a use, which is about the attacker's own item
  const said = (/** @type {string} */ uuid) => uuid.startsWith("ChatMessage.") && /** @type {any} */ (foundry.utils.fromUuidSync(uuid, { strict: false }))?.speaker?.actor === message.speaker?.actor;
  await revert({ changes: undo.changes.filter((c) => about(c.uuid)), made: (undo.made ?? []).filter((uuid) => about(uuid) || said(uuid)) });
  const ops = /** @type {any} */ (foundry).data.operators;
  const path = CARD;
  const [what, at] = [key.split("-", 1)[0], key.split("-", 2)[1] ?? ""];
  /** @type {Record<string, unknown>} */
  const update = { [`${path}.powers.${key}`]: new ops.ForcedDeletion() };
  if (undo.back) Object.assign(update, { [`${path}.damage`]: new ops.ForcedReplacement(undo.back.damage), [`${path}.fury`]: undo.back.fury ?? new ops.ForcedDeletion() });
  if (what === "surge") Object.assign(update, { [`${path}.surge`]: new ops.ForcedDeletion(), ...(undo.dice ? { [`${path}.kept.dice`]: undo.dice } : {}) });
  if (what === "guard") update[`${path}.guard.${at}`] = new ops.ForcedDeletion();
  if (what === "strike") {
    for (const list of /** @type {const} */ (["targets", "thresholds", "why"])) {
      const all = card[list];
      if (all) update[`${path}.${list}`] = all.slice(0, int(at));
    }
    update[`${path}.own.${at}`] = new ops.ForcedDeletion();
    if (undo.foe) update[`${path}.kept.foes`] = [...(card.kept?.foes ?? []).filter((x) => x.uuid !== undo.foe?.uuid), undo.foe];
  }
  await message.update(update);
}

/**
 * What a card offers about one it hit.
 * @param {any} message
 * @param {Card} card
 * @param {number} at the target's place on the card
 * @returns {Offer[]}
 */
function offersAt(message, card, at) {
  const { uuid, name } = /** @type {Card["targets"][number]} */ (card.targets[at]);
  const target = actorOf(uuid);
  const may = Boolean(target.isOwner);
  if (card.maneuver) return card.choices?.[at] || card.guard?.[at] ? [] : readyFor(target, "eases").map((w) => ({ what: "guard", at, id: w.id, label: t("Guard", { item: w.name, n: w.n }), may }));
  const tags = tagsOf(card);
  const fresh = (/** @type {string} */ what) => !card.powers?.[`${what}-${at}`];
  /** @type {Offer[]} */
  const list = [];
  const test = tagNumber(tags, "morale test");
  if (test && fresh("test") && !lacksTrack(target, "morale")) list.push({ what: "test", at, id: "", label: t("Test", { name, n: test, loss: tagNumber(tags, "loss") }), may });
  if (hasTag(tags, "chokes") && airOffered() && fresh("choke") && !isAirless(target)) list.push({ what: "choke", at, id: "", label: t("Choke", { name }), may: Boolean(message.isOwner) });
  const breaker = card.ability === "warfare" && fresh("shatter") ? breakerOf(target) : null;
  if (breaker) list.push({ what: "shatter", at, id: breaker.id, label: t("Shatter", { item: breaker.name, n: shatters(breaker) }), may });
  return list;
}

/** Whether the weapon's surge can still add to a hit: rolled, and on nobody's track yet. */
const canSurge = (/** @type {Card} */ card, /** @type {any} */ weapon) => Boolean(weapon && usesOf(weapon)?.ready && card.damage && !card.powers?.surge && !Object.keys(card.applied ?? {}).length);

/**
 * What a card offers once, whoever it hit.
 * @param {any} message
 * @param {Card} card
 * @param {number} at the first it hit
 * @returns {Offer[]}
 */
function offersOnce(message, card, at) {
  const weapon = weaponIn(message, card);
  const n = (/** @type {string} */ tag) => tagNumber(tagsOf(card), tag);
  /** @type {Partial<NonNullable<Card["powers"]>>} */
  const done = card.powers ?? {};
  /** @type {Offer[]} */
  const list = [];
  const add = (/** @type {string} */ what, /** @type {string} */ label) => {
    list.push({ what, at, id: "", label, may: Boolean(message.isOwner) });
  };
  if (n("surge") && canSurge(card, weapon)) add("surge", t("Surge", { item: weapon.name, n: n("surge") }));
  if (hasTag(tagsOf(card), "own health") && !done.drink) add("drink", t("Drink", { item: weapon?.name ?? card.name ?? "" }));
  if (n("holds") && fight() && !done.hold) add("hold", t("Hold", { name: card.targets[at]?.name ?? "", n: n("holds") }));
  return list;
}

/** The runes that make a Sway hit more, each once. */
const runes = (/** @type {any} */ message, /** @type {Card} */ card, /** @type {number} */ at) => (card.ability === "sway"
  ? readyFor(attackerOf(message), "sway").filter((w) => !card.powers?.[`rune-${w.id}`]).map((w) => ({ what: "rune", at, id: w.id, label: t("Rune", { item: w.name }), may: Boolean(message.isOwner) }))
  : []);

/**
 * What a card still offers.
 * @param {any} message
 * @param {Card} card
 * @returns {Offer[]}
 */
function offers(message, card) {
  const hit = hitTargets(message, card).map((x) => card.targets.indexOf(x));
  if (!hit.length || card.help) return [];
  const first = hit[0] ?? 0;
  return [...hit.flatMap((at) => offersAt(message, card, at)), ...(card.maneuver ? [] : offersOnce(message, card, first)), ...runes(message, card, first)];
}

/**
 * @param {any} message
 * @param {HTMLElement} html
 */
function render(message, html) {
  const card = cardOf(message);
  const box = html.querySelector(".sots-card-targets");
  if (!box || card?.kind !== "attack" || !message.rolls?.length) return;
  const said = Object.entries(card.powers ?? {}).map(([key, p]) => {
    const may = mayUndo(game.user) && undoable(card, key);
    return `<div class="sots-card-target"><span class="sots-card-done">${esc(t(`Did.${p.say}`, /** @type {any} */ (p)))}</span>${may ? ` <button type="button" class="sots-card-undo" data-sots-unpower="${esc(key)}" ${may === "first" ? `disabled data-tooltip="${esc(t("First"))}"` : ""}>${esc(t("Undo"))}</button>` : ""}</div>`;
  });
  if (card.fury !== undefined) said.push(`<span class="sots-card-done">${esc(t("Did.fury", { n: card.fury }))}</span>`);
  const list = offers(message, card);
  if (!said.length && !list.length) return;
  const div = document.createElement("div");
  div.className = "sots-card-powers sots-card-tags";
  div.innerHTML = [...said, ...list.map((o) => `<button type="button" data-sots-power="${o.what}" data-at="${o.at}" data-id="${esc(o.id)}" ${o.may ? "" : "disabled"}>${esc(o.label)}</button>`)].join(" ");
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
  if (message.isOwner) await noteCard(message, { powers: { [key]: did }, ...(did.say === "guard" ? { guard: { [at]: int(did.n) } } : {}) });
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
  const changes = [];
  let dice = null;
  if (damage && more > 0) {
    const kept = card.kept?.dice;
    const rolled = kept?.more === more ? kept.n : await rollOf(`${more}d6`);
    dice = { more, n: rolled };
    const got = fury === undefined ? rolled : FACES * more;
    if (fury !== undefined && got > rolled) {
      fury += got - rolled;
      changes.push(...(await hurt(attackerOf(message), "morale", got - rolled)));
    }
    damage = { formula: `${damage.formula} + ${more}d6`, total: damage.total + got, crit: damage.crit ?? { formula: damage.formula, total: damage.total } };
  }
  changes.push(...(await useUp(weapon)));
  await noteCard(message, { surge: n, damage, ...(fury === undefined ? {} : { fury }), powers: { surge: { say: "surge", item: String(weapon.name), n, undo: { ...takeBack(card, /** @type {Damage} */ (damage)), changes, dice } } } });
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
    classes: ["sots-extras", "sots-roll-dialog", "sots-board"],
    content: `${boardHead({ name: String(weapon?.name ?? card.name), who: actor.name, track: "health", attack: true })}${pointsRow({ name: "n", label: t(least ? "GiveLeast" : "Give"), value: Math.min(1, most), min: least, max: most, color: paletteColor("health") })}`,
    ok: { label: t("GiveOk"), callback: (/** @type {any} */ _e, /** @type {any} */ button) => button.form.elements.n.value },
    rejectClose: false,
  }));
  const n = Math.max(0, Math.min(most, int(got)));
  if (!n) return;
  const changes = await hurt(actor, "health", n);
  if (weapon) changes.push(...(await change(weapon, { [`flags.${MODULE_ID}.drunk`]: int(weapon.getFlag(MODULE_ID, "drunk")) + n })));
  await relay("drink", { message: message.id, at, n, changes });
}

/**
 * Whoever is hit tests Morale, and loses some on a failure.
 * @param {any} message
 * @param {Card} card
 * @param {number} at
 * @param {any} target
 */
async function shake(message, card, at, target) {
  await trackTest(target, "morale", tagNumber(tagsOf(card), "morale test"), { kind: "shake", card: message.id, at });
}

/** The test decided: the card says how it went, and a failure costs them. */
async function shaken(/** @type {{card: string, at: number}} */ { card: id, at }, /** @type {{passed: boolean}} */ { passed }) {
  const message = /** @type {any} */ (game.messages?.get(id));
  const card = message ? cardOf(message) : null;
  const target = card ? actorOf(card.targets[at]?.uuid ?? "") : null;
  if (!card || !target || card.powers?.[`test-${at}`]) return;
  const loss = tagNumber(tagsOf(card), "loss");
  await keep(message, at, `test-${at}`, { say: passed ? "steady" : "shaken", name: (card.targets[at]?.name ?? target.name), n: loss });
  if (!passed) await hurt(target, "morale", loss);
}

/** @typedef {{message: any, card: Card, at: number, id: string, name: string, target: any, actor: any}} Press an offer taken: id: the item it uses; name: the target's */

/**
 * What each offer does when it is taken.
 * @type {Partial<Record<string, (press: Press) => Promise<void>>>}
 */
const TAKES = {
  surge: ({ message, card }) => surge(message, card, weaponIn(message, card)),
  drink: ({ message, card, at }) => drink(message, card, at),
  test: ({ message, card, at, target }) => shake(message, card, at, target),
  hold: async ({ message, card, at, actor }) => {
    const changes = await pay(actor, tagNumber(tagsOf(card), "holds"));
    if (changes) await relay("hold", { message: message.id, at, changes });
  },
  choke: async ({ message, at, target, name }) => {
    await startAir(target);
    await keep(message, at, `choke-${at}`, { say: "choke", name });
  },
  rune: async ({ message, at, id, actor, name }) => {
    const rune = actor.items.get(id);
    const changes = await useUp(rune);
    const line = await sayUse(rune, name);
    await keep(message, at, `rune-${id}`, { say: "rune", item: String(rune.name), name, undo: { changes, made: [String(/** @type {any} */ (line)?.uuid ?? "")] } });
  },
  guard: async ({ message, at, id, target }) => {
    const token = target.items.get(id);
    const changes = await useUp(token);
    await keep(message, at, `guard-${at}`, { say: "guard", item: String(token.name), n: wornFor(target, "eases").find((w) => w.id === id)?.n ?? 0, undo: { changes } });
  },
  shatter: async ({ message, at, id, target, actor }) => {
    const sword = target.items.get(id);
    const changes = await useUp(sword, shatters(sword));
    await keep(message, at, `shatter-${at}`, { say: "shatter", item: String(sword.name), name: String(message.speaker?.alias ?? actor?.name ?? ""), undo: { changes } });
  },
};

/** The offer a button on a card stands for, while it is still open to whoever pressed it. */
function offerOf(/** @type {HTMLButtonElement} */ { dataset }, /** @type {any} */ message, /** @type {Card|undefined} */ card) {
  const offer = card ? offers(message, card).find((o) => o.what === dataset.sotsPower && o.at === int(dataset.at) && o.id === dataset.id) : undefined;
  return offer?.may ? offer : undefined;
}

/**
 * @param {HTMLButtonElement} button
 * @param {any} message
 */
async function onClick(button, message) {
  if (!message) return;
  if (button.dataset.sotsHold) {
    await holdOn(message, button.dataset.sotsHold);
    return;
  }
  if (button.dataset.sotsUnpower) {
    button.disabled = true;
    await relay("unpower", { message: message.id, key: button.dataset.sotsUnpower });
    return;
  }
  const card = cardOf(message);
  const offer = offerOf(button, message, card);
  if (!card || !offer) return;
  // once a click: the card redraws when it is done
  button.disabled = true;
  const { what, at, id } = offer;
  const { uuid, name } = /** @type {Card["targets"][number]} */ (card.targets[at]);
  await TAKES[what]?.({ message, card, at, id, name, target: actorOf(uuid), actor: attackerOf(message) });
  if (button.isConnected) button.disabled = false;
}

/**
 * Takes the points a hold costs from Sorcery.
 * @param {any} actor
 * @param {number} n
 * @returns {Promise<import("./undo.mjs").Change[]|null>} for an Undo; null when they were not there
 */
async function pay(actor, n) {
  const item = actor?.items?.find((/** @type {any} */ i) => i.type === "generalAbility" && abilityKey(i, MODULE_ID) === "sorcery");
  if (!item || int(item.system.pool) < n) {
    ui.notifications?.info(t("NoSorcery", { n }));
    return null;
  }
  return change(item, { "system.pool": int(item.system.pool) - n });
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
  const hold = /** @type {Hold|undefined} */ (holdsOf(fight())[flag?.id]);
  const actor = /** @type {any} */ (hold ? foundry.utils.fromUuidSync(hold.by) : null);
  if (!hold || !actor?.isOwner || flag.done) return;
  const paid = what === "pay" ? await pay(actor, hold.n) : [];
  if (!paid) return;
  await relay("held", { id: flag.id, message: message.id, go: what === "go" });
  // taken back, the round asks for its price again
  const item = foundry.utils.fromUuidSync(paid[0]?.uuid ?? "");
  if (item) await tell(actor, spentHtml(item, hold.n), { changes: [...paid, { uuid: String(message.uuid), path: `flags.${MODULE_ID}.hold.done`, now: true }] });
}

/**
 * Asks for each hold's price as a round begins.
 * @param {any} combat
 */
async function askHolds(combat) {
  for (const [id, h] of Object.entries(holdsOf(combat))) {
    const actor = /** @type {any} */ (foundry.utils.fromUuidSync(h.by));
    if (!actor) continue;
    await postCard(actor, `<p>${esc(t("Holding", { name: actor.name, who: h.name, item: h.item }))}${h.strain ? ` ${esc(t("Strain", { who: h.name, n: h.strain }))}` : ""}</p><button type="button" data-sots-hold="pay">${esc(t("Pay", { n: h.n }))}</button><button type="button" data-sots-hold="go">${esc(t("LetGo"))}</button>`, { flags: { hold: { id, by: h.by } } });
  }
}

/**
 * A berserk hit: every die a 6, the rest of it lost from Morale.
 * @param {any} actor
 * @param {Card} card
 * @param {Damage} damage
 * @returns {Promise<{damage: Damage, fury?: number, changes?: import("./undo.mjs").Change[]}>} fury: the Morale it cost
 */
export async function raged(actor, card, damage) {
  if (card.ability !== "warfare" || !isBerserk(actor)) return { damage };
  const total = mostOf(damage.formula);
  const fury = Math.max(0, total - damage.total);
  const changes = fury ? await hurt(actor, "morale", fury) : [];
  return { damage: { ...damage, total, ...(damage.crit ? { crit: { ...damage.crit, total: mostOf(damage.crit.formula) } } : {}) }, fury, changes };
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

/** What a weapon gives whoever strikes someone down with it: their own Health back, up to its rating. */
function healed(/** @type {Card} */ card, /** @type {any} */ by, /** @type {{before: number, value: number, min: number}} */ { before, value, min }) {
  const heals = tagNumber(tagsOf(card), "heals");
  if (!heals || down(before, min) || !down(value, min)) return 0;
  const own = current(by, "health");
  return Math.max(0, Math.min(heals, int(own.item ? own.item.system.rating : by.system.resources?.health?.max) - own.value));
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
  const { value, min } = current(actor, track);
  if (value >= before) return null;
  const paid = { who: String(by?.uuid ?? ""), health: 0, morale: 0 };
  const lose = async (/** @type {Track} */ on, /** @type {number} */ n) => {
    const was = current(by, on).value;
    await hurt(by, on, n);
    paid[on] += was - current(by, on).value;
  };
  const recoil = card.ability === "sorcery" && by ? (wornFor(actor, "recoil")[0]?.n ?? 0) : 0;
  if (recoil) for (const on of /** @type {Track[]} */ (["health", "morale"])) if (!lacksTrack(by, on)) await lose(on, recoil);
  const back = by && track === "health" ? healed(card, by, { before, value, min }) : 0;
  if (back) await lose("health", -back);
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
  onFollowed("shake", shaken);
  onCard((message, html) => {
    render(message, html);
    const hold = message.getFlag(MODULE_ID, "hold");
    if (!hold) return;
    const actor = /** @type {any} */ (foundry.utils.fromUuidSync(hold.by));
    for (const b of /** @type {NodeListOf<HTMLButtonElement>} */ (html.querySelectorAll("[data-sots-hold]"))) b.disabled = Boolean(hold.done) || !actor?.isOwner;
  });
  onPress("[data-sots-power], [data-sots-hold], [data-sots-unpower]", onClick);
  // a target's owner did something about a card that is not theirs to write
  onRelay("power", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const got = asked(data, userId, "target");
    const key = String(data?.key);
    if (!got || ["test", "shatter", "guard"].every((k) => key !== `${k}-${got.at}`) || got.card.powers?.[key]) return;
    const { say, name, item, n, undo } = data.did ?? {};
    await keep(got.message, got.at, key, { say: String(say), name: String(name ?? ""), item: String(item ?? ""), n: Math.max(0, int(n)), undo: { changes: undo?.changes ?? [] } });
  });
  onRelay("unpower", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    const key = String(data?.key);
    if (message) {
      return inTurn(message, async () => {
        const card = cardOf(message);
        if (card && mayUndo(game.users?.get(userId)) && undoable(card, key) === "yes") await takeOff(message, key);
      });
    }

    return undefined;
  });
  onRelay("drink", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const got = asked(data, userId, "attacker");
    if (!got || !hasTag(tagsOf(got.card), "own health") || got.card.powers?.drink) return;
    const n = Math.max(0, int(data.n));
    const changes = [...(data.changes ?? []), ...(await hurt(got.target, "health", n))];
    await keep(got.message, got.at, "drink", { say: "drink", name: got.name, n, undo: { changes } });
  });
  onRelay("hold", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const got = asked(data, userId, "attacker");
    const n = got ? tagNumber(tagsOf(got.card), "holds") : 0;
    if (!got || !n || !fight() || got.card.powers?.hold) return;
    const item = String(weaponIn(got.message, got.card)?.name ?? got.card.name ?? "");
    const free = !got.target.statuses.has(HELD);
    const held = await change(fight(), { [`flags.${MODULE_ID}.${HOLDS}.${foundry.utils.randomID()}`]: { by: String(attackerOf(got.message).uuid), who: String(got.target.uuid), name: got.name, item, n, strain: tagNumber(tagsOf(got.card), "strain") } });
    await mark(got.target, HELD, true);
    const status = free ? got.target.effects.find((/** @type {any} */ e) => e.statuses.has(HELD)) : null;
    await keep(got.message, got.at, "hold", { say: "hold", name: got.name, n, undo: { changes: [...(data.changes ?? []), ...held], made: status ? [String(status.uuid)] : [] } });
  });
  onRelay("held", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const combat = fight();
    const id = String(data?.id);
    const hold = /** @type {Hold|undefined} */ (holdsOf(combat)[id]);
    const user = game.users?.get(userId);
    const by = /** @type {any} */ (hold ? foundry.utils.fromUuidSync(hold.by) : null);
    if (!hold || !user || !by?.testUserPermission(user, "OWNER")) return;
    const message = /** @type {any} */ (game.messages?.get(String(data.message)));
    if (message?.getFlag(MODULE_ID, "hold")?.id === id) await message.setFlag(MODULE_ID, "hold", { done: true });
    if (!data.go) return;
    await combat.update({ [`flags.${MODULE_ID}.${HOLDS}.${id}`]: removal() });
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
