/**
 * The three steps before a fight's first turn, in the book's order, over the
 * range maps: how far everyone is, who goes first, and who was surprised. The
 * GM walks through them, or gives the first turn at any time; each player sees
 * the same step, with what their own hero may do in it. What the steps gather
 * is kept on the combat until the first turn, so every seat sees it, and the
 * GM's client makes each write and each spend, so one point buys the first turn once.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { abilityOf, itemColor } from "../sheet/ability-groups.mjs";
import { planShown } from "../sheet/board.mjs";
import { alertOf } from "../sheet/test-facts.mjs";
import { spendInvestigative } from "../sheet/spend-board.mjs";
import { onRelay, relay } from "../relay.mjs";
import { kindOf, nowOf, putOn } from "../rules/effects.mjs";
import { fight, setSurprised } from "../rules/field.mjs";
import { followTest, onFollowed } from "../rules/follow.mjs";
import { giveTurn } from "../rules/initiative.mjs";
import { payerOf } from "../rules/ranks.mjs";
import { watchNow } from "../rules/round-boost.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { isFoe } from "../rules/sides.mjs";
import { said } from "../style/style.mjs";
import { words } from "../text.mjs";
import { int } from "../numbers.mjs";

/** @typedef {{step: number, first: string, paid: string, side: string, strong: boolean, lead: string, eased: string[], rolled: string[]}} Opening paid: the hero who bought the first turn; side: who may be surprised, "heroes" or "foes"; lead: who sneaks up on the foes; eased: whose roll a point made easier */
/** @typedef {{do: "set", set: Partial<Opening>} | {do: "pay"|"see"|"ease", id: string, item: string} | {do: "rolled", id: string, total: number} | {do: "start"}} Step */

const FLAG = "opening";
/** The third step, where the book names one. */
const SURPRISE = 3;
const t = words("Opening");

/** @returns {Opening} */
const openingOf = (/** @type {any} */ combat) => ({ step: 1, first: "", paid: "", side: "", strong: false, lead: "", eased: [], rolled: [], ...combat?.getFlag(MODULE_ID, FLAG) });

/** Before anyone has had a turn, once everyone Begin brings is there. */
export const isOpening = (/** @type {any} */ combat) => Boolean(combat?.started && combat.getFlag(MODULE_ID, "begun")) && !combat.combatant && int(combat.round) <= 1;

const left = (/** @type {any} */ item) => (item ? int(item.system.pool) : 0);
const statOf = (/** @type {any} */ c, /** @type {"alertness"|"stealth"} */ key) => watchNow(c.actor, key);
const heroesOf = (/** @type {any} */ combat) => combat.turns.filter((/** @type {any} */ c) => c.actor?.type === "pc");
const foesOf = (/** @type {any} */ combat) => combat.turns.filter((/** @type {any} */ c) => c.actor && isFoe(c));
const most = (/** @type {any[]} */ of, /** @type {"alertness"|"stealth"} */ key) => (of.length ? Math.max(...of.map((c) => statOf(c, key))) : 0);

/** What a Stealth test before the first turn has to reach: the rules' own Difficulty, the other side's best modifier, less what the hero's Vigilance gives for nothing and a point's help. */
const wanted = (/** @type {any} */ combat, /** @type {Opening} */ o, /** @type {string} */ id) =>
  int(rulesValues().surpriseTest) + (o.side === "heroes" ? most(foesOf(combat), "stealth") - alertOf(combat.combatants.get(id)?.actor) : most(foesOf(combat), "alertness")) - (o.eased.includes(id) ? int(rulesValues().surpriseSpend) : 0);

/** @typedef {{combat: any, o: Opening, gm: boolean, entry: (c: any) => any, test: boolean, eases: boolean}} At what the steps are drawn from; entry: the carousel's, for those this seat may see; test, eases: whether the rules say what a roll has to reach, and what a point takes off it */

/** What one point of an ability buys here: not to be surprised at all, or an easier roll. */
function pointFor(/** @type {At} */ { o, test, eases }, /** @type {any} */ c, /** @type {string} */ key, /** @type {boolean} */ ease) {
  const item = c.isOwner ? payerOf(c.actor, key) : null;
  if (!left(item) || (ease && (!eases || !test || o.eased.includes(c.id)))) return null;
  return { do: ease ? "ease" : "see", item: item.id, color: itemColor(item), label: t(ease ? "Ease" : "See", { name: item.name, n: int(rulesValues().surpriseSpend) }) };
}

/** A hero's Stealth roll: what it has to reach, and the points of Stealth it will spend, as the stack beside every ability shows them. */
function rollOf(/** @type {At} */ { combat, o, test }, /** @type {any} */ c) {
  const item = test && c.isOwner ? abilityOf(c.actor, "stealth") : null;
  return { roll: item ? t("Roll", { n: wanted(combat, o, c.id) }) : "", stack: item ? { color: itemColor(item), plan: planShown(item, `data-open-do="roll" data-id="${c.id}"`) } : null };
}

/** What Vigilance gives for nothing, already in the Difficulty. */
function passiveOf(/** @type {any} */ c) {
  const item = abilityOf(c.actor, "vigilance");
  const n = alertOf(c.actor);
  return n ? { color: item ? said(itemColor(item)) : "", label: t("Passive", { name: item?.name ?? "", n: `−${n}` }) } : null;
}

/** The second step: who goes first, and who may pay for it. */
function firstStep(/** @type {At} */ { combat, o, gm, entry }, /** @type {any[]} */ turns) {
  const first = combat.combatants.get(o.first);
  const mine = heroesOf(combat).filter((/** @type {any} */ c) => c.isOwner && entry(c));
  const items = (/** @type {any} */ c) => c.actor.items.filter((/** @type {any} */ i) => i.type === "investigativeAbility" && left(i) > 0).map((/** @type {any} */ i) => ({ id: i.id, color: itemColor(i), label: t("Left", { name: i.name, n: left(i) }) }));
  return {
    says: first && entry(first) ? t(o.paid ? "FirstPaid" : "FirstIs", { name: String(first.name) }) : t("FirstWho"),
    picks: gm ? turns.map((x) => ({ ...x, on: x.id === o.first })) : [],
    pay: o.paid ? [] : mine.map((/** @type {any} */ c) => ({ ...entry(c), items: items(c) })).filter((/** @type {any} */ x) => x.items.length),
  };
}

/** The third step: who may be surprised, and what stops it. */
function surpriseStep(/** @type {At} */ at) {
  const { combat, o, gm, entry, test, eases } = at;
  const caught = (/** @type {any} */ c) => ({ id: c.id, on: int(nowOf(c.actor).surprised) > 0, may: gm });
  const says = (/** @type {any} */ c) => (o.rolled.includes(c.id) && !caught(c).on ? t("Saw") : "");
  const heroes = heroesOf(combat);
  const lead = combat.combatants.get(o.lead) ?? heroes[0];
  const leads = o.side === "foes" && lead && (gm || lead.isOwner);
  const seen = o.side === "heroes" ? heroes.filter((/** @type {any} */ c) => entry(c) && (gm || c.isOwner)) : [];
  const others = gm && o.side ? combat.turns.filter((/** @type {any} */ c) => entry(c) && c.actor?.type !== "pc" && isFoe(c) === (o.side === "foes")) : [];
  return {
    sides: gm ? ["", "heroes", "foes"].map((id) => ({ id, label: t(`Side.${id || "none"}`), on: o.side === id })) : [],
    says: t(o.side ? `SideSays.${o.side}` : "SideSays.none"),
    strong: gm && o.side === "heroes" && eases ? { on: o.strong } : null,
    heroes: seen.map((/** @type {any} */ c) => ({ ...entry(c), ...rollOf(at, c), passive: test ? passiveOf(c) : null, point: pointFor(at, c, "vigilance", o.strong), says: says(c), caught: caught(c) })),
    lead: leads ? { id: lead.id, name: String(lead.name), picks: gm ? heroes.map((/** @type {any} */ c) => ({ id: c.id, name: String(c.name), on: c === lead })) : [], ...rollOf(at, lead), point: pointFor(at, lead, "skulduggery", true) } : null,
    others: others.map((/** @type {any} */ c) => ({ ...entry(c), says: says(c), caught: caught(c) })),
  };
}

/**
 * What the steps show on this seat.
 * @param {any} combat
 * @param {any[]} turns the carousel's entries, those this seat may see
 */
export function openingView(combat, turns) {
  if (!isOpening(combat)) return null;
  const rules = rulesValues();
  const o = openingOf(combat);
  const gm = Boolean(game.user?.isGM);
  // without what being surprised does there is no third step
  const names = ["Ranges", "First", ...(rules.surpriseRaise ? ["Surprise"] : [])];
  const step = Math.min(o.step, names.length);
  const first = combat.combatants.get(o.first);
  /** @type {At} */
  const at = { combat, o, gm, entry: (c) => turns.find((x) => x.id === c.id), test: typeof rules.surpriseTest === "number", eases: typeof rules.surpriseSpend === "number" };
  return {
    gm,
    step,
    steps: names.map((name, i) => ({ n: i + 1, name: t(`Step.${name}`), on: i + 1 === step })),
    next: gm && step < names.length ? { n: step + 1, label: t(`Next.${names[step]}`) } : null,
    ready: Boolean(first),
    go: gm ? t(first ? "Go" : "GoNobody", { name: String(first?.name ?? "") }) : "",
    ranges: step === 1,
    first: step === 2 && firstStep(at, turns),
    surprise: step === SURPRISE && surpriseStep(at),
  };
}

/** Saves some of the opening's fields. */
const save = (/** @type {any} */ combat, /** @type {Partial<Opening>} */ set) => combat.setFlag(MODULE_ID, FLAG, set);
/** Those whose roll is made, with some more. */
const rolledToo = (/** @type {Opening} */ o, /** @type {string[]} */ ids) => ({ rolled: [...new Set([...o.rolled, ...ids])] });

/** A Stealth roll came in: a hero's own against surprise, or the lead's against every foe's Alertness. */
async function rolledIn(/** @type {any} */ combat, /** @type {Opening} */ o, /** @type {any} */ c, /** @type {number} */ total) {
  const foes = foesOf(combat);
  if (o.side === "heroes") {
    await setSurprised(c.actor, total < wanted(combat, o, c.id));
    return save(combat, rolledToo(o, [c.id]));
  }
  if (o.side === "foes") {
    // each foe against its own Alertness
    const caught = foes.map((/** @type {any} */ foe) => ({ foe, on: total >= wanted(combat, o, c.id) - most(foes, "alertness") + statOf(foe, "alertness") }));
    for (const { foe, on } of caught) await setSurprised(foe.actor, on);
    // who crept up on them is still unseen for the first blow
    const unseen = kindOf("hidden");
    if (unseen && caught.some((/** @type {any} */ x) => x.on)) await putOn(c.actor, unseen);
  }
  return save(combat, rolledToo(o, foes.map((/** @type {any} */ f) => f.id)));
}

/** A point paid: for the first turn, for an easier roll, or not to be surprised. */
async function paidFor(/** @type {any} */ combat, /** @type {Opening} */ o, /** @type {any} */ c, /** @type {{do: "pay"|"see"|"ease", item: string}} */ step) {
  if (step.do === "pay" ? o.paid : step.do === "ease" && o.eased.includes(c.id)) return undefined;
  const item = c.actor.items.get(step.item);
  const had = left(item);
  if (item?.type !== "investigativeAbility" || had < 1) return undefined;
  const does = { pay: () => t("PayDo"), see: () => t("See", { name: c.name }), ease: () => t("Ease", { name: c.name, n: int(rulesValues().surpriseSpend) }) }[step.do]();
  await spendInvestigative(item, { board: false, does, ...(step.do === "pay" ? {} : { as: o.side === "foes" ? "skulduggery" : "vigilance" }) });
  if (left(item) >= had) return undefined;
  if (step.do === "pay") return save(combat, { first: c.id, paid: c.id });
  if (step.do === "ease") return save(combat, { eased: [...o.eased, c.id] });
  await setSurprised(c.actor, false);
  return save(combat, rolledToo(o, [c.id]));
}

/**
 * @param {any} combat
 * @param {Step} step
 * @param {any} user who asks
 */
async function take(combat, step, user) {
  if (!isOpening(combat)) return undefined;
  const o = openingOf(combat);
  if (step.do === "set") return user.isGM ? save(combat, step.set) : undefined;
  if (step.do === "start") {
    if (!user.isGM || !combat.combatants.has(o.first)) return undefined;
    await giveTurn(combat, o.first);
    return combat.unsetFlag(MODULE_ID, FLAG);
  }
  const c = combat.combatants.get(step.id);
  if (!c?.actor?.testUserPermission(user, "OWNER")) return undefined;
  return step.do === "rolled" ? rolledIn(combat, o, c, step.total) : paidFor(combat, o, c, step);
}

const ask = async (/** @type {Step} */ step) => {
  const combat = fight();
  if (combat) await relay("opening", { combat: combat.id, step });
};

/** Rolls a hero's Stealth for the step it is on, and says what came of it. */
async function roll(/** @type {string} */ id) {
  const combat = fight();
  const item = abilityOf(combat?.combatants.get(id)?.actor, "stealth");
  if (!combat || !item) return;
  const n = wanted(combat, openingOf(combat), id);
  await followTest(item, n, { kind: "opening", id, n }, { noticed: true });
}

/**
 * Makes the steps of a drawn fight answer.
 * @param {HTMLElement} root
 */
export function enlivenOpening(root) {
  const el = /** @type {HTMLElement|null} */ (root.querySelector(".sots-opening"));
  if (!el) return;
  el.addEventListener("click", (event) => {
    const button = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (event.target).closest("[data-open-do]"));
    if (!button) return;
    event.stopPropagation();
    const { openDo: what, id = "", n = "", item = "" } = button.dataset;
    if (what === "step") void ask({ do: "set", set: { step: Number(n) } });
    else if (what === "first") void ask({ do: "set", set: { first: id, paid: "" } });
    else if (what === "side") void ask({ do: "set", set: { side: id, rolled: [], eased: [] } });
    else if (what === "start") void ask({ do: "start" });
    else if (what === "roll") void roll(id);
    else if (what === "pay") void ask({ do: "pay", id, item: (/** @type {HTMLSelectElement|null} */ (el.querySelector(`select[data-pay="${CSS.escape(id)}"]`))?.value ?? "") });
    else if (what === "see" || what === "ease") void ask({ do: what, id, item });
  });
  el.addEventListener("change", (event) => {
    const input = /** @type {HTMLInputElement} */ (event.target);
    // the token on the button is the picked ability's
    if (input.dataset.pay) /** @type {HTMLElement|null} */ (input.parentElement?.querySelector(".sots-coin") ?? null)?.style.setProperty("--sots-extras-coin", /** @type {any} */ (input).selectedOptions.item(0)?.dataset.color ?? "");
    else if (input.dataset.caught) void setSurprised(fight()?.combatants.get(input.dataset.caught)?.actor, input.checked);
    else if ("strong" in input.dataset) void ask({ do: "set", set: { strong: input.checked } });
    else if ("lead" in input.dataset) void ask({ do: "set", set: { lead: input.value, eased: [] } });
  });
}

export function registerOpening() {
  onFollowed("opening", ({ id, n }, { by }) => ask({ do: "rolled", id, total: n + by }));
  onRelay("opening", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const combat = fight();
    const user = game.users?.get(userId);
    if (combat && user && combat.id === data?.combat) return inTurn(combat, () => take(combat, data.step, user));

    return undefined;
  });
}
