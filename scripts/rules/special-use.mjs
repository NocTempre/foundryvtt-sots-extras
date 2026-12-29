/**
 * A foe uses one of its specials. The special's own list says what it does
 * (does.mjs): what holds for a while is a temporary effect on the foe, ended
 * by clicking the special again; what takes points, calls for a test or gives
 * an ally something goes through the module's own cards. A number the list
 * leaves open is asked for, prefilled where the fight says it.
 */
import { partyHeroes } from "../party.mjs";
import { onRelay, relay } from "../relay.mjs";
import { ability } from "../sheet/abilities.mjs";
import { attackOf, isAbilityItem, isSpecial } from "../sheet/ability-item.mjs";
import { boardAsked } from "../sheet/board.mjs";
import { boardHead, pointsRow, stackField } from "../sheet/board-parts.mjs";
import { actorOf, current } from "../sheet/tracks.mjs";
import { attackTotal, cardOf, noteCard, targetsNow } from "../sheet/card-store.mjs";
import { hitTargets, mayStandIn } from "../sheet/card-hits.mjs";
import { standIn } from "../sheet/stand-in.mjs";
import { trackTest } from "../sheet/track-test.mjs";
import { keyOf, lacksTrack } from "../sheet/layout.mjs";
import { read, update } from "../sheet/lists.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { ask } from "../sheet/ask.mjs";
import { rollDamage, rollOf } from "../sheet/damage-roll.mjs";
import { rollFoeAttack } from "../sheet/foe-rolls.mjs";
import { toldField, toldOf } from "../sheet/told.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { allowedOf, doesOf, isOff, standingOn } from "./does.mjs";
import { CALLED as FLAG, postCalled } from "./called-test.mjs";
import { byTheOne, held, howOf, lentOf, losses, numbered, rowChanges, standing, whomOf } from "./does-math.mjs";
import { effectsOn, kindOf, OVER, putOn } from "./effects.mjs";
import { combatantOf, fight } from "./field.mjs";
import { answersFor, onFollowed } from "./follow.mjs";
import { formsOf, turnTo } from "./foe-forms.mjs";
import { harmId, putHarm } from "./harm-effect.mjs";
import { secondTurn } from "./initiative.mjs";
import { malusOf } from "./malus.mjs";
import { playersSee } from "./sees.mjs";
import { isFoe, seenName } from "./sides.mjs";
import { paletteColor, paletteIcon } from "./table-store.mjs";
import { change, onTurnBack, rowChange, tell } from "./undo.mjs";
import { usesOf } from "./worn.mjs";
import { messageOf, onCard, onPress } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";

/** How often something that costs nothing may be taken at once. */
const MOST = 99;

/** @typedef {import("./does-math.mjs").Does} Does */
/** @typedef {"health"|"morale"} Track */
/** @typedef {{uuid: string, name: string}} Who */

const POOLS = `flags.${MODULE_ID}.foe.pools`;
const TRACK = /** @type {Record<string, Track>} */ ({ testHealth: "health", testMorale: "morale", giveHealth: "health", giveMorale: "morale", healHealth: "health", healMorale: "morale" });
const t = words("Special");
const does = (/** @type {string} */ stat) => t(`Does.${stat}`);
// table feedback, not a fault: shown, not logged
const warn = (/** @type {string} */ text) => {
  ui.notifications?.warn(text, { console: false });
  return false;
};

/** The effects a special has on its foe now. */
const heldBy = (/** @type {any} */ actor, /** @type {any} */ item) => effectsOn(actor).filter((e) => e.getFlag(MODULE_ID, "special") === item.id);

/** Whether a special is on: what it does without being used, or what using it put on. */
export const isLit = (/** @type {any} */ actor, /** @type {any} */ item) => heldBy(actor, item).length > 0 || (standing(doesOf(item)).length > 0 && !isOff(item));

/** Ends what a special does; what it always does waits, turned off, for the next click. */
async function end(/** @type {any} */ actor, /** @type {any} */ item) {
  const ids = heldBy(actor, item).map((e) => e.id);
  if (ids.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
  if (standing(doesOf(item)).length && !isOff(item)) await item.setFlag(MODULE_ID, "off", true);
}

/** Whether a row is done to one hero, picked when it is used. */
const aims = (/** @type {string} */ stat) => stat === "openHealth" || stat === "dazed";

/** Those still standing in the fight on one side, seen from a foe; with no fight, the party, or the foes on the scene. */
function around(/** @type {any} */ actor, /** @type {boolean} */ allies) {
  const us = combatantOf(actor);
  const mayPick = () => {
    if (us) return fight().turns.filter((/** @type {any} */ c) => c.actor && !c.isDefeated && (isFoe(c) === isFoe(us)) === allies).map((/** @type {any} */ c) => ({ who: c.actor, uuid: String(c.token?.uuid ?? c.actor.uuid), name: String(c.name) }));
    return allies
      ? /** @type {any[]} */ (/** @type {any} */ (globalThis).canvas?.tokens?.placeables ?? []).filter((x) => x.actor?.type === "npc").map((x) => ({ who: x.actor, uuid: String(x.document.uuid), name: String(x.document.name) }))
      : partyHeroes().map((/** @type {any} */ a) => ({ who: a, uuid: String(a.uuid), name: String(a.name) }));
  };
  const from = mayPick();
  return /** @type {(Who & {who: any})[]} */ (from).filter((x) => x.who !== actor && x.who?.uuid !== actor.uuid);
}

/** Who a special is used on: those the user has targeted, or every hero there. */
const struck = (/** @type {any} */ actor) => (targetsNow().length ? targetsNow() : around(actor, false).map(({ uuid, name }) => ({ uuid, name })));

/** Someone's own of the same special. */
const sharing = (/** @type {any} */ who, /** @type {any} */ item) => [...(who.items ?? [])].filter((/** @type {any} */ i) => isSpecial(i) && keyOf(i.name) === keyOf(item.name));

/** How many others in the fight have the same special: a hivemind's extra members. */
const membersBesides = (/** @type {any} */ actor, /** @type {any} */ item) => around(actor, true).filter((x) => sharing(x.who, item).length).length;

/** The foe's last attack that hit and whose damage nobody has taken yet. */
const lastHit = (/** @type {any} */ actor) =>
  /** @type {any[]} */ (game.messages?.contents ?? []).findLast((m) => {
    const card = cardOf(m);
    return card?.kind === "attack" && card.damage && !Object.keys(card.applied ?? {}).length && foundry.documents.ChatMessage.getSpeakerActor(m.speaker)?.uuid === actor.uuid && hitTargets(m, card).length;
  });

/** The last hit an ally has yet to take, for a bodyguard to take for them; not one that struck the bodyguard as well. */
function blowAt(/** @type {any} */ actor, /** @type {any} */ who) {
  for (const m of /** @type {any[]} */ ([...(game.messages?.contents ?? [])]).reverse()) {
    const targets = /** @type {Who[]} */ (cardOf(m)?.targets ?? []);
    const at = targets.findIndex((x) => actorOf(x.uuid)?.uuid === who.uuid);
    if (at !== -1 && mayStandIn(m, at) && targets.every((x) => actorOf(x.uuid)?.uuid !== actor.uuid)) return { message: m, at };
  }
  return null;
}

/** A track as it stands, and where its value is kept. */
function trackOf(/** @type {any} */ actor, /** @type {Track} */ track) {
  const { item, value } = current(actor, track);
  return item ? { value, max: int(item.system.rating), doc: item, path: "system.pool" } : { value, max: int(actor.system.resources?.[track]?.max), doc: actor, path: `system.resources.${track}.value` };
}

/** Raises a track, no higher than its most. */
async function raise(/** @type {any} */ actor, /** @type {Track} */ track, /** @type {number} */ n) {
  const now = trackOf(actor, track);
  const next = Math.min(Math.max(now.max, now.value), now.value + n);
  return next === now.value ? { n: 0, changes: [] } : { n: next - now.value, changes: await change(now.doc, { [now.path]: next }) };
}

/** Adds points to one of a foe's pools, and says what its Undo takes back: those points, whatever else the pool has done since. */
const addTo = (/** @type {any} */ actor, /** @type {string} */ id, /** @type {number} */ n) => inTurn(actor, async () => {
  const pools = actor.getFlag(MODULE_ID, "foe")?.pools;
  const was = read("pools", pools).find((p) => p.id === id)?.value ?? 0;
  await actor.update({ [POOLS]: update("pools", pools, id, { value: was + n }) });
  return [rowChange(actor, POOLS, id, "value", { was, now: was + n })];
});

/** Gives an ally points of its own pool back, no more than its most. */
export async function refill(/** @type {any} */ ally, /** @type {number} */ n) {
  const pool = malusOf(ally);
  const up = Math.min(n, Math.max(0, int(pool?.max) - int(pool?.value)));
  return !pool || !up ? { n: 0, changes: [] } : { n: up, changes: await addTo(ally, pool.id, up) };
}

/** Takes points out of one of a foe's pools. */
const pay = (/** @type {any} */ actor, /** @type {string} */ id, /** @type {number} */ n) => addTo(actor, id, -n);

/** The foe's best attack with one of some abilities. */
const bestWith = (/** @type {any} */ actor, /** @type {string[]} */ keys) => /** @type {any[]} */ (actor.items.contents).filter((i) => isAbilityItem(i, "attack") && keys.includes(i.system.ability)).sort((a, b) => b.system.bonus - a.system.bonus)[0];

/** A number's field on a special's board. */
const numberField = (/** @type {string} */ name, /** @type {string} */ label, /** @type {number|string} */ value) => `<div class="form-group"><label>${esc(label)}</label><input type="number" name="${name}" step="1" value="${value}"></div>`;

/** A list to pick from on a special's board. */
const selectField = (/** @type {string} */ name, /** @type {string} */ label, /** @type {{value: string|number, label: string}[]} */ list) => `<div class="form-group"><label>${esc(label)}</label><select name="${name}">${list.map((x) => `<option value="${esc(x.value)}">${esc(x.label)}</option>`).join("")}</select></div>`;

/** The row a special does to one it is used on, an ally before a hero. */
const pickedRow = (/** @type {Does[]} */ rows) => rows.find((r) => whomOf(r.stat) === "ally") ?? rows.find((r) => aims(r.stat));

/** How someone stands on the track or pool a row gives to; nothing where the row gives to neither. */
function standsAt(/** @type {any} */ who, /** @type {string} */ stat) {
  if (aims(stat) || stat === "guard" || lentOf(stat)) return "";
  const malus = stat === "giveMalus" ? malusOf(who) : null;
  const now = stat === "giveMalus" ? malus : trackOf(who, TRACK[stat]);
  return now ? ` (${t("Stands", { what: stat === "giveMalus" ? (malus?.name ?? "") : t(`Track.${TRACK[stat]}`), n: now.value, max: now.max })})` : "";
}

/** The list of those a special may be used on; null where there is nobody. */
function whomField(/** @type {any} */ actor, /** @type {any} */ item, /** @type {Does} */ row) {
  const people = around(actor, whomOf(row.stat) === "ally").filter((p) => row.stat !== "guard" || blowAt(actor, p.who));
  if (people.length) return selectField("whom", t("Who"), people.map((p) => ({ value: p.uuid, label: `${p.name}${standsAt(p.who, row.stat)}` })));
  warn(t(row.stat === "guard" ? "NoBlow" : "Nobody", { special: item.name }));
  return null;
}

/** Whether a number a row leaves blank is asked for. */
const isOpen = (/** @type {Does} */ r) => r.n === null && numbered(r.stat) && !["chase", "testRounds"].includes(r.stat);

/** The two halves of a ward, one of which holds at a time (core p. 165). */
const WARDS = ["halfHealth", "halfMorale"];
/** Whether a special guards Health or Morale, whichever is picked as it is used. */
const wards = (/** @type {Does[]} */ rows) => WARDS.every((k) => rows.some((r) => r.stat === k));

/** What a special costs, as its board asks it: how many times over, one of two prices, or any number. */
function costField(/** @type {any} */ item, /** @type {Does[]} */ rows, /** @type {any} */ pool, /** @type {boolean} */ board) {
  const { cost, orCost, asks } = item.system;
  const color = paletteColor("foe");
  if (byTheOne(rows)) {
    const most = cost ? Math.floor(int(pool?.value) / cost) : MOST;
    return [`${pointsRow({ name: "times", value: 1, min: 1, max: Math.max(1, most), color, label: does(rows.find((r) => byTheOne([r]))?.stat ?? ""), each: 1 })}<p class="hint sots-special-works"></p>`];
  }
  if (orCost !== null) return [selectField("cost", t("CostNow"), [cost, orCost].map((n) => ({ value: n, label: String(n) })))];
  return asks || board ? [stackField({ name: "cost", label: t("CostNow"), value: cost, color })] : [];
}

/** The numbers a special's board asks for: those its list leaves blank and, where the board was opened, the rest as they stand. */
function numberFields(/** @type {any} */ actor, /** @type {any} */ item, /** @type {Does[]} */ rows, /** @type {boolean} */ board) {
  const open = rows.filter(isOpen);
  const blank = open.length ? [numberField("n", open.map((r) => does(r.stat)).join(", "), open.some((r) => r.stat === "openHealth") ? membersBesides(actor, item) : 1)] : [];
  const rest = board ? rows.flatMap((r, i) => (r.n !== null && r.stat !== "chase" ? [numberField(`n${i}`, does(r.stat), r.n)] : [])) : [];
  return [...blank, ...rest];
}

/** Asks what a special's board has to ask, and says as the times change what they cost. */
function askSpecial(/** @type {any} */ actor, /** @type {any} */ item, /** @type {string[]} */ parts, /** @type {any} */ pool) {
  const { cost, asks, note } = item.system;
  const works = (/** @type {number} */ times) => (cost ? t("Works", { each: cost, pool: pool?.name ?? "", all: cost * times, left: int(pool?.value) - cost * times }) : "");
  const head = boardHead({ name: item.name, who: actor.name, color: paletteColor("foe"), icon: paletteIcon("foe") });
  // the book's own words on a cost that depends on how it is used
  const said = asks && note ? `<p class="hint">${esc(note)}</p>` : "";
  return ask(item.name, head + parts.join("") + said, t("UseOk"), {}, {
    follow: (form) => {
      const [times, line] = [/** @type {HTMLInputElement|null} */ (form.elements.namedItem("times")), form.querySelector(".sots-special-works")];
      const show = () => {
        if (times && line) line.textContent = works(int(times.value));
      };
      times?.addEventListener("input", show);
      show();
    },
  });
}

/** A row's number once the board is answered. */
function answeredNumber(/** @type {Does} */ r, /** @type {number} */ i, /** @type {Partial<Record<string, string>>} */ answers) {
  if (r.n === null) return isOpen(r) ? int(answers.n) : null;
  return answers[`n${i}`] === undefined ? r.n : int(answers[`n${i}`]);
}

/**
 * What has to be asked before a special is used, or may be changed on its board; null when that is closed.
 * @param {any} actor
 * @param {any} item
 * @param {Does[]} rows
 * @param {any} pool
 * @param {boolean} board
 * @returns {Promise<{cost: number, times: number, whom: string, told: string, rows: Does[]}|null>} told: what the table says it does this time
 */
async function settle(actor, item, rows, pool, board) {
  const { cost } = item.system;
  const row = pickedRow(rows);
  const whom = row ? whomField(actor, item, row) : "";
  if (whom === null) return null;
  const ward = wards(rows) ? selectField("ward", t("Guard"), WARDS.map((k) => ({ value: k, label: does(k) }))) : "";
  const parts = [...[whom, ward].filter(Boolean), ...costField(item, rows, pool, board), ...numberFields(actor, item, rows, board)];
  // one the module only shows is told by the GM: here, or on its card
  if (parts.length && (board || !rows.length)) parts.push(toldField());
  const got = parts.length ? await askSpecial(actor, item, parts, pool) : {};
  if (!got) return null;
  const answers = /** @type {Partial<Record<string, string>>} */ (got);
  const each = byTheOne(rows);
  const times = each ? Math.max(1, int(answers.times ?? 1)) : 1;
  return {
    cost: each ? cost * times : Math.max(0, answers.cost === undefined ? cost : int(answers.cost)),
    times,
    whom: (answers.whom ?? ""),
    told: toldOf(answers),
    rows: rows.map((r, i) => ({ ...r, n: answeredNumber(r, i, answers) })).filter((r) => !ward || !WARDS.includes(r.stat) || r.stat === answers.ward),
  };
}

/**
 * What a special's tests ask of each hero, with a button apiece; a click rolls.
 * One made again each round goes on each of them as what goes on hurting does.
 * @param {any} actor
 * @param {any} item
 * @param {Does} row
 * @param {Does[]} rows the special's others: for how many rounds in all, and what a failure does
 */
async function callTest(actor, item, row, rows) {
  const track = TRACK[row.stat];
  const targets = struck(actor).filter((x) => !lacksTrack(actorOf(x.uuid), track));
  if (!targets.length) return;
  const id = `special-${keyOf(item.name)}`;
  const speaker = foundry.documents.ChatMessage.getSpeaker({ actor });
  const test = { item: String(item.name), id, track, n: int(row.n), lasts: row.lasts, out: rows.some((r) => r.stat === "failOut") };
  // this round has the first of them
  const again = int(rows.find((r) => r.stat === "testRounds")?.n) - 1;
  if (again < 1) {
    await postCalled(test, targets, speaker);
    return;
  }
  const from = `${id}-${track}`;
  for (const x of targets) {
    const who = actorOf(x.uuid);
    const goes = { ...test, goes: harmId(from) };
    const effect = await putHarm(who, { from, name: item.name, harm: { formula: "", rounds: again, more: 0, lower: [], adds: 0, long: false }, track, test: goes });
    await postCalled(goes, [x], speaker, { line: t("TestAgain", { special: item.name, name: x.name, n: again }), flags: { harm: { on: who.uuid, id: effect.id } } });
  }
}

/** What a foe says of one of its specials. */
const foeSays = (/** @type {any} */ actor, /** @type {any} */ item, /** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Foe.${key}`, { name: seenName(actor), special: item.name, ...data }) ?? item.name;

/** How many others have to pay a special with its foe. */
const othersFor = (/** @type {any} */ item) => Math.max(1, int(item.system.together)) - 1;

/** Those who pay a special with its foe: each has it too, stands in the fight and has the points. */
function payersOf(/** @type {any} */ actor, /** @type {any} */ item, /** @type {number} */ cost) {
  const others = othersFor(item);
  return others ? around(actor, true).filter((x) => sharing(x.who, item).length && (!cost || int(malusOf(x.who)?.value) >= cost)).slice(0, others) : [];
}

/** The least a special may cost. */
function leastCost(/** @type {any} */ item) {
  const { asks, cost, orCost } = item.system;
  if (asks) return 0;
  return orCost ? Math.min(cost, orCost) : cost;
}

const tooFew = (/** @type {any} */ item, /** @type {number} */ have) => t("TooFew", { special: item.name, n: othersFor(item) + 1, have: have + 1 });

/**
 * What stands in the way of a special before anything is asked, in words; "" where nothing does.
 * @param {any} actor
 * @param {any} item
 * @param {Does[]} rows
 * @param {{hit: any, us: any}} there the hit it adds to and the foe's own place in the fight, where the special needs them
 */
function barred(actor, item, rows, { hit, us }) {
  const has = (/** @type {string} */ stat) => rows.some((r) => r.stat === stat);
  const special = item.name;
  if (usesOf(item)?.ready === false) return t("NoUses", { special });
  if (has("form") && formsOf(actor).length < 2) return t("OneForm", { name: seenName(actor), special });
  if (has("dice") && !hit) return t("NoHit", { special });
  if (has("turn") && !us) return t("NoFight", { special });
  // nothing is asked where even the lower price finds too few
  const least = payersOf(actor, item, leastCost(item)).length;
  return least < othersFor(item) ? tooFew(item, least) : "";
}

/** Why a special cannot be paid at the price settled on, in words; "" where it can. */
function unpaidOf(/** @type {any} */ actor, /** @type {any} */ item, /** @type {{cost: number, pool: any, payers: any[]}} */ { cost, pool, payers }) {
  if (cost && !pool) return foeSays(actor, item, "PickPool");
  if (cost > (pool?.value ?? 0)) return foeSays(actor, item, "CannotPay", { n: String(cost), pool: pool?.name ?? "" });
  return payers.length < othersFor(item) ? tooFew(item, payers.length) : "";
}

/**
 * @typedef {object} Use one use of a special
 * @property {any} actor the foe
 * @property {any} item the special
 * @property {Does[]} rows what it does this time
 * @property {number} times how many times over
 * @property {number} cost what each who pays it pays
 * @property {any} pool the foe's pool it is paid from
 * @property {any} whom who it is used on, where one was picked
 * @property {any} hit the hit it adds to
 * @property {any} us the foe's place in the fight
 * @property {(Who & {who: any})[]} payers those who pay it with the foe
 * @property {import("./undo.mjs").Change[]} changes what it changed so far
 * @property {string[]} made what it made so far, by uuid
 * @property {import("./undo.mjs").Turned} [turned] the form it left
 * @property {string[]} lines what its card says it did
 */

/** Takes what a special costs, from its foe and those who pay with it, and one of its uses. */
async function payUse(/** @type {Use} */ { actor, item, cost, pool, payers, changes, lines }) {
  if (cost && pool) changes.push(...(await pay(actor, pool.id, cost)));
  if (cost) for (const x of payers) changes.push(...(await pay(x.who, String(malusOf(x.who)?.id), cost)));
  if (payers.length) lines.push(t("PaidWith", { names: payers.map((x) => x.name).join(", "), n: cost }));
  if (usesOf(item)) changes.push(...(await change(item, { [`flags.${MODULE_ID}.used`]: int(usesOf(item)?.used) + 1 })));
  if (isOff(item)) await item.setFlag(MODULE_ID, "off", false);
}

/** Puts on the foe what the special does for a while. */
async function hold(/** @type {Use} */ { actor, item, rows, cost, made }) {
  for (const [lasts, on] of held(rows)) {
    const now = on.map((r) => (r.stat === "stealthPaid" ? { ...r, n: cost } : r));
    const n = now.find((r) => r.n !== null)?.n ?? null;
    const effect = await putOn(actor, { id: `special-${item.id}-${lasts}`, name: item.name, icon: "", stat: now[0].stat, how: howOf(now[0].stat), n, lasts, changes: now.flatMap(rowChanges), special: item.id });
    made.push(String(effect.uuid));
  }
}

/** Takes the last hit meant for an ally. */
async function guard(/** @type {Use} */ { actor, whom, changes, lines }) {
  const blow = blowAt(actor, whom);
  const c = combatantOf(actor);
  const me = { uuid: String(c?.token?.uuid ?? actor.token?.uuid ?? actor.uuid), name: String(c?.name ?? actor.name) };
  if (blow) changes.push(...(await standIn(blow.message, blow.at, me)));
  lines.push(t("Guards", { name: whom.name }));
}

/** Lends an ally Armor or Grit, or gives them points of a track or of their pool. */
async function give(/** @type {Use} */ { item, whom, times, changes, made, lines }, /** @type {Does} */ r) {
  const lent = lentOf(r.stat);
  if (lent) {
    if (!r.n) return;
    made.push(String((await putOn(whom, { id: `special-${keyOf(item.name)}-${lent}`, name: item.name, icon: "icons/svg/shield.svg", stat: lent, how: "least", n: r.n, lasts: r.lasts })).uuid));
    lines.push(t(lent === "armor" ? "LentArmor" : "LentGrit", { name: whom.name, n: r.n }));
    return;
  }
  const malus = r.stat === "giveMalus";
  const n = int(r.n) * times;
  const up = malus ? await refill(whom, n) : await raise(whom, TRACK[r.stat], n);
  changes.push(...up.changes);
  lines.push(t("Gave", { name: whom.name, n: up.n, what: malus ? (malusOf(whom)?.name ?? "") : t(`Track.${TRACK[r.stat]}`) }));
}

/** Gives the foe a second turn this round. */
async function takeTurn(/** @type {Use} */ { us, changes, lines }) {
  changes.push(...(await secondTurn(us)));
  lines.push(t("Again", { name: us.name }));
}

/** Rolls more dice onto a hit, for each it struck. */
async function moreDice(/** @type {Use} */ { item, times, hit, lines }, /** @type {Does} */ r) {
  const card = /** @type {import("../sheet/card-store.mjs").Card} */ (cardOf(hit));
  const dice = Math.max(1, int(r.n) * times);
  const n = await rollOf(`${dice}d6`);
  const names = new Set(hitTargets(hit, card).map((x) => x.uuid));
  const aid = Object.fromEntries(card.targets.flatMap((/** @type {Who} */ x, /** @type {number} */ at) => {
    const had = card.aid?.[at];
    return names.has(x.uuid) ? [[at, { n: int(had?.n) + n, dice: int(had?.dice) + dice, by: [had?.by, item.name].filter(Boolean).join(", ") }]] : [];
  }));
  await noteCard(hit, { aid });
  lines.push(t("MoreDamage", { dice, n }));
}

/** What one row does to the one the special is used on. */
async function doTo(/** @type {Use} */ use, /** @type {Does} */ r) {
  const { item, whom, made, lines } = use;
  if (r.stat === "openHealth" && r.n) {
    made.push(String((await putOn(whom, { id: `special-${keyOf(item.name)}`, name: item.name, icon: "icons/svg/downgrade.svg", stat: "hitThreshold", how: "add", n: -Math.abs(r.n), lasts: r.lasts })).uuid));
    lines.push(t("Opened", { name: whom.name, n: Math.abs(r.n) }));
  } else if (r.stat === "dazed") {
    // a table that left its number blank still sees who is dazed
    const daze = kindOf("dazed") ?? { .../** @type {import("./effects.mjs").Ready} */ (kindOf("dazed", 0)), n: null, changes: [] };
    made.push(String((await putOn(whom, { ...daze, lasts: r.lasts })).uuid));
    lines.push(t("Dazed", { name: whom.name }));
  } else if (r.stat === "guard") await guard(use);
  else if (whomOf(r.stat) === "ally" || lentOf(r.stat)) await give(use, r);
}

/** Turns a foe to its next form; its Undo turns it back, with what it has lost since. */
async function turnForm(/** @type {Use} */ use) {
  const { actor, lines } = use;
  const turned = await turnTo(actor);
  if (!turned) return;
  use.turned = { on: String(actor.uuid), form: turned.from };
  lines.push(t("Turned", { name: seenName(actor), form: turned.name }));
}

/** What the table says a special does, or the blank to say it in where the module does none of it. */
function labelOf(/** @type {string} */ told, /** @type {Does[]} */ rows) {
  if (told) return { text: told };
  return rows.length ? null : { blank: true };
}

/** Says in the chat that a special was used: to the players that it was, and to the GM what it cost and did. */
async function sayUse(/** @type {Use} */ { actor, item, rows, cost, pool, changes, made, turned, lines }, /** @type {string} */ told) {
  const { note, ref } = item.system;
  const free = foeSays(actor, item, "UsedFree");
  // a cost left open is said at 0 too: the table settled on it
  const says = cost || (item.system.asks && pool) ? foeSays(actor, item, "Used", { n: String(cost), pool: pool?.name ?? "" }) : free;
  const more = `${lines.map((x) => `<p>${esc(x)}</p>`).join("")}${note ? `<p class="sots-special-note">${esc(note)}</p>` : ""}${ref ? `<p>@UUID[${ref}]{${esc(item.name)}}</p>` : ""}`;
  const post = (/** @type {string} */ html, what = {}) => tell(actor, `<div class="sots-special-card">${html}</div>`, what);
  const label = labelOf(told, rows);
  if (playersSee("malus")) {
    await post(`<p>${esc(says)}</p>${more}`, { changes, made, turned, told: label });
    return;
  }
  // players hear that it is used; what it costs and does is the GM's, and its note may give the cost as well
  await post(`<p>${esc(free)}</p>`, { told: label });
  if (says !== free || more || changes.length || made.length) await post(`<p>${esc(says)}</p>${more}`, { changes, made, turned, gm: String(actor.name) });
}

/** Rolls the foe's best attack with one of some abilities, or says it has none. */
async function attackWith(/** @type {any} */ actor, /** @type {string[]} */ keys, /** @type {{board: boolean, possesses?: string}} */ how) {
  const by = bestWith(actor, keys);
  const attack = by && attackOf(by);
  if (attack) await rollFoeAttack({ actor, ...attack, ...how });
  else warn(t("NoAttack", { name: seenName(actor), ability: keys.map((k) => ability(k)?.name ?? k).join(", ") }));
}

/** The rolls a special calls for once it is used: what it takes, the tests it asks, and its attacks. */
async function rollsOf(/** @type {any} */ actor, /** @type {any} */ item, /** @type {Does[]} */ rows, /** @type {boolean} */ board) {
  for (const { n, tracks } of losses(rows)) await rollDamage({ actor, name: item.name, ability: "", fixed: n, tracks, targets: targetsNow().length ? undefined : struck(actor), board });
  for (const r of rows) if (r.stat === "testHealth" || r.stat === "testMorale") await callTest(actor, item, r, rows);
  const possess = rows.find((r) => r.stat === "possess");
  if (possess) await attackWith(actor, possess.of ? [possess.of] : ["sorcery", "sway"], { possesses: item.name, board: true });
  // two attacks in one action, each rolled and applied by itself
  if (rows.some((r) => r.stat === "both")) for (const key of ["warfare", "sway"]) await attackWith(actor, [key], { board });
}

/**
 * Uses a special, or ends it where it is on.
 * @param {any} actor the foe
 * @param {string} id the special item's id
 * @param {boolean} [board] whether its board was asked for
 * @returns {Promise<boolean>} whether it was used
 */
export async function useSpecial(actor, id, board = boardAsked()) {
  const item = actor?.items?.get(id);
  if (!isSpecial(item)) return false;
  if (isLit(actor, item)) {
    await end(actor, item);
    return false;
  }
  const all = doesOf(item);
  const has = (/** @type {string} */ stat) => all.some((r) => r.stat === stat);
  const there = { hit: has("dice") ? lastHit(actor) : null, us: has("turn") ? combatantOf(actor) : null };
  const no = barred(actor, item, all, there);
  if (no) return warn(no);
  const pool = read("pools", actor.getFlag(MODULE_ID, "foe")?.pools).find((p) => p.id === item.system.pool);
  const got = await settle(actor, item, all, pool, board);
  if (!got) return false;
  const { cost, times, rows } = got;
  const payers = payersOf(actor, item, cost);
  const unpaid = unpaidOf(actor, item, { cost, pool, payers });
  if (unpaid) return warn(unpaid);

  /** @type {Use} */
  const use = { actor, item, rows, times, cost, pool, whom: got.whom ? actorOf(got.whom) : null, ...there, payers, changes: [], made: [], lines: [] };
  await payUse(use);
  await hold(use);
  for (const r of rows) {
    if (r.stat === "turn") await takeTurn(use);
    else if (r.stat === "dice") await moreDice(use, r);
    else if (use.whom) await doTo(use, r);
  }
  // last of what it does: the form it leaves takes the special with it
  if (has("form")) await turnForm(use);
  await sayUse(use, got.told);
  await rollsOf(actor, item, rows, board);
  return true;
}

/** Every foe there is, on its own or on a scene's token. */
const everyFoe = () => new Set([...(game.actors ?? []), ...[...(game.scenes ?? [])].flatMap((/** @type {any} */ s) => [...s.tokens].filter((x) => !x.actorLink).map((x) => x.actor))].filter((a) => a?.type === "npc"));

/**
 * Some lengths are over: uses come back, and what heals by itself heals. On the GM's client.
 * @param {string[]} lasts
 * @param {any} [combat] the fight, where it is only that fight's
 */
async function moved(lasts, combat) {
  const foes = combat ? new Set(combat.combatants.map((/** @type {any} */ c) => c.actor).filter((/** @type {any} */ a) => a?.type === "npc")) : everyFoe();
  const stood = (/** @type {any} */ actor) => ({ health: trackOf(actor, "health").value, morale: trackOf(actor, "morale").value });
  // a token with no number of its own shows its sidebar entry's, and has healed once that has
  const was = new Map([...foes].map((actor) => [actor, stood(actor)]));
  for (const actor of foes) {
    const back = [...actor.items].filter((i) => isSpecial(i) && int(i.getFlag(MODULE_ID, "used")) && lasts.includes(allowedOf(i).back)).map((i) => ({ _id: i.id, [`flags.${MODULE_ID}.used`]: 0 }));
    if (back.length) await actor.updateEmbeddedDocuments("Item", back);
    const lastsUntil = () => {
      if (combat) return lasts.includes("round") && combat.started && game.combats?.has(combat.id) && !combatantOf(actor)?.isDefeated ? "each" : "";
      return lasts.includes("scene") ? "eachScene" : "";
    };
    // a round goes by in a fight that is still on
    const when = lastsUntil();
    if (!when) continue;
    const now = stood(actor);
    for (const { item, rows } of standingOn(actor)) {
      for (const r of rows) {
        if (r.lasts !== when || !r.n || lacksTrack(actor, TRACK[r.stat]) || now[TRACK[r.stat]] !== was.get(actor)?.[TRACK[r.stat]]) continue;
        const up = await raise(actor, TRACK[r.stat], r.n);
        if (up.n) await tell(actor, `<p>${esc(t("Regained", { name: seenName(actor), special: item.name, n: up.n, track: t(`Track.${TRACK[r.stat]}`) }))}</p>`, { changes: up.changes, gm: String(actor.name) });
      }
    }
  }
}

/** A test a special called for is answered: the card says so, and what a failure leaves is put on. On the GM's client. */
async function answered(/** @type {any} */ message, /** @type {number} */ at, /** @type {boolean} */ passed) {
  const asks = message?.getFlag(MODULE_ID, FLAG);
  const target = asks && asks.done?.[at] === undefined ? actorOf(String(asks.targets[at]?.uuid)) : null;
  if (!target) return;
  await message.setFlag(MODULE_ID, FLAG, { done: { [at]: passed } });
  if (passed) return;
  if (asks.out) await relay("out", { actor: target.uuid, track: "health", bleeds: false });
  // out of it, there is nothing left to test
  if (asks.out && asks.goes) await effectsOn(target).find((e) => e.getFlag(MODULE_ID, "effect") === asks.goes)?.delete();
  if (asks.lasts !== "once") await putOn(target, { id: asks.id, name: asks.item, icon: "icons/svg/daze.svg", stat: "note", how: "least", n: null, lasts: asks.lasts });
}

export function registerSpecials() {
  onTurnBack(({ on, form }) => turnTo(actorOf(on), form));
  Hooks.on(/** @type {any} */ (OVER), (/** @type {string[]} */ lasts, /** @type {any} */ combat) => {
    void moved(lasts, combat);
  });
  onPress("[data-sots-special]", (pressed) => {
    const button = pressed.closest("[data-sots-special]");
    if (!(button instanceof HTMLButtonElement) || button.disabled) return;
    const message = messageOf(button);
    const [asks, at] = [message?.getFlag(MODULE_ID, FLAG), int(button.dataset.sotsSpecial)];
    const target = asks ? actorOf(String(asks.targets[at]?.uuid)) : null;
    if (target?.isOwner) void trackTest(target, asks.track, asks.n, { kind: "special", card: message.id, at });
  });
  onCard((message, html) => {
    const asks = message.getFlag(MODULE_ID, FLAG);
    if (!asks) return;
    for (const b of /** @type {NodeListOf<HTMLButtonElement>} */ (html.querySelectorAll("[data-sots-special]"))) {
      const at = int(b.dataset.sotsSpecial);
      const done = asks.done?.[at];
      const endWord = () => {
        if (done) return "Held";
        return asks.out ? "KnockedOut" : "Failed";
      };
      if (done !== undefined) b.replaceWith(Object.assign(document.createElement("em"), { textContent: t(endWord(), { special: asks.item }) }));
      else b.disabled = !actorOf(String(asks.targets[at]?.uuid))?.isOwner;
    }
  });
  onFollowed("special", ({ card, at }, { passed, message }) => relay(FLAG, { card, at, passed, test: message?.id ?? "" }));
  onRelay(FLAG, (/** @type {any} */ data, /** @type {string} */ userId) => {
    const card = /** @type {any} */ (game.messages?.get(String(data?.card)));
    const test = /** @type {any} */ (game.messages?.get(String(data?.test)));
    // a player's word is checked against the test they rolled, and that it is their own hero's
    const user = /** @type {any} */ (game.users?.get(userId));
    const target = actorOf(String(card?.getFlag(MODULE_ID, FLAG)?.targets?.[int(data?.at)]?.uuid));
    if (!user?.isGM && (!answersFor(user, test) || !target?.testUserPermission(user, "OWNER"))) return undefined;
    return answered(card, int(data.at), test ? attackTotal(test, /** @type {any} */ ({})) >= int(test.system?.difficulty?.base) : data.passed === true);
  });
}
