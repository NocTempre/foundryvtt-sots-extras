/**
 * The card of what a beat asks of the heroes (beat-asks.mjs): a line for each
 * of them, with a button while there is something for them to do. A test from
 * each says what it came to and what a failure costs; tests that add up and
 * points paid in fill a row of pips until there are enough. The GM's client
 * keeps the count.
 */
import { onCard, onPress, postCard } from "../chat.mjs";
import { int, whole } from "../numbers.mjs";
import { heroesHere, partyHeroes } from "../party.mjs";
import { gmHere, onRelay, relay } from "../relay.mjs";
import { ability } from "../sheet/abilities.mjs";
import { groupColor } from "../sheet/ability-groups.mjs";
import { trackName } from "../sheet/cards.mjs";
import { bindsOn, breakFree } from "../sheet/maneuver-effects.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { pipsHtml } from "../sheet/pips.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { esc, listOf, words } from "../text.mjs";
import { able, idOf, rolledBy, testsOf } from "./ask-test.mjs";
import { kindOf, putOn } from "./effects.mjs";
import { followTest, onFollowed } from "./follow.mjs";
import { harmFormula } from "./harm-math.mjs";
import { postHarm } from "./harm.mjs";
import { countOf, isMet, leftIn, mayTry, paidOf, pricesOf, triesOf } from "./group-ask-math.mjs";
import { payerOf } from "./ranks.mjs";
import { paletteColor } from "./table-store.mjs";
import { change, sync, tell } from "./undo.mjs";

/** @typedef {import("./group-ask-math.mjs").Ask} Ask */
/** @typedef {import("./group-ask-math.mjs").Call} Call */

const FLAG = "groupAsk";
const t = words("GroupAsk");
/** The effect each thing a failure leaves is, by the effects table's key; both last until something ends them. */
const LEAVES = { stunned: "stunned", hurt: "poisonHurt" };

const callOf = (/** @type {any} */ message) => /** @type {Call|undefined} */ (message?.getFlag(MODULE_ID, FLAG));

/** What an ability is called at this table: as a hero has it, else as the sheet prints it. */
const nameOf = (/** @type {string} */ key) => String(partyHeroes().flatMap((h) => [...h.items]).find((i) => String(i.type).endsWith("Ability") && idOf(i) === key)?.name ?? ability(key)?.name ?? key);

/** The abilities an ask names, "A, B or C". */
export const askNames = (/** @type {Ask} */ ask) => listOf((ask.kind === "points" ? ask.keys.slice(0, 1) : ask.keys).map(nameOf), "disjunction");

/** The round it is: the fight's, or the one the GM has got to on the card. */
const roundOf = (/** @type {Call} */ call) => (game.combat?.started ? { id: `${game.combat.id}.${game.combat.round}`, n: int(game.combat.round) } : { id: String(call.round ?? 1), n: call.round ?? 1 });

/**
 * Posts what a beat asks.
 * @param {Ask} ask
 * @param {string} title the beat's, where the ask has no name
 */
export async function postGroupAsk(ask, title) {
  const heroes = heroesHere();
  const wants = !ask.keys.length || (ask.kind !== "points" && !ask.difficulty);
  if (wants || !heroes.length) {
    ui.notifications?.info(t(wants ? "Unsaid" : "NoHeroes"));
    return;
  }
  await postCard(null, "<p></p>", { kind: "ask", flags: { [FLAG]: { ask, title: ask.name || title, heroes: heroes.map((h) => ({ uuid: String(h.uuid), name: String(h.name) })) } } });
}

/** What a hero may roll it with, the most points first. */
const rollsOf = (/** @type {any} */ hero, /** @type {Ask} */ ask) => testsOf(hero).filter((i) => ask.keys.includes(idOf(i)) && able(i)).sort((a, b) => int(b.system.pool) - int(a.system.pool));

/** What a hero has the points to pay a part of it with. */
const paysOf = (/** @type {any} */ hero, /** @type {Ask} */ ask) => pricesOf(ask).flatMap(({ key, n }) => {
  const item = payerOf(hero, key, n) ?? testsOf(hero).find((i) => idOf(i) === key && int(i.system.pool) >= n);
  return item ? [{ item, n }] : [];
});

/** A pick where there is a choice, then the button. */
const act = (/** @type {number} */ at, /** @type {{item: any, label: string}[]} */ list, /** @type {string} */ one) => {
  if (!list.length) return `<em>${esc(t("NothingFor"))}</em>`;
  const pick = list.length > 1 ? `<select aria-label="${esc(t("With"))}">${list.map((x) => `<option value="${esc(x.item.uuid)}">${esc(x.label)}</option>`).join("")}</select>` : "";
  return `${pick}<button type="button" data-sots-group-ask="${at}" data-item="${esc(list[0].item.uuid)}" data-board>${esc(pick ? one : list[0].label)}</button>`;
};

/** What a hero's roll came to, with the test that ends what it left. */
function tryLine(/** @type {Call} */ call, /** @type {import("./group-ask-math.mjs").Try} */ x) {
  const { ask } = call;
  const left = x.effect ? sync(x.effect) : null;
  const bind = left && bindsOn(left.parent).find((b) => b.id === left.id);
  const parts = [
    ...(x.hurts === undefined ? [] : [t("Lost", { n: x.hurts, track: trackName(ask.track) })]),
    ...(x.effect ? [t(left ? `Now.${ask.leaves}` : "Over")] : []),
  ];
  const said = ask.kind === "sum" ? t(x.passed ? "SumPassed" : "SumFailed", { ability: x.name, n: x.total }) : t(x.passed ? "Safe" : "Rolled", { n: x.total, what: parts.join(", ") || t("Failed") });
  return `<span>${esc(said)}</span>${bind && left.parent.isOwner ? `<button type="button" data-sots-group-free="${esc(x.effect)}" data-board>${esc(`${bind.ability} ${bind.difficulty}`)}</button>` : ""}`;
}

/** A hero's line: what they did, then what they may do. */
function heroLine(/** @type {Call} */ call, /** @type {number} */ at) {
  const { ask, heroes } = call;
  const hero = sync(heroes[at].uuid);
  const round = roundOf(call);
  const mine = Boolean(hero?.isOwner);
  const did = ask.kind === "points"
    ? paidOf(call).filter((x) => x.at === at).map((x) => `<span>${esc(t("PaidLine", { n: x.n, ability: x.name, round: x.round.split(".").at(-1) }))}</span>`)
    : triesOf(call).filter((x) => x.at === at).map((x) => tryLine(call, x));
  if (mine && ask.kind === "points" && leftIn(call, round.id)) did.push(act(at, paysOf(hero, ask).map(({ item, n }) => ({ item, label: t("PayWith", { n, ability: item.name }) })), t("Pay")));
  if (mine && mayTry(call, at)) did.push(act(at, rollsOf(hero, ask).map((item) => ({ item, label: String(item.name) })), t("Roll")));
  return (did.length ? did : [""]).map((html, i) => `<li><b>${i ? "" : esc(heroes[at].name)}</b>${html}</li>`).join("");
}

/** What is asked for, under the card's title. */
function asks({ ask }) {
  if (ask.kind !== "points") return t("Needed", { abilities: askNames(ask), n: ask.difficulty });
  return [t(ask.most ? "PointsMost" : "Points", { n: ask.need, ability: askNames(ask), most: ask.most }), ...pricesOf(ask).slice(ask.keys.length).map((other) => t("OrPoints", { n: other.n, ability: nameOf(other.key) }))].join(" ");
}

/** The pips of what adds up, and how much of it may still go in this round. */
function progress(/** @type {Call} */ call) {
  const { ask } = call;
  if (ask.kind === "each") return "";
  const n = countOf(call);
  const paid = ask.kind === "points";
  const label = t(paid ? "OfPaid" : "OfPassed", { n, need: ask.need });
  const round = roundOf(call);
  const isGm = Boolean(game.user?.isGM);
  const next = paid && !isMet(call) && ask.most ? `<p class="sots-ask-round"><span>${esc(t("Round", { round: round.n, n: leftIn(call, round.id) }))}</span>${isGm && !game.combat?.started ? `<button type="button" data-sots-group-round>${esc(t("NextRound"))}</button>` : ""}</p>` : "";
  return `<p class="sots-ask-count">${pipsHtml({ rating: ask.need, pool: n, color: paid ? groupColor(ability(ask.keys[0])?.group ?? "") : paletteColor("good"), label })}<span>${esc(isMet(call) ? t("Met") : label)}</span></p>${next}`;
}

function draw(/** @type {any} */ message, /** @type {HTMLElement} */ html) {
  const call = callOf(message);
  const card = call && html.querySelector(".sots-ask-card");
  if (!call || !card) return;
  card.innerHTML = `<header class="sots-banner sots-ask-head">${esc(call.title)}</header><p class="sots-ask-says">${esc(asks(call))}</p>${progress(call)}<ul>${call.heroes.map((_, at) => heroLine(call, at)).join("")}</ul>`;
}

/** What a failed test leaves a hero with, once it is on them. */
async function leave(/** @type {any} */ hero, /** @type {Ask} */ ask) {
  const ready = ask.leaves ? kindOf(LEAVES[ask.leaves]) : null;
  if (!ready) return {};
  const on = await putOn(hero, { ...ready, lasts: "removed" }, ask.endsKey ? { ends: ask.endsKey, difficulty: ask.endsAt } : {});
  return { effect: String(on.uuid) };
}

/** Counts a roll on the card, with what a failure costs; on the GM's client. */
async function count(/** @type {any} */ card, /** @type {number} */ at, /** @type {{item: any, total: number, passed: boolean}} */ { item, total, passed }) {
  const call = callOf(card);
  if (!call || !mayTry(call, at)) return;
  const { ask, title } = call;
  const formula = harmFormula(ask.damage);
  const fails = ask.kind === "each" && !passed;
  const hurts = fails && formula ? { hurts: await postHarm({ name: title, formula, on: item.parent, track: ask.track }) } : {};
  const left = fails ? await leave(item.parent, ask) : {};
  await card.setFlag(MODULE_ID, FLAG, { tries: { [foundry.utils.randomID()]: { at, order: triesOf(call).length, name: String(item.name), total, passed, ...hurts, ...left } } });
}

/** Takes one part of the price from a hero; on the GM's client. */
async function pay(/** @type {any} */ card, /** @type {number} */ at, /** @type {any} */ item) {
  const call = callOf(card);
  if (!call) return;
  const round = roundOf(call).id;
  const part = paysOf(item.parent, call.ask).find((x) => x.item === item);
  if (!part || !leftIn(call, round)) return;
  const changes = [
    ...(await change(item, { "system.pool": int(item.system.pool) - part.n })),
    ...(await change(card, { [`flags.${MODULE_ID}.${FLAG}.paid.${foundry.utils.randomID()}`]: { at, order: paidOf(call).length, name: String(item.name), n: part.n, round } })),
  ];
  await tell(item.parent, `<p>${esc(t("Pays", { name: item.parent.name, n: part.n, ability: item.name, what: call.title }))}</p>`, { changes, needs: String(card.uuid) });
}

/** The hero's ability a press is about: the one picked, else the button's own. */
function pressed(/** @type {HTMLButtonElement} */ button, /** @type {any} */ message) {
  const call = callOf(message);
  const pick = button.parentElement?.querySelector("select")?.value ?? button.dataset.item;
  const item = sync(String(pick));
  const at = whole(button.dataset.sotsGroupAsk);
  if (!call || !item?.parent?.isOwner) return;
  if (call.ask.kind !== "points") {
    if (mayTry(call, at)) void followTest(item, call.ask.difficulty, { kind: FLAG, card: message.id, at });
    return;
  }
  if (gmHere()) void relay(FLAG, { card: message.id, at, item: item.uuid });
  else ui.notifications?.warn(game.i18n?.localize("SOTS-EXTRAS.Relay.NoGM") ?? "");
}

/** An ability on a hero of this player's. */
function owned(/** @type {string} */ userId, /** @type {string} */ uuid) {
  const [item, user] = [sync(uuid), game.users?.get(userId)];
  return user && item?.parent?.testUserPermission(user, "OWNER") ? item : null;
}

/** The card and its buttons, on every seat. */
export function registerGroupAsk() {
  onCard(draw);
  onPress("[data-sots-group-ask]", pressed);
  onPress("[data-sots-group-free]", (button) => {
    const effect = sync(String(button.dataset.sotsGroupFree));
    if (effect) void breakFree(effect.parent, effect.id);
  });
  onPress("[data-sots-group-round]", (_button, message) => {
    const call = callOf(message);
    if (call && game.user?.isGM) void message.setFlag(MODULE_ID, FLAG, { round: roundOf(call).n + 1 });
  });
  onFollowed(FLAG, ({ card, at }, { message }) => relay(FLAG, { card, at, test: message?.id ?? "" }));
  onRelay(FLAG, (/** @type {any} */ data, /** @type {string} */ userId) => {
    const card = /** @type {any} */ (game.messages?.get(String(data?.card)));
    const at = int(data?.at);
    const call = callOf(card);
    const uuid = call?.heroes[at]?.uuid;
    if (!call || !uuid) return undefined;
    if (call.ask.kind === "points") {
      const item = owned(userId, String(data.item));
      return item?.parent.uuid === uuid ? inTurn(card, () => pay(card, at, item)) : undefined;
    }
    const rolled = rolledBy(userId, String(data.test));
    return rolled?.item.parent.uuid === uuid && call.ask.keys.includes(idOf(rolled.item)) ? inTurn(card, () => count(card, at, rolled)) : undefined;
  });
  // what a failure left is over: the cards that say so say it no more
  for (const hook of /** @type {const} */ (["deleteActiveEffect", "createActiveEffect"])) {
    Hooks.on(hook, (/** @type {any} */ effect) => {
      redrawFor(String(effect.uuid));
    });
  }
  Hooks.on("updateCombat", (/** @type {any} */ _combat, /** @type {any} */ changed) => {
    if ("round" in changed) redrawFor("");
  });
}

/** Draws the last cards again that name an effect, or that count by the round. */
function redrawFor(/** @type {string} */ effect) {
  const CARDS = 20;
  for (const message of /** @type {any[]} */ (game.messages?.contents ?? []).slice(-CARDS)) {
    const call = callOf(message);
    if (call && (effect ? triesOf(call).some((x) => x.effect === effect) : call.ask.kind === "points")) void /** @type {any} */ (ui).chat?.updateMessage(message);
  }
}
