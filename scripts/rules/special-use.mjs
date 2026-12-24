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
import { actorOf, attackTotal, current, hitTargets, mayStandIn, standIn, targetsNow, trackTest } from "../sheet/cards.mjs";
import { keyOf, lacksTrack } from "../sheet/layout.mjs";
import { read, update } from "../sheet/lists.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { ask, rollDamage, rollFoeAttack, rollOf } from "../sheet/rolls.mjs";
import { toldField, toldOf } from "../sheet/told.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { allowedOf, doesOf, isOff, standingOn } from "./does.mjs";
import { CALLED as FLAG, postCalled } from "./called-test.mjs";
import { byTheOne, held, howOf, lentOf, losses, numbered, rowChanges, standing, whomOf } from "./does-math.mjs";
import { effectsOn, kindOf, OVER, putOn } from "./effects.mjs";
import { combatantOf, fight } from "./field.mjs";
import { answersFor, onFollowed } from "./follow.mjs";
import { formsOf, turnTo } from "./foe-forms.mjs";
import { harmId, putHarm } from "./harm.mjs";
import { secondTurn } from "./initiative.mjs";
import { malusOf } from "./malus.mjs";
import { playersSee } from "./sees.mjs";
import { isFoe } from "./sides.mjs";
import { paletteColor, paletteIcon } from "./table-store.mjs";
import { change, tell } from "./undo.mjs";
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
    const card = m.getFlag(MODULE_ID, "card");
    return card?.kind === "attack" && card.damage && !Object.keys(card.applied ?? {}).length && foundry.documents.ChatMessage.getSpeakerActor(m.speaker)?.uuid === actor.uuid && hitTargets(m, card).length;
  });

/** The last hit an ally has yet to take, for a bodyguard to take for them; not one that struck the bodyguard as well. */
function blowAt(/** @type {any} */ actor, /** @type {any} */ who) {
  for (const m of /** @type {any[]} */ ([...(game.messages?.contents ?? [])]).reverse()) {
    const targets = /** @type {Who[]} */ (m.getFlag(MODULE_ID, "card")?.targets ?? []);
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

/** Gives an ally points of its own pool back, no more than its most. */
export async function refill(/** @type {any} */ ally, /** @type {number} */ n) {
  const pool = malusOf(ally);
  const up = Math.min(n, Math.max(0, int(pool?.max) - int(pool?.value)));
  return !pool || !up ? { n: 0, changes: [] } : { n: up, changes: await inTurn(ally, () => change(ally, { [POOLS]: update("pools", ally.getFlag(MODULE_ID, "foe")?.pools, pool.id, { value: pool.value + up }) })) };
}

/** Takes points out of one of a foe's pools. */
const pay = (/** @type {any} */ actor, /** @type {string} */ id, /** @type {number} */ n) => inTurn(actor, () => {
  const pools = actor.getFlag(MODULE_ID, "foe")?.pools;
  return change(actor, { [POOLS]: update("pools", pools, id, { value: (read("pools", pools).find((p) => p.id === id)?.value ?? 0) - n }) });
});

/** The foe's best attack with one of some abilities. */
const bestWith = (/** @type {any} */ actor, /** @type {string[]} */ keys) => /** @type {any[]} */ (actor.items.contents).filter((i) => isAbilityItem(i, "attack") && keys.includes(i.system.ability)).sort((a, b) => b.system.bonus - a.system.bonus)[0];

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
  const { cost, orCost, asks } = item.system;
  const each = byTheOne(rows);
  const open = rows.filter((r) => r.n === null && numbered(r.stat) && !["chase", "testRounds"].includes(r.stat));
  const color = paletteColor("foe");
  const number = (/** @type {string} */ name, /** @type {string} */ label, /** @type {number|string} */ value) => `<div class="form-group"><label>${esc(label)}</label><input type="number" name="${name}" step="1" value="${value}"></div>`;
  const select = (/** @type {string} */ name, /** @type {string} */ label, /** @type {{value: string|number, label: string}[]} */ list) => `<div class="form-group"><label>${esc(label)}</label><select name="${name}">${list.map((x) => `<option value="${esc(x.value)}">${esc(x.label)}</option>`).join("")}</select></div>`;
  const parts = [];
  const onAlly = () => {
    if (rows.find((r) => whomOf(r.stat) === "ally")) return "ally";
    return rows.some((r) => aims(r.stat)) ? "hero" : "";
  };
  const whom = onAlly();
  if (whom) {
    const row = /** @type {Does} */ (rows.find((r) => (whom === "ally" ? whomOf(r.stat) === whom : aims(r.stat))));
    const people = around(actor, whom === "ally").filter((p) => row.stat !== "guard" || blowAt(actor, p.who));
    if (!people.length) {
      warn(t(row.stat === "guard" ? "NoBlow" : "Nobody", { special: item.name }));
      return null;
    }
    const stands = (/** @type {any} */ who) => {
      if (aims(row.stat) || row.stat === "guard" || lentOf(row.stat)) return "";
      const now = row.stat === "giveMalus" ? malusOf(who) : trackOf(who, TRACK[row.stat]);
      return now ? ` (${t("Stands", { what: row.stat === "giveMalus" ? (malusOf(who)?.name ?? "") : t(`Track.${TRACK[row.stat]}`), n: now.value, max: now.max })})` : "";
    };
    parts.push(select("whom", t("Who"), people.map((p) => ({ value: p.uuid, label: `${p.name}${stands(p.who)}` }))));
  }
  if (each) parts.push(`${pointsRow({ name: "times", value: 1, min: 1, max: Math.max(1, cost ? Math.floor(int(pool?.value) / cost) : MOST), color, label: does(rows.find((r) => byTheOne([r]))?.stat ?? ""), each: 1 })}<p class="hint sots-special-works"></p>`);
  else if (orCost !== null) parts.push(select("cost", t("CostNow"), [cost, orCost].map((n) => ({ value: n, label: String(n) }))));
  else if (asks || board) parts.push(stackField({ name: "cost", label: t("CostNow"), value: cost, color }));
  if (open.length) parts.push(number("n", open.map((r) => does(r.stat)).join(", "), open.some((r) => r.stat === "openHealth") ? membersBesides(actor, item) : 1));
  if (board) {
    rows.forEach((r, i) => {
      if (r.n !== null && r.stat !== "chase") parts.push(number(`n${i}`, does(r.stat), r.n));
    });
  }
  const say = (/** @type {number} */ times) => (cost ? t("Works", { each: cost, pool: pool?.name ?? "", all: cost * times, left: int(pool?.value) - cost * times }) : "");
  // the book's own words on a cost that depends on how it is used
  const note = asks && item.system.note ? `<p class="hint">${esc(item.system.note)}</p>` : "";
  // one the module only shows is told by the GM: here, or on its card
  if (parts.length && (board || !rows.length)) parts.push(toldField());
  const got = parts.length
    ? await ask(item.name, boardHead({ name: item.name, who: actor.name, color, icon: paletteIcon("foe") || "icons/svg/skull.svg" }) + parts.join("") + note, t("UseOk"), {}, {
        follow: (form) => {
          const [times, line] = [/** @type {HTMLInputElement|null} */ (form.elements.namedItem("times")), form.querySelector(".sots-special-works")];
          const show = () => {
            if (times && line) line.textContent = say(int(times.value));
          };
          times?.addEventListener("input", show);
          show();
        },
      })
    : {};
  if (!got) return null;
  const answers = /** @type {Partial<Record<string, string>>} */ (got);
  const times = each ? Math.max(1, int(answers.times ?? 1)) : 1;
  return {
    cost: each ? cost * times : Math.max(0, answers.cost === undefined ? cost : int(answers.cost)),
    times,
    whom: (answers.whom ?? ""),
    told: toldOf(answers),
    rows: rows.map((r, i) => {
      const typedNumber = () => {
        if (r.n === null) return open.includes(r) ? int(answers.n) : null;
        return answers[`n${i}`] === undefined ? r.n : int(answers[`n${i}`]);
      };
      return ({ ...r, n: typedNumber() });
    }),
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
  const say = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Foe.${key}`, { name: actor.name, special: item.name, ...data }) ?? item.name;
  if (usesOf(item)?.ready === false) return warn(t("NoUses", { special: item.name }));
  const all = doesOf(item);
  const turns = all.some((r) => r.stat === "form");
  if (turns && formsOf(actor).length < 2) return warn(t("OneForm", { name: actor.name, special: item.name }));
  const hit = all.some((r) => r.stat === "dice") ? lastHit(actor) : null;
  if (hit === undefined) return warn(t("NoHit", { special: item.name }));
  const pool = read("pools", actor.getFlag(MODULE_ID, "foe")?.pools).find((p) => p.id === item.system.pool);
  const us = all.some((r) => r.stat === "turn") ? combatantOf(actor) : null;
  if (!us && all.some((r) => r.stat === "turn")) return warn(t("NoFight", { special: item.name }));
  // those who pay it with this one: each has the special, stands in the fight and has the points
  const others = Math.max(1, int(item.system.together)) - 1;
  const payersOf = (/** @type {number} */ n) => (others ? around(actor, true).filter((x) => sharing(x.who, item).length && (!n || int(malusOf(x.who)?.value) >= n)).slice(0, others) : []);
  const few = (/** @type {number} */ have) => warn(t("TooFew", { special: item.name, n: others + 1, have: have + 1 }));
  const leastCost = () => {
    if (item.system.asks) return 0;
    return item.system.orCost ? Math.min(item.system.cost, item.system.orCost) : item.system.cost;
  };
  // nothing is asked where even the lower price finds too few
  const least = payersOf(leastCost()).length;
  if (least < others) return few(least);
  const got = await settle(actor, item, all, pool, board);
  if (!got) return false;
  const { cost, times, rows } = got;
  if (cost && !pool) return warn(say("PickPool"));
  if (cost > (pool?.value ?? 0)) return warn(say("CannotPay", { n: String(cost), pool: pool?.name ?? "" }));
  const whom = got.whom ? actorOf(got.whom) : null;
  const payers = payersOf(cost);
  if (payers.length < others) return few(payers.length);

  /** @type {import("./undo.mjs").Change[]} */
  const changes = [];
  const [made, lines] = [/** @type {string[]} */ ([]), /** @type {string[]} */ ([])];
  if (cost && pool) changes.push(...(await pay(actor, pool.id, cost)));
  if (cost) for (const x of payers) changes.push(...(await pay(x.who, String(malusOf(x.who)?.id), cost)));
  if (payers.length) lines.push(t("PaidWith", { names: payers.map((x) => x.name).join(", "), n: cost }));
  if (usesOf(item)) changes.push(...(await change(item, { [`flags.${MODULE_ID}.used`]: int(usesOf(item)?.used) + 1 })));
  if (isOff(item)) await item.setFlag(MODULE_ID, "off", false);

  for (const [lasts, on] of held(rows)) {
    const now = on.map((r) => (r.stat === "stealthPaid" ? { ...r, n: cost } : r));
    const n = now.find((r) => r.n !== null)?.n ?? null;
    const effect = await putOn(actor, { id: `special-${item.id}-${lasts}`, name: item.name, icon: "", stat: now[0].stat, how: howOf(now[0].stat), n, lasts, changes: now.flatMap(rowChanges), special: item.id });
    made.push(String(effect.uuid));
  }
  for (const r of rows) {
    if (r.stat === "openHealth" && whom && r.n) {
      made.push(String((await putOn(whom, { id: `special-${keyOf(item.name)}`, name: item.name, icon: "icons/svg/downgrade.svg", stat: "hitThreshold", how: "add", n: -Math.abs(r.n), lasts: r.lasts })).uuid));
      lines.push(t("Opened", { name: whom.name, n: Math.abs(r.n) }));
    }
    if (r.stat === "dazed" && whom) {
      // a table that left its number blank still sees who is dazed
      const daze = kindOf("dazed") ?? { .../** @type {import("./effects.mjs").Ready} */ (kindOf("dazed", 0)), n: null, changes: [] };
      made.push(String((await putOn(whom, { ...daze, lasts: r.lasts })).uuid));
      lines.push(t("Dazed", { name: whom.name }));
    }
    if (r.stat === "turn" && us) {
      changes.push(...(await secondTurn(us)));
      lines.push(t("Again", { name: us.name }));
    }
    if (r.stat === "guard" && whom) {
      const blow = blowAt(actor, whom);
      const me = { uuid: String(combatantOf(actor)?.token?.uuid ?? actor.token?.uuid ?? actor.uuid), name: String(combatantOf(actor)?.name ?? actor.name) };
      if (blow) changes.push(...(await standIn(blow.message, blow.at, me)));
      lines.push(t("Guards", { name: whom.name }));
    }
    const lent = lentOf(r.stat);
    if (lent && whom && r.n) {
      made.push(String((await putOn(whom, { id: `special-${keyOf(item.name)}-${lent}`, name: item.name, icon: "icons/svg/shield.svg", stat: lent, how: "least", n: r.n, lasts: r.lasts })).uuid));
      lines.push(t(lent === "armor" ? "LentArmor" : "LentGrit", { name: whom.name, n: r.n }));
    }
    if (whomOf(r.stat) === "ally" && r.stat !== "guard" && !lent && whom) {
      const up = r.stat === "giveMalus" ? await refill(whom, int(r.n) * times) : await raise(whom, TRACK[r.stat], int(r.n) * times);
      changes.push(...up.changes);
      lines.push(t("Gave", { name: whom.name, n: up.n, what: r.stat === "giveMalus" ? (malusOf(whom)?.name ?? "") : t(`Track.${TRACK[r.stat]}`) }));
    }
    if (r.stat === "dice" && hit) {
      const card = hit.getFlag(MODULE_ID, "card");
      const dice = Math.max(1, int(r.n) * times);
      const n = await rollOf(`${dice}d6`);
      const names = new Set(hitTargets(hit, card).map((x) => x.uuid));
      const aid = Object.fromEntries(card.targets.flatMap((/** @type {Who} */ x, /** @type {number} */ at) => (names.has(x.uuid) ? [[at, { n: int(card.aid?.[at]?.n) + n, dice: int(card.aid?.[at]?.dice) + dice, by: [card.aid?.[at]?.by, item.name].filter(Boolean).join(", ") }]] : [])));
      await hit.setFlag(MODULE_ID, "card", { aid });
      lines.push(t("MoreDamage", { dice, n }));
    }
  }

  // last of what it does: the form it leaves takes the special with it
  const turned = turns ? await turnTo(actor) : null;
  // the use it cost comes back with the special
  const ended = (turned?.ended ?? []).map((e) => (e.data._id === item.id && usesOf(item) ? { ...e, data: foundry.utils.mergeObject(e.data, { flags: { [MODULE_ID]: { used: Math.max(0, int(usesOf(item)?.used) - 1) } } }, { inplace: false }) } : e));
  if (turned) {
    // Undo turns it back first, then gives back what the special cost
    changes.unshift(...turned.changes);
    made.push(...turned.made);
    lines.push(t("Turned", { name: actor.name, form: turned.name }));
  }

  const told = cost ? say("Used", { n: String(cost), pool: pool?.name ?? "" }) : say("UsedFree");
  const more = `${lines.map((x) => `<p>${esc(x)}</p>`).join("")}${item.system.note ? `<p class="sots-special-note">${esc(item.system.note)}</p>` : ""}${item.system.ref ? `<p>@UUID[${item.system.ref}]{${esc(item.name)}}</p>` : ""}`;
  const post = (/** @type {string} */ html, what = {}) => tell(actor, `<div class="sots-special-card">${html}</div>`, what);
  const labelOf = () => {
    if (got.told) return { text: got.told };
    return rows.length ? null : { blank: true };
  };
  const label = labelOf();
  if (playersSee("malus")) await post(`<p>${esc(told)}</p>${more}`, { changes, made, ended, told: label });
  else {
    // players hear that it is used; what it costs and does is the GM's, and its note may give the cost as well
    await post(`<p>${esc(say("UsedFree"))}</p>`, { told: label });
    if (cost || more || changes.length || made.length) await post(`<p>${esc(told)}</p>${more}`, { changes, made, ended, gm: String(actor.name) });
  }

  for (const { n, tracks } of losses(rows)) await rollDamage({ actor, name: item.name, ability: "", fixed: n, tracks, targets: targetsNow().length ? undefined : struck(actor), board });
  for (const r of rows) if (r.stat === "testHealth" || r.stat === "testMorale") await callTest(actor, item, r, rows);
  if (rows.some((r) => r.stat === "possess")) {
    const of = rows.find((r) => r.stat === "possess")?.of;
    const by = bestWith(actor, of ? [of] : ["sorcery", "sway"]);
    const attack = by && attackOf(by);
    if (attack) await rollFoeAttack({ actor, ...attack, possesses: item.name, board: true });
    else warn(t("NoAttack", { name: actor.name, ability: of ? (ability(of)?.name ?? of) : `${ability("sorcery")?.name}, ${ability("sway")?.name}` }));
  }
  // two attacks in one action, each rolled and applied by itself
  if (rows.some((r) => r.stat === "both")) {
    for (const key of ["warfare", "sway"]) {
      const by = bestWith(actor, [key]);
      const attack = by && attackOf(by);
      if (attack) await rollFoeAttack({ actor, ...attack, board });
      else warn(t("NoAttack", { name: actor.name, ability: ability(key)?.name ?? key }));
    }
  }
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
        if (up.n) await tell(actor, `<p>${esc(t("Regained", { name: actor.name, special: item.name, n: up.n, track: t(`Track.${TRACK[r.stat]}`) }))}</p>`, { changes: up.changes, gm: String(actor.name) });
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
