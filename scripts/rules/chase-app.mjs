/**
 * The chase's window and the race's: two tools built from the same parts. A
 * chase is two lists on one scale of ranks, pursuers and runners, with a band
 * that moves down it and a bar for those caught. A race is one list, each lead
 * a line that grows. Whoever is up tests from the panel under it. The GM sets
 * one up in the same window before it starts; every seat gets it then.
 */
import { heroesHere } from "../party.mjs";
import { pickField, readPick } from "../pick.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { groupColor, groupOf, itemColor } from "../sheet/ability-groups.mjs";
import { iconHtml } from "../sheet/icons.mjs";
import { signed } from "../sheet/how-math.mjs";
import { pipsHtml } from "../sheet/pips.mjs";
import { stackHtml } from "../sheet/stack.mjs";
import { alone, contestFrom, crewOf, ended, goesNow, inOrder, isBolting, isFresh, isLocked, isPooled, leadBy, leadOf, leadSet, locking, oneMore, otherActs, partyOf, placed, scattered, settle, sideLead, started, startsOf, stays, together, toRace } from "./chase-math.mjs";
import { doesOf } from "./does.mjs";
import { wholeRow } from "./does-math.mjs";
import { SETTING, abilityName, abilityOf, actorOf, boost, boosted, convert, endingOf, keep, leastFor, leaveBehind, nameList, pays, pointsOf, poolHolder, pursuit, rankIn, rollFor, save, specialsBlank, specialsFor, sumOf, testWith, testing, testsWith } from "./chase.mjs";
import { openFight } from "./chase-fight.mjs";
import { boostOf, setBoost } from "./boost.mjs";
import { malusGives, malusOf, malusUsed } from "./malus.mjs";
import { optionOn } from "./options.mjs";
import { rulesValues } from "./rules.mjs";
import { FOE_SEEN, seesFoe } from "./sees.mjs";
import { isFoe, isHostile } from "./sides.mjs";
import { getTable, paletteColor } from "./table-store.mjs";
import { words } from "../text.mjs";
import { int, FACES } from "../numbers.mjs";
import { selectedActors } from "./field.mjs";
import { SHOWS } from "../sheet/board-parts.mjs";
import { SOON } from "../soon.mjs";
import { opensAt } from "../window-size.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** @typedef {import("./chase-math.mjs").Contest} Contest */
/** @typedef {import("./chase-math.mjs").Row} Row */
/** @typedef {import("./chase.mjs").Turn} Turn */
/** @typedef {Row & {in: boolean, give: number}} Person someone who may be in it; give: points of a foe's own pool to spend on a boost */

const t = words("Pursuit");
const gm = () => Boolean(game.user?.isGM);
/** The rounds a race is offered, and the leads and losses its pick lists do: the GM's to change where they stand. */
const ROUNDS = 3;
const LEADS = [10, 15, 20];
const LOSSES = [3, 5];
/** The steps between the lines of the track, and how long it is before the wider ones. */
const STEPS = { fine: 5, middling: 10, wide: 20 };
const LONG = { middling: 30, wide: 60 };
const entries = (/** @type {number[]} */ list) => list.map((n) => ({ id: String(n), name: t("ByN"), n }));
const pickOf = (/** @type {number} */ n, /** @type {number[]} */ list) => {
  if (!n) return "";
  return list.includes(n) ? String(n) : { id: "custom", name: "", n };
};
/** @type {Turn} */
const NOTHING = { spend: 0, point: "", special: "" };

/** Whether this user may see what a foe has besides its tracks. */
const sees = (/** @type {Row} */ r) => seesFoe(actorOf(r), "malus");

/** Those who may be in it: the party, and who stands on the scene. A lone foe runs, or the ones selected. */
function people() {
  const canvas = /** @type {any} */ (globalThis).canvas;
  const picked = selectedActors();
  const tokens = /** @type {any[]} */ (canvas?.scene?.tokens?.contents ?? []).filter((x) => x.actor?.type === "npc");
  const lone = tokens.filter(isHostile).length === 1;
  const key = "athletics";
  const base = int(rulesValues().chaseTest);
  const one = (/** @type {any} */ actor, /** @type {string} */ name, /** @type {any} */ who) => {
    const foe = isFoe(who);
    const runs = foe && (lone || picked.has(actor.uuid));
    const malus = malusOf(actor)?.value ?? 0;
    return { id: foundry.utils.randomID(), name, uuid: String(actor.uuid), foe, side: runs ? "a" : "b", key, ability: abilityName(key, actor), rank: rankIn(actor, key), difficulty: base, in: actor.type === "pc" || runs, extra: boostOf(actor, key), give: boostOf(actor, key) ? 0 : Math.min(malus, int(rulesValues().chaseMalus)) };
  };
  return [...heroesHere().map((a) => one(a, a.name, a)), ...tokens.map((x) => one(x.actor, x.name, x))];
}

/** The window both tools are. */
class PursuitApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    classes: ["sots-extras", "sots-frame", "sots-pursuit"],
    window: { resizable: true, minimizable: true },
    position: opensAt("wide"),
    actions: {
      begin: PursuitApp.#onBegin, pick: PursuitApp.#onPick, link: PursuitApp.#onLink, roll: PursuitApp.#onRoll, point: PursuitApp.#onPoint, special: PursuitApp.#onSpecial,
      more: PursuitApp.#onMore, modifier: PursuitApp.#onModifier, other: PursuitApp.#onOther, convert: PursuitApp.#onConvert, leave: PursuitApp.#onLeave, place: PursuitApp.#onPlace, along: PursuitApp.#onAlong, alone: PursuitApp.#onAlone,
      now: PursuitApp.#onNow, stay: PursuitApp.#onStay, ask: PursuitApp.#onAsk, scatter: PursuitApp.#onScatter, race: PursuitApp.#onRace, broke: PursuitApp.#onBroke, again: PursuitApp.#onAgain, choose: PursuitApp.#onChoose, fight: PursuitApp.#onFight, end: PursuitApp.#onEnd, putAway: PursuitApp.#onPutAway,
    },
  });

  /** @type {"chase"|"race"} */
  static KIND = "chase";

  /** @type {(Omit<Contest, "rows"> & {rows: Person[]})|null} what the GM sets up, before it starts */
  draft = null;

  /** @type {Turn & {of: string, mod: boolean, other: string}} what this seat means to spend, and for whose turn */
  #turn = { ...NOTHING, of: "", mod: false, other: "" };

  /** Whose row is picked, for what the GM may do with it. */
  #picked = "";

  /** @type {{top: string, height: string}|null} where the band stood */
  #band = null;

  get kind() {
    return /** @type {typeof PursuitApp} */ (this.constructor).KIND;
  }

  /** What it shows: the one under way, or the one being set up. */
  get now() {
    const c = pursuit();
    return c?.kind === this.kind ? c : null;
  }

  /** Begins setting one up. */
  setUp() {
    const rules = rulesValues();
    this.draft = /** @type {any} */ ({ ...contestFrom({ kind: this.kind, rows: people(), rounds: ROUNDS, act: int(rules.chaseAction), where: "test" }) });
    if (this.draft && this.kind === "race") this.draft.rows = this.draft.rows.map((r) => ({ ...r, side: "a" }));
    this.#picked = "";
  }

  /** What this seat means to spend, forgotten when another is up. */
  #mine(/** @type {Contest} */ c) {
    const of = `${c.kind}${c.round}${c.up}${c.rows.find((r) => r.id === c.up)?.key}`;
    if (this.#turn.of !== of) this.#turn = { ...NOTHING, of, mod: false, other: "" };
    return this.#turn;
  }

  /** The rows that go together as the lists draw them, one unit for each test. */
  #unit(/** @type {Contest} */ c, /** @type {Row} */ lead, /** @type {ReturnType<typeof sumOf>|null} */ sum) {
    const crew = crewOf(c, lead.id);
    const locked = isLocked(c, lead.id);
    return {
      id: lead.id, up: c.up === lead.id, done: lead.done && !this.draft, locked, links: crew.slice(1).map((_, i) => i), names: nameList(crew), gm: gm() && !c.over,
      linkSays: t(locked ? "Locked" : "Unlocked"),
      rows: crew.map((r) => this.#row(c, r, r.id === lead.id, c.up === lead.id ? sum : null)),
    };
  }

  /** One of them, in a list. */
  #row(/** @type {Contest} */ c, /** @type {Row} */ r, /** @type {boolean} */ first, /** @type {ReturnType<typeof sumOf>|null} */ sum) {
    const actor = actorOf(r);
    const item = abilityOf(actor, r.key);
    const color = groupColor(item ? groupOf(item) : "General");
    const p = pointsOf(r);
    const seen = sees(r);
    const malus = r.foe || actor?.type === "npc" ? malusOf(actor) : null;
    const whichOwn = () => {
      if (!sum) return 0;
      if (first) return sum.own;
      return p.extra ? 0 : Math.min(1, p.pool);
    };
    // the one who is up spends what is on the stack; each who goes along a point
    const own = whichOwn();
    const whichExtra = () => {
      if (!sum) return 0;
      return first ? sum.extra : Math.min(1, p.extra);
    };
    const extra = whichExtra();
    const kept = sum?.special && first && sum.special.poolId === malus?.id ? sum.special.cost : 0;
    const whichRank = () => {
      if (!first) return "";
      return !seen ? "?" : (r.rank ?? "–");
    };
    return {
      id: r.id, name: r.name, img: String(actor?.img ?? "icons/svg/mystery-man.svg"), first, foe: r.foe, picked: this.#picked === r.id, can: gm() && !c.over,
      side: this.#sideColor(r, actor), color, ability: r.ability, icon: this.#icon(item), seen, key: r.key,
      keys: !this.draft && isFresh(c) && !r.out && (gm() || (actor?.type === "pc" && actor.isOwner)) ? testsWith(actor) : null,
      pips: seen && (p.rating || p.pool) ? pipsHtml({ rating: p.rating, pool: p.pool, picked: own, color, label: t("Left", { ability: r.ability, n: p.pool - own, all: Math.max(p.rating, p.pool) }) }) : "",
      extra: seen && p.had ? pipsHtml({ rating: p.had, pool: p.extra, picked: extra, color, ring: paletteColor("foe"), label: t("Boosted", { ability: r.ability, n: p.extra - extra, all: p.had }) }) : "",
      extraSays: t("Boosted", { ability: r.ability, n: p.extra - extra, all: p.had }),
      none: seen && !p.rating && !p.pool && !p.had,
      malus: seen && malus?.max && !(isPooled(c) && poolHolder(c, r.side)?.id === r.id) ? pipsHtml({ rating: malus.max, pool: malus.value, picked: kept, color: paletteColor("foe"), label: t("Kept", { pool: malus.name, n: malus.value - kept, all: malus.max }) }) : "",
      malusSays: malus ? t("Kept", { pool: malus.name, n: malus.value - kept, all: malus.max }) : "",
      bolts: first && isBolting(c, r.id),
      next: first && r.next ? signed(r.next) : "", nextSays: t("NextHarder", { n: r.next }),
      eased: first && r.own ? String(r.own) : "", easedSays: t("NextEasier", { n: r.own }),
      did: first && c.kind !== "race" && r.done && r.last !== null ? t("By", { n: r.last }) : "",
      rank: whichRank(),
      track: c.kind === "race" && first ? this.#track(c, r) : null,
    };
  }

  #sideColor(/** @type {Row} */ r, /** @type {any} */ actor) {
    if (r.foe) return paletteColor("foe");
    return actor?.type === "pc" ? "" : paletteColor("ally");
  }

  #icon(/** @type {any} */ item) {
    const name = item ? groupOf(item) : "General";
    return iconHtml(getTable("abilityGroups").find((g) => g.name === name)?.icon);
  }

  /** The ability they all test with, and the ones the GM may pick for everyone. */
  #every(/** @type {Row[]} */ rows, /** @type {boolean} */ may) {
    const same = new Set(rows.map((r) => r.key)).size === 1 ? rows[0] : null;
    /** @type {Record<string, string>} */
    const keys = {};
    for (const r of rows) for (const key of Object.keys(testsWith(actorOf(r)))) keys[key] ??= abilityName(key, actorOf(r));
    return rows.length ? { key: same?.key ?? "", name: same?.ability ?? t("Several"), keys: may ? keys : null } : null;
  }

  /** How far the lines go. */
  #top(/** @type {Contest} */ c) {
    return Math.max(LEADS[0], c.goal, ...c.rows.filter((r) => !r.ride && !r.out).map(leadBy));
  }

  #scale(/** @type {Contest} */ c) {
    const top = this.#top(c);
    const whichStep = () => {
      if (top > LONG.wide) return STEPS.wide;
      return top > LONG.middling ? STEPS.middling : STEPS.fine;
    };
    const step = whichStep();
    return Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => ({ n: i * step, at: (i * step) / top }));
  }

  /** A lead as a line, with a dot where each round started. */
  #track(/** @type {Contest} */ c, /** @type {Row} */ r) {
    const top = this.#top(c);
    const lead = leadBy(r);
    return {
      lead, at: lead / top, label: t("LeadIs", { n: lead }), ticks: this.#scale(c), goal: c.goal ? c.goal / top : null,
      dots: startsOf(c, r).map(({ at, rounds }) => ({ at: at / top, two: rounds.length > 1, says: t("Started", { rounds: rounds.join(", "), n: at }) })),
    };
  }

  /** A side's heading: whose it is, and whether its Investigative point is still there this round. */
  #head(/** @type {Contest} */ c, /** @type {"a"|"b"} */ side) {
    const used = c.used[side];
    const heroes = c.rows.some((r) => r.side === side && !r.out && actorOf(r)?.type === "pc");
    const up = c.rows.find((r) => r.id === c.up);
    const pool = isPooled(c) ? this.#pool(c, side) : null;
    const pointSays = () => {
      if (!heroes || c.over || !int(rulesValues().generalSpendBonus)) return "";
      return used ? t("PointUsed", { name: used }) : t("PointLeft");
    };
    return { side, title: pool?.name ?? t(`Side.${side}`), pool, wins: this.#wins(c, side), turn: up?.side === side, point: pointSays(), used: Boolean(used) };
  }

  /** A side's own pool, between two of them. */
  #pool(/** @type {Contest} */ c, /** @type {"a"|"b"} */ side) {
    const r = poolHolder(c, side);
    if (!r) return null;
    const { name = "", value = 0, max = 0 } = malusOf(actorOf(r)) ?? {};
    const says = `${value}/${max}`;
    return { name: r.name, says: sees(r) ? says : "", pips: sees(r) ? pipsHtml({ rating: Math.max(value, max), pool: value, color: this.#sideColor(r, actorOf(r)) || paletteColor("ally"), label: `${name}: ${says}` }) : "" };
  }

  /** How a side wins: picked by the GM, and said to the rest where it is not the usual way. */
  #wins(/** @type {Contest} */ c, /** @type {"a"|"b"} */ side) {
    const { wins, at } = c.wins[side];
    return { side, wins, at, lead: wins === "lead", may: gm() && !c.over, ways: { "": t("Wins.usual"), "empty": t("Wins.empty"), "lead": t("Wins.lead") }, says: wins ? `${t(`Wins.${wins}`)}${wins === "lead" ? ` ${at}` : ""}` : "" };
  }

  /** Between two pools: who is ahead, and the tests that bring points back. */
  #between(/** @type {Contest} */ c) {
    if (!isPooled(c)) return null;
    const names = Object.fromEntries(/** @type {const} */ (["b", "a"]).map((s) => [s, poolHolder(c, s)?.name ?? t(`Side.${s}`)]));
    const side = sideLead(c, "a") >= 0 ? "a" : "b";
    const n = sideLead(c, side);
    const top = Math.max(LEADS[0], n, ...Object.values(c.wins).filter((w) => w.wins === "lead").map((w) => w.at));
    const r = poolHolder(c, side);
    return {
      at: n / top, says: n ? t("AheadBy", { name: names[side], n }) : t("Even"), color: (r && this.#sideColor(r, actorOf(r))) || paletteColor("ally"),
      ticks: Array.from({ length: Math.floor(top / STEPS.fine) + 1 }, (_, i) => ({ n: i * STEPS.fine, at: (i * STEPS.fine) / top })),
      names, back: c.back, made: c.made[c.back.of], may: gm() && !c.over, shown: gm() || c.back.after > 0,
    };
  }

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const base = await super._prepareContext(options);
    if (this.draft) return Object.assign(base, { setup: this.#setup(this.draft) });
    const c = this.now;
    if (!c) return base;
    const up = c.rows.find((r) => r.id === c.up) ?? null;
    const turn = this.#mine(c);
    const mine = up && actorOf(up)?.isOwner && (gm() || actorOf(up)?.type === "pc");
    // what others mean to spend is theirs to show
    const sum = up ? sumOf(c, up, mine ? turn : NOTHING) : null;
    const units = inOrder(c).map((r) => ({ side: r.side, rank: r.rank, seen: sees(r), unit: this.#unit(c, r, sum) }));
    const picked = c.rows.find((r) => r.id === this.#picked) ?? null;
    const runners = inOrder(c).filter((r) => r.side === "a");
    const chase = c.kind === "chase";
    const ranks = [...new Set(units.map((u) => u.rank))].sort((x, y) => (x ?? -1) - (y ?? -1)).map((rank) => {
      const at = units.filter((u) => u.rank === rank);
      return { rank: at.every((u) => !u.seen) ? "?" : (rank ?? "–"), says: rank === null && at.some((u) => u.seen) ? t("NoRank") : "", now: Boolean(up && at.some((u) => u.unit.up)), b: at.filter((u) => u.side === "b").map((u) => u.unit), a: at.filter((u) => u.side === "a").map((u) => u.unit) };
    });
    const turnOf = () => {
      if (!c.over && up) return mine ? this.#panel(c, up, /** @type {NonNullable<typeof sum>} */ (sum)) : { waits: t("IsUp", { names: nameList(crewOf(c, up.id)) }) };
      return null;
    };
    return Object.assign(base, {
      play: true, gm: gm(), chase, c, over: Boolean(c.over),
      says: chase ? t("ChaseRound", { n: c.round }) : t("RaceRound", { n: c.round }), rounds: c.rounds, minRounds: c.round,
      every: gm() && !c.over ? this.#every(c.rows.filter((r) => !r.out), isFresh(c)) : null,
      heads: chase ? { b: this.#head(c, "b"), a: this.#head(c, "a") } : null, ranks: chase ? ranks : [],
      units: chase ? [] : units.map((u) => u.unit), scale: chase ? [] : this.#scale(c),
      between: this.#between(c),
      out: this.#outOf(c), said: this.#said(c),
      picked: picked && gm() && !c.over ? this.#options(c, picked) : null,
      canScatter: chase && !c.over && !c.ask && runners.length > 1, canAsk: chase && !c.over && !c.ask,
      turn: turnOf(),
      ask: c.ask && gm() ? this.#asking(c) : null, waiting: Boolean(c.ask && !gm()),
      end: c.over ? this.#ending(c) : null,
    });
  }

  #said(/** @type {Contest} */ c) {
    return c.said.map((x) => t(`Said.${x.key}`, x.data));
  }

  /** Those out of it, each where they ended up. */
  #outOf(/** @type {Contest} */ c) {
    const face = (/** @type {Row} */ r) => ({ id: r.id, name: r.name, img: String(actorOf(r)?.img ?? "icons/svg/mystery-man.svg"), side: this.#sideColor(r, actorOf(r)), picked: this.#picked === r.id, can: gm() && !c.over });
    const of = (/** @type {string[]} */ ...why) => c.rows.filter((r) => r.out && why.includes(r.out.why));
    const held = (/** @type {Row} */ r) => c.rows.filter((x) => x.out?.why === "with" && leadOf(c, String(x.out.by)) === leadOf(c, r.id));
    return {
      title: t(c.kind === "chase" ? "Caught" : "Out"), nobody: !of("caught", "out").length,
      caught: of("caught", "out").map((r) => ({ ...face(r), bars: r.out?.why === "caught", by: held(r).map(face), says: held(r).length ? t("HeldBy", { names: nameList(held(r)) }) : "" })),
      behind: of("behind", "lost", "left").map(face), away: of("away").map(face),
    };
  }

  /** What the GM may do with the one picked. */
  #options(/** @type {Contest} */ c, /** @type {Row} */ r) {
    const chase = c.kind === "chase";
    const lead = c.rows.find((x) => x.id === leadOf(c, r.id)) ?? r;
    const crew = crewOf(c, r.id);
    const outWord = () => {
      if (chase) return r.side === "a" ? "IsCaught" : "FallsBehind";
      return "IsOut";
    };
    const whichWhy = () => {
      if (chase) return r.side === "a" ? "caught" : "behind";
      return "out";
    };
    return {
      id: r.id, name: r.name, out: Boolean(r.out), runs: chase && r.side === "a", why: whichWhy(), whySays: t(outWord()),
      mates: r.out ? [] : inOrder(c).filter((x) => x.id !== lead.id && (!chase || x.side === r.side)).map((x) => ({ id: x.id, says: t("GoesWith", { names: nameList(crewOf(c, x.id)) }) })),
      crewed: !r.out && crew.length > 1, now: !r.out && !lead.done && lead.id !== c.up && !c.ask, next: r.next, rank: r.rank ?? "", extra: r.extra, difficulty: r.difficulty, race: (!chase || isPooled(c)) && !r.out, only: t("Boost"), lead: leadBy(lead), leadId: lead.id,
    };
  }

  /** What whoever is up tests with. */
  #panel(/** @type {Contest} */ c, /** @type {Row} */ r, /** @type {NonNullable<ReturnType<typeof sumOf>>} */ sum) {
    const actor = actorOf(r);
    const hero = actor.type === "pc";
    const p = pointsOf(r);
    const crew = crewOf(c, r.id);
    const color = groupColor(abilityOf(actor, r.key) ? groupOf(abilityOf(actor, r.key)) : "General");
    const bonus = int(rulesValues().generalSpendBonus);
    const used = c.used[partyOf(c, r.id)] ?? "";
    const malus = gm() && !hero ? malusOf(actor) : null;
    // what a special picked for this test takes is spoken for
    const kept = (malus?.value ?? 0) - (sum.special && sum.special.poolId === malus?.id ? sum.special.cost : 0);
    const buys = leastFor(kept);
    const payers = crew.filter((x) => x.id !== r.id && pays(x));
    const { need } = sum;
    const board = words("Board");
    const points = hero && bonus ? /** @type {any[]} */ (actor.items.contents).filter((i) => i.type === "investigativeAbility" && int(i.system.pool) > 0).map((i) => ({ id: i.id, name: i.name, n: int(i.system.pool), color: itemColor(i), icon: this.#icon(i), on: this.#turn.point === i.id })) : [];
    // an Investigative point comes off what there is to meet, as it does on the board
    const point = points.find((x) => x.on);
    const specials = specialsFor(r).map((s) => ({ ...s, n: signed(s.n), on: sum.special?.id === s.id, says: s.cost ? t("SpecialCosts", { name: s.name, n: s.cost, pool: s.pool }) : s.name }));
    const needSays = () => {
      if (need <= 1) return board("Any");
      return need > FACES ? board("Never", { n: need - FACES }) : board("Needs", { n: need });
    };
    const doesWord = () => {
      if (c.kind === "race") return "Races";
      return r.side === "a" ? "Runs" : "Pursues";
    };
    return {
      foe: r.foe, side: this.#sideColor(r, actor), color, icon: this.#icon(abilityOf(actor, r.key)), ability: r.ability, img: actor.img, name: r.name, does: t(doesWord()),
      need: needSays(), faces: SHOWS.map((n) => ({ n, hit: n >= need })),
      stack: stackHtml({ name: r.ability, value: sum.spend, max: p.all, input: 'name="spend"', pile: 'data-action="roll" data-board' }), noPoints: !p.all, later: hero && optionOn("pointsAfter") ? t("PointsLater") : "",
      payers: payers.length ? t("PayToo", { names: nameList(payers) }) : "",
      convert: buys ? t("Convert", { pool: malus?.name ?? "", ability: r.ability, n: kept, cost: buys.cost, gives: buys.gives }) : "", cost: buys?.cost, malus: paletteColor("foe"),
      hero: hero && Boolean(bonus), bonus: signed(bonus), used: used ? t("PointUsed", { name: used }) : "", points, noPoint: !this.#turn.point,
      specials, noSpecial: !sum.special, blank: gm() && !hero ? specialsBlank(r).map((s) => ({ id: s.id, name: s.cost ? t("SpecialCosts", { name: s.name, n: s.cost, pool: s.pool }) : s.name, on: this.#turn.other === s.id })) : [], other: Boolean(this.#turn.other),
      start: r.difficulty, meet: sum.meet - (point ? bonus : 0), per: c.act, acts: otherActs(c), actsIn: c.where === "test" && Boolean(c.act),
      parts: [...[...sum.parts.filter((x) => !["acts", "mod"].includes(x.part)), ...sum.held].map((x) => ({ n: signed(int(x.n)), text: x.text.replace(/\s*[+−-]\d+$/u, "") })), ...(point ? [{ n: signed(-bonus), text: point.name }] : [])],
      mod: r.mod, showMod: Boolean(r.mod) || this.#turn.mod, gm: gm(),
      cannot: crew.filter((x) => x.id !== r.id && !pays(x)).map((x) => ({ id: x.id, says: t(r.side === "a" && c.kind === "chase" ? "Abandon" : "LeaveBehind", { name: x.name }) })),
      did: c.acts.map((a) => ({ ...a, says: t(a.won ? "Works" : "Fails", { what: a.text }), choices: { "": t("Does.none"), "harder": t("Does.harder"), "own": t("Does.own") } })),
    };
  }

  #asking(/** @type {Contest} */ c) {
    const a = /** @type {NonNullable<Contest["ask"]>} */ (c.ask);
    const [runners, pursuers] = [inOrder(c).filter((r) => r.side === "a"), inOrder(c).filter((r) => r.side === "b")];
    const of = (/** @type {Row[]} */ list) => list.map((r) => ({ id: r.id, name: nameList(crewOf(c, r.id)) }));
    if (a.what === "stay") return { stay: true, title: t("StayTitle", { name: nameList(c.rows.filter((r) => leadOf(c, r.id) === leadOf(c, a.id))) }), says: t("StaySays", { names: nameList(runners) }), who: of(pursuers) };
    if (a.what === "scatter") return { scatter: true, title: t("Scatter"), says: t("ScatterSays"), who: of(pursuers), runners: Object.fromEntries(of(runners).map((r) => [r.id, r.name])) };
    return { fight: true, title: t("Breaks"), says: t("BreaksSays") };
  }

  #ending(/** @type {Contest} */ c) {
    if (c.kind === "race") return { title: endingOf(c), tie: gm() && new Set(c.over?.map((id) => leadOf(c, id))).size > 1 };
    if (isPooled(c)) return { title: endingOf(c) };
    const caught = c.rows.filter((r) => r.side === "a" && r.out?.why === "caught");
    const losers = caught.length ? caught : c.rows.filter((r) => r.side === "b");
    const fights = gm() && (Boolean(c.fight) || c.choice === "fight");
    return {
      title: endingOf(c), choices: gm() && !c.fight ? { says: t("May", { names: nameList(losers) }), list: ["surrender", "fight", "hide", "talk"].map((k) => ({ k, says: t(`Choice.${k}`), on: c.choice === k })) } : null,
      fight: fights ? openFight(c, "plan") : null,
    };
  }

  /** The form the GM fills in before it starts. */
  #setup(/** @type {NonNullable<PursuitApp["draft"]>} */ d) {
    const race = d.kind === "race";
    const inside = /** @type {any} */ ({ ...d, rows: d.rows.filter((r) => r.in) });
    const list = (/** @type {string} */ side) => inOrder(inside).filter((r) => r.side === side).map((lead) => {
      const crew = crewOf(inside, lead.id);
      return {
        ...this.#unit(inside, lead, null), gm: true,
        rows: crew.map((r) => {
          const person = /** @type {Person} */ (d.rows.find((x) => x.id === r.id));
          const actor = actorOf(r);
          const malus = malusOf(actor);
          return { ...this.#row(inside, r, !r.ride, null), malus: "", keys: testsWith(actor), difficulty: r.difficulty, given: person.extra, foePool: actor.type === "npc", give: person.give, giveMax: malus?.value ?? 0, giveSays: malus ? t("Of", { n: malus.value, pool: malus.name }) + (malusGives(person.give, "general") === person.give ? "" : ` = ${malusGives(person.give, "general")}`) : "", rankIs: r.rank ?? "" };
        }),
      };
    });
    const [b, a] = [list("b"), list("a")];
    const picked = d.rows.find((r) => r.id === this.#picked);
    return {
      race, every: this.#every(inside.rows, true), only: t("Boost"), drag: t(race ? "DragRace" : "DragChase"), lists: race ? [{ side: "a", title: t("Racers"), units: a }] : [{ side: "b", title: t("Side.b"), units: b, wins: this.#wins(d, "b") }, { side: "a", title: t("Side.a"), units: a, wins: this.#wins(d, "a"), bolts: { "": game.i18n?.localize("SOTS-EXTRAS.Pick.Off"), ...Object.fromEntries(inside.rows.filter((/** @type {Row} */ r) => r.side === "a").map((/** @type {Row} */ r) => [r.id, r.name])) } }],
      bolt: d.bolt, rounds: d.rounds, act: d.act, where: d.where, wheres: { "test": t(race ? "Where.race" : "Where.chase"), "act": t("Where.act"), "": t("Where.none") },
      goal: race ? pickField({ label: t("WinsAt"), name: "goal", entries: entries(LEADS), value: pickOf(d.goal, LEADS) }) : "",
      trail: race ? "" : pickField({ label: t("LosesAt"), name: "trail", entries: entries(LOSSES), value: pickOf(d.trail, LOSSES) }),
      rest: d.rows.filter((r) => !r.in).map((r) => ({ id: r.id, name: r.name, img: actorOf(r)?.img, side: this.#sideColor(r, actorOf(r)), picked: r.id === this.#picked })),
      picked: picked ? { id: picked.id, name: picked.name, sides: (race ? ["a"] : ["b", "a"]).filter((s) => !picked.in || picked.side !== s).map((s) => ({ side: s, says: t(race ? "Enter" : `Put.${s}`) })), inside: picked.in, mates: !picked.in ? [] : inOrder(inside).filter((x) => x.id !== leadOf(inside, picked.id) && x.side === picked.side).map((x) => ({ id: x.id, says: t("GoesWith", { names: nameList(crewOf(inside, x.id)) }) })), crewed: picked.in && crewOf(inside, picked.id).length > 1 } : null,
      ready: race ? a.length > 1 : a.length > 0 && b.length > 0,
    };
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    // a link sits between the two it joins, however tall their rows are
    for (const link of /** @type {NodeListOf<HTMLElement>} */ (this.element.querySelectorAll(".sots-pursuit-link"))) {
      const above = /** @type {HTMLElement|undefined} */ (link.parentElement?.querySelectorAll(".sots-pursuit-who")[Number(link.style.getPropertyValue("--sots-extras-n"))]);
      if (above) link.style.top = `${above.offsetTop + above.offsetHeight - link.offsetHeight / 2}px`;
    }
    this.element.onchange = (/** @type {Event} */ event) => {
      void this.#onChange(/** @type {HTMLInputElement|HTMLSelectElement} */ (event.target));
    };
    for (const el of /** @type {NodeListOf<HTMLElement>} */ (this.element.querySelectorAll("[data-who][draggable=true]"))) el.ondragstart = (event) => event.dataTransfer?.setData("text/plain", JSON.stringify({ pursuit: el.dataset.who }));
    const over = (/** @type {DragEvent} */ event) => /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (event.target).closest("[data-who], [data-side], .sots-pursuit-board"));
    const main = /** @type {HTMLElement|null} */ (this.element.querySelector(".sots-pursuit-body"));
    if (main && gm()) {
      const mark = (/** @type {HTMLElement|null} */ on) => {
        for (const el of main.querySelectorAll(".is-over")) el.classList.toggle("is-over", el === on);
        on?.classList.add("is-over");
      };
      main.ondragover = (event) => {
        event.preventDefault();
        mark(over(event));
      };
      main.ondragleave = (event) => {
        if (!main.contains(/** @type {Node|null} */ (event.relatedTarget))) mark(null);
      };
      main.ondrop = (event) => {
        event.preventDefault();
        const on = over(event);
        mark(null);
        const { pursuit: id } = /** @type {any} */ (foundry.applications.ux.TextEditor.implementation.getDragEventData(event));
        if (id && on) void this.#dropped(String(id), on);
      };
    }
    this.#moveBand();
  }

  /** The band moves to whoever is up, and the race's list with it. */
  #moveBand() {
    const band = /** @type {HTMLElement|null} */ (this.element.querySelector(".sots-pursuit-band"));
    const at = /** @type {HTMLElement|null} */ (this.element.querySelector(".sots-pursuit-rank.is-now, .sots-pursuit-race .sots-pursuit-unit.is-up"));
    if (!band || !at) {
      this.#band = null;
      return;
    }
    const list = /** @type {HTMLElement} */ (band.parentElement);
    const head = /** @type {HTMLElement|null} */ (list.querySelector(".sots-pursuit-scale"))?.offsetHeight ?? 0;
    if (at.offsetTop - head < list.scrollTop) list.scrollTop = at.offsetTop - head;
    else if (at.offsetTop + at.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = at.offsetTop + at.offsetHeight - list.clientHeight;
    const to = { top: `${at.offsetTop}px`, height: `${at.offsetHeight}px` };
    Object.assign(band.style, to);
    if (this.#band && this.#band.top !== to.top && !matchMedia("(prefers-reduced-motion: reduce)").matches) band.animate([this.#band, to], { duration: 350, easing: "ease-in-out" });
    this.#band = to;
  }

  /** Changes who goes where, in what is set up or what is under way. */
  async #change(/** @type {(c: any) => any} */ change) {
    if (!this.draft) {
      await save(change);
      return;
    }
    this.draft = change(this.draft);
    await this.render();
  }

  #dropped(/** @type {string} */ id, /** @type {HTMLElement} */ on) {
    const to = on.dataset.who;
    if (to === id) return undefined;
    if (to && (!this.draft || this.draft.rows.find((r) => r.id === to)?.in)) return this.#along(id, to);
    const side = on.closest("[data-side]")?.getAttribute("data-side");
    if (this.draft && side !== null && side !== undefined) return this.#move(id, side);
    if (!this.draft) return this.#change((c) => (isLocked(c, id) ? c : settle(alone(c, id))));

    return undefined;
  }

  /** Puts someone on a side while it is set up, with all who are locked to them; "" takes them out. */
  #move(/** @type {string} */ id, /** @type {string} */ side) {
    return this.#change((c) => {
      const inside = { ...c, rows: c.rows.filter((/** @type {Person} */ r) => r.in) };
      const crew = side && isLocked(inside, id) ? crewOf(inside, id).map((r) => r.id) : [id];
      const from = crew.length > 1 ? c : alone(c, id);
      return { ...from, rows: from.rows.map((/** @type {Person} */ r) => (crew.includes(r.id) ? { ...r, in: Boolean(side), side: side || r.side } : r)) };
    });
  }

  #along(/** @type {string} */ id, /** @type {string} */ to) {
    return this.#change((c) => {
      if (!this.draft) return together(c, id, to);
      const onto = c.rows.find((/** @type {Row} */ r) => r.id === to);
      const inside = { ...c, rows: c.rows.filter((/** @type {Person} */ r) => r.in) };
      const crew = isLocked(inside, id) ? crewOf(inside, id).map((r) => r.id) : [id];
      const ready = { ...c, up: null, rows: c.rows.map((/** @type {Person} */ r) => (crew.includes(r.id) ? { ...r, in: true, side: onto.side } : r)) };
      const next = together({ ...ready, ask: { what: "fight" } }, id, to);
      return { ...next, ask: null };
    });
  }

  async #onChange(/** @type {HTMLInputElement|HTMLSelectElement} */ el) {
    const name = el.name || (el.dataset.field ?? "");
    const id = (el.closest("[data-row]")?.getAttribute("data-row") ?? "");
    const n = int(el.value);
    if (name === "spend") {
      this.#turn.spend = n;
      await this.render();
      return;
    }
    if (!this.draft && (name === "key" || (name === "every" && el.value))) {
      await testWith(id, el.value);
      return;
    }
    if (!gm()) return;
    if (el.dataset.pools) {
      await this.#onPools(el.dataset.pools, name, el.value);
      return;
    }
    if (this.draft) {
      await this.#onDraft(name, id, el.value);
      return;
    }
    if (name === "other") {
      this.#turn.other = el.value;
      return;
    }
    if (name === "adds") {
      await this.#onAdds(n);
      return;
    }
    const row = (/** @type {Partial<Row>} */ change, /** @type {string} */ of = id) => save((c) => settle({ ...c, rows: c.rows.map((r) => (r.id === of ? { ...r, ...change } : r)) }));
    const up = (pursuit()?.up ?? "");
    if (name === "difficulty") await row({ difficulty: Math.max(0, n) }, id || up);
    else if (name === "mod") await row({ mod: n }, up);
    else if (name === "next") await row({ next: n });
    else if (name === "rank") await row({ rank: el.value.trim() === "" ? null : Math.max(0, n) });
    else if (name === "extra") await save((c) => ({ ...c, rows: c.rows.map((r) => (r.id === id ? { ...r, extra: Math.max(0, n), had: Math.max(r.had, n) } : r)) }));
    else if (name === "lead") await save((c) => leadSet(c, id, n));
    else if (name === "rounds") await save((c) => ({ ...c, rounds: Math.max(c.round, n) }));
    else if (name === "does" || name === "by") await save((c) => ({ ...c, acts: c.acts.map((a) => (a.id === el.dataset.act ? { ...a, [name]: name === "by" ? n : el.value } : a)) }));
  }

  /** How a side wins, or what the count of tests between two pools does. */
  #onPools(/** @type {string} */ what, /** @type {string} */ name, /** @type {string} */ value) {
    const n = Math.max(0, int(value));
    return this.#change((c) => {
      const withTyped = () => {
        if (what === "back") return { ...c, back: { ...c.back, [name]: ["of", "to"].includes(name) ? value : n } };
        return what === "made"
          ? { ...c, made: { ...c.made, [c.back.of]: n } }
          : { ...c, wins: { ...c.wins, [what]: { ...c.wins[what], ...(name === "wins" ? { wins: value, at: c.wins[what].at || LEADS[1] } : { at: n }) } } };
      };
      const next = withTyped();
      return this.draft ? next : settle(next);
    });
  }

  /** What a special adds goes on the foe's own special, which is offered from then on. */
  async #onAdds(/** @type {number} */ n) {
    const c = pursuit();
    const r = c?.rows.find((x) => x.id === c.up);
    const id = this.#turn.other;
    if (!r || !id || n <= 0) return;
    const item = actorOf(r)?.items.get(id);
    // a row for it that says no number takes it, else a new one
    const rows = item ? doesOf(item) : [];
    const at = rows.findIndex((d) => d.stat === "chase" && !d.n);
    await item?.update({ "system.does": at === -1 ? [...rows, wholeRow({ stat: "chase", n })] : rows.map((d, i) => (i === at ? { ...d, n } : d)) });
    Object.assign(this.#turn, { special: id, other: "" });
    await this.render();
  }

  async #onDraft(/** @type {string} */ name, /** @type {string} */ id, /** @type {string} */ value) {
    const d = /** @type {NonNullable<PursuitApp["draft"]>} */ (this.draft);
    const n = Math.max(0, int(value));
    const onTo = (/** @type {Person} */ r) => ({ ...r, ...testing(actorOf(r), value), ...(boosted(r) ? { extra: boostOf(actorOf(r), value) } : {}) });
    if (name === "every") d.rows = d.rows.map((r) => (value && r.key !== value && value in testsWith(actorOf(r)) ? onTo(r) : r));
    else if (id) {
      d.rows = d.rows.map((r) => {
        if (r.id !== id) return r;
        const actor = actorOf(r);
        if (name === "key") return onTo(r);
        if (name === "rank") return { ...r, rank: value.trim() === "" ? null : n };
        if (name === "give") return { ...r, give: Math.min(n, malusOf(actor)?.value ?? 0) };
        return ["difficulty", "extra"].includes(name) ? { ...r, [name]: n } : r;
      });
    } else if (/^(?:goal|trail)/u.test(name)) {
      const [key] = name.split(".", 1);
      const got = Object.fromEntries([.../** @type {NodeListOf<HTMLInputElement|HTMLSelectElement>} */ (this.element.querySelectorAll(`[name^="${key}"]`))].map((x) => [x.name, x.value]));
      const pick = readPick(got, key, entries(key === "goal" ? LEADS : LOSSES));
      // a custom number is typed next
      if (name === key && pick?.id === "custom") return;
      Object.assign(d, { [key]: Math.max(0, pick?.n ?? 0) });
    } else if (["rounds", "act"].includes(name)) Object.assign(d, { [name]: name === "rounds" ? Math.max(1, n) : n });
    else if (["bolt", "where"].includes(name)) Object.assign(d, { [name]: value });
    await this.render();
  }

  static #who(/** @type {HTMLElement} */ target) {
    return (target.dataset.id ?? target.closest("[data-row]")?.getAttribute("data-row") ?? "");
  }

  /** @this {PursuitApp} */
  static async #onBegin() {
    const d = this.draft;
    if (!d || !gm()) return;
    const inside = d.rows.filter((r) => r.in);
    // what a foe spends on a boost leaves its pool now
    const rows = [];
    for (const r of inside) {
      // no more than buys a whole point
      const give = malusUsed(r.give, "general");
      const got = r.extra + (give ? await boost(r, give) : 0);
      if (boosted(r)) await setBoost(actorOf(r), r.key, got);
      rows.push({ ...r, extra: got, had: got });
    }
    this.draft = null;
    this.#picked = "";
    await keep(started({ ...d, rows }));
  }

  /** @this {PursuitApp} */
  static async #onPick(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    if (!gm()) return;
    const id = PursuitApp.#who(target);
    this.#picked = this.#picked === id ? "" : id;
    await this.render();
  }

  /** @this {PursuitApp} */
  static async #onLink(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    if (gm()) await this.#change((c) => locking(c, String(target.dataset.id)));
  }

  /** @this {PursuitApp} */
  static async #onRoll() {
    const c = this.now;
    if (c?.up) await rollFor(c.up, { ...this.#mine(c) });
  }

  /** @this {PursuitApp} */
  static async #onPoint(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    this.#turn.point = (target.dataset.id ?? "");
    await this.render();
  }

  /** @this {PursuitApp} */
  static async #onSpecial(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    this.#turn.special = (target.dataset.id ?? "");
    await this.render();
  }

  static async #onMore(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    if (gm()) await save((c) => ({ ...c, more: Math.max(-c.acts.length, c.more + int(target.dataset.n)) }));
  }

  /** @this {PursuitApp} */
  static async #onModifier() {
    this.#turn.mod = true;
    await this.render();
    /** @type {HTMLElement|null} */ (this.element.querySelector("[name=mod]"))?.focus();
  }

  /** @this {PursuitApp} */
  static async #onOther(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    this.#turn.other = (target.dataset.id ?? "");
    await this.render();
    /** @type {HTMLElement|null} */ (this.element.querySelector("[name=adds]"))?.focus();
  }

  /** @this {PursuitApp} */
  static async #onConvert(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const up = this.now?.up;
    if (up) await convert(up, Number(target.dataset.n));
  }

  static async #onLeave(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    await leaveBehind(PursuitApp.#who(target));
  }

  /** @this {PursuitApp} */
  static async #onPlace(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    if (!gm()) return;
    const id = PursuitApp.#who(target);
    this.#picked = "";
    if (this.draft) {
      await this.#move(id, (target.dataset.to ?? ""));
      return;
    }
    await save((c) => placed(c, id, /** @type {import("./chase-math.mjs").Why|""} */ (target.dataset.why ?? "")));
  }

  /** @this {PursuitApp} */
  static async #onAlong(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    if (!gm()) return;
    const id = this.#picked;
    this.#picked = "";
    await this.#along(id, String(target.dataset.id));
  }

  /** @this {PursuitApp} */
  static async #onAlone() {
    if (!gm()) return;
    const id = this.#picked;
    this.#picked = "";
    await this.#change((c) => (this.draft ? alone(c, id) : settle(alone(c, id))));
  }

  /** @this {PursuitApp} */
  static async #onNow() {
    if (!gm()) return;
    const id = this.#picked;
    this.#picked = "";
    await save((c) => goesNow(c, id));
  }

  static async #onStay(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    if (gm()) await save((c) => stays(c, (target.dataset.id ?? "")));
  }

  static async #onAsk(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    if (!gm()) return;
    const what = target.dataset.what;
    await save((c) => ({ ...c, ask: what === "scatter" || what === "fight" ? { what } : null }));
  }

  /** @this {PursuitApp} */
  static async #onScatter() {
    if (!gm()) return;
    const followed = [.../** @type {NodeListOf<HTMLSelectElement>} */ (this.element.querySelectorAll("select[data-follows]"))].map((el) => el.value);
    await save((c) => scattered(c, followed));
  }

  static async #onRace() {
    if (gm()) await save((c) => toRace(c, ROUNDS));
  }

  static async #onBroke(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    if (gm()) await save((c) => ended(c, /** @type {"a"|"b"|"none"} */ (target.dataset.side)));
  }

  static async #onAgain() {
    if (gm()) await save((c) => oneMore(c));
  }

  static async #onChoose(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    if (gm()) await save((c) => ({ ...c, choice: c.choice === target.dataset.k ? "" : String(target.dataset.k) }));
  }

  /** @this {PursuitApp} */
  static async #onFight() {
    const c = this.now;
    if (!c || !gm()) return;
    const at = Object.fromEntries([.../** @type {NodeListOf<HTMLSelectElement>} */ (this.element.querySelectorAll("select[data-range]"))].map((el) => [String(el.dataset.range), int(el.value)]));
    if (await openFight(c, "open", at)) await keep(null);
  }

  static async #onEnd() {
    if (gm()) await save((c) => ended(c));
  }

  static async #onPutAway() {
    if (gm()) await keep(null);
  }

  /** @override */
  _onClose(/** @type {any} */ options) {
    void super._onClose(options);
    this.draft = null;
  }
}

const PARTS = ["who", "foot", "turn", "setup", "every"].map((x) => `modules/${MODULE_ID}/templates/pursuit-${x}.hbs`);

/** The chase's tool. */
export class ChaseApp extends PursuitApp {
  static KIND = /** @type {const} */ ("chase");
  static DEFAULT_OPTIONS = /** @type {any} */ ({ id: "sots-extras-chase", classes: ["sots-pursuit-chase"], window: { title: "SOTS-EXTRAS.Pursuit.Chase", icon: "fa-solid fa-person-running" } });
  static PARTS = { main: { template: `modules/${MODULE_ID}/templates/pursuit-chase.hbs`, templates: PARTS } };
}

/** The race's tool. */
export class RaceApp extends PursuitApp {
  static KIND = /** @type {const} */ ("race");
  static DEFAULT_OPTIONS = /** @type {any} */ ({ id: "sots-extras-race", classes: ["sots-pursuit-racing"], window: { title: "SOTS-EXTRAS.Pursuit.Race", icon: "fa-solid fa-flag-checkered" } });
  static PARTS = { main: { template: `modules/${MODULE_ID}/templates/pursuit-race.hbs`, templates: PARTS } };
}

const APPS = { chase: ChaseApp, race: RaceApp };
const shown = (/** @type {"chase"|"race"} */ kind) => /** @type {PursuitApp|undefined} */ (/** @type {unknown} */ (foundry.applications.instances.get(`sots-extras-${kind}`)));

/**
 * Opens the tool: on the one under way, or for the GM to set one up.
 * @param {"chase"|"race"} kind
 */
export async function openPursuit(kind) {
  let app = shown(kind);
  if (!app?.now && !app?.draft && pursuit()?.kind !== kind) {
    if (!gm()) return;
    if (pursuit()) {
      void ui.notifications?.info(t("OneAtATime"));
      return;
    }
    // the window of one just ended may still be closing, and would take the new one with it
    await app?.close();
    app = new APPS[kind]();
    app.setUp();
  }
  app ??= new APPS[kind]();
  await app.render({ force: true });
}

/** @type {Set<string>} the kinds this seat was shown the one under way of */
const seen = new Set();

/** What is kept changed: the right window follows on every seat. */
function follow() {
  const c = pursuit();
  for (const kind of /** @type {const} */ (["chase", "race"])) {
    const app = shown(kind);
    // a seat that put it away keeps it so until the next one
    if (c?.kind === kind) {
      if (app || !seen.has(kind)) void (app ?? new APPS[kind]()).render({ force: true });
      seen.add(kind);
    } else {
      seen.delete(kind);
      if (app && !app.draft) void app.close();
    }
  }
}

export function registerPursuitApps() {
  const draw = foundry.utils.debounce(() => {
    for (const kind of /** @type {const} */ (["chase", "race"])) if (shown(kind)?.rendered) void shown(kind)?.render();
  }, SOON);
  Hooks.once("ready", () => {
    if (pursuit()) follow();
  });
  for (const hook of ["createSetting", "updateSetting"]) {
    Hooks.on(/** @type {any} */ (hook), (/** @type {any} */ setting) => {
      if (setting.key === `${MODULE_ID}.${SETTING}`) follow();
      else if (setting.key === `${MODULE_ID}.${FOE_SEEN}`) draw();
    });
  }
  // points spent on a sheet show here too
  for (const hook of ["updateActor", "updateItem", "createItem", "deleteItem", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) Hooks.on(/** @type {any} */ (hook), draw);
}
