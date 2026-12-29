/**
 * What a chase's window shows under the lists: what whoever is up tests with,
 * what the GM is asked before it goes on, and how it ended.
 */
import { groupColor, groupOf, itemColor } from "../sheet/ability-groups.mjs";
import { signed } from "../sheet/how-math.mjs";
import { stackHtml } from "../sheet/stack.mjs";
import { SHOWS } from "../sheet/board-parts.mjs";
import { crewNames, gm, iconOf, sideColor } from "./chase-draw.mjs";
import { openFight } from "./chase-fight.mjs";
import { crewOf, inOrder, isTie, losersOf, otherActs, partyOf, stillStands } from "./chase-math.mjs";
import { MALUS, abilityOf, actorOf, boughtPoint, goingCosts, isHero, nameList, pays, specialsBlank, specialsFor, wordsFor } from "./chase-people.mjs";
import { ruleFor } from "./chase-rules.mjs";
import { malusOf } from "./malus.mjs";
import { endingOf, sumOf } from "./chase.mjs";
import { optionOn } from "./option-on.mjs";
import { rulesValues } from "./rules.mjs";
import { paletteColor } from "./table-store.mjs";
import { words } from "../text.mjs";
import { FACES, int } from "../numbers.mjs";

/** @typedef {import("./chase-math.mjs").Contest} Contest */
/** @typedef {import("./chase-math.mjs").Row} Row */
/** @typedef {import("./chase-draw.mjs").Look} Look */
/** @typedef {ReturnType<typeof sumOf>} Sum */

const t = words("Pursuit");
const board = words("Board");

/** What the die must show, in words. */
const needSays = (/** @type {number} */ need) => {
  if (need <= 1) return board("Any");
  return need > FACES ? board("Never", { n: need - FACES }) : board("Needs", { n: need });
};

/** The Investigative points that may go on the test: a hero's own, or one a foe buys with its pool. */
function pointsFor(/** @type {any} */ actor, /** @type {string} */ on, /** @type {number} */ taken) {
  if (isHero(actor)) return /** @type {any[]} */ (actor.items.contents).filter((i) => i.type === "investigativeAbility" && int(i.system.pool) > 0).map((i) => ({ id: i.id, name: i.name, n: int(i.system.pool), color: itemColor(i), icon: iconOf(i), on: on === i.id, short: "" }));
  const bought = boughtPoint(actor);
  return bought ? [{ id: MALUS, name: t("PointCosts", { n: bought.cost, pool: bought.pool.name }), n: 0, color: paletteColor("foe"), icon: "", on: on === MALUS, short: bought.cost + taken > bought.pool.value ? t("NotBoth", { pool: bought.pool.name }) : "" }] : [];
}

const specialName = (/** @type {{name: string, cost: number, pool: string}} */ s) => (s.cost ? t("SpecialCosts", { name: s.name, n: s.cost, pool: s.pool }) : s.name);

/** What there is to meet, and each thing it is made of. An Investigative point comes off it, as it does on the board. */
function meetOf(/** @type {Sum} */ sum, /** @type {number} */ bonus) {
  const parts = [...sum.parts.filter((x) => !["acts", "mod"].includes(x.part)), ...sum.held].map((x) => ({ n: signed(int(x.n)), text: x.text.replace(/\s*[+−-]\d+$/u, "") }));
  return sum.point ? { meet: sum.meet - bonus, parts: [...parts, { n: signed(-bonus), text: sum.point.name }] } : { meet: sum.meet, parts };
}

/** What of whoever is up may go on the test besides the ability's own points: an Investigative point, and a foe's specials. */
function extrasOf(/** @type {Look} */ look, /** @type {Contest} */ c, /** @type {Row} */ r, /** @type {Sum} */ sum) {
  const actor = actorOf(r);
  const hero = isHero(actor);
  const bonus = int(rulesValues().generalSpendBonus);
  const used = c.used[partyOf(c, r.id)] ?? "";
  const pool = malusOf(actor);
  // both come out of the one pool
  const taken = sum.special && sum.special.poolId === pool?.id ? sum.special.cost : 0;
  const short = (/** @type {{can: boolean, cost: number, poolId: string}} */ s) => (s.can && s.poolId === pool?.id && s.cost + (sum.point?.cost ?? 0) > pool.value ? t("NotBoth", { pool: pool.name }) : "");
  return {
    points: bonus && !used ? pointsFor(actor, sum.point ? look.turn.point : "", taken) : [], noPoint: !sum.point, bonus: signed(bonus), pointed: Boolean(bonus) && (hero || !gm() || Boolean(boughtPoint(actor)) || Boolean(used)), used: used ? t("PointUsed", { name: used }) : "",
    specials: specialsFor(c, r).map((s) => ({ ...s, n: signed(s.n), short: short(s), on: sum.special?.id === s.id, says: specialName(s) })), noSpecial: !sum.special, malus: paletteColor("foe"),
    blank: gm() && !hero ? specialsBlank(c, r).map((s) => ({ id: s.id, name: specialName(s), on: look.turn.other === s.id })) : [], other: Boolean(look.turn.other),
    ...meetOf(sum, bonus),
  };
}

/** What else is done in the turn, and what it does to the tests. */
function doneOf(/** @type {Contest} */ c, /** @type {Row} */ r) {
  const act = ruleFor(c.rules, "act", r.side);
  return {
    per: act?.n ?? 0, acts: otherActs(c), actsIn: act?.of === "test" && Boolean(act.n), actSays: act?.of === "act" ? t("ActHarder", { n: signed(act.n ?? 0) }) : "",
    did: c.acts.map((a) => ({ ...a, says: t(a.won ? "Works" : "Fails", { what: a.text }), choices: { "": t("Does.none"), "harder": t("Does.harder"), "own": t("Does.own") } })),
  };
}

/** What whoever is up tests with. */
function panelOf(/** @type {Look} */ look, /** @type {Contest} */ c, /** @type {Row} */ r, /** @type {Sum} */ sum) {
  const actor = actorOf(r);
  const hero = isHero(actor);
  const others = crewOf(c, r.id).filter((x) => x.id !== r.id);
  const item = abilityOf(actor, r.key);
  const payers = others.filter((x) => pays(x));
  const own = r.key === MALUS;
  return {
    side: sideColor(r, actor), color: own ? paletteColor("foe") : groupColor(item ? groupOf(item) : "General"), icon: own ? '<span class="sots-coin" inert></span>' : iconOf(item, true), ability: r.ability, name: r.name, does: wordsFor(c)(`Acts.${c.both ? r.side : "race"}`),
    need: needSays(sum.need), faces: SHOWS.map((n) => ({ n, hit: n >= sum.need })),
    stack: stackHtml({ name: r.ability, value: sum.spend, max: sum.most, input: 'name="spend"', pile: 'data-action="roll" data-board' }), noPoints: !sum.most, later: hero && optionOn("pointsAfter") ? t("PointsLater") : "",
    payers: payers.length ? t("PayToo", { names: nameList(payers), n: goingCosts() }) : "",
    start: r.difficulty, startMay: gm() && !ruleFor(c.rules, "diff", r.side), ...extrasOf(look, c, r, sum), ...doneOf(c, r),
    mod: r.mod, showMod: Boolean(r.mod) || look.turn.mod, gm: gm(),
    cannot: others.filter((x) => !pays(x)).map((x) => ({ id: x.id, says: t(r.side === "a" && c.both ? "Abandon" : "LeaveBehind", { name: x.name }) })),
  };
}

/** What the GM is asked before it goes on. */
function askingOf(/** @type {Contest} */ c) {
  const a = /** @type {NonNullable<Contest["ask"]>} */ (c.ask);
  const [runners, pursuers] = [inOrder(c).filter((r) => r.side === "a"), inOrder(c).filter((r) => r.side === "b")];
  const of = (/** @type {Row[]} */ list) => list.map((r) => ({ id: r.id, name: nameList(crewOf(c, r.id)) }));
  if (a.what === "stay") return { stay: true, title: t("StayTitle", { name: crewNames(c, a.id) }), says: t("StaySays", { names: nameList(runners) }), who: of(pursuers) };
  if (a.what === "scatter") return { scatter: true, title: t("Scatter"), says: t("ScatterSays"), who: of(pursuers), runners: Object.fromEntries(of(runners).map((r) => [r.id, r.name])) };
  return { fight: true, title: t("Breaks"), says: t("BreaksSays"), both: c.both };
}

/** How it ended, and what may come of it. */
function overOf(/** @type {Contest} */ c) {
  const losers = losersOf(c);
  const fighting = losers.filter((r) => c.choices[r.id] === "fight");
  const fights = gm() && (Boolean(c.fight) || fighting.length > 0);
  // each of them answers alone: the GM for anyone, a player for their own hero
  const mine = c.fight ? [] : losers.filter((r) => gm() || (isHero(actorOf(r)) && actorOf(r).isOwner));
  return {
    title: endingOf(c), tie: gm() && isTie(c),
    losers: mine.map((r) => ({ id: r.id, name: r.name, img: actorOf(r)?.img, side: sideColor(r, actorOf(r)), list: ["surrender", "fight", "hide", "talk"].map((k) => ({ k, says: t(`Choice.${k}`), on: c.choices[r.id] === k })) })),
    fight: fights ? { ...openFight(c, "plan"), who: c.fight ? "" : t("InFight", { names: nameList(fighting) }) } : null,
  };
}

/** A side's points are gone and someone marked among them still stands: what is so, for everyone, and the GM's way on to a fight. */
function standsOf(/** @type {Contest} */ c) {
  const still = stillStands(c);
  const one = still?.who.at(0);
  if (!still || !one) return null;
  return { img: actorOf(one)?.img, side: sideColor(one, actorOf(one)), empty: t("NoneLeft", { side: t(`Side.${still.side}`) }), says: t("Stands", { names: nameList(still.who), n: still.who.length }), gm: gm() && !c.ask };
}

/** Everything under the lists of one under way. */
export function turnOf(/** @type {Look} */ look, /** @type {Contest} */ c) {
  const up = c.rows.find((r) => r.id === c.up);
  const actor = up ? actorOf(up) : null;
  const mine = Boolean(actor?.isOwner) && (gm() || isHero(actor));
  const panel = () => {
    // nobody rolls until the GM has answered
    if (c.over || c.ask || !up) return null;
    if (c.open) return { waits: wordsFor(c)("Edit.Changing"), gone: null };
    // what others mean to spend is theirs to show
    return mine ? panelOf(look, c, up, sumOf(c, up, look.turn)) : {
      waits: actor ? t("IsUp", { names: nameList(crewOf(c, up.id)) }) : t("IsGone", { name: up.name }),
      // one deleted from the world never tests: the GM goes on from here
      gone: gm() && !actor ? { id: up.id, says: t("GoOnWithout", { name: up.name }) } : null,
    };
  };
  return { turn: panel(), stands: standsOf(c), ask: gm() && c.ask ? askingOf(c) : null, waiting: !gm() && Boolean(c.ask), end: c.over ? overOf(c) : null };
}
