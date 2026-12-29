/**
 * The Chase window: what is dragged, picked and typed in it, and its buttons.
 * chase-draw.mjs and chase-turn.mjs say what it shows, chase.mjs keeps the chase.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { WithPen } from "../frame.mjs";
import { LOCK_EVENT, holdControl } from "../locks.mjs";
import { partsOf, RedrawsParts, showPages } from "../sheet/parts.mjs";
import { KeepsTyping } from "../sheet/writes.mjs";
import { boardOf, gm, mayRegroup, MORE, NOTHING, RULE, titleOf } from "./chase-draw.mjs";
import { madeSet, roundSet, unspent, upSet, whySet } from "./chase-edit.mjs";
import { openFight } from "./chase-fight.mjs";
import { alone, bothSides, byHand, contestFrom, dropped, ended, goesNow, isIn, leadSet, litOr, oneMore, ruled, scattered, sided, started, stays, tidied, typedIn } from "./chase-math.mjs";
import { VEHICLE, actorOf, fromBeat, onTheirOwn, people, pointsOf, synced, toBeat, usualOf } from "./chase-people.mjs";
import { mayStand, missingOf, moved, valuesFrom } from "./chase-rules.mjs";
import { turnOf } from "./chase-turn.mjs";
import { boost, choose, edit, keep, leaveBehind, pursuit, rollFor, save, setPoints, testWith } from "./chase.mjs";
import { doesOf } from "./does.mjs";
import { wholeRow } from "./does-math.mjs";
import { malusGives, malusOf } from "./malus.mjs";
import { closestTo } from "../find.mjs";
import { int, whole } from "../numbers.mjs";
import { words } from "../text.mjs";
import { opensAt } from "../window-size.mjs";

const t = words("Pursuit");
const whyLocked = words("Lock.Why");

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** @typedef {import("./chase-math.mjs").Contest} Contest */
/** @typedef {import("./chase-people.mjs").Person} Row */
/** @typedef {import("./chase-rules.mjs").RuleId} RuleId */
/** @typedef {import("./chase-rules.mjs").Box} Box */
/** @typedef {import("./group-ask-math.mjs").ChaseAsk} ChaseAsk */
/** @typedef {{chase: ChaseAsk|undefined, title: string, keeps?: (chase: ChaseAsk) => unknown}} Beat what a beat keeps of its chase, what it is called, and, where the board is opened to change that, where it goes */
/** @typedef {{person: string}|{rule: RuleId, from: string}} Dragged */

const number = (/** @type {string} */ value) => (value.trim() === "" ? null : whole(value));
const rowSet = (/** @type {Contest} */ c, /** @type {string|null} */ id, /** @type {Partial<Row>} */ change) => ({ ...c, rows: c.rows.map((r) => (r.id === id ? { ...r, ...change } : r)) });
const actSet = (/** @type {Contest} */ c, /** @type {string|undefined} */ id, /** @type {Partial<Contest["acts"][number]>} */ change) => ({ ...c, acts: c.acts.map((a) => (a.id === id ? { ...a, ...change } : a)) });

/** Points of a foe's own pool that come to at least so many of the ability it tests. */
function costOf(/** @type {number} */ gives, /** @type {number} */ has) {
  for (let cost = 0; cost <= has; cost++) if (malusGives(cost, "general") >= gives) return cost;
  return has;
}

/** Whoever was deleted since is out of it; those who went with them go on without them. */
const withoutGone = (/** @type {Contest} */ d) => d.rows.filter((r) => !actorOf(r)).reduce((left, { id }) => {
  const next = left.rows.filter((r) => r.aboard === id).reduce((c, r) => alone(c, r.id), alone(left, id));
  return { ...next, rows: next.rows.filter((r) => r.id !== id) };
}, d);

/** What each field on someone's row does: id is the row's, act the other thing it is about. */
const TYPED = /** @type {Partial<Record<string, (c: Contest, typed: {id: string, value: string, act: string|undefined}) => Contest>>} */ ({
  difficulty: (c, { id, value }) => rowSet(c, id || c.up, { difficulty: number(value) }),
  key: (c, { id, value }) => rowSet(c, id, { key: value, give: 0 }),
  give: (c, { id, value }) => {
    const r = /** @type {Row} */ (c.rows.find((x) => x.id === id));
    return rowSet(c, id, { give: costOf(Math.max(0, int(value) - pointsOf(r).all), malusOf(actorOf(r))?.value ?? 0) });
  },
  sides: (c, { value }) => sided(c, value === "one"),
  mod: (c, { value }) => rowSet(c, c.up, { mod: int(value) }),
  lead: (c, { id, value }) => leadSet(c, id, int(value)),
  round: (c, { value }) => roundSet(c, int(value)),
  made: (c, { value, act }) => madeSet(c, String(act), int(value)),
  why: (c, { id, value }) => whySet(c, id, /** @type {import("./chase-math.mjs").Why} */ (value)),
  does: (c, { value, act }) => actSet(c, act, { does: /** @type {any} */ (value) }),
  by: (c, { value, act }) => actSet(c, act, { by: int(value) }),
});

/** The Chase window, for the GM to set one up in and for every seat while it runs. */
export class PursuitApp extends WithPen(KeepsTyping(RedrawsParts(HandlebarsApplicationMixin(ApplicationV2))), "editBoard") {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: `${MODULE_ID}-chase`,
    classes: ["sots-extras", "sots-frame", "sots-pursuit"],
    window: { resizable: true, minimizable: true, title: "SOTS-EXTRAS.Pursuit.Chase", icon: "fa-solid fa-person-running" },
    position: opensAt("broad"),
    actions: {
      editBoard: PursuitApp.#onPen, begin: PursuitApp.#onBegin, saveBeat: PursuitApp.#onSaveBeat, need: PursuitApp.#onNeed, pick: PursuitApp.#onPick, chip: PursuitApp.#onChip, here: PursuitApp.#onHere, out: PursuitApp.#onOut, back: PursuitApp.#onBack, mark: PursuitApp.#onMark, give: PursuitApp.#onGive, unspent: PursuitApp.#onUnspent,
      roll: PursuitApp.#onRoll, point: PursuitApp.#onPoint, special: PursuitApp.#onSpecial, more: PursuitApp.#onMore, modifier: PursuitApp.#onModifier, other: PursuitApp.#onOther, leave: PursuitApp.#onLeave, now: PursuitApp.#onNow,
      stay: PursuitApp.#onStay, ask: PursuitApp.#onAsk, scatter: PursuitApp.#onScatter, broke: PursuitApp.#onBroke, again: PursuitApp.#onAgain, choose: PursuitApp.#onChoose, fight: PursuitApp.#onFight, end: PursuitApp.#onEnd, putAway: PursuitApp.#onPutAway,
    },
  });

  static PARTS = partsOf("pursuit", ["lists", "turn", "rest", "rules", "foot"], { lists: ["[data-side=b] .sots-chase-units", "[data-side=a] .sots-chase-units"] }, ["pursuit-row", "pursuit-ability"]);

  static TABS = { primary: { initial: "who", tabs: ["who", "rules"].map((id) => ({ id, label: `SOTS-EXTRAS.Pursuit.Page.${id}` })) } };

  /** @type {Contest|null} what the GM sets up, before it starts */
  draft = null;

  /** @type {Beat|null} the beat it was filled in from, or is kept for */
  #beat = null;

  /** @type {import("./chase.mjs").Turn & {of: string, mod: boolean, other: string}} what this seat means to spend, and for whose turn */
  #turn = { ...NOTHING, of: "", mod: false, other: "" };

  /** @type {string[]} what to say of the beat it was filled in from */
  #says = [];

  /** Whose name was clicked, or which rule: the next click says where it goes. */
  #held = "";

  /** Which list of abilities is open in full. */
  #full = "";

  /** @type {Dragged|null} */
  #dragged = null;

  /** @type {Promise<unknown>|null} until the button of the mouse that is down is let go */
  #press = null;

  /** What it shows: the one being set up, or the one under way. */
  get now() {
    return this.draft ?? pursuit();
  }

  /** Whether what is set up can be changed: always before it starts, and with the pen on after. */
  get editing() {
    return gm() && (Boolean(this.draft) || Boolean(this.now?.open));
  }

  /** @override */
  get mayEdit() {
    return gm();
  }

  /** @override */
  get title() {
    return titleOf(this.now);
  }

  /**
   * Begins setting one up: with nobody in it, and no rule but the one a contest is, or as a beat has it.
   * @param {Beat|null} [beat]
   * @param {import("./chase-rules.mjs").Kind} [kind]
   */
  setUp(beat = null, kind = "chase") {
    this.#held = "";
    this.#full = "";
    this.#says = [];
    this.#beat = beat;
    if (!beat?.chase) {
      this.draft = synced(contestFrom({ kind, rows: people(), rules: kind === "contest" ? [{ rule: "fail", on: "all" }] : [] }));
      return;
    }
    const { draft, gone } = fromBeat(beat.chase);
    this.draft = draft;
    this.#says = [...(beat.keeps ? [] : [t("FromBeat", { name: beat.title })]), ...(gone ? [t("NotInWorld", { n: gone })] : [])];
  }

  /** What this seat means to spend, forgotten when another is up. */
  #mine(/** @type {Contest} */ c) {
    const of = `${c.round}${c.up}${c.rows.find((r) => r.id === c.up)?.key}`;
    if (this.#turn.of !== of) this.#turn = { ...NOTHING, of, mod: false, other: "" };
    return this.#turn;
  }

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const base = await super._prepareContext(options);
    if (this.draft) this.draft = withoutGone(this.draft);
    const c = this.now;
    if (!c) return base;
    const look = { edit: this.editing, held: this.#held, full: this.#full, turn: this.#mine(c), says: this.#says, beat: this.#beat?.keeps ? this.#beat.title : "" };
    return Object.assign(base, { pages: Object.values(base.tabs ?? {}), board: true, ...boardOf(look, c), ...(c.round && !look.edit ? turnOf(look, c) : {}) });
  }

  /** @override */
  async _onFirstRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onFirstRender(context, options);
    const el = /** @type {HTMLElement} */ (this.element);
    el.addEventListener("change", (event) => {
      void this.#onChange(/** @type {HTMLInputElement|HTMLSelectElement} */ (event.target));
    });
    el.addEventListener(LOCK_EVENT, (event) => {
      const { rule = "", on = "" } = closestTo(event.target, "[data-rule]")?.dataset ?? {};
      if (rule) void this.#change((c) => byHand(c, { rule, on }, /** @type {CustomEvent} */ (event).detail.open));
    });
    // a press right after typing would lose its button to the redraw that the typing makes
    el.addEventListener("pointerdown", () => {
      this.#press = new Promise((done) => {
        const page = el.ownerDocument;
        for (const over of ["pointerup", "pointercancel", "dragend"]) page.addEventListener(over, () => setTimeout(done), { once: true, capture: true });
      });
    }, true);
    el.addEventListener("click", (event) => {
      this.#onPlace(/** @type {HTMLElement} */ (event.target));
    });
    // Firefox starts no drag from a button, so a name and a rule are made to act like one
    el.addEventListener("keydown", (event) => {
      const at = /** @type {HTMLElement} */ (event.target);
      if (!["Enter", " "].includes(event.key) || !at.matches("[role=button]")) return;
      event.preventDefault();
      at.click();
    });
    el.addEventListener("dragstart", (event) => {
      this.#onDrag(event);
    });
    el.addEventListener("dragover", (event) => {
      const on = this.#dragged && this.#spotOf(/** @type {HTMLElement} */ (event.target), this.#dragged);
      this.#mark(on ?? null);
      if (on) event.preventDefault();
    });
    el.addEventListener("drop", (event) => {
      const dragged = this.#dragged;
      const on = dragged && this.#spotOf(/** @type {HTMLElement} */ (event.target), dragged);
      this.#mark(null);
      if (!dragged || !on) return;
      event.preventDefault();
      void this.#put(dragged, on);
    });
    el.addEventListener("dragend", () => {
      this.#dragged = null;
      this.#mark(null);
      this.#open(null);
    });
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    showPages(this);
    this.element.dataset.page = String(this.tabGroups.primary);
    if (this.window.title) this.window.title.textContent = this.title;
    const contest = this.now?.kind === "contest";
    const icon = /** @type {HTMLElement|undefined} */ (/** @type {any} */ (this.window).icon);
    icon?.classList.toggle("fa-scale-balanced", contest);
    icon?.classList.toggle("fa-person-running", !contest);
    this.#open(this.#held.startsWith(RULE) ? { rule: /** @type {RuleId} */ (this.#held.slice(RULE.length)), from: "" } : null);
    // the pen is for one under way: one being set up can always be changed, and one that is over only by the GM's hand
    const pen = /** @type {HTMLButtonElement|null} */ (this.element.querySelector(":scope > .window-header [data-action=editBoard]"));
    if (pen) holdControl(pen, this.#whyHeld, { fixed: Boolean(this.draft) });
    // it is as tall as what is in it: grown past the screen's edge, it moves up
    this.setPosition({});
    const up = /** @type {HTMLElement|null} */ (this.element.querySelector(".sots-chase-who.is-up"));
    if (up && (options.parts.includes("lists") || options.parts.includes("turn"))) up.scrollIntoView({ block: "nearest" });
  }

  /** Why the pen can't be turned now, or nothing. */
  get #whyHeld() {
    if (this.draft) return whyLocked("setUp");
    return this.now?.over ? whyLocked("over") : "";
  }

  /** @override */
  changeTab(/** @type {any[]} */ ...asked) {
    super.changeTab(...asked);
    this.element.dataset.page = String(this.tabGroups.primary);
  }

  /** Draws it again, once no button is held down. */
  async #draw() {
    await this.#press;
    await this.render();
  }

  /** Changes it, set up or under way. */
  async #change(/** @type {(c: Contest) => Contest} */ change) {
    if (!gm()) return;
    if (this.draft) {
      this.draft = synced(tidied(change(this.draft)));
      await this.#draw();
      return;
    }
    await save(change);
    // a number that can't be changes nothing: the field shows again the one that holds
    await this.render();
  }

  /** Shows what something is held over. */
  #mark(/** @type {HTMLElement|null} */ on) {
    for (const el of this.element.querySelectorAll(".is-over")) if (el !== on) el.classList.remove("is-over");
    on?.classList.add("is-over");
  }

  /** Shows the boxes a rule may go in. */
  #open(/** @type {{rule: RuleId, from: string}|null} */ held) {
    for (const el of /** @type {NodeListOf<HTMLElement>} */ (this.element.querySelectorAll("[data-zone]"))) el.classList.toggle("is-open", Boolean(held && el.dataset.zone && el.dataset.zone !== held.from && mayStand(held.rule, el.dataset.zone)));
  }

  #onDrag(/** @type {DragEvent} */ event) {
    const from = /** @type {HTMLElement} */ (event.target);
    const rule = /** @type {HTMLElement|null} */ (from.closest("[data-rule]"));
    const person = /** @type {HTMLElement|null} */ (from.closest("[data-row]"));
    this.#dragged = null;
    if (!gm() || (!rule && !person)) return;
    this.#dragged = rule ? { rule: /** @type {RuleId} */ (rule.dataset.rule), from: rule.dataset.on ?? "" } : { person: String(person?.dataset.row) };
    event.dataTransfer?.setData("text/plain", rule?.dataset.rule ?? person?.dataset.row ?? "");
    if ("rule" in this.#dragged) this.#open(this.#dragged);
  }

  /** Where something may go that is held over a place, or null: a rule to a box, someone to another or to a box. */
  #spotOf(/** @type {HTMLElement} */ at, /** @type {Dragged} */ held) {
    if ("rule" in held) {
      const zone = /** @type {HTMLElement|null} */ (at.closest("[data-zone]"));
      const to = zone?.dataset.zone ?? held.from;
      return to !== held.from && (!to || mayStand(held.rule, to)) ? zone : null;
    }
    const box = /** @type {HTMLElement|null} */ (at.closest("[data-side]"));
    const row = /** @type {HTMLElement|null} */ (at.closest("[data-row]"));
    if (!this.editing && !this.#mayStand(held.person, box, row)) return null;
    return row && box?.dataset.side && row.dataset.row !== held.person ? row : box;
  }

  /** While it is played, someone may only join others of their side, or leave them. */
  #mayStand(/** @type {string} */ id, /** @type {HTMLElement|null} */ box, /** @type {HTMLElement|null} */ row) {
    const c = this.now;
    const me = c?.rows.find((r) => r.id === id);
    if (!c || !me || me.out || !mayRegroup(c, me.side) || box?.dataset.side !== me.side) return false;
    return Boolean(me.ride || me.aboard || (row && row.dataset.row !== id));
  }

  /** Puts someone or a rule where it was dropped, or where the second click was. */
  async #put(/** @type {Dragged} */ held, /** @type {HTMLElement} */ on) {
    this.#held = "";
    if ("rule" in held) {
      await this.#change((c) => ruled(c, moved(c.rules, { ...held, to: on.dataset.zone ?? "" }, { fresh: usualOf(held.rule), round: Math.max(1, c.round) })));
      return;
    }
    const onto = on.dataset.row ?? "";
    await this.#change((c) => {
      const row = c.rows.find((r) => r.id === onto);
      const there = row && isIn(row) ? row.side : "";
      const to = /** @type {Box} */ (onto ? there : (on.dataset.side ?? ""));
      return dropped(c, held.person, { to, onto });
    });
  }

  /** What is picked up by a click, as a drag would hold it. */
  get #picked() {
    if (!this.#held) return null;
    return /** @type {Dragged} */ (this.#held.startsWith(RULE) ? { rule: this.#held.slice(RULE.length), from: "" } : { person: this.#held });
  }

  /** A click with a name or a rule picked up says where it goes. */
  #onPlace(/** @type {HTMLElement} */ at) {
    if (!this.#held || !gm() || at.closest("button, input, select, label, a, [data-action]")) return;
    const held = this.#picked;
    const on = held && this.#spotOf(at, held);
    if (on) void this.#put(held, on);
  }

  /** A field changed that any seat may: what it means to spend, and what it tests with. True when it was one. */
  async #onOwn(/** @type {string} */ name, /** @type {string} */ id, /** @type {string} */ value) {
    if (name === "spend") {
      this.#turn.spend = int(value);
      await this.#draw();
      return true;
    }
    if (this.editing || name !== "key" || !id) return false;
    await testWith(id, value);
    return true;
  }

  async #onChange(/** @type {HTMLInputElement|HTMLSelectElement} */ el) {
    const { name, value } = el;
    const id = el.closest("[data-row]")?.getAttribute("data-row") ?? "";
    if (value === MORE && el.localName === "select") {
      await this.#openFull(el);
      return;
    }
    this.#full = "";
    if ((await this.#onOwn(name, id, value)) || !gm() || !name) return;
    if (name === "other") this.#turn.other = value;
    else if (name === "points") await this.#onPoints(id, String(el.dataset.act), int(value));
    else if (name === "adds") await this.#onAdds(int(value));
    else if (name.includes(".")) await this.#onRule(name, value);
    else {
      const change = TYPED[name];
      if (change) await this.#change((c) => change(c, { id, value, act: el.dataset.act }));
    }
  }

  /** What someone has left is their own: it is written there, and shown again from there. */
  async #onPoints(/** @type {string} */ id, /** @type {string} */ key, /** @type {number} */ n) {
    const r = this.editing ? this.now?.rows.find((x) => x.id === id) : null;
    if (r) await setPoints(r, key, n);
    await this.render();
  }

  /** The list opens again with every ability in it. */
  async #openFull(/** @type {HTMLInputElement|HTMLSelectElement} */ el) {
    const id = el.closest("[data-row]")?.getAttribute("data-row");
    this.#full = id ? `row.${id}` : el.name.replace(/\.key$/u, "");
    await this.render();
    const again = /** @type {HTMLSelectElement|null} */ (this.element.querySelector(id ? `[data-row="${id}"] select[name=key]` : `select[name="${el.name}"]`));
    again?.focus();
    // where the browser wants another press first, the list is ready for it
    if (globalThis.navigator.userActivation.isActive) again?.showPicker();
  }

  /** What a rule says was typed over. */
  #onRule(/** @type {string} */ name, /** @type {string} */ value) {
    const [on, rule, field] = name.split(".");
    const say = ["key", "of", "join"].includes(field) ? value : number(value);
    return this.#change((c) => typedIn(c, { rule, on }, /** @type {import("./chase-rules.mjs").Field} */ (field), say));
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

  static #who(/** @type {HTMLElement} */ target) {
    return target.dataset.id ?? target.closest("[data-row]")?.getAttribute("data-row") ?? "";
  }

  /** @this {PursuitApp} */
  static async #onBegin() {
    const d = this.draft;
    if (!d || !gm() || missingOf(d.rules, d.rows, d)) return;
    this.draft = null;
    // whoever is up tests there
    this.changeTab("who", "primary");
    // what is typed until it is kept would be in neither the draft nor the chase
    const content = /** @type {HTMLElement} */ (this.element.querySelector(".window-content"));
    content.inert = true;
    try {
      await this.#begin(d);
    } finally {
      content.inert = false;
    }
  }

  /** Starts what was set up: those in it with a token of their own, and what a foe turned of its pool now taken from it. */
  async #begin(/** @type {Contest} */ d) {
    const inside = await onTheirOwn(d.rows.filter((r) => r.side));
    for (const r of /** @type {Row[]} */ (inside)) await boost(r, int(r.give));
    this.#held = "";
    await keep(started({ ...d, both: bothSides(d), rows: [...inside, ...d.rows.filter((r) => !r.side)].map((r) => ({ ...r, give: undefined })) }));
  }

  /**
   * The pen: from play to what was set up and back, on the page that is open.
   * @this {PursuitApp}
   */
  static async #onPen() {
    if (!gm() || this.draft) return;
    this.#held = "";
    this.#full = "";
    await edit(!this.editing);
    await this.render();
  }

  /** @this {PursuitApp} */
  static async #onSaveBeat() {
    const beat = this.#beat;
    if (!this.draft || !beat?.keeps || !gm()) return;
    await beat.keeps(toBeat(this.draft));
    await this.close();
  }

  /** @this {PursuitApp} */
  static #onNeed(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    this.changeTab(String(target.dataset.to), "primary");
  }

  /** @this {PursuitApp} */
  static async #onPick(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    if (!gm() || this.now?.over) return;
    const id = PursuitApp.#who(target);
    const row = /** @type {HTMLElement|null} */ (target.closest("[data-row]"));
    if (this.#held && this.#held !== id && row) {
      const on = this.#spotOf(row, { person: this.#held });
      if (on) await this.#put({ person: this.#held }, on);
      return;
    }
    this.#held = this.#held === id ? "" : id;
    await this.render();
  }

  /** @this {PursuitApp} */
  static async #onChip(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    if (!gm()) return;
    const held = `${RULE}${target.dataset.rule}`;
    this.#held = this.#held === held ? "" : held;
    await this.render();
  }

  /**
   * The name of a box says that what is picked up goes there.
   * @this {PursuitApp}
   */
  static async #onHere(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const held = this.#picked;
    const on = held && gm() && this.#spotOf(target, held);
    if (on) await this.#put(held, on);
  }

  /** @this {PursuitApp} */
  static async #onOut(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const { rule, on = "" } = /** @type {HTMLElement} */ (target.closest("[data-rule]")).dataset;
    await this.#change((c) => ruled(c, moved(c.rules, { rule: /** @type {RuleId} */ (rule), from: on, to: "" }, { fresh: {} })));
  }

  /**
   * What a beat said goes back in place of what was typed over it.
   * @this {PursuitApp}
   */
  static async #onBack(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const { rule = "", on = "" } = /** @type {HTMLElement} */ (target.closest("[data-rule]")).dataset;
    const field = /** @type {"n"|"tests"|"times"|"key"|"of"} */ (target.dataset.field);
    await this.#change((c) => ruled(c, c.rules.map((x) => (x.rule === rule && x.on === on ? { ...x, [field]: valuesFrom(x.was)[field] } : x))));
  }

  /** @this {PursuitApp} */
  static async #onMark(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const { id = "", mark } = target.dataset;
    if (mark === "link") {
      await this.#change((c) => litOr(c, id));
      return;
    }
    const row = this.now?.rows.find((r) => r.id === id);
    if (!row || !this.editing) return;
    if (mark === "up") {
      await this.#change((c) => upSet(c, id));
      return;
    }
    const key = mark === "sail" || mark === "bolt" ? mark : "skull";
    const on = !row[key];
    await this.#change((c) => tidied(rowSet(c, id, { [key]: on })));
    // being a vehicle is the actor's own, so that every chase opens with it
    if (key === "sail") await actorOf(row)?.setFlag(MODULE_ID, VEHICLE, on);
  }

  static async #onUnspent(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    if (gm()) await save((c) => (c.open ? unspent(c, String(target.dataset.id)) : c));
  }

  /** @this {PursuitApp} */
  static async #onGive(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const id = PursuitApp.#who(target);
    await this.#change((c) => {
      const r = /** @type {Row} */ (c.rows.find((x) => x.id === id));
      return rowSet(c, id, { give: costOf(malusGives(int(r.give), "general") + 1, malusOf(actorOf(r))?.value ?? 0) });
    });
  }

  /** @this {PursuitApp} */
  static async #onRoll() {
    const c = pursuit();
    if (c?.up) await rollFor(c.up, { ...this.#mine(c) });
  }

  /** @this {PursuitApp} */
  static async #onPoint(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    this.#turn.point = target.dataset.id ?? "";
    await this.render();
  }

  /** @this {PursuitApp} */
  static async #onSpecial(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    this.#turn.special = target.dataset.id ?? "";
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
    this.#turn.other = target.dataset.id ?? "";
    await this.render();
    /** @type {HTMLElement|null} */ (this.element.querySelector("[name=adds]"))?.focus();
  }

  static async #onLeave(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const id = PursuitApp.#who(target);
    // whoever is up is left out of it only where they are gone from the world
    if (id === pursuit()?.up) await save((c) => dropped(c, id, { to: "" }));
    else await leaveBehind(id);
  }

  static async #onNow(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    if (gm()) await save((c) => goesNow(c, PursuitApp.#who(target)));
  }

  static async #onStay(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    if (gm()) await save((c) => stays(c, target.dataset.id ?? ""));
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

  static async #onBroke(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    if (gm()) await save((c) => ended(c, /** @type {"a"|"b"|"none"} */ (target.dataset.won)));
  }

  static async #onAgain() {
    if (gm()) await save((c) => oneMore(c));
  }

  static async #onChoose(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    await choose(String(target.dataset.id), String(target.dataset.k));
  }

  /** @this {PursuitApp} */
  static async #onFight(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const c = pursuit();
    const button = /** @type {HTMLButtonElement} */ (target);
    if (!c || !gm() || button.disabled) return;
    // a second press while the fight is made would make another
    button.disabled = true;
    const at = Object.fromEntries([.../** @type {NodeListOf<HTMLSelectElement>} */ (this.element.querySelectorAll("select[data-range]"))].map((el) => [String(el.dataset.range), int(el.value)]));
    if (await openFight(c, "open", at)) await keep(null);
    else button.disabled = false;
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
