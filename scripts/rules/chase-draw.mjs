/**
 * What the chase's window shows, read off the chase and what this seat has
 * picked in it: nothing here changes anything. chase-window.mjs draws it and
 * hears its buttons; chase-turn.mjs says what whoever is up tests with.
 */
import { groupColor, groupOf } from "../sheet/ability-groups.mjs";
import { iconHtml } from "../sheet/icons.mjs";
import { signed } from "../sheet/how-math.mjs";
import { openTalent } from "../sheet/hero-view.mjs";
import { heroPenalty } from "./band-watch.mjs";
import { aboardOf, bestLead, bothSides, crewOf, inOrder, isFresh, isIn, isOne, isShort, lastRound, leadBy, leadLine, leadOf, leadsCount, leadToWin, mayGo } from "./chase-math.mjs";
import { MALUS, PREPARED, abilityName, abilityOf, actorOf, flashback, goingCosts, isHero, isListed, nameList, pays, pointsOf, specialsFor, testsWith, wordsFor } from "./chase-people.mjs";
import { RULES, RULE_IDS, SIDES, ZONES, inBucket, joinOf, mayStand, missingOf, otherSide, ruleFor, ruleIn, winsIn } from "./chase-rules.mjs";
import { sumOf } from "./chase.mjs";
import { NOW } from "./effect-math.mjs";
import { effectsOn } from "./effects.mjs";
import { fieldPenalty } from "./field.mjs";
import { malusGives, malusOf } from "./malus.mjs";
import { rulesValues } from "./rules.mjs";
import { seesFoe } from "./sees.mjs";
import { getTable, groupRowsNow, paletteColor } from "./table-store.mjs";
import { said } from "../style/style.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";

/** @typedef {import("./chase-math.mjs").Contest} Contest */
/** @typedef {import("./chase-people.mjs").Person} Row */
/** @typedef {import("./chase-rules.mjs").Rule} Rule */
/** @typedef {import("./chase-rules.mjs").Side} Side */
/** @typedef {import("./chase-rules.mjs").Zone} Zone */
/** @typedef {import("./chase.mjs").Turn} Turn */
/** @typedef {{held: string, full: string, turn: Turn & {mod: boolean, other: string}, says: string[], beat: string, edit: boolean}} Look whose name or which rule is picked up; the list of abilities that is open in full; what this seat means to spend; what to say of the beat it came from; the name of the beat it is kept for, "" for a chase that will start; whether it is being set up or edited, not played */

const t = words("Pursuit");
const whyLocked = words("Lock.Why");
/** Whether this seat is the GM's. */
export const gm = () => Boolean(game.user?.isGM);
/** What a rule may have to say, as its sentence names it. */
const FIELDS = ["n", "tests", "times", "key", "of"];
/** What a rule picked up from the bucket is held as. */
export const RULE = "rule:";
/** The pick that opens the whole list of abilities. */
export const MORE = "more";
/** @type {Turn} */
export const NOTHING = { spend: 0, point: "", special: "" };
/** The symbol of each mark, and the rule that lets it count. */
export const MARKS = { link: "fa-link", sail: "fa-sailboat", bolt: "fa-angles-right", skull: "fa-skull" };
/** The steps between the numbers along the leads, and how long the line is before the wider ones. */
const STEPS = { fine: 5, middling: 10, wide: 20 };
const LONG = { middling: 30, wide: 60 };

/** Whether this user may see what a foe has besides its tracks. */
export const sees = (/** @type {Row} */ r) => seesFoe(actorOf(r), "malus");

/** Whom a row is coloured as: a foe, an ally, or, with none, a hero. */
export function sideColor(/** @type {Row} */ r, /** @type {any} */ actor) {
  if (r.foe) return said(paletteColor("foe"));
  return isHero(actor) ? "" : said(paletteColor("ally"));
}

/** An ability's symbol, in its group's colour. */
export function iconOf(/** @type {any} */ item, bare = false) {
  const name = item ? groupOf(item) : "General";
  const row = groupRowsNow().find((g) => g.name === name);
  return iconHtml(row?.icon, bare ? "" : row?.color);
}

const markHtml = (/** @type {keyof typeof MARKS} */ mark) => `<i class="fa-solid ${MARKS[mark]} sots-chase-sign" inert></i>`;
const coin = (/** @type {number|string} */ n, /** @type {string} */ color, /** @type {string} */ says) => ({ n, color, says });
const coinHtml = (/** @type {number|string} */ n, /** @type {string} */ color) => `<i class="sots-coin" style="--sots-extras-coin: ${esc(color)}" aria-hidden="true">${n}</i>`;
const poolColor = (/** @type {string} */ key) => (key === MALUS ? paletteColor("foe") : groupColor("General"));

/**
 * A list of abilities to pick from, each with its symbol, or with the points someone has in it.
 * @param {{name: string, key: string, label: string, full: boolean, all: Record<string, string>, points?: (key: string) => number|null}} from full: whether every ability is listed, or those the books use alone
 */
function abilityPick({ name, key, label, full, all, points = () => null }) {
  const sign = (/** @type {string} */ k) => {
    const n = points(k);
    if (n !== null) return coinHtml(n, poolColor(k));
    return k === MALUS ? coinHtml("", poolColor(k)) : iconOf(null);
  };
  const keys = Object.keys(all).filter((k) => full || k === key || isListed(k));
  const more = !full && keys.length < Object.keys(all).length;
  return { pick: true, name, key, label, sign: sign(key), options: [...keys.map((k) => ({ key: k, says: all[k], sign: sign(k), on: k === key })), ...(more ? [{ key: MORE, says: t("AnotherAbility"), sign: "", on: false }] : [])] };
}

/** Every ability a side may be told to test with. */
const allAbilities = () => /** @type {Record<string, string>} */ (Object.fromEntries([...getTable("abilityGroups").filter((g) => g.kind === "general").flatMap((g) => /** @type {any[]} */ (g.abilities ?? [])).filter((a) => a.key).map((a) => [a.key, a.name]), [MALUS, t("OwnPool")]]));

/**
 * What someone has that changes their test: the open Talent of the ability, linked from its sheet, and in full what weighs on them, which in play stands with what they need.
 * @param {Contest} c
 * @param {Row} r
 * @param {any} actor
 * @param {boolean} full
 */
function factsOf(c, r, actor, full) {
  if (!sees(r)) return [];
  const malus = malusOf(actor);
  const item = abilityOf(actor, r.key);
  const talent = item ? openTalent(actor, item) : null;
  const back = r.key === PREPARED && talent ? null : flashback(actor);
  const path = `${NOW}.harderFor.`;
  const harder = effectsOn(actor).flatMap((e) => e.system.changes.filter((/** @type {any} */ x) => x.key.startsWith(path)).map((/** @type {any} */ x) => ({ says: t("HarderWith", { name: String(e.name), ability: abilityName(x.key.slice(path.length), actor), n: signed(int(x.value)) }) })));
  const rest = !full ? [] : [...(isHero(actor) ? heroPenalty(actor) : []), ...fieldPenalty(actor, []).filter((x) => x.key !== "tactics")].map((x) => ({ says: x.text }));
  return [
    ...(talent ? [{ says: talent.name, talent: true, tip: talent.tip }] : []),
    ...specialsFor(c, r).map((s) => ({ says: `${s.name} ${signed(s.n)}`, ...(s.cost ? { coin: coin(s.cost, s.poolId === malus?.id ? poolColor(MALUS) : poolColor(""), s.pool) } : {}) })),
    ...(back ? [{ says: t("HasFlashback", { ability: back.name }), coin: coin(int(back.system.pool), poolColor(""), back.name) }] : []),
    ...harder,
    ...rest,
  ];
}

/** How they stand in a chase under way: what they need or how it went, and how far ahead they are. */
function taleOf(/** @type {Contest} */ c, /** @type {Row} */ r, /** @type {boolean} */ tests) {
  const failed = r.last !== null && r.last < 0 ? [t("WentBad", { n: Math.abs(r.last) })] : [];
  if (r.out) return { says: [t(`Left.${r.out.why}`), ...failed], lead: null };
  if (!tests) {
    if (r.aboard || !r.side) return { says: [], lead: null };
    return { says: [pays(r) ? t("Pays", { n: goingCosts() }) : t("CannotPay", { n: signed(int(rulesValues().piggyback)) })], lead: null };
  }
  const { meet, parts, held } = sumOf(c, r, NOTHING);
  const why = [...parts, ...held].map((x) => x.text).join(", ");
  const went = () => (r.last === null ? t("NextRound") : t(r.last < 0 ? "WentBad" : "WentWell", { n: Math.abs(r.last) }));
  return {
    says: [
      ...(ruleFor(c.rules, "key", r.side) ? [] : [r.ability]),
      ...(r.done ? [went()] : [why ? t("NeedsWhy", { n: meet, why }) : t("NeedsN", { n: meet })]),
    ],
    lead: leadsCount(c, r.side) ? leadBy(c, r) : null,
  };
}

/** The points someone tests with, each on a token of its colour, then a foe's own pool. */
function coinsOf(/** @type {Contest} */ c, /** @type {Row} */ r, /** @type {any} */ actor, /** @type {boolean} */ picks) {
  if (!r.side || !sees(r)) return { coins: [], give: null };
  const malus = malusOf(actor);
  const own = r.key === MALUS;
  const p = pointsOf(r);
  const kept = malus ? malus.value - int(r.give) : 0;
  const pool = malus && !(own && picks) ? [coin(kept, poolColor(MALUS), t("Has", { ability: malus.name, n: kept }))] : [];
  if (own) return { coins: pool, give: null };
  // before a chase starts a foe's own points may be turned into the ability it tests
  if (malus && c.kind === "chase" && !c.round && gm()) return { coins: pool, give: { n: p.all + malusGives(int(r.give), "general"), least: p.all, color: poolColor(r.key), may: kept > 0, says: t("GiveSays", { ability: r.ability, pool: malus.name }), label: t("GiveN", { name: r.name, ability: r.ability }), more: t("GiveOne", { name: r.name, ability: r.ability, pool: malus.name }) } };
  return { coins: [...(!picks && (p.all || p.rating) ? [coin(p.all, poolColor(r.key), t("Has", { ability: r.ability, n: p.all }))] : []), ...pool], give: null };
}

/** The usual way to win stands last among the books' words. */
const USUAL_WIN = "usual";
/** After it, what a contest of two sides is. */
const CONTEST = "contest";
/** What the books say of a chase that they say of a contest too. */
const TOLD_TOO = new Set(["diff", "link"]);
/** Where each stands in the core book. */
const PAGES = { chase: 59, contest: 58 };

/** What only an adventure prints: its words would give away what is to come. */
const GMS = new Set(["pool", "foe", "beat", "back"]);

/** What the books say of a rule, where they were imported or the GM typed it. */
const toldOf = (/** @type {string} */ rule) => (GMS.has(rule) && !gm() ? "" : String(getTable("chaseRules")[[...RULE_IDS, USUAL_WIN, CONTEST].indexOf(rule)]?.text ?? ""));

/** The same for a contest: only what holds for it too, and for whoever fails what the books say a contest is. */
const toldIn = (/** @type {Contest} */ c, /** @type {string} */ rule) => {
  if (c.kind === "chase" || TOLD_TOO.has(rule)) return toldOf(rule);
  return rule === "fail" ? toldOf(CONTEST) : "";
};

/** The marks that count on someone's side, lit or not. */
const marksOf = (/** @type {Contest} */ c, /** @type {Row} */ r, /** @type {boolean} */ tests) => (r.side && !r.out ? [
  ...(tests && ruleFor(c.rules, "bolt", r.side) ? [{ mark: "bolt", icon: MARKS.bolt, on: r.bolt, says: t("Mark.bolt") }] : []),
  ...(ruleFor(c.rules, "foe", otherSide(/** @type {Side} */ (r.side))) ? [{ mark: "skull", icon: MARKS.skull, on: r.skull, says: t("Mark.skull") }] : []),
] : []);

/** How someone may have left it. */
const WHYS = /** @type {const} */ (["caught", "behind", "lost", "away", "left", "with", "out"]);

/** What someone has left, to be typed over: the points they test with, and a foe's own pool. */
function fillsOf(/** @type {Row} */ r) {
  const actor = actorOf(r);
  const own = r.key === MALUS;
  const malus = malusOf(actor);
  const tests = !own && (abilityOf(actor, r.key) || actor?.type === "npc") ? [{ key: r.key, n: pointsOf(r).all, name: r.ability }] : [];
  return [...tests, ...(malus ? [{ key: MALUS, n: malus.value, name: malus.name }] : [])].map((x) => ({ ...x, color: poolColor(x.key), label: t("Edit.Points", { name: r.name, ability: x.name }) }));
}

/** What a row is given while the chase is set up or edited; in play it only shows which marks are lit. */
const editsOf = (/** @type {Look} */ look, /** @type {Contest} */ c, /** @type {Row} */ r, /** @type {boolean} */ tests) => ({
  facts: tests ? factsOf(c, r, actorOf(r), look.edit) : [],
  own: look.edit && tests && !ruleFor(c.rules, "diff", r.side) ? { n: r.difficulty ?? "", label: t("DifficultyOf", { name: r.name }) } : null,
  marks: [
    ...marksOf(c, r, tests).filter((m) => look.edit || m.on).map((m) => ({ ...m, may: look.edit })),
    ...(look.edit && c.round && tests ? [{ mark: "up", icon: "fa-play", on: c.up === r.id, says: t("Edit.Next", { name: r.name }), may: true }] : []),
  ],
  // on one under way the points stand in fields, not on coins
  ...(look.edit && c.round ? { coins: [], fills: r.side ? fillsOf(r) : [] } : {}),
  whys: look.edit && r.out && c.kind === "chase" ? { list: WHYS.filter((x) => x !== "with" || r.out?.why === x).map((x) => ({ k: x, says: t(`Left.${x}`), on: r.out?.why === x })), label: t("Edit.Why", { name: r.name }) } : null,
});

/**
 * One of them, in its frame.
 * @param {Look} look
 * @param {Contest} c
 * @param {Row} r
 * @param {""|"with"|"along"} how whether they go with another, or aboard one
 */
function rowOf(look, c, r, how) {
  const actor = actorOf(r);
  const tests = !how && Boolean(r.side) && !r.out;
  const may = look.edit || (gm() && !r.out && mayRegroup(c, r.side));
  const picks = tests && !ruleFor(c.rules, "key", r.side) && (c.round && !look.edit ? isFresh(c) && (gm() || (isHero(actor) && actor.isOwner)) : true);
  const points = (/** @type {string} */ key) => (sees(r) && !(look.edit && c.round) && (key === MALUS || abilityOf(actor, key)) ? pointsOf({ ...r, key }).all : null);
  const { says, lead } = c.round ? taleOf(c, r, tests) : { says: [], lead: null };
  // while it is edited a row says what may be changed, not how the round goes
  const tells = look.edit && !r.out ? [] : says;
  return {
    id: r.id, name: r.name, how, held: look.held === r.id, up: c.up === r.id, may,
    says: tells.join(" · "), lead, leadMay: look.edit && lead !== null, now: gm() && !look.edit && mayGo(c, r),
    picks: picks ? abilityPick({ name: "key", key: r.key, label: t("TestsWith", { name: r.name }), full: look.full === `row.${r.id}`, all: testsWith(c, actor), points }) : null,
    ...coinsOf(c, r, actor, picks), ...editsOf(look, c, r, tests),
  };
}

/** Whether the rules of a chase under way let those of a side join and leave each other (SotS p. 58-59): that is play, not editing. */
export const mayRegroup = (/** @type {Contest} */ c, /** @type {string} */ side) => Boolean(c.round && !c.over && side && (ruleFor(c.rules, "link", side) ?? ruleFor(c.rules, "sail", side)));

/** The box left of someone's name, that takes others into their group or aboard. */
const boxOf = (/** @type {"link"|"sail"} */ mark, /** @type {string} */ id, /** @type {boolean} */ on, /** @type {boolean} */ full, /** @type {boolean} */ may) => ({ mark, id, icon: MARKS[mark], on, may, says: t(`Mark.${mark}${full ? "Full" : ""}`), told: toldOf(mark) });

/** Those of a side as its box lists them: each group in one box, each vehicle in it with those aboard. */
function groupsOf(/** @type {Look} */ look, /** @type {Contest} */ c, /** @type {Side} */ side) {
  const joins = look.edit || (gm() && !c.over);
  const tests = c.round ? inOrder(c) : c.rows.filter((r) => isIn(r) && !r.ride && !r.aboard);
  const [links, sails] = [ruleFor(c.rules, "link", side), ruleFor(c.rules, "sail", side)];
  return tests.filter((r) => r.side === side).map((lead) => {
    const crew = crewOf(c, lead.id);
    return {
      link: links ? boxOf("link", lead.id, lead.lit || crew.length > 1, crew.length > 1, joins) : null,
      units: crew.map((r) => {
        const aboard = aboardOf(c, r.id);
        return { follows: r !== lead, sail: sails && (look.edit || r.sail) ? boxOf("sail", r.id, r.sail, aboard.length > 0, look.edit) : null, rows: [rowOf(look, c, r, r === lead ? "" : "with"), ...aboard.map((x) => rowOf(look, c, x, "along"))] };
      }),
    };
  });
}

/** A rule's sentence as the lang file has it, with what it names still in braces. */
const sentenceOf = (/** @type {Contest} */ c, /** @type {Rule} */ x) => wordsFor(c)(`Rule.${x.rule}.${["pool", "beat"].includes(x.rule) ? x.on : "says"}`, Object.fromEntries([...Object.keys(MARKS), ...FIELDS].map((k) => [k, `{${k}}`])));

/** What a rule was filled in with by a beat, where it says something else now. */
const wasOf = (/** @type {Rule} */ x, /** @type {"n"|"tests"|"times"|"key"|"of"} */ field) => {
  const was = x.was?.[field];
  return was === undefined || was === null || was === "" || was === x[field] ? null : was;
};

/**
 * A rule's sentence, with its fields and symbols where the words say they go.
 * @param {Look} look
 * @param {Contest} c
 * @param {Rule} x
 * @param {boolean} may
 */
function partsOfRule(look, c, x, may) {
  const at = `${x.on}.${x.rule}`;
  const plain = (/** @type {string|number|null} */ v) => ({ text: String(v ?? "–") });
  const back = (/** @type {"n"|"tests"|"times"|"key"|"of"} */ field, /** @type {string} */ says) => (may && wasOf(x, field) !== null ? { field, says, label: t("PutBack", { was: says }) } : null);
  const number = (/** @type {"n"|"tests"|"times"} */ field) => (may ? { number: true, name: `${at}.${field}`, value: x[field] ?? "", label: t(`Field.${x.rule}.${field}`), back: back(field, String(wasOf(x, field))) } : plain(x[field]));
  const abilities = allAbilities();
  const name = (/** @type {unknown} */ key) => abilities[String(key)] ?? abilityName(String(key));
  /** @type {Record<string, () => object>} */
  const fields = {
    n: () => (x.rule === "back" ? { stack: true, name: `${at}.n`, value: x.n ?? "", empty: x.n === null, tokens: Array.from({ length: Math.min(x.n ?? 0, STEPS.fine) }), may, label: t("Field.back.n"), back: back("n", String(wasOf(x, "n"))) } : number("n")),
    tests: () => number("tests"),
    times: () => number("times"),
    key: () => (may ? { ...abilityPick({ name: `${at}.key`, key: x.key, label: t("Field.key.key"), full: look.full === at, all: x.key in abilities || !x.key ? abilities : { ...abilities, [x.key]: name(x.key) } }), back: back("key", name(wasOf(x, "key"))) } : plain(name(x.key))),
    of: () => (may ? { of: true, name: `${at}.of`, value: x.of, label: t("Field.act.of"), options: { test: t("Of.test"), act: t("Of.act") }, back: back("of", t(`Of.${wasOf(x, "of") ?? x.of}`)) } : plain(t(`Of.${x.of}`))),
  };
  // the words as written: what they name in braces is drawn here, not filled in
  return sentenceOf(c, x).split(/(?=\{)|(?<=\})/u).filter(Boolean).map((part) => {
    const id = part.startsWith("{") ? part.slice(1, -1) : "";
    if (id in MARKS) return { sign: markHtml(/** @type {keyof typeof MARKS} */ (id)) };
    return id ? fields[id]() : { text: part };
  });
}

/** What is said on hover of a rule: what its few words leave open, and the book's own text once it is imported. */
const tipOf = (/** @type {Contest} */ c, /** @type {string} */ rule) => [["foe", "sail"].includes(rule) ? t(`Rule.${rule}.tip`) : "", toldIn(c, rule)].filter(Boolean).join(". ");

/** The rules in one box, ways to win first in the order they came, each with how it joins the one above. */
function rulesIn(/** @type {Look} */ look, /** @type {Contest} */ c, /** @type {Zone} */ zone, /** @type {boolean} */ both) {
  const may = look.edit;
  const wins = winsIn(c.rules, zone);
  const rest = RULE_IDS.filter((x) => !RULES[x].win).flatMap((x) => ruleIn(c.rules, x, zone) ?? []);
  const lead = (/** @type {Rule} */ x) => {
    if (!RULES[x.rule].win) return "";
    if (x !== wins[0] || (both && zone !== "all")) return t("Win.when");
    return t(both ? "Win.either" : "Win.first");
  };
  return [...wins, ...rest].map((x) => {
    const { join, why, hand } = joinOf(c.rules, x, both);
    return {
      rule: x.rule, on: x.on, may, lead: hand && join === "and" && lead(x) ? t("Win.when") : lead(x), parts: partsOfRule(look, c, x, may), tip: tipOf(c, x.rule),
      ties: Boolean(RULES[x.rule].win) && join === "and" && (!why || hand), out: t("TakeOut", { name: t(`Rule.${x.rule}.Name`) }),
      join: { name: `${zone}.${x.rule}.join`, why: why ? whyLocked(why) : "", hand, fixed: why === "beside", word: !may && (hand || (!why && RULES[x.rule].win)) ? t(`Join.${join}`) : "", label: t("Join.label"), list: ["and", "or"].map((k) => ({ k, says: t(`Join.${k}`), on: join === k })) },
    };
  });
}

const zoneName = (/** @type {Contest} */ c, /** @type {string} */ zone) => wordsFor(c)(zone === "all" ? "Everyone" : `Side.${zone}`);

/** The mark a rule is about, beside its name in the bucket. */
function signOf(/** @type {string} */ rule) {
  if (rule === "foe") return markHtml("skull");
  return rule in MARKS ? markHtml(/** @type {keyof typeof MARKS} */ (rule)) : "";
}

/** The page of rules: the three boxes, and the bucket with those in none. */
function rulesPage(/** @type {Look} */ look, /** @type {Contest} */ c, /** @type {boolean} */ both) {
  const may = look.edit;
  const held = look.held.startsWith(RULE) ? look.held.slice(RULE.length) : "";
  const zones = ZONES.map((zone) => ({ zone, title: zoneName(c, zone), page: zone === "all" ? `SotS p. ${c.kind === "contest" ? PAGES.contest : PAGES.chase}` : "", here: may && Boolean(held) && mayStand(/** @type {any} */ (held), zone) && !ruleIn(c.rules, held, zone), usual: both && zone !== "all" ? { says: wordsFor(c)(`Usual.${zone}`), tip: c.kind === "contest" ? "" : toldOf(USUAL_WIN) } : null, rules: rulesIn(look, c, zone, both), may }));
  return {
    // while it is played a box with nothing in it says nothing
    zones: zones.filter((z) => (may && !(isOne(c) && z.zone !== "all")) || z.usual || z.rules.length),
    bucket: may ? inBucket(c.rules, c.kind, isOne(c)).map((rule) => ({ rule, held: rule === held, says: t(`Rule.${rule}.Name`), sign: signOf(rule), tip: tipOf(c, rule) })) : null,
  };
}

/** How far apart the numbers along a line of this length stand. */
const stepOf = (/** @type {number} */ top) => {
  if (top > LONG.wide) return STEPS.wide;
  return top > LONG.middling ? STEPS.middling : STEPS.fine;
};

/** Where a side wins by its lead: how far along the best of each such side is, caught at one end and away at the other. */
function leadBar(/** @type {Contest} */ c) {
  const line = c.round && c.both ? leadLine(c, stepOf) : null;
  if (!line) return null;
  return {
    ticks: line.ticks, b: t("Caught"), a: t("GotAway"),
    runs: line.runs.map((run) => {
      const r = inOrder(c).filter((x) => x.side === run.side).find((x) => leadBy(c, x) === bestLead(c, run.side));
      return { ...run, says: t("LeadOf", { name: r ? nameList(crewOf(c, r.id)) : zoneName(c, run.side), n: run.n, at: leadToWin(c, run.side) }), color: (r && sideColor(r, actorOf(r))) || said(paletteColor("hero")) };
    }),
  };
}

/** What keeps it from starting, and the page to go to for it; null where it may. */
export function needOf(/** @type {Contest} */ c) {
  const lacks = missingOf(c.rules, c.rows, c);
  return lacks ? { tab: lacks.tab, says: wordsFor(c)(`Missing.${lacks.key}`, { box: lacks.box ? zoneName(c, lacks.box) : "" }) } : null;
}

/** The window's title: the round it is in, of how many. */
export const titleOf = (/** @type {Contest|null} */ c) => {
  if (!c?.round) return wordsFor(c)("Chase");
  const last = lastRound(c);
  return last ? t("RoundOf", { n: c.round, last }) : wordsFor(c)("Round", { n: c.round });
};

/** What is counted beside the rows: the tests of a side whose points come back after so many, and each point spent this round. */
const tallyOf = (/** @type {Contest} */ c) => ({
  made: SIDES.filter((side) => ruleFor(c.rules, "back", side)).map((side) => ({ side, n: c.made[side], label: t("Edit.Made", { side: zoneName(c, side) }) })),
  used: Object.entries(c.used).map(([party, name]) => ({ party, says: `${SIDES.some((x) => x === party) ? zoneName(c, party) : nameList(c.rows.filter((r) => r.id === party))}: ${t("PointUsed", { name })}`, off: t("Edit.Unspent", { name }) })),
});

/** What stands at the foot of the window. */
function footOf(/** @type {Look} */ look, /** @type {Contest} */ c) {
  if (!gm()) return null;
  if (!c.round) return { sides: c.kind === "chase" ? ["one", "two"].map((k) => ({ k, says: t(`Sides.${k}`), on: (k === "one") === c.one })) : null, need: needOf(c), begins: !look.beat, says: look.beat ? t("SaveToBeat") : t("Start"), title: look.beat, from: look.says };
  if (look.edit) return { edits: true, round: c.round, last: lastRound(c), need: isShort(c) ? needOf(c) : null, ...tallyOf(c) };
  const says = wordsFor(c);
  // nobody is chased in a contest: none scatters, and no fight is what it ends in
  const goes = c.kind === "chase" && !c.over && !c.ask;
  return { play: true, goes, scatters: goes && c.both && inOrder(c).filter((r) => r.side === "a").length > 1, over: Boolean(c.over), end: says(c.over ? "CloseChase" : "EndChase") };
}

/** Both pages and the foot, while it is set up and while it runs. */
export function boardOf(/** @type {Look} */ look, /** @type {Contest} */ c) {
  const both = c.round ? c.both : bothSides(c);
  const one = isOne(c);
  const may = look.edit;
  const person = c.rows.find((r) => r.id === look.held);
  const at = person && isIn(person) ? person.side : "";
  const goesWith = Boolean(person?.ride || person?.aboard);
  const heads = (/** @type {Side} */ side) => may && !ruleFor(c.rules, "diff", side) && c.rows.some((r) => r.side === side);
  const marks = (/** @type {Side} */ side) => Number(Boolean(ruleFor(c.rules, "bolt", side))) + Number(Boolean(ruleFor(c.rules, "foe", otherSide(side))));
  return {
    gm: gm(), play: Boolean(c.round), may,
    // a race has one side, which is everyone
    lists: SIDES.filter((side) => !one || (c.round ? c.rows.some((r) => r.side === side) : side === "b")).map((side) => ({ side, title: zoneName(c, one ? "all" : side), here: Boolean(person) && (at === side ? goesWith : may), groups: groupsOf(look, c, side), heads: heads(side), marks: marks(side) + Number(may && Boolean(c.round)), setup: may, gone: c.both })),
    hereOut: may && Boolean(at),
    rest: c.rows.filter((r) => (may ? !isIn(r) : r.out)).map((r) => ({ ...rowOf(look, c, r, ""), marks: [] })),
    lead: may ? null : leadBar(c), rules: rulesPage(look, c, both), foot: footOf(look, c),
    said: c.over || may ? [] : c.said.map((x) => t(`Said.${x.key}`, x.data)),
  };
}

/** Everyone one of them goes with, by name. */
export const crewNames = (/** @type {Contest} */ c, /** @type {string} */ id) => nameList(c.rows.filter((r) => leadOf(c, r.id) === leadOf(c, id)));
