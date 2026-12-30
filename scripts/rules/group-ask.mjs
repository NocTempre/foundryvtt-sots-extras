/**
 * The card of what a beat asks of the heroes (beat-asks.mjs): a line for each
 * of them, with a button while there is something for them to do. A test from
 * each says what it came to and what a failure costs; tests that add up and
 * points paid in fill a row of pips until there are enough; points each pays
 * for themself put an effect on them. The GM's client keeps the count.
 */
import { onCard, onPress, postCard, redrawCards } from "../chat.mjs";
import { int, whole } from "../numbers.mjs";
import { heroesHere, partyHeroes } from "../party.mjs";
import { gmHere, onRelay, relay } from "../relay.mjs";
import { ability } from "../sheet/abilities.mjs";
import { groupColor } from "../sheet/ability-groups.mjs";
import { trackName } from "../sheet/tracks.mjs";
import { worseNow } from "../sheet/card-hits.mjs";
import { bindsOn, breakFree } from "../sheet/maneuver-effects.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { pipsHtml } from "../sheet/pips.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { esc, listOf, words } from "../text.mjs";
import { able, idOf, rolledBy, testsOf } from "./ask-test.mjs";
import { onFoe } from "./effect-math.mjs";
import { givable, kindOf, notedAs, onNow, putOn, readyOf } from "./effects.mjs";
import { followTest, onFollowed } from "./follow.mjs";
import { harmFormula } from "./harm-math.mjs";
import { postHarm } from "./harm.mjs";
import { addsUp, countOf, isMet, isPaid, leftIn, mayPay, mayTry, paidOf, pricesOf, triesOf } from "./group-ask-math.mjs";
import { payerOf } from "./ranks.mjs";
import { paletteColor } from "./table-store.mjs";
import { change, sync, tell } from "./undo.mjs";

/** @typedef {import("./group-ask-math.mjs").Ask} Ask */
/** @typedef {import("./group-ask-math.mjs").Call} Call */

const FLAG = "groupAsk";
const t = words("GroupAsk");
/** The effect each thing a failure leaves is, by the effects table's key; both last until something ends them. */
const LEAVES = /** @type {Partial<Record<string, string>>} */ ({ stunned: "askStunned", hurt: "askHurt" });

/** The effect an ask puts on a hero, as the rules table has it; with no number there it is still on them, for the table to mind. */
const mayLeave = (/** @type {Ask} */ ask) => {
  const own = LEAVES[ask.leaves];
  if (own) return kindOf(own) ?? notedAs(own);
  return ask.leaves ? readyOf(ask.leaves) ?? notedAs(ask.leaves) : null;
};

/** The same, for the foe it is against where it is against one; null while nobody has said which. */
const leftBy = (/** @type {Ask} */ ask) => {
  const ready = mayLeave(ask);
  if (!ready || !onFoe(ready.stat)) return ready;
  // a foe's own id holds for every copy of them; its name stays off the hero, who may not have met them
  const foe = sync(ask.against)?.id;
  return foe ? { ...ready, id: `${ready.id}-${foe}`, of: String(foe) } : null;
};

const callOf = (/** @type {any} */ message) => /** @type {Call|undefined} */ (message?.getFlag(MODULE_ID, FLAG));

/** What an ability is called at this table: as a hero has it, else as the sheet prints it. */
const nameOf = (/** @type {string} */ key) => String(partyHeroes().flatMap((h) => [...h.items]).find((i) => String(i.type).endsWith("Ability") && idOf(i) === key)?.name ?? ability(key)?.name ?? key);

/** The ready-made effects an ask may put on a hero, but for those with a word of their own in its pick. */
export const askEffects = () => givable().filter((r) => !Object.values(LEAVES).includes(r.id));

/** The abilities an ask names, "A, B or C". */
export const askNames = (/** @type {Ask} */ ask) => listOf((isPaid(ask) ? ask.keys.slice(0, 1) : ask.keys).map(nameOf), "disjunction");

/** The round it is: the fight's, or the one the GM has got to on the card. */
const roundOf = (/** @type {Call} */ call) => (game.combat?.started ? { id: `${game.combat.id}.${game.combat.round}`, n: int(game.combat.round) } : { id: String(call.round ?? 1), n: call.round ?? 1 });

/** What an ask still has to be told before it can be posted, by the word for it; "" for one that is whole. */
function lacks(/** @type {Ask} */ ask) {
  if (!ask.keys.length || (!isPaid(ask) && !ask.difficulty)) return "Unsaid";
  const own = LEAVES[ask.leaves] ? null : ask.leaves;
  if ((ask.kind === "buy" && !ask.leaves) || (own && !mayLeave(ask))) return "NoEffect";
  return own && !leftBy(ask) ? "NoFoe" : "";
}

/**
 * Posts what a beat asks.
 * @param {Ask} ask
 * @param {string} title the beat's, where the ask has no name
 */
export async function postGroupAsk(ask, title) {
  const heroes = heroesHere();
  const wants = lacks(ask);
  if (wants || !heroes.length) {
    ui.notifications?.info(t(wants || "NoHeroes"));
    return;
  }
  await postCard(null, "<p></p>", { kind: "ask", flags: { [FLAG]: { ask, title: ask.name || title, heroes: heroes.map((h) => ({ uuid: String(h.uuid), name: String(h.name) })) } } });
}

/** What a hero may roll it with, the most points first. */
const rollsOf = (/** @type {any} */ hero, /** @type {Ask} */ ask) => testsOf(hero).filter((i) => ask.keys.includes(idOf(i)) && able(i)).sort((a, b) => int(b.system.pool) - int(a.system.pool));

/** Whether a hero may roll now; the table does not wait for one who has nothing to roll. */
const mayRoll = (/** @type {Call} */ call, /** @type {number} */ at) => mayTry(call, at, (i) => {
  const hero = sync(call.heroes[i].uuid);
  return Boolean(hero) && rollsOf(hero, call.ask).length > 0;
});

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

/** What is on a hero from it, in words. */
function nowOf(/** @type {Ask} */ ask, /** @type {any} */ left) {
  if (!left) return t("Over");
  return LEAVES[ask.leaves] ? t(`Now.${ask.leaves}`) : String(left.name);
}

/** What a hero paid, by the round, or for what. */
function paidLine(/** @type {Ask} */ ask, /** @type {import("./group-ask-math.mjs").Paid} */ x) {
  const said = x.effect ? t("Bought", { n: x.n, ability: x.name, what: nowOf(ask, sync(x.effect)) }) : t("PaidLine", { n: x.n, ability: x.name, round: x.round.split(".").at(-1) });
  return `<span>${esc(said)}</span>`;
}

/** What a hero's roll came to, with the test that ends what it left. */
function tryLine(/** @type {Call} */ call, /** @type {import("./group-ask-math.mjs").Try} */ x) {
  const { ask } = call;
  const left = x.effect ? sync(x.effect) : null;
  const bind = left && bindsOn(left.parent).find((b) => b.id === left.id);
  const parts = [
    ...(x.hurts === undefined ? [] : [t("Lost", { n: x.hurts, track: trackName(ask.track) })]),
    ...(x.effect ? [nowOf(ask, left)] : []),
  ];
  const said = ask.kind === "sum" ? t(x.passed ? "SumPassed" : "SumFailed", { ability: x.name, n: x.total }) : t(x.passed ? "Safe" : "Rolled", { n: x.total, what: parts.join(", ") || t("Failed") });
  return `<span>${esc(said)}</span>${bind && left.parent.isOwner ? `<button type="button" data-sots-group-free="${esc(x.effect)}" data-board>${esc(`${bind.ability} ${bind.difficulty}`)}</button>` : ""}`;
}

/** Whether a hero has what points buy on them already, other than from this card. */
function hasBought(/** @type {any} */ hero, /** @type {Call} */ call, /** @type {number} */ at) {
  const ready = call.ask.kind === "buy" && mayPay(call, at, "") ? leftBy(call.ask) : null;
  return Boolean(ready && onNow(hero, ready.id));
}

/** A hero's line: what they did, then what they may do. */
function heroLine(/** @type {Call} */ call, /** @type {number} */ at) {
  const { ask, heroes } = call;
  const hero = sync(heroes[at].uuid);
  const round = roundOf(call);
  const mine = Boolean(hero?.isOwner);
  const did = isPaid(ask)
    ? paidOf(call).filter((x) => x.at === at).map((x) => paidLine(ask, x))
    : triesOf(call).filter((x) => x.at === at).map((x) => tryLine(call, x));
  if (hasBought(hero, call, at)) did.push(`<em>${esc(t("Has"))}</em>`);
  else if (mine && mayPay(call, at, round.id)) did.push(act(at, paysOf(hero, ask).map(({ item, n }) => ({ item, label: t("PayWith", { n, ability: item.name }) })), t("Pay")));
  if (mine && mayRoll(call, at)) did.push(act(at, rollsOf(hero, ask).map((item) => ({ item, label: String(item.name) })), t("Roll")));
  return (did.length ? did : [""]).map((html, i) => `<li><b>${i ? "" : esc(heroes[at].name)}</b>${html}</li>`).join("");
}

/** What is asked for, under the card's title. */
function asks({ ask }) {
  if (ask.kind === "buy") return t("Buys", { n: ask.need, ability: askNames(ask), what: mayLeave(ask)?.name ?? "" });
  if (!isPaid(ask)) return t("Needed", { abilities: askNames(ask), n: ask.difficulty });
  return [t(ask.most ? "PointsMost" : "Points", { n: ask.need, ability: askNames(ask), most: ask.most }), ...pricesOf(ask).slice(ask.keys.length).map((other) => t("OrPoints", { n: other.n, ability: nameOf(other.key) }))].join(" ");
}

/** The pips of what adds up, and how much of it may still go in this round. */
function progress(/** @type {Call} */ call) {
  const { ask } = call;
  if (!addsUp(ask)) return "";
  const n = countOf(call);
  const paid = isPaid(ask);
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

/** Puts on a hero what a failed test leaves them with, or their points bought. */
async function leave(/** @type {any} */ hero, /** @type {Ask} */ ask) {
  const ready = leftBy(ask);
  if (!ready) return {};
  const ends = ask.kind === "each" && ask.endsKey;
  // one with a word of its own, or a test to end it, is on until something ends it; another lasts as its row says
  const lasts = ends || LEAVES[ask.leaves] ? "removed" : ready.lasts;
  const on = await putOn(hero, { ...ready, lasts }, ends ? { ends, difficulty: ask.endsAt } : {});
  return { effect: String(on.uuid) };
}

/** Counts a roll on the card, with what a failure costs; on the GM's client. */
async function count(/** @type {any} */ card, /** @type {number} */ at, /** @type {{item: any, total: number, passed: boolean}} */ { item, total, passed }) {
  const call = callOf(card);
  if (!call || !mayRoll(call, at)) return;
  const { ask, title } = call;
  const formula = harmFormula(ask.damage);
  const fails = ask.kind === "each" && !passed;
  const hurts = fails && formula ? { hurts: await postHarm({ name: title, formula, on: item.parent, track: ask.track, flags: { worse: worseNow(item.parent, ask.track) } }) } : {};
  const left = fails ? await leave(item.parent, ask) : {};
  await card.setFlag(MODULE_ID, FLAG, { tries: { [foundry.utils.randomID()]: { at, order: triesOf(call).length, name: String(item.name), total, passed, ...hurts, ...left } } });
}

/** Takes one part of the price from a hero; on the GM's client. */
async function pay(/** @type {any} */ card, /** @type {number} */ at, /** @type {any} */ item) {
  const call = callOf(card);
  if (!call) return;
  const round = roundOf(call).id;
  const part = paysOf(item.parent, call.ask).find((x) => x.item === item);
  if (!part || !mayPay(call, at, round) || hasBought(item.parent, call, at)) return;
  // what was asked for may have changed or gone since: nobody pays for nothing
  const wants = lacks(call.ask);
  if (wants) {
    ui.notifications?.warn(t(wants), { console: false });
    return;
  }
  const bought = call.ask.kind === "buy" ? await leave(item.parent, call.ask) : {};
  const changes = [
    ...(await change(item, { "system.pool": int(item.system.pool) - part.n })),
    ...(await change(card, { [`flags.${MODULE_ID}.${FLAG}.paid.${foundry.utils.randomID()}`]: { at, order: paidOf(call).length, name: String(item.name), n: part.n, round, ...bought } })),
  ];
  await tell(item.parent, `<p>${esc(t("Pays", { name: item.parent.name, n: part.n, ability: item.name, what: call.title }))}</p>`, { changes, made: Object.values(bought), needs: String(card.uuid) });
}

/** The hero's ability a press is about: the one picked, else the button's own. */
function pressed(/** @type {HTMLButtonElement} */ button, /** @type {any} */ message) {
  const call = callOf(message);
  const pick = button.parentElement?.querySelector("select")?.value ?? button.dataset.item;
  const item = sync(String(pick));
  const at = whole(button.dataset.sotsGroupAsk);
  if (!call || !item?.parent?.isOwner) return;
  if (!isPaid(call.ask)) {
    if (mayRoll(call, at)) void followTest(item, call.ask.difficulty, { kind: FLAG, card: message.id, at });
    return;
  }
  if (gmHere()) void relay(FLAG, { card: message.id, at, item: item.uuid });
  else ui.notifications?.warn(game.i18n?.localize("SOTS-EXTRAS.Relay.NoGM") ?? "", { console: false });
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
    if (isPaid(call.ask)) {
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
  // points spent or refreshed elsewhere change who can pay
  Hooks.on("updateItem", (/** @type {any} */ item, /** @type {any} */ changed) => {
    if (item.parent?.type === "pc" && changed.system?.pool !== undefined) redrawFor("");
  });
  Hooks.on("updateCombat", (/** @type {any} */ _combat, /** @type {any} */ changed) => {
    if ("round" in changed) redrawFor("");
  });
}

/** Draws the last cards again that name an effect, or that count by the round. */
const redrawFor = (/** @type {string} */ effect) => {
  redrawCards((message) => {
    const call = callOf(message);
    return call && (effect ? call.ask.kind === "buy" || triesOf(call).some((x) => x.effect === effect) : isPaid(call.ask) && !isMet(call));
  });
};
