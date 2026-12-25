/**
 * What the chase's window and the race's show, read off the contest and
 * what this seat has picked in it: nothing here changes anything.
 * chase-app.mjs draws it and hears its buttons.
 */
import { pickField } from "../pick.mjs";
import { groupColor, groupOf, itemColor } from "../sheet/ability-groups.mjs";
import { iconHtml } from "../sheet/icons.mjs";
import { signed } from "../sheet/how-math.mjs";
import { pipsHtml } from "../sheet/pips.mjs";
import { stackHtml } from "../sheet/stack.mjs";
import { crewOf, inOrder, isBolting, isFresh, isLocked, isPooled, leadBy, leadOf, losersOf, otherActs, partyOf, leadLine, saysLeads, startsOf, stillStands } from "./chase-math.mjs";
import { abilityName, abilityOf, actorOf, boosted, endingOf, leastFor, nameList, pays, pointsOf, poolHolder, specialsBlank, specialsFor, sumOf, testsWith } from "./chase.mjs";
import { openFight } from "./chase-fight.mjs";
import { malusGives, malusOf } from "./malus.mjs";
import { optionOn } from "./options.mjs";
import { rulesValues } from "./rules.mjs";
import { seesFoe } from "./sees.mjs";
import { getTable, paletteColor } from "./table-store.mjs";
import { words } from "../text.mjs";
import { int, FACES } from "../numbers.mjs";
import { SHOWS } from "../sheet/board-parts.mjs";

/** @typedef {import("./chase-math.mjs").Contest} Contest */
/** @typedef {import("./chase-math.mjs").Row} Row */
/** @typedef {import("./chase.mjs").Turn} Turn */
/** @typedef {ReturnType<typeof sumOf>} Sum */
/** @typedef {Row & {in: boolean, give: number}} Person someone who may be in it; give: points of a foe's own pool to spend on a boost */
/** @typedef {Omit<Contest, "rows"> & {rows: Person[]}} Draft one being set up */
/** @typedef {{setUp: boolean, picked: string, turn: Turn & {mod: boolean, other: string}, from: string[], rounds: number}} Look whether it is being set up, whose row is picked, what this seat means to spend, what to say of the beat it was filled in from, and the rounds typed for a race made of a chase */

const t = words("Pursuit");
const board = words("Board");
/** Whether this seat is the GM's. */
export const gm = () => Boolean(game.user?.isGM);
/** How far the track is drawn at least. */
const DRAWN = 10;
/** The steps between the lines of the track, and how long it is before the wider ones. */
const STEPS = { fine: 5, middling: 10, wide: 20 };
const LONG = { middling: 30, wide: 60 };
/** A lead or a loss is Off or the GM's own number: a book that names one says it in its scene. */
const pickOf = (/** @type {number} */ n) => (n ? { id: "custom", name: "", n } : "");
/** @type {Turn} */
export const NOTHING = { spend: 0, point: "", special: "" };

/** Whether this user may see what a foe has besides its tracks. */
const sees = (/** @type {Row} */ r) => seesFoe(actorOf(r), "malus");

/** The rows that go together as the lists draw them, one unit for each test. */
export function unitOf(/** @type {Look} */ look, /** @type {Contest} */ c, /** @type {Row} */ lead, /** @type {Sum|null} */ sum) {
  const crew = crewOf(c, lead.id);
  const locked = isLocked(c, lead.id);
  return {
    id: lead.id, up: c.up === lead.id, done: lead.done && !look.setUp, locked, links: crew.slice(1).map((_, i) => i), names: nameList(crew), gm: gm() && !c.over,
    linkSays: t(locked ? "Locked" : "Unlocked"),
    rows: crew.map((r) => rowOf(look, c, r, r.id === lead.id, c.up === lead.id ? sum : null)),
  };
}

/**
 * What a row's points show: the ability's own, a boost's, and what a foe has to spend besides.
 * @param {Contest} c
 * @param {Row} r
 * @param {boolean} first
 * @param {Sum|null} sum
 * @param {string} color
 */
function pointsShown(c, r, first, sum, color) {
  const actor = actorOf(r);
  const p = pointsOf(r);
  const seen = sees(r);
  const malus = r.foe || actor?.type === "npc" ? malusOf(actor) : null;
  const { own, extra, kept } = spentBy(r, first, sum, malus);
  const all = Math.max(p.rating, p.pool);
  const boostSays = t("Boosted", { ability: r.ability, n: p.extra - extra, all: p.had });
  const malusSays = malus ? t("Kept", { pool: malus.name, n: malus.value - kept, all: malus.max }) : "";
  // a side's own pool stands in its heading
  const inHead = isPooled(c) && poolHolder(c, r.side)?.id === r.id;
  return {
    pips: seen && (p.rating || p.pool) ? pipsHtml({ rating: p.rating, pool: p.pool, picked: own, color, label: t("Left", { ability: r.ability, n: p.pool - own, all }) }) : "",
    extra: seen && p.had ? pipsHtml({ rating: p.had, pool: p.extra, picked: extra, color, ring: boosted(r) ? paletteColor("foe") : "", label: boostSays }) : "",
    extraSays: boostSays,
    none: seen && !p.rating && !p.pool && !p.had,
    malus: seen && malus?.max && !inHead ? pipsHtml({ rating: malus.max, pool: malus.value, picked: kept, color: paletteColor("foe"), label: malusSays }) : "",
    malusSays,
  };
}

/**
 * What a row means to spend: the one who is up what is on the stack, each who goes along a point.
 * @param {Row} r
 * @param {boolean} first
 * @param {Sum|null} sum
 * @param {{id: string}|null} malus
 */
function spentBy(r, first, sum, malus) {
  if (!sum) return { own: 0, extra: 0, kept: 0 };
  const p = pointsOf(r);
  if (first) return { own: sum.own, extra: sum.extra, kept: sum.special && sum.special.poolId === malus?.id ? sum.special.cost : 0 };
  return { own: p.extra ? 0 : Math.min(1, p.pool), extra: Math.min(1, p.extra), kept: 0 };
}

/** What stands on the first row of a unit alone. */
function firstShown(/** @type {Contest} */ c, /** @type {Row} */ r) {
  const race = c.kind === "race";
  return {
    bolts: isBolting(c, r.id),
    next: r.next ? signed(r.next) : "",
    eased: r.own ? String(r.own) : "",
    did: !race && r.done && r.last !== null ? t("By", { n: r.last }) : "",
    rank: sees(r) ? (r.rank ?? "–") : "?",
    track: race ? trackOf(c, r) : null,
  };
}

/** One of them, in a list. */
function rowOf(/** @type {Look} */ look, /** @type {Contest} */ c, /** @type {Row} */ r, /** @type {boolean} */ first, /** @type {Sum|null} */ sum) {
  const actor = actorOf(r);
  const item = abilityOf(actor, r.key);
  const color = groupColor(item ? groupOf(item) : "General");
  const may = !look.setUp && isFresh(c) && !r.out && (gm() || (actor?.type === "pc" && actor.isOwner));
  return {
    id: r.id, name: r.name, img: String(actor?.img ?? "icons/svg/mystery-man.svg"), first, foe: r.foe, picked: look.picked === r.id, can: gm() && !c.over,
    side: sideColor(r, actor), color, ability: r.ability, icon: iconOf(item), seen: sees(r), key: r.key,
    keys: may ? testsWith(actor) : null,
    ...pointsShown(c, r, first, sum, color),
    nextSays: t("NextHarder", { n: r.next }), easedSays: t("NextEasier", { n: r.own }),
    ...(first ? firstShown(c, r) : { bolts: false, next: "", eased: "", did: "", rank: "", track: null }),
  };
}

function sideColor(/** @type {Row} */ r, /** @type {any} */ actor) {
  if (r.foe) return paletteColor("foe");
  return actor?.type === "pc" ? "" : paletteColor("ally");
}

function iconOf(/** @type {any} */ item, bare = false) {
  const name = item ? groupOf(item) : "General";
  const row = getTable("abilityGroups").find((g) => g.name === name);
  return iconHtml(row?.icon, bare ? "" : row?.color);
}

/** The ability they all test with, and the ones the GM may pick for everyone. */
export function everyOf(/** @type {Row[]} */ rows, /** @type {boolean} */ may) {
  const same = new Set(rows.map((r) => r.key)).size === 1 ? rows[0] : null;
  /** @type {Record<string, string>} */
  const keys = {};
  for (const r of rows) for (const key of Object.keys(testsWith(actorOf(r)))) keys[key] ??= abilityName(key, actorOf(r));
  return rows.length ? { key: same?.key ?? "", name: same?.ability ?? t("Several"), keys: may ? keys : null } : null;
}

/** How far the lines go. */
function topOf(/** @type {Contest} */ c) {
  return Math.max(DRAWN, c.goal, ...c.rows.filter((r) => !r.ride && !r.out).map(leadBy));
}

/** The numbers along the lines. */
export function scaleOf(/** @type {Contest} */ c) {
  const top = topOf(c);
  const step = stepOf(top);
  return Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => ({ n: i * step, at: (i * step) / top }));
}

/** A lead as a line, with a dot where each round started. */
function trackOf(/** @type {Contest} */ c, /** @type {Row} */ r) {
  const top = topOf(c);
  const lead = leadBy(r);
  return {
    lead, at: lead / top, label: t("LeadIs", { n: lead }), ticks: scaleOf(c), goal: c.goal ? c.goal / top : null,
    dots: startsOf(c, r).map(({ at, rounds }) => ({ at: at / top, two: rounds.length > 1, says: t("Started", { rounds: rounds.join(", "), n: at }) })),
  };
}

/** A side's heading: whose it is, and whether its Investigative point is still there this round. */
export function headOf(/** @type {Contest} */ c, /** @type {"a"|"b"} */ side) {
  const used = c.used[side];
  const heroes = c.rows.some((r) => r.side === side && !r.out && actorOf(r)?.type === "pc");
  const up = c.rows.find((r) => r.id === c.up);
  const pool = isPooled(c) ? poolOf(c, side) : null;
  const pointSays = () => {
    if (!heroes || c.over || !int(rulesValues().generalSpendBonus)) return "";
    return used ? t("PointUsed", { name: used }) : t("PointLeft");
  };
  return { side, title: pool?.name ?? t(`Side.${side}`), pool, wins: winsOf(c, side), turn: up?.side === side, point: pointSays(), used: Boolean(used) };
}

/** A side's own pool, between two of them. */
function poolOf(/** @type {Contest} */ c, /** @type {"a"|"b"} */ side) {
  const r = poolHolder(c, side);
  if (!r) return null;
  const { name = "", value = 0, max = 0 } = malusOf(actorOf(r)) ?? {};
  const says = `${value}/${max}`;
  return { name: r.name, says: sees(r) ? says : "", pips: sees(r) ? pipsHtml({ rating: Math.max(value, max), pool: value, color: sideColor(r, actorOf(r)) || paletteColor("ally"), label: `${name}: ${says}` }) : "" };
}

/** How a side wins: picked by the GM, and said to the rest where it is not the usual way. */
function winsOf(/** @type {Contest} */ c, /** @type {"a"|"b"} */ side) {
  const { wins, at, beaten = "" } = c.wins[side];
  const others = c.rows.filter((r) => r.side !== side && (!("in" in r) || r.in));
  const foe = wins === "empty" ? others.find((r) => r.id === beaten) : undefined;
  return { side, wins, at: at || "", lead: wins === "lead", empty: wins === "empty", beaten: foe?.id ?? "", beats: { "": t("Wins.nobody"), ...Object.fromEntries(others.map((r) => [r.id, r.name])) }, may: gm() && !c.over, ways: { "": t("Wins.usual"), "empty": t("Wins.empty"), "lead": t("Wins.lead") }, says: wins ? `${t(`Wins.${wins}`)}${wins === "lead" && at ? ` ${at}` : ""}${foe ? ` ${t("Wins.andBeaten", { name: foe.name })}` : ""}` : "" };
}

/** How far apart the numbers along a line of this length stand. */
const stepOf = (/** @type {number} */ top) => {
  if (top > LONG.wide) return STEPS.wide;
  return top > LONG.middling ? STEPS.middling : STEPS.fine;
};

/** Where a side wins by its lead: how far along each such side is, and what the two ends of its way are. */
export function leadBar(/** @type {Contest} */ c) {
  const line = leadLine(c, stepOf);
  if (!line) return null;
  const end = (/** @type {"a"|"b"} */ side, /** @type {string} */ says) => ({ says, how: winsOf(c, side).says || t("Wins.usual") });
  return {
    ticks: line.ticks, b: end("b", t("Caught")), a: end("a", t("GotAway")),
    runs: line.runs.map((run) => {
      const r = poolHolder(c, run.side);
      return { ...run, says: t("LeadOf", { name: r?.name ?? t(`Side.${run.side}`), n: run.n, at: c.wins[run.side].at }), color: (r && sideColor(r, actorOf(r))) || paletteColor("ally") };
    }),
  };
}

/** Between two pools: the tests that bring points back, for the GM to set, before the start too, and the rest to know. */
export function betweenOf(/** @type {Contest} */ c) {
  if (!isPooled(c) || !(gm() || c.back.after > 0)) return null;
  const names = Object.fromEntries(/** @type {const} */ (["b", "a"]).map((s) => [s, poolHolder(c, s)?.name ?? t(`Side.${s}`)]));
  return { names, back: c.back, made: c.made[c.back.of], may: gm() && !c.over };
}

/** What was said of it, line by line. */
export function saidOf(/** @type {Contest} */ c) {
  return c.said.map((x) => t(`Said.${x.key}`, x.data));
}

/** Those out of it, each where they ended up. */
export function outsOf(/** @type {Look} */ look, /** @type {Contest} */ c) {
  const face = (/** @type {Row} */ r) => ({ id: r.id, name: r.name, img: String(actorOf(r)?.img ?? "icons/svg/mystery-man.svg"), side: sideColor(r, actorOf(r)), picked: look.picked === r.id, can: gm() && !c.over });
  const of = (/** @type {string[]} */ ...why) => c.rows.filter((r) => r.out && why.includes(r.out.why));
  const held = (/** @type {Row} */ r) => c.rows.filter((x) => x.out?.why === "with" && leadOf(c, String(x.out.by)) === leadOf(c, r.id));
  return {
    title: t(c.kind === "chase" ? "Caught" : "Out"), nobody: !of("caught", "out").length,
    caught: of("caught", "out").map((r) => ({ ...face(r), bars: r.out?.why === "caught", by: held(r).map(face), says: held(r).length ? t("HeldBy", { names: nameList(held(r)) }) : "" })),
    behind: of("behind", "lost", "left").map(face), away: of("away").map(face),
  };
}

/** What the GM may do with the one picked. */
export function optionsOf(/** @type {Contest} */ c, /** @type {Row} */ r) {
  const chase = c.kind === "chase";
  const lead = c.rows.find((x) => x.id === leadOf(c, r.id)) ?? r;
  const crew = crewOf(c, r.id);
  const outWord = () => {
    if (isPooled(c)) return "IsBeaten";
    if (chase) return r.side === "a" ? "IsCaught" : "FallsBehind";
    return "IsOut";
  };
  const whichWhy = () => {
    if (isPooled(c)) return "out";
    if (chase) return r.side === "a" ? "caught" : "behind";
    return "out";
  };
  return {
    id: r.id, name: r.name, out: Boolean(r.out), runs: chase && r.side === "a", why: whichWhy(), whySays: t(outWord()),
    mates: r.out ? [] : inOrder(c).filter((x) => x.id !== lead.id && (!chase || x.side === r.side)).map((x) => ({ id: x.id, says: t("GoesWith", { names: nameList(crewOf(c, x.id)) }) })),
    crewed: !r.out && crew.length > 1, now: !r.out && !lead.done && lead.id !== c.up && !c.ask, next: r.next, rank: r.rank ?? "", extra: r.extra, difficulty: r.difficulty, race: (!chase || isPooled(c)) && !r.out, only: t("Boost"), lead: leadBy(lead), leadId: lead.id,
  };
}

/** What the die must show, in words. */
const needSays = (/** @type {number} */ need) => {
  if (need <= 1) return board("Any");
  return need > FACES ? board("Never", { n: need - FACES }) : board("Needs", { n: need });
};

/** What whoever is up does. */
const doesWord = (/** @type {Contest} */ c, /** @type {Row} */ r) => {
  if (c.kind === "race") return "Races";
  return r.side === "a" ? "Runs" : "Pursues";
};

/** The Investigative points a hero may put on the test. */
const pointsFor = (/** @type {any} */ actor, /** @type {string} */ on) => /** @type {any[]} */ (actor.items.contents).filter((i) => i.type === "investigativeAbility" && int(i.system.pool) > 0).map((i) => ({ id: i.id, name: i.name, n: int(i.system.pool), color: itemColor(i), icon: iconOf(i), on: on === i.id }));

const specialName = (/** @type {{name: string, cost: number, pool: string}} */ s) => (s.cost ? t("SpecialCosts", { name: s.name, n: s.cost, pool: s.pool }) : s.name);

/**
 * A foe's own points, turned into the ability's.
 * @param {Row} r
 * @param {Sum} sum
 * @param {{id: string, name: string, value: number}|null} malus
 */
function convertOf(r, sum, malus) {
  if (!malus) return { convert: "", cost: undefined };
  // what a special picked for this test takes is spoken for
  const kept = malus.value - (sum.special?.poolId === malus.id ? sum.special.cost : 0);
  const buys = leastFor(kept);
  return { convert: buys ? t("Convert", { pool: malus.name, ability: r.ability, n: kept, cost: buys.cost, gives: buys.gives }) : "", cost: buys?.cost };
}

/** What there is to meet, and each thing it is made of. An Investigative point comes off it, as it does on the board. */
function meetOf(/** @type {Sum} */ sum, /** @type {{name: string}|undefined} */ point, /** @type {number} */ bonus) {
  const parts = [...sum.parts.filter((x) => !["acts", "mod"].includes(x.part)), ...sum.held].map((x) => ({ n: signed(int(x.n)), text: x.text.replace(/\s*[+−-]\d+$/u, "") }));
  return point ? { meet: sum.meet - bonus, parts: [...parts, { n: signed(-bonus), text: point.name }] } : { meet: sum.meet, parts };
}

/** What whoever is up tests with. */
export function panelOf(/** @type {Look} */ look, /** @type {Contest} */ c, /** @type {Row} */ r, /** @type {Sum} */ sum) {
  const actor = actorOf(r);
  const hero = actor.type === "pc";
  const p = pointsOf(r);
  const others = crewOf(c, r.id).filter((x) => x.id !== r.id);
  const item = abilityOf(actor, r.key);
  const bonus = int(rulesValues().generalSpendBonus);
  const used = c.used[partyOf(c, r.id)] ?? "";
  const payers = others.filter((x) => pays(x));
  const points = hero && bonus ? pointsFor(actor, look.turn.point) : [];
  const { need } = sum;
  return {
    foe: r.foe, side: sideColor(r, actor), color: groupColor(item ? groupOf(item) : "General"), icon: iconOf(item, true), ability: r.ability, img: actor.img, name: r.name, does: t(doesWord(c, r)),
    need: needSays(need), faces: SHOWS.map((n) => ({ n, hit: n >= need })),
    stack: stackHtml({ name: r.ability, value: sum.spend, max: p.all, input: 'name="spend"', pile: 'data-action="roll" data-board' }), noPoints: !p.all, later: hero && optionOn("pointsAfter") ? t("PointsLater") : "",
    payers: payers.length ? t("PayToo", { names: nameList(payers) }) : "",
    ...convertOf(r, sum, gm() && !hero ? malusOf(actor) : null), malus: paletteColor("foe"),
    hero: hero && Boolean(bonus), bonus: signed(bonus), used: used ? t("PointUsed", { name: used }) : "", points, noPoint: !look.turn.point,
    specials: specialsFor(r).map((s) => ({ ...s, n: signed(s.n), on: sum.special?.id === s.id, says: specialName(s) })), noSpecial: !sum.special,
    blank: gm() && !hero ? specialsBlank(r).map((s) => ({ id: s.id, name: specialName(s), on: look.turn.other === s.id })) : [], other: Boolean(look.turn.other),
    start: r.difficulty, ...meetOf(sum, points.find((x) => x.on), bonus), per: c.act, acts: otherActs(c), actsIn: c.where === "test" && Boolean(c.act),
    mod: r.mod, showMod: Boolean(r.mod) || look.turn.mod, gm: gm(),
    cannot: others.filter((x) => !pays(x)).map((x) => ({ id: x.id, says: t(r.side === "a" && c.kind === "chase" ? "Abandon" : "LeaveBehind", { name: x.name }) })),
    did: c.acts.map((a) => ({ ...a, says: t(a.won ? "Works" : "Fails", { what: a.text }), choices: { "": t("Does.none"), "harder": t("Does.harder"), "own": t("Does.own") } })),
  };
}

/** What the GM is asked before it goes on. */
export function askingOf(/** @type {Contest} */ c) {
  const a = /** @type {NonNullable<Contest["ask"]>} */ (c.ask);
  const [runners, pursuers] = [inOrder(c).filter((r) => r.side === "a"), inOrder(c).filter((r) => r.side === "b")];
  const of = (/** @type {Row[]} */ list) => list.map((r) => ({ id: r.id, name: nameList(crewOf(c, r.id)) }));
  if (a.what === "stay") return { stay: true, title: t("StayTitle", { name: nameList(c.rows.filter((r) => leadOf(c, r.id) === leadOf(c, a.id))) }), says: t("StaySays", { names: nameList(runners) }), who: of(pursuers) };
  if (a.what === "scatter") return { scatter: true, title: t("Scatter"), says: t("ScatterSays"), who: of(pursuers), runners: Object.fromEntries(of(runners).map((r) => [r.id, r.name])) };
  return { fight: true, title: t("Breaks"), says: t("BreaksSays") };
}

/** How it ended, and what may come of it. */
export function overOf(/** @type {Contest} */ c) {
  if (c.kind === "race") return { title: endingOf(c), tie: gm() && new Set(c.over?.map((id) => leadOf(c, id))).size > 1 };
  if (isPooled(c)) return { title: endingOf(c) };
  const losers = losersOf(c);
  const fighting = losers.filter((r) => c.choices[r.id] === "fight");
  const fights = gm() && (Boolean(c.fight) || fighting.length > 0);
  // each of them answers alone: the GM for anyone, a player for their own hero
  const mine = c.fight ? [] : losers.filter((r) => gm() || (actorOf(r)?.type === "pc" && actorOf(r).isOwner));
  return {
    title: endingOf(c),
    losers: mine.map((r) => ({ id: r.id, name: r.name, img: actorOf(r)?.img, side: sideColor(r, actorOf(r)), list: ["surrender", "fight", "hide", "talk"].map((k) => ({ k, says: t(`Choice.${k}`), on: c.choices[r.id] === k })) })),
    fight: fights ? { ...openFight(c, "plan"), who: c.fight ? "" : t("InFight", { names: nameList(fighting) }) } : null,
  };
}

/** The form the GM fills in before it starts. */
export function setupOf(/** @type {Look} */ look, /** @type {Draft} */ d) {
  const race = d.kind === "race";
  const inside = /** @type {any} */ ({ ...d, rows: d.rows.filter((r) => r.in) });
  const list = (/** @type {string} */ side) => inOrder(inside).filter((r) => r.side === side).map((lead) => {
    const crew = crewOf(inside, lead.id);
    return {
      ...unitOf(look, inside, lead, null), gm: true,
      rows: crew.map((r) => {
        const person = /** @type {Person} */ (d.rows.find((x) => x.id === r.id));
        const actor = actorOf(r);
        const malus = malusOf(actor);
        return { ...rowOf(look, inside, r, !r.ride, null), malus: "", keys: testsWith(actor), difficulty: r.difficulty, given: person.extra, foePool: actor.type === "npc", give: person.give, giveMax: malus?.value ?? 0, giveSays: malus ? t("Of", { n: malus.value, pool: malus.name }) + (malusGives(person.give, "general") === person.give ? "" : ` = ${malusGives(person.give, "general")}`) : "", rankIs: r.rank ?? "" };
      }),
    };
  });
  const [b, a] = [list("b"), list("a")];
  const picked = d.rows.find((r) => r.id === look.picked);
  return {
    race, every: everyOf(inside.rows, true), only: t("Boost"), drag: t(race ? "DragRace" : "DragChase"), lists: race ? [{ side: "a", title: t("Racers"), units: a }] : [{ side: "b", title: t("Side.b"), units: b, wins: winsOf(d, "b") }, { side: "a", title: t("Side.a"), units: a, wins: winsOf(d, "a"), bolts: { "": game.i18n?.localize("SOTS-EXTRAS.Pick.Off"), ...Object.fromEntries(inside.rows.filter((/** @type {Row} */ r) => r.side === "a").map((/** @type {Row} */ r) => [r.id, r.name])) } }],
    bolt: d.bolt, rounds: d.rounds || "", act: d.act, where: d.where, wheres: { "test": t(race ? "Where.race" : "Where.chase"), "act": t("Where.act"), "": t("Where.none") },
    goal: race ? pickField({ label: t("WinsAt"), name: "goal", entries: [], value: pickOf(d.goal) }) : "",
    trail: race ? "" : pickField({ label: t("LosesAt"), name: "trail", entries: [], value: pickOf(d.trail) }),
    rest: d.rows.filter((r) => !r.in).map((r) => ({ id: r.id, name: r.name, img: actorOf(r)?.img, side: sideColor(r, actorOf(r)), picked: r.id === look.picked })),
    picked: picked ? { id: picked.id, name: picked.name, sides: (race ? ["a"] : ["b", "a"]).filter((s) => !picked.in || picked.side !== s).map((s) => ({ side: s, says: t(race ? "Enter" : `Put.${s}`) })), inside: picked.in, mates: !picked.in ? [] : inOrder(inside).filter((x) => x.id !== leadOf(inside, picked.id) && x.side === picked.side).map((x) => ({ id: x.id, says: t("GoesWith", { names: nameList(crewOf(inside, x.id)) }) })), crewed: picked.in && crewOf(inside, picked.id).length > 1 } : null,
    from: look.from,
    ready: race ? a.length > 1 && d.rounds > 0 : a.length > 0 && b.length > 0 && saysLeads(d),
  };
}

/** The rows of a chase by rank, each side's units beside the other's. */
function ranksOf(/** @type {{side: string, rank: number|null, seen: boolean, unit: ReturnType<typeof unitOf>}[]} */ units) {
  return [...new Set(units.map((u) => u.rank))].sort((x, y) => (x ?? -1) - (y ?? -1)).map((rank) => {
    const at = units.filter((u) => u.rank === rank);
    const on = (/** @type {string} */ side) => at.filter((u) => u.side === side).map((u) => u.unit);
    return { rank: at.every((u) => !u.seen) ? "?" : (rank ?? "–"), says: rank === null && at.some((u) => u.seen) ? t("NoRank") : "", now: at.some((u) => u.unit.up), b: on("b"), a: on("a") };
  });
}

/** What a chase shows that a race does not, and a race that a chase does not. */
function listsOf(/** @type {Contest} */ c, /** @type {Parameters<typeof ranksOf>[0]} */ units) {
  if (c.kind !== "chase") return { chase: false, says: t("RaceRound", { n: c.round }), heads: null, ranks: [], units: units.map((u) => u.unit), scale: scaleOf(c), canScatter: false, canAsk: false };
  const canAsk = !c.over && !c.ask;
  return { chase: true, says: t("ChaseRound", { n: c.round }), heads: { b: headOf(c, "b"), a: headOf(c, "a") }, ranks: ranksOf(units), units: [], scale: [], canScatter: canAsk && units.filter((u) => u.side === "a").length > 1, canAsk };
}

/** What only the GM is shown, until it is over. */
function gmOf(/** @type {Look} */ look, /** @type {Contest} */ c) {
  if (!gm()) return { every: null, picked: null, ask: null, waiting: Boolean(c.ask) };
  const picked = c.rows.find((r) => r.id === look.picked);
  return { every: c.over ? null : everyOf(c.rows.filter((r) => !r.out), isFresh(c)), picked: picked && !c.over ? optionsOf(c, picked) : null, ask: c.ask ? askingOf(c) : null, waiting: false };
}

/** Between two pools, one is empty and someone still has to be beaten: what is so, for everyone, and the GM's way on to a fight. */
function standsOf(/** @type {Contest} */ c) {
  if (c.over || !isPooled(c)) return null;
  const side = /** @type {const} */ (["a", "b"]).find((s) => stillStands(c, s));
  const foe = side ? stillStands(c, side) : null;
  if (!side || !foe) return null;
  const pool = poolOf(c, side === "a" ? "b" : "a")?.name ?? t(`Side.${foe.side}`);
  return { img: actorOf(foe)?.img, side: sideColor(foe, actorOf(foe)), empty: t("NoneLeft", { pool }), says: t("Stands", { name: foe.name }), gm: gm() && !c.ask };
}

/** Everything the window shows of one under way. */
export function playOf(/** @type {Look} */ look, /** @type {Contest} */ c) {
  const up = c.rows.find((r) => r.id === c.up);
  const actor = up ? actorOf(up) : null;
  const mine = Boolean(actor?.isOwner) && (gm() || actor.type === "pc");
  // what others mean to spend is theirs to show
  const sum = up ? sumOf(c, up, mine ? look.turn : NOTHING) : null;
  const units = inOrder(c).map((r) => ({ side: r.side, rank: r.rank, seen: sees(r), unit: unitOf(look, c, r, sum) }));
  const turnOf = () => {
    if (c.over || !up || !sum) return null;
    return mine ? panelOf(look, c, up, sum) : { waits: t("IsUp", { names: nameList(crewOf(c, up.id)) }) };
  };
  return {
    play: true, gm: gm(), c, raceRounds: look.rounds || "", over: Boolean(c.over), rounds: c.rounds, minRounds: c.round,
    ...listsOf(c, units), ...gmOf(look, c),
    pooled: isPooled(c), lead: leadBar(c), between: betweenOf(c), stands: standsOf(c), out: outsOf(look, c), said: saidOf(c), turn: turnOf(), end: c.over ? overOf(c) : null,
  };
}
