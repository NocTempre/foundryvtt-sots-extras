/**
 * Making a hero, walked a step at a time: the quick reference of the book's
 * steps. The step it stands on opens in full, with the boxes it fills and the
 * pick lists of what the world has imported for it, so a hero can be made here
 * from end to end. The sheet is the only home of it all: what is filled in
 * here is written there at once, what is typed there shows here, and where the
 * sheet is open the step's boxes are marked on it. Every step says how it
 * stands, and none holds the walk back. Step 0 is the starting point: the
 * hero's Ancestry, and whether to go by the steps, copy a ready-made hero whole
 * or fill in a template.
 */
import { CUSTOM, OFF } from "../pick-math.mjs";
import { getTable, TABLES } from "../rules/table-store.mjs";
import { change } from "../rules/undo.mjs";
import { OPTION_HOOK, optionOn } from "../rules/option-on.mjs";
import { pickedTracks } from "../rules/sorcery-track.mjs";
import { advanced, buildOf, sorceryRanks, sphereRanks, countsOf, factsOf, occupation, professionOf, sorceryOf, started, typeProfession } from "./hero-build.mjs";
import { copyHero } from "./hero-copy.mjs";
import { abilityTip, boxTip, customTip, fixedTip, itemTip, lineTip, numbersTip, originTip, pageTip, plain, rowTip } from "./hero-tips.mjs";
import { readyHeroes } from "./ready-heroes.mjs";
import { fieldsOf, resetOf, resetStep, writeField } from "./hero-fields.mjs";
import { noteStart } from "./hero-start.mjs";
import { checkStep, stepsOf } from "./hero-steps.mjs";
import { TRACKS } from "./layout.mjs";
import { leading, lifeLevels } from "./life.mjs";
import { add, read, remove, update } from "./lists.mjs";
import { giveOrigin, isOrigin, originOf, takeOrigin } from "./origin.mjs";
import { givenBy, originChoices } from "./origin-picks.mjs";
import { designNew, mayDesign } from "./origin-sheet.mjs";
import { MODULE_ID } from "./pack.mjs";
import { factionsFor } from "./factions.mjs";
import { heroes, mayMake, newHeroData } from "./own-heroes.mjs";
import { startFrom, templates } from "./templates.mjs";
import { pickPortrait } from "./art-picker.mjs";
import { inTurn, KeepsTyping } from "./writes.mjs";
import { WithPen } from "../frame.mjs";
import { mayHold } from "../find.mjs";
import { words } from "../text.mjs";
import { LOCK_EVENT } from "../locks.mjs";
import { whole } from "../numbers.mjs";
import { sheetOf } from "./homes.mjs";
import { opensAt } from "../window-size.mjs";
import { doesSays } from "./item-does.mjs";
import { barredBy } from "../rules/option-play.mjs";
import { isArmor, isExample, shelfOf, signatureArmor, signatureWeapon, takeExample } from "./signature.mjs";
import { partsOf, RedrawsParts } from "./parts.mjs";
import { trackItem } from "./tracks.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** The table it walks, and so the reference it is. */
const WALK = "heroSteps";
const ID = `${MODULE_ID}-reference-${WALK}`;
const HERE = "sots-walk-here";
/** The hero not made yet, among those to pick. */
const NEW = "new";

const t = words("Walk");
const locks = words("Lock.Why");
const built = words("Homes.Build");

/** Where each check's boxes stand on the sheet: its tab, and the boxes. */
const BOXES = /** @type {Record<string, {tab?: string, at: string}>} */ ({
  profession: { tab: "hero", at: ".sots-cell:has(> .sots-origin)" },
  character: { tab: "hero", at: '.sots-cell:has(> [name$="sheet.adjectives"]), .sots-best' },
  investigative: { tab: "abilities", at: '[data-application-part="investigative"] .sots-group' },
  allegiances: { tab: "abilities", at: ".sots-allegiances" },
  general: { tab: "general", at: '[data-application-part="general"] .sots-box' },
  tracks: { at: ".sots-trackbox" },
  thresholds: { at: '.sots-statbox input[name$="Threshold"]' },
  sorcery: { tab: "inventory", at: '[data-list-name="spheres"]' },
  gear: { tab: "inventory", at: '[data-application-part="gear"] .sots-box' },
  grit: { at: '.sots-statbox input[name$="grit"]' },
  start: { tab: "lifestyle", at: '[data-application-part="lifestyle"] .sots-box' },
  heroName: { tab: "hero", at: ".sots-bar-name, .sots-portrait" },
});

/** The gap between the walk and the sheet, in pixels. */
const GAP = 8;

/** A hero in a few words, off the sheet: the Profession and the adjectives. */
const toldOf = (/** @type {any} */ a) => [professionOf(a), String(sheetOf(a).adjectives ?? "").trim()].filter(Boolean).join(": ");

/** The walk while it is open, or undefined. */
const walk = () => /** @type {HeroWalk|undefined} */ (foundry.applications.instances.get(ID));

/**
 * The world's own items and the imported ones that something keeps.
 * @param {RegExp} packs the compendiums to look in
 * @param {(item: any) => boolean} keep
 * @returns {Promise<{name: string, uuid: string, tip: string, doc: any}[]>} doc: it, or its line in the index
 */
async function itemsOf(packs, keep) {
  const lists = await Promise.all(/** @type {any[]} */ (game.packs?.contents ?? []).filter((p) => packs.test(p.collection) && p.visible).map(async (p) => [...(await p.getIndex({ fields: ["system.kind", "system.categoryId", "system.notes", "system.note", "system.fields", "system.price", "system.damage", "flags.sots-extras.import"] }))].filter(keep).map((e) => ({ name: String(e.name), uuid: String(p.getUuid(e._id)), tip: itemTip(e), doc: e }))));
  const own = /** @type {any[]} */ (game.items?.contents ?? []).filter((i) => i.visible && keep(i)).map((i) => ({ name: String(i.name), uuid: String(i.uuid), tip: itemTip(i), doc: i }));
  return [...lists.flat(), ...own].sort((a, b) => a.name.localeCompare(b.name, game.i18n?.lang));
}
const EQUIPMENT = /^world\.sots-.+-equipment$/u;
const spheres = () => itemsOf(EQUIPMENT, (i) => i.type === "equipment" && i.system?.categoryId === "sphere");

/**
 * A pick list: nothing first, what the world has, and Custom last with a name of its own.
 * @param {{name: string, label: string, tip: string, list: {name: string, uuid: string, tip: string, group?: string}[], uuid?: string, own?: string, rating?: number|null}} pick tip: what is picked here; group: the heading a choice stands under
 */
function picks({ name, label, tip, list, uuid = "", own = "", rating = null }) {
  // a table's value goes by its name, an item by its uuid
  const at = uuid || own;
  const typed = own ? CUSTOM : OFF;
  const now = at && list.some((x) => x.uuid === at) ? at : typed;
  const options = [{ id: OFF, name: t("None"), group: "", tip }, ...list.map((x) => ({ id: x.uuid, name: x.name, group: x.group ?? "", tip: x.tip })), { id: CUSTOM, name: t("Custom"), group: "", tip: customTip() }].map((o) => ({ ...o, on: o.id === now }));
  return { name, label, tip, now: now === CUSTOM ? tip : tipNow(options, tip), rating, own, options, runs: runsOf(options) };
}

/** What a list says while it is shut: what the choice picked says of itself, else what is picked there. */
const tipNow = (/** @type {{on: boolean, tip?: string}[]} */ options, /** @type {string} */ tip) => options.find((o) => o.on)?.tip || tip;

/**
 * Options in runs, each under its own heading, as a select shows them.
 * @template {{group: string}} T
 * @param {T[]} options
 */
function runsOf(options) {
  /** @type {{group: string, options: T[]}[]} */
  const runs = [];
  for (const o of options) {
    if (runs.at(-1)?.group === o.group) runs.at(-1)?.options.push(o);
    else runs.push({ group: o.group, options: [o] });
  }
  return runs;
}

/** A rules table's names to pick from. */
const namesOf = (/** @type {string} */ table) => getTable(table).map((r) => ({ name: String(r.name ?? "").trim(), tip: rowTip(table, r) })).filter((r) => r.name).map((r) => ({ ...r, uuid: r.name }));

/** @typedef {NonNullable<import("./hero-steps.mjs").Checked["lines"]>[number]} Line */

/** The steps that say what the book gives beside what stands. */
const FILLED = ["thresholds", "grit", "start"];

/**
 * A count as its step shows it, with what limits it in words.
 * @param {Line} l
 * @param {ReturnType<typeof buildOf>} build how many players the points are for, and those more for keeping to one Profession; null while no row says
 */
function lineShown(l, build) {
  const says = [
    l.least ? built("Least", { n: l.least }) : "",
    l.top ? built("Top", { n: l.top }) : "",
    l.both ? built("Both") : "",
    l.key === "investigative" && build ? t(build.bonus ? "PlayersBonus" : "Players", { n: build.players, bonus: build.bonus }) : "",
  ];
  return { ...l, label: built(l.key), tip: lineTip(l.key), over: Boolean(l.both) || Boolean(l.top) || (l.have > l.of && l.key !== "gear"), says: says.filter(Boolean).join(" ") };
}

/** @typedef {ReturnType<typeof lineShown>} LineShown */

/**
 * The Profession or Ancestry step.
 * @param {any} hero
 */
async function professionStep(hero) {
  const origin = originOf(hero);
  // an Ancestry stands in its place, picked in the step before
  if (origin?.system.kind === "ancestry") return { note: t("InPlace", { name: String(origin.name) }), gives: givenBy(hero, origin.system) };
  const list = await originChoices("profession");
  const source = String(origin?.getFlag(MODULE_ID, "source") ?? "");
  const uuid = list.find((x) => x.stands === source)?.uuid ?? source;
  return { picks: [picks({ name: "profession", label: t("Pick.profession"), tip: boxTip("profession"), list, uuid, own: String(origin?.name ?? "") || professionOf(hero) })], gives: origin ? givenBy(hero, origin.system) : [] };
}

/**
 * The Investigative step, and under it the languages its ranks bring: those the hero has, then a blank line while there may be more.
 * @param {any} hero
 * @param {LineShown[]} lines
 */
function investigativeStep(hero, lines) {
  const { languages: { have, of }, short } = countsOf(hero);
  const tiers = (buildOf(hero)?.tiers ?? []).map((r) => ({ ...r, tip: numbersTip("heroTiers", r, ["tracks", "trackMin", "general", "fewer", "more", "enemies", "newEnemies"]) }));
  const list = namesOf("languages");
  // their count heads them
  const line = lines.find((l) => l.key === "languages");
  const row = (/** @type {string} */ id, own = "") => picks({ name: `language.${id}`, label: t("Pick.language"), tip: boxTip("language"), list, own });
  const known = read("languages", sheetOf(hero).languages).map((l) => ({ ...row(l.id, l.name), short: mayHold(short, l.id) ?? "" }));
  return { lines: lines.filter((l) => l !== line), fields: fieldsOf(hero, "investigative", lines), tiers: tiers.length ? { rows: tiers, tip: boxTip("tier"), now: tiers.find((r) => r.picked)?.tip ?? boxTip("tier") } : null, after: { line, title: t("Languages"), tip: boxTip("language"), picks: [...known, ...(of === null || have < of ? [row("new")] : [])] } };
}

/**
 * The Allegiances step: those the hero has, then a blank line for each side the rules still give points for; allies first. An Investigative point left may go to an Ally too (p. 34).
 * @param {any} hero
 * @param {LineShown[]} lines
 */
function allegiancesStep(hero, lines) {
  const sheet = sheetOf(hero);
  const list = factionsFor(sheet.land).map((f) => ({ ...f, tip: pageTip(f.uuid) }));
  const row = (/** @type {string} */ id, /** @type {string} */ side, /** @type {any} */ a) => picks({ name: `allegiance.${id}`, label: t(`Pick.${side}`), tip: boxTip("allegiance"), list, uuid: a?.uuid, own: a?.name, rating: a ? a.rating : null });
  const had = read("allegiances", sheet.allegiances).map((a) => row(a.id, a.side, a));
  const spare = (buildOf(hero)?.lines ?? []).some((l) => l.key === "investigative" && l.have < l.of);
  const blank = lines.filter((l) => l.have < l.of || (l.key === "allies" && spare)).map((l) => (l.key === "allies" ? "for" : "against")).map((side) => row(`new.${side}`, side, null));
  const against = (/** @type {{label: string}} */ p) => Number(p.label === t("Pick.against"));
  return { picks: [...had, ...blank].sort((a, b) => against(a) - against(b)), lines };
}

/**
 * The Sorcery step: what it hurts, how it was learned, and its Spheres.
 * @param {any} hero
 * @param {LineShown[]} lines
 */
async function sorceryStep(hero, lines) {
  const sheet = sheetOf(hero);
  const has = read("spheres", sheet.spheres);
  const ranks = sorceryRanks(hero);
  const needs = !ranks && factsOf(hero).sorcery.cast ? t("NeedsCorruption") : "";
  if (!sphereRanks(hero) && !has.length) return { note: needs || t("NoCorruption") };
  const list = await spheres();
  const row = (/** @type {any} */ s, /** @type {number} */ i) => picks({ name: `sphere.${s?.id ?? `new${i}`}`, label: t("Pick.sphere"), tip: boxTip("sphere"), list, uuid: s?.uuid, own: s?.name });
  const sorcery = sorceryOf(hero);
  const picked = sorcery ? pickedTracks(sorcery) : [];
  const hurts = sorcery && { name: "hurts", label: t("Pick.hurts"), tip: boxTip("hurts"), now: boxTip("hurts"), options: [{ id: OFF, name: t("None"), tip: boxTip("hurts"), on: picked.length !== 1 }, ...TRACKS.map(({ key, name }) => ({ id: key, name, tip: abilityTip(trackItem(hero, key)), on: picked.length === 1 && picked[0] === key }))] };
  const learned = ranks || sheet.learned ? [picks({ name: "learned", label: t("Pick.learned"), tip: boxTip("learned"), list: namesOf("sorcerySources"), own: String(sheet.learned ?? "") })] : [];
  const blank = Array.from({ length: Math.max(0, Number(countsOf(hero).spheres.of) - has.length) }, (_, i) => row(null, i));
  return { lines, note: needs, picks: [...(hurts && ranks ? [hurts] : []), ...learned, ...has.map(row), ...blank] };
}

/**
 * The gear step: its lines, and under them the ways to add what does something.
 * @param {any} hero
 * @param {LineShown[]} lines
 */
async function gearStep(hero, lines) {
  const list = (await itemsOf(EQUIPMENT, (i) => isExample(i) && !barredBy(i))).map((x) => ({ id: x.uuid, name: [x.name, doesSays(x.doc)].filter(Boolean).join(" · "), group: shelfOf(x.doc), tip: x.tip }));
  const runs = runsOf(list.toSorted((a, b) => a.group.localeCompare(b.group, game.i18n?.lang)));
  return { lines, fields: fieldsOf(hero, "gear", lines), make: { runs, tip: boxTip("gear") } };
}

/**
 * The steps with more than the sheet's own fields, by what each checks.
 * @type {Partial<Record<string, (hero: any, lines: LineShown[]) => any>>}
 */
const INSIDE = { profession: professionStep, investigative: investigativeStep, allegiances: allegiancesStep, sorcery: sorceryStep, gear: gearStep };

/** The walk's window. */
export class HeroWalk extends WithPen(KeepsTyping(RedrawsParts(HandlebarsApplicationMixin(ApplicationV2))), "editWalk") {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: ID,
    classes: ["sots-extras", "sots-frame", "sots-reference", "sots-walk"],
    window: { resizable: true, minimizable: true, title: `SOTS-EXTRAS.Reference.${WALK}.Title`, icon: "fa-solid fa-list-ol" },
    position: opensAt("slim"),
    actions: { toStep: HeroWalk.#onStep, pickWho: HeroWalk.#onWho, startWay: HeroWalk.#onStart, openSheet: HeroWalk.#onSheet, resetStep: HeroWalk.#onReset, fillIn: HeroWalk.#onFill, endWalk: HeroWalk.#onEnd, design: HeroWalk.#onDesign, signature: HeroWalk.#onSignature, editWalk: HeroWalk.#onEdit, portrait: HeroWalk.#onPortrait },
  });

  static PARTS = partsOf("hero-walk", ["who", "nav", "steps", "missing", "end"], { steps: [""] });

  /** @type {string} the hero walked, by id; none while it asks for one */
  #hero = "";
  /** @type {string} the hero picked in that question, by id, or NEW */
  #who = "";
  /** @type {number} the step it stands on, 0 the ready-made heroes */
  #at = 0;
  /** @type {string} how the hero starts: "pregen" copied, "template" filled in, or "on" by the steps alone */
  #way = "on";
  /** @type {string} the pregen, by id, or the template, by name, picked to start from */
  #start = "";
  /** @type {string} the ready-made hero copied, while nothing else was picked since */
  #copied = "";
  /** the pick list where Custom waits for its name */
  #custom = "";
  /** @type {boolean} whether Done was pressed with steps still open: the next press ends it */
  #warned = false;
  /** @type {boolean} whether its pen is down: what a step picks from can be added to */
  #editing = false;
  /** @type {boolean} until it closes */
  on = true;

  /** @param {any} [options] */
  constructor(options) {
    super(options);
    // the hero whose sheet is open, or the only one there can be; else it asks first
    const mine = heroes();
    this.#follow(mine.find((a) => a.sheet?.rendered) ?? (mine.length === 1 && !mayMake() ? mine[0] : null));
  }

  /** Whether its pen is down, for the title bar. */
  get editing() {
    return this.#editing;
  }

  /** The pen is for whoever may design; it shows on the steps it does something for. */
  get mayEdit() {
    return mayDesign();
  }

  /** @returns {any} the hero walked, or null */
  get hero() {
    return game.actors?.get(this.#hero) ?? null;
  }

  /** The steps, each with how it stands for the hero. */
  #steps() {
    const { hero } = this;
    const facts = hero && factsOf(hero);
    const tally = (hero && buildOf(hero)?.lines) || [];
    return stepsOf(/** @type {Record<string, any>[]} */ (getTable(WALK))).map(({ row, under }) => ({ row, under, check: String(row.check ?? ""), stands: facts && row.check ? checkStep(String(row.check), facts, tally) : null }));
  }

  /**
   * Turns to a hero, on the first step still open; a sheet with nothing on it starts at the ready-made ones.
   * @param {any} hero
   */
  #follow(hero) {
    this.#hero = hero?.id ?? "";
    this.#copied = "";
    this.#warned = false;
    this.#at = hero && started(hero) ? this.#open() : 0;
  }

  /** The steps that still lack something, by their place. One with more than the rules give is marked, and does not hold the hero back. */
  #missing() {
    return this.#steps().map(({ stands }, i) => ({ n: i + 1, stands })).filter(({ stands }) => stands && (["empty", "left"].includes(stands.state) || (stands.state === "fill" && stands.fill.some((f) => f.now < Number(f.book))))).map((s) => s.n);
  }

  /**
   * How a step stands in a word or two; nothing once it is done.
   * @param {import("./hero-steps.mjs").Checked} stands
   */
  static #word({ state, n }) {
    if (state === "done" || state === "none") return "";
    return t(state === "over" && !n ? "State.uneven" : `State.${state}`, { n });
  }

  /** The first step not done, else the last. */
  #open() {
    const steps = this.#steps();
    const first = steps.findIndex((s) => s.stands && !["done", "none"].includes(s.stands.state));
    return first === -1 ? steps.length : first + 1;
  }

  /**
   * A hero's sheet was opened: the walk turns to it.
   * @param {any} actor
   */
  turnTo(actor) {
    if (actor.id === this.#hero || !actor.isOwner) return;
    this.#follow(actor);
    void this.render();
  }

  /** The step under way; none before the first. */
  #step() {
    return this.#at ? this.#steps().at(this.#at - 1) : undefined;
  }

  /** Where the sheet has the boxes of the step under way. */
  #box() {
    return mayHold(BOXES, this.#step()?.check ?? "");
  }

  /** Marks the step's boxes on the hero's open sheet, and takes the marks off the others. */
  mark() {
    for (const el of document.querySelectorAll(`.${HERE}`)) el.classList.remove(HERE);
    const box = this.on && !this.minimized ? this.#box() : undefined;
    const sheet = this.hero?.sheet;
    if (box && sheet?.rendered) for (const el of sheet.element.querySelectorAll(box.at)) el.classList.add(HERE);
  }

  /** Shows the step's boxes where the sheet is open: on their tab, scrolled to them. */
  #show() {
    const sheet = this.hero?.sheet;
    if (!sheet?.rendered) {
      this.mark();
      return;
    }
    const box = this.#box();
    if (box?.tab && sheet.element.querySelector(`[data-tab="${box.tab}"]`)) sheet.changeTab(box.tab, "primary");
    this.mark();
    sheet.element.querySelector(`.${HERE}`)?.scrollIntoView({ block: "nearest" });
  }

  /**
   * What the step under way shows below its words.
   * @param {{check: string, stands: import("./hero-steps.mjs").Checked|null}} step
   */
  async #inside({ check, stands }) {
    const { hero } = this;
    if (!hero) return {};
    const lines = (stands?.lines ?? []).map((l) => lineShown(l, buildOf(hero)));
    const inside = INSIDE[check];
    // what a step picks from can be added to while the pen is down
    if (inside) return { ...(await inside(hero, lines)), design: check === "profession" && this.#editing && this.#designs() ? check : "" };
    const fields = fieldsOf(hero, check, lines);
    if (check === "heroName") return { face: String(hero.img), fields };
    return FILLED.includes(check) ? { fields, fill: (stands?.fill ?? []).map((f) => ({ label: t(`Fixed.${f.key}`), tip: fixedTip(f.key), now: f.now, book: f.book })) } : { lines, fields };
  }

  /** Where the book prints it: its page links go to that book. */
  get printed() {
    return mayHold(TABLES, WALK)?.page;
  }

  /** The heroes to make one of, before the first step: a new one, or one there is already. */
  #asks() {
    const rows = [...(mayMake() ? [{ id: NEW, name: t("New"), told: "" }] : []), ...heroes().map((a) => ({ id: String(a.id), name: String(a.name), told: toldOf(a) }))];
    const on = rows.find((r) => r.id === this.#who) ?? rows.find((r) => r.id === game.user?.character?.id) ?? rows.at(0);
    this.#who = on?.id ?? "";
    return { rows: rows.map((r) => ({ ...r, on: r === on })), any: rows.length > 0, told: on?.told ?? "" };
  }

  /** Whether the step under way picks from a list this user may add to. */
  #designs() {
    const step = this.#steps()[this.#at - 1]?.check;
    const rule = this.#at ? /** @type {const} */ ("ownProfessions") : /** @type {const} */ ("ancestries");
    return Boolean(this.hero && !this.#copied && (!this.#at || (step === "profession" && originOf(this.hero)?.system.kind !== "ancestry")) && optionOn(rule) && mayDesign());
  }

  /** Whether an Ancestry may be picked: once the hero is in play, by the GM alone. */
  #heldAncestry() {
    if (!optionOn("ancestries")) return locks("ruleOff");
    return this.hero && !game.user?.isGM && advanced(this.hero) ? locks("advanced") : "";
  }

  /** Whether the GM picks the Ancestry by hand, though it is locked. */
  #forced = false;

  /** The hero's Ancestry, and those there are to pick; Human alone while the optional rule is off. */
  async #ancestry() {
    const { hero } = this;
    const origin = hero && originOf(hero);
    const now = origin?.system.kind === "ancestry" ? origin : null;
    const list = await originChoices("ancestry", Boolean(game.user?.isGM));
    const source = String(now?.getFlag(MODULE_ID, "source") ?? "");
    // the hero keeps one that is not to be picked any more
    const gone = now && !list.some((x) => x.uuid === source) ? [{ uuid: source || String(now.uuid), name: String(now.name), group: "", tip: originTip(now.system) }] : [];
    const options = [{ uuid: OFF, name: t("Human"), group: "", tip: boxTip("ancestry") }, ...gone, ...list].map((x) => ({ id: x.uuid, name: x.name, group: x.group, tip: x.tip, on: now ? x.uuid === (source || String(now.uuid)) : x.uuid === OFF }));
    return { runs: runsOf(options), tip: boxTip("ancestry"), now: tipNow(options, boxTip("ancestry")), locked: this.#heldAncestry(), forced: this.#forced, off: OFF, gives: now ? givenBy(hero, now.system) : [], design: this.#editing && this.#designs() };
  }

  /** The step before the first: the hero's Ancestry, and the ways to start, the one picked open on what there is to start from. */
  async #zero() {
    const { hero } = this;
    const at = this.#at;
    /** @type {Record<string, {id: string, name: string, told: string, tip: string}[]>} */
    const from = hero ? {
      pregen: (at === 0 ? await readyHeroes() : []).filter((a) => a.uuid !== hero.uuid).map((a) => ({ id: String(a.uuid), name: String(a.name), told: toldOf(a), tip: plain(toldOf(a)) })),
      template: templates().map((r) => ({ id: String(r.name), name: String(r.name), told: String(r.told ?? ""), tip: plain(r.told) + numbersTip("heroTemplates", r, ["tracks", "allies", "abilities"]) })),
    } : {};
    const ways = Object.keys(from).filter((w) => from[w].length);
    const way = ways.includes(this.#way) ? this.#way : "on";
    const rows = (from[way] ?? []).map((r) => ({ ...r, on: r.id === this.#start }));
    return {
      here: at === 0,
      done: at > 0 || Boolean(this.#copied),
      copied: this.#copied && t("Copied", { name: this.#copied }),
      ancestry: hero && at === 0 ? await this.#ancestry() : null,
      ways: ["on", ...ways].map((w, i) => ({ way: w, quick: i === 1, on: w === way, label: t(`Way.${w}`), hint: t(`WayHint.${w}`), tip: w === "template" ? boxTip("template") : "", list: w === "on" ? "" : t(`WayList.${w}`), rows: w === way ? rows : [] })),
      none: !ways.length,
      does: at || way === "on" ? "" : t(`WayDoes.${way}`),
      picked: rows.some((r) => r.on),
      told: rows.find((r) => r.on)?.told ?? "",
    };
  }

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const { hero } = this;
    const steps = this.#steps();
    this.#at = Math.min(this.#at, steps.length);
    const at = this.#at;
    const inside = /** @type {any} */ (at ? await this.#inside(steps[at - 1]) : {});
    // Custom still waiting for its name stays picked, whatever else redraws the walk
    for (const pick of [...(inside.picks ?? []), ...(inside.after?.picks ?? [])]) if (pick.name === this.#custom) for (const o of pick.options) o.on = o.id === CUSTOM;
    const step = at ? steps.at(at - 1) : undefined;
    const last = at > 0 && at === steps.length;
    const missing = last ? this.#missing() : [];
    const check = String(step?.row.check ?? "");
    const who = hero ? null : this.#asks();
    return Object.assign(await super._prepareContext(options), {
      page: this.printed,
      empty: !steps.length,
      who,
      hero: Boolean(hero),
      zero: await this.#zero(),
      done: Boolean(this.#copied),
      last,
      // Done names what is still open, and pressed again ends it as it is
      missing: this.#warned ? missing.map((n) => {
        const { row, stands } = steps[n - 1];
        return { n, step: row.step, text: row.text, how: stands ? HeroWalk.#word(stands) : "" };
      }) : [],
      reset: hero && step && !last ? { some: Object.values(resetOf(hero, check)).some((x) => x.length > 0) } : null,
      steps: steps.map(({ row, under, stands }, i) => ({
        n: i + 1,
        step: row.step,
        text: row.text,
        here: at === i + 1,
        under: at === i + 1 ? under.map((u) => ({ step: u.step, text: u.text })) : [],
        inside: at === i + 1 && hero && Object.values(inside).some((v) => (Array.isArray(v) ? v.length : v)) ? inside : null,
        mark: stands && stands.state !== "none" ? { state: stands.state, ok: stands.state === "done", bad: stands.state === "over" || stands.state === "unmet", text: HeroWalk.#word(stands), says: t(stands.state === "unmet" && row.check === "sorcery" ? "NeedsCorruption" : `Says.${stands.state}`, { n: stands.n }) } : null,
      })),
      foot: t("Foot", { n: at, of: steps.length }),
      back: at > 0 || heroes().length > 1 || mayMake(),
      backTo: at - 1,
      next: at < steps.length,
      nextTo: at + 1,
    });
  }

  /**
   * It opens beside the hero's sheet; one that leaves no room for it moves over.
   * @override
   */
  _configureRenderOptions(/** @type {any} */ options) {
    super._configureRenderOptions(options);
    if (options.isFirstRender) options.position = { ...options.position, ...this.#beside() };
  }

  /** Whether the hero's sheet is open for it to stand beside. */
  get isBeside() {
    const sheet = this.hero?.sheet;
    return Boolean(sheet?.rendered && !sheet.minimized);
  }

  /** Where it stands beside the hero's open sheet; nothing without one. */
  #beside() {
    if (!this.isBeside) return {};
    const { sheet } = this.hero;
    const width = Number(this.position.width) || 0;
    const wide = sheet.element.offsetWidth;
    const left = Math.min(sheet.position.left, Math.max(0, window.innerWidth - width - wide - 2 * GAP));
    if (left < sheet.position.left) sheet.setPosition({ left });
    return { left: Math.min(left + wide + GAP, window.innerWidth - width - GAP), top: sheet.position.top };
  }

  /** @override */
  async _onFirstRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onFirstRender(context, options);
    this.element.addEventListener("change", (/** @type {Event} */ event) => {
      void this.#onChange(/** @type {HTMLInputElement|HTMLSelectElement} */ (event.target));
    });
    // the Ancestry is the walk's only locked pick
    this.element.addEventListener(LOCK_EVENT, (/** @type {any} */ event) => {
      this.#forced = event.detail.open;
    });
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    const pen = /** @type {HTMLElement|null} */ (this.element.querySelector("[data-action=editWalk]"));
    if (pen) pen.hidden = !this.#designs();
    this.mark();
  }

  /** @override */
  _onClose(/** @type {any} */ options) {
    void super._onClose(options);
    this.on = false;
    this.mark();
  }

  /**
   * Goes to a step; the sheet follows.
   * @param {number} n
   */
  async #go(n) {
    this.#at = n;
    this.#custom = "";
    this.#copied = "";
    await this.render();
    this.#show();
  }

  /** @this {HeroWalk} */
  static async #onStep(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const n = Number(target.dataset.to);
    if (n >= 0) {
      await this.#go(n);
      return;
    }
    // back from the first line: which hero, again
    this.#who = this.#hero;
    this.#follow(null);
    await this.render();
  }

  /** @this {HeroWalk} */
  static async #onEnd() {
    if (!this.#copied && !this.#warned && this.#missing().length) {
      this.#warned = true;
      await this.render();
      return;
    }
    if (this.hero) await noteStart(this.hero);
    await this.close();
  }

  /**
   * The hero picked, or a new one made, and the first line opened on it.
   * @this {HeroWalk}
   */
  static async #onWho() {
    const hero = this.#who === NEW ? await foundry.documents.Actor.create(newHeroData()) : game.actors?.get(this.#who);
    if (!hero) return;
    this.#follow(hero);
    await this.render();
  }

  /**
   * Opens the hero's sheet beside the steps, or brings it to the front.
   * @this {HeroWalk}
   */
  static async #onSheet() {
    const sheet = this.hero?.sheet;
    if (!sheet) return;
    if (sheet.rendered) sheet.bringToFront();
    else await sheet.render({ force: true });
    this.setPosition(this.#beside());
    this.#show();
  }

  /**
   * Puts the step under way back to how a new hero has it.
   * @this {HeroWalk}
   */
  static async #onReset() {
    const { hero } = this;
    const row = this.#step()?.row;
    if (!hero || !row) return;
    this.#custom = "";
    await resetStep(hero, String(row.check ?? ""), t("DidReset", { name: String(hero.name), step: String(row.step).replace(/\.$/u, "") }));
  }

  /** @this {HeroWalk} */
  static async #onPortrait() {
    if (this.hero) await pickPortrait(this.hero);
  }

  /** @this {HeroWalk} */
  static async #onEdit() {
    this.#editing = !this.#editing;
    await this.render();
  }

  /**
   * The designer, on a new Ancestry or Profession: once it is saved it stands in the list.
   * @this {HeroWalk}
   */
  static async #onDesign(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    await designNew(/** @type {"profession"|"ancestry"} */ (target.dataset.kind));
  }

  /**
   * A weapon or armor of the player's own, for the hero's gear.
   * @this {HeroWalk}
   */
  static async #onSignature(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const { hero } = this;
    if (!hero) return;
    await this.#kept(target.dataset.kind === "armor" ? signatureArmor(hero, await itemsOf(EQUIPMENT, isArmor)) : signatureWeapon(hero));
  }

  /**
   * A pregen is copied whole, and the hero is made; a template leaves the rest of the steps to walk.
   * @this {HeroWalk}
   */
  static async #onStart() {
    const { hero } = this;
    if (!hero || !this.#start) return;
    if (this.#way === "template") {
      if (await startFrom(hero, this.#start)) await this.#go(this.#open());
      return;
    }
    const from = /** @type {any} */ (await foundry.utils.fromUuid(this.#start));
    if (!from || !(await copyHero(hero, from))) return;
    this.#copied = from.name;
    await this.render();
  }

  /**
   * Writes the numbers the rules fix for this step.
   * @this {HeroWalk}
   */
  static async #onFill() {
    const { hero } = this;
    const step = this.#step();
    if (!hero || !step?.stands) return;
    const homes = /** @type {Record<string, (n: number) => Record<string, unknown>>} */ ({
      wealth: (n) => ({ wealth: n }),
      // no level at all is no Repute
      repute: (n) => leading(n ? (lifeLevels().find((l) => l.repute === n)?.n ?? 0) : 0),
    });
    const written = (/** @type {{key: string, book: unknown}} */ f) => {
      const own = mayHold(homes, f.key)?.(Number(f.book));
      return own ? Object.entries(own).map(([key, value]) => [`flags.${MODULE_ID}.sheet.${key}`, value]) : [[`system.stats.${f.key}`, f.book]];
    };
    await change(hero, Object.fromEntries(step.stands.fill.flatMap(written)));
  }

  /** Whom the walk is for, and what they start from. */
  async #onBegin(/** @type {HTMLInputElement|HTMLSelectElement} */ el) {
    if (el.name === "who") this.#who = el.value;
    else if (el.name === "way") [this.#way, this.#start] = [el.value, ""];
    else this.#start = el.value;
    await this.render();
  }

  /**
   * Something was picked or typed: it goes to the sheet.
   * @param {HTMLInputElement|HTMLSelectElement} el
   */
  async #onChange(el) {
    const { hero } = this;
    if (["who", "way", "start"].includes(el.name)) {
      await this.#onBegin(el);
      return;
    }
    if (!hero || !el.name) return;
    const wrote = el.name === "example" ? takeExample(hero, el.value) : writeField(hero, el.name, el.value, /** @type {HTMLInputElement} */ (el).checked);
    if (wrote) {
      await this.#kept(wrote);
      return;
    }
    const [what, ...at] = el.name.split(".");
    const field = ["own", "rating"].includes(String(at.at(-1))) ? String(at.pop()) : "pick";
    const id = at.join(".");
    // Custom waits for its name
    this.#custom = field === "pick" && el.value === CUSTOM ? el.name : "";
    if (this.#custom) {
      /** @type {HTMLElement|null} */ (el.parentElement?.querySelector(".sots-pick-own"))?.focus();
      return;
    }
    if (what === "tier" || what === "learned") {
      await hero.setFlag(MODULE_ID, "sheet", { [what]: el.value.trim() });
      return;
    }
    if (what === "hurts") {
      await sorceryOf(hero)?.update({ [`flags.${MODULE_ID}.role.track`]: el.value });
      return;
    }
    if (what === "profession" || what === "ancestry") {
      await this.#origin(field, el.value);
      return;
    }
    const list = /** @type {Partial<Record<string, "allegiances"|"spheres"|"languages">>} */ ({ allegiance: "allegiances", sphere: "spheres", language: "languages" })[what];
    if (list) {
      await this.#line(list, id, field, el);
    }
  }

  /**
   * Shows what was kept of what was typed, also where that changed nothing.
   * @param {Promise<unknown>} wrote
   */
  async #kept(wrote) {
    await wrote;
    if (this.on) await this.render();
  }

  /**
   * An Ancestry or a Profession picked, typed, or taken off.
   * @param {string} field
   * @param {string} value
   */
  async #origin(field, value) {
    const { hero } = this;
    const def = field === "pick" && value ? /** @type {any} */ (await foundry.utils.fromUuid(value)) : null;
    if (def) {
      await giveOrigin(hero, def, { fresh: !advanced(hero) });
      return;
    }
    const origin = originOf(hero);
    if (origin) await takeOrigin(hero, [origin], !advanced(hero));
    await hero.setFlag(MODULE_ID, "sheet", { origin: "profession" });
    if (occupation(hero) || value) await typeProfession(hero, value);
  }

  /**
   * A line of the sheet's lists picked, named, ranked or taken off; a new one is added where none stood.
   * @param {"allegiances"|"spheres"|"languages"} list
   * @param {string} id
   * @param {string} field
   * @param {HTMLInputElement|HTMLSelectElement} el
   */
  async #line(list, id, field, el) {
    const { hero } = this;
    const doc = field === "pick" && el.value && list !== "languages" ? /** @type {any} */ (await foundry.utils.fromUuid(el.value)) : null;
    const linked = doc && { name: String(doc.name), uuid: String(doc.uuid), ...(list === "spheres" ? { health: Boolean(doc.system.fields?.health), morale: Boolean(doc.system.fields?.morale) } : {}) };
    const entry = field === "own" || (list === "languages" && el.value) ? { name: el.value.trim(), uuid: "" } : linked;
    const rating = whole(el.value);
    await inTurn(hero, () => {
      const now = sheetOf(hero)[list];
      const has = read(list, now).find((e) => e.id === id);
      if (!has) return entry?.name ? hero.setFlag(MODULE_ID, "sheet", { [list]: add(list, now, foundry.utils.randomID(), { ...entry, ...(list === "allegiances" ? { side: id.endsWith("against") ? "against" : "for", rating: 1, pool: 1 } : {}) }) }) : undefined;
      // the points go with the rank: a new hero has spent none
      const said = field === "rating" ? { rating, pool: Math.max(0, has.pool + rating - has.rating) } : entry;
      const next = field === "rating" || entry?.name ? update(list, now, id, said) : remove(list, now, id);
      return hero.setFlag(MODULE_ID, "sheet", { [list]: next });
    });
  }
}

/** Keeps the walk beside the sheets: it turns to the hero whose sheet opens, and follows every change to it. */
export function registerHeroWalk() {
  Hooks.on("renderApplicationV2", (/** @type {any} */ app, /** @type {HTMLElement} */ _html, /** @type {any} */ _context, /** @type {any} */ options) => {
    const w = walk();
    if (!w?.on || app.document?.type !== "pc" || app.document !== app.document?.sheet?.document) return;
    if (options?.isFirstRender) w.turnTo(app.document);
    if (app.document.id === w.hero?.id) w.mark();
  });
  for (const hook of ["createActor", "updateActor", "deleteActor"]) {
    Hooks.on(/** @type {any} */ (hook), (/** @type {any} */ actor) => {
      if (actor.type === "pc" && walk()?.on) void walk()?.render();
    });
  }
  for (const hook of ["createItem", "updateItem", "deleteItem"]) {
    Hooks.on(/** @type {any} */ (hook), (/** @type {any} */ item) => {
      // the hero's own, or an origin to pick
      if (walk()?.on && (item.parent ? item.parent.id === walk()?.hero?.id : isOrigin(item))) void walk()?.render();
    });
  }
  // a hover reads the page its ability, faction or origin links to
  for (const hook of ["createJournalEntryPage", "updateJournalEntryPage", "deleteJournalEntryPage"]) {
    Hooks.on(/** @type {any} */ (hook), () => {
      if (walk()?.on) void walk()?.render();
    });
  }
  Hooks.on(/** @type {any} */ (OPTION_HOOK), () => {
    if (walk()?.on) void walk()?.render();
  });
}
