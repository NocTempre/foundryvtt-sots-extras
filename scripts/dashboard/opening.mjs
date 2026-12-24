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
import { alertOf, spendInvestigative } from "../sheet/rolls.mjs";
import { onRelay, relay } from "../relay.mjs";
import { kindOf, nowOf, putOn } from "../rules/effects.mjs";
import { fight, setSurprised } from "../rules/field.mjs";
import { followTest, onFollowed } from "../rules/follow.mjs";
import { giveTurn } from "../rules/initiative.mjs";
import { payerOf } from "../rules/ranks.mjs";
import { watchNow } from "../rules/round-boost.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { isFoe } from "../rules/sides.mjs";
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
  const entry = (/** @type {any} */ c) => turns.find((x) => x.id === c.id);
  const mine = heroesOf(combat).filter((/** @type {any} */ c) => c.isOwner && entry(c));
  const first = combat.combatants.get(o.first);
  const caught = (/** @type {any} */ c) => ({ id: c.id, on: int(nowOf(c.actor).surprised) > 0, may: gm });
  const says = (/** @type {any} */ c) => (o.rolled.includes(c.id) && !caught(c).on ? t("Saw") : "");
  const test = typeof rules.surpriseTest === "number";
  const eases = typeof rules.surpriseSpend === "number";
  const lead = combat.combatants.get(o.lead) ?? heroesOf(combat)[0];
  const rollSays = (/** @type {any} */ c) => (test && c.isOwner && abilityOf(c.actor, "stealth") ? t("Roll", { n: wanted(combat, o, c.id) }) : "");
  /** What one point of an ability buys here: not to be surprised at all, or an easier roll. */
  const point = (/** @type {any} */ c, /** @type {string} */ key, /** @type {boolean} */ ease) => {
    const item = c.isOwner ? payerOf(c.actor, key) : null;
    if (!left(item) || (ease && (!eases || !test || o.eased.includes(c.id)))) return null;
    return { do: ease ? "ease" : "see", item: item.id, color: itemColor(item), label: t(ease ? "Ease" : "See", { name: item.name, n: int(rules.surpriseSpend) }) };
  };
  /** The points of Stealth the roll will spend, as the stack beside every ability shows them. */
  const plan = (/** @type {any} */ c) => {
    const item = c.isOwner ? abilityOf(c.actor, "stealth") : null;
    return test && item ? { color: itemColor(item), plan: planShown(item, `data-open-do="roll" data-id="${c.id}"`) } : null;
  };
  /** What Vigilance gives for nothing, already in the Difficulty. */
  const passive = (/** @type {any} */ c) => {
    const item = abilityOf(c.actor, "vigilance");
    const n = alertOf(c.actor);
    return test && n ? { color: item ? itemColor(item) : "", label: t("Passive", { name: item?.name ?? "", n: `−${n}` }) } : null;
  };
  return {
    gm,
    step,
    steps: names.map((name, i) => ({ n: i + 1, name: t(`Step.${name}`), on: i + 1 === step })),
    next: gm && step < names.length ? { n: step + 1, label: t(`Next.${names[step]}`) } : null,
    ready: Boolean(first),
    go: gm ? t(first ? "Go" : "GoNobody", { name: String(first?.name ?? "") }) : "",
    ranges: step === 1,
    first: step === 2 && {
      says: first && entry(first) ? t(o.paid ? "FirstPaid" : "FirstIs", { name: String(first.name) }) : t("FirstWho"),
      picks: gm ? turns.map((x) => ({ ...x, on: x.id === o.first })) : [],
      pay: o.paid ? [] : mine.map((/** @type {any} */ c) => ({ ...entry(c), items: c.actor.items.filter((/** @type {any} */ i) => i.type === "investigativeAbility" && left(i) > 0).map((/** @type {any} */ i) => ({ id: i.id, color: itemColor(i), label: t("Left", { name: i.name, n: left(i) }) })) })).filter((/** @type {any} */ x) => x.items.length),
    },
    surprise: step === SURPRISE && {
      sides: gm ? ["", "heroes", "foes"].map((id) => ({ id, label: t(`Side.${id || "none"}`), on: o.side === id })) : [],
      says: t(o.side ? `SideSays.${o.side}` : "SideSays.none"),
      strong: gm && o.side === "heroes" && eases ? { on: o.strong } : null,
      heroes: o.side === "heroes" ? heroesOf(combat).filter((/** @type {any} */ c) => entry(c) && (gm || c.isOwner)).map((/** @type {any} */ c) => ({ ...entry(c), roll: rollSays(c), stack: plan(c), passive: passive(c), point: point(c, "vigilance", o.strong), says: says(c), caught: caught(c) })) : [],
      lead: o.side === "foes" && lead && (gm || lead.isOwner) ? { id: lead.id, name: String(lead.name), picks: gm ? heroesOf(combat).map((/** @type {any} */ c) => ({ id: c.id, name: String(c.name), on: c === lead })) : [], roll: rollSays(lead), stack: plan(lead), point: point(lead, "skulduggery", true) } : null,
      others: gm && o.side ? combat.turns.filter((/** @type {any} */ c) => entry(c) && c.actor?.type !== "pc" && isFoe(c) === (o.side === "foes")).map((/** @type {any} */ c) => ({ ...entry(c), says: says(c), caught: caught(c) })) : [],
    },
  };
}

/**
 * @param {any} combat
 * @param {Step} step
 * @param {any} user who asks
 */
async function take(combat, step, user) {
  if (!isOpening(combat)) return undefined;
  const o = openingOf(combat);
  const save = (/** @type {Partial<Opening>} */ set) => combat.setFlag(MODULE_ID, FLAG, set);
  if (step.do === "set") return user.isGM ? save(step.set) : undefined;
  if (step.do === "start") {
    if (!user.isGM || !combat.combatants.has(o.first)) return undefined;
    await giveTurn(combat, o.first);
    return combat.unsetFlag(MODULE_ID, FLAG);
  }
  const c = combat.combatants.get(step.id);
  if (!c?.actor?.testUserPermission(user, "OWNER")) return undefined;
  if (step.do === "rolled") {
    if (o.side === "heroes") await setSurprised(c.actor, step.total < wanted(combat, o, c.id));
    // each foe against its own Alertness
    else if (o.side === "foes") {
      const caught = foesOf(combat).map((/** @type {any} */ foe) => ({ foe, on: step.total >= wanted(combat, o, c.id) - most(foesOf(combat), "alertness") + statOf(foe, "alertness") }));
      for (const { foe, on } of caught) await setSurprised(foe.actor, on);
      // who crept up on them is still unseen for the first blow
      const unseen = kindOf("hidden");
      if (unseen && caught.some((/** @type {any} */ x) => x.on)) await putOn(c.actor, unseen);
    }
    return save({ rolled: [...new Set([...o.rolled, ...(o.side === "heroes" ? [c.id] : foesOf(combat).map((/** @type {any} */ f) => f.id))])] });
  }
  if (step.do === "pay" ? o.paid : step.do === "ease" && o.eased.includes(c.id)) return undefined;
  const item = c.actor.items.get(step.item);
  const had = left(item);
  if (item?.type !== "investigativeAbility" || had < 1) return undefined;
  await spendInvestigative(item, { board: false, ...(step.do === "pay" ? {} : { as: o.side === "foes" ? "skulduggery" : "vigilance" }) });
  if (left(item) >= had) return undefined;
  if (step.do === "pay") return save({ first: c.id, paid: c.id });
  if (step.do === "ease") return save({ eased: [...o.eased, c.id] });
  await setSurprised(c.actor, false);
  await save({ rolled: [...new Set([...o.rolled, c.id])] });

  return undefined;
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
