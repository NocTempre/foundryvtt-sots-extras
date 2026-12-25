/**
 * The window the chase and the race are: what is picked and typed in it, and
 * its buttons. chase-draw.mjs says what it shows, chase.mjs keeps the contest.
 */
import { actorWith } from "../find.mjs";
import { heroesHere } from "../party.mjs";
import { readPick } from "../pick.mjs";
import { alone, contestFrom, crewOf, ended, goesNow, isLocked, leadSet, locking, oneMore, placed, scattered, settle, started, stays, together, toRace } from "./chase-math.mjs";
import { doesOf } from "./does.mjs";
import { wholeRow } from "./does-math.mjs";
import { abilityName, actorOf, boost, boosted, choose, convert, keep, leaveBehind, pursuit, rankIn, rollFor, save, testWith, testing, testsWith } from "./chase.mjs";
import { openFight } from "./chase-fight.mjs";
import { boostOf, setBoost } from "./boost.mjs";
import { spreadOut } from "./muster.mjs";
import { countFor, MANY } from "./muster-math.mjs";
import { malusOf, malusUsed } from "./malus.mjs";
import { rulesValues } from "./rules.mjs";
import { isFoe, isHostile } from "./sides.mjs";
import { int, whole } from "../numbers.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { selectedActors } from "./field.mjs";
import { opensAt } from "../window-size.mjs";
import { partsOf, RedrawsParts } from "../sheet/parts.mjs";
import { KeepsTyping } from "../sheet/writes.mjs";
import { NOTHING, betweenOf, gm, playOf, setupOf } from "./chase-draw.mjs";
import { words } from "../text.mjs";

const t = words("Pursuit");

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** @typedef {import("./chase-math.mjs").Contest} Contest */
/** @typedef {import("./chase-math.mjs").Row} Row */
/** @typedef {import("./chase.mjs").Turn} Turn */
/** @typedef {import("./chase-draw.mjs").Person} Person */
/** @typedef {import("./chase-draw.mjs").Draft} Draft */

/** How many a token stands for: a fight saved ahead keeps several on one until it begins. */
const manyOf = (/** @type {any} */ token) => countFor(isFoe(token) ? token.getFlag(MODULE_ID, MANY) : null, heroesHere().length);

/** Those who may be in it: the party, and who stands on the scene, as many as each token stands for. A lone foe runs, or the ones selected. */
function people() {
  const canvas = /** @type {any} */ (globalThis).canvas;
  const picked = selectedActors();
  const tokens = /** @type {any[]} */ (canvas?.scene?.tokens?.contents ?? []).filter((x) => x.actor?.type === "npc");
  const lone = tokens.filter(isHostile).reduce((sum, x) => sum + manyOf(x), 0) === 1;
  const key = "athletics";
  const base = int(rulesValues().chaseTest);
  const one = (/** @type {any} */ actor, /** @type {string} */ name, /** @type {any} */ who) => {
    const foe = isFoe(who);
    const runs = foe && (lone || picked.has(actor.uuid));
    const malus = malusOf(actor)?.value ?? 0;
    return { id: foundry.utils.randomID(), name, uuid: String(actor.uuid), foe, side: runs ? "a" : "b", key, ability: abilityName(key, actor), rank: rankIn(actor, key), difficulty: base, in: actor.type === "pc" || runs, extra: boostOf(actor, key), give: boostOf(actor, key) ? 0 : Math.min(malus, int(rulesValues().chaseMalus)) };
  };
  return [...heroesHere().map((a) => one(a, a.name, a)), ...tokens.flatMap((x) => Array.from({ length: manyOf(x) }, (_, i, all = manyOf(x)) => one(x.actor, all > 1 ? `${x.name} ${i + 1}` : x.name, x)))];
}

/**
 * Each of those in it gets a token of their own, where one stood for several.
 * @param {Person[]} rows
 */
async function onTheirOwn(rows) {
  /** @type {Map<string, any[]>} */
  const each = new Map();
  for (const x of /** @type {any[]} */ ((/** @type {any} */ (globalThis).canvas)?.scene?.tokens?.contents ?? [])) {
    const { uuid } = x.actor ?? {};
    if (manyOf(x) > 1 && rows.some((r) => r.uuid === uuid) && !each.has(uuid)) each.set(uuid, await spreadOut(x, manyOf(x)));
  }
  return rows.map((r) => {
    const token = each.get(r.uuid)?.shift();
    return token ? { ...r, uuid: String(token.actor.uuid), name: String(token.name) } : r;
  });
}

/**
 * One being set up without whoever was deleted since; those who went with them go on without them.
 * @param {Draft} d
 * @returns {Draft}
 */
const withoutGone = (d) => d.rows.filter((r) => !actorOf(r)).reduce((left, { id }) => {
  const next = /** @type {any} */ (alone(/** @type {any} */ (left), id));
  return { ...next, bolt: next.bolt === id ? "" : next.bolt, rows: next.rows.filter((/** @type {Person} */ r) => r.id !== id) };
}, d);

/** Someone set up to test with this ability, what stands on it for a boost with them. */
const onTo = (/** @type {Person} */ r, /** @type {string} */ key) => ({ ...r, ...testing(actorOf(r), key), ...(boosted(r) ? { extra: boostOf(actorOf(r), key) } : {}) });
/** Everyone who has this ability tests with it. */
const allOnTo = (/** @type {Person[]} */ rows, /** @type {string} */ key) => rows.map((r) => (key && r.key !== key && key in testsWith(actorOf(r)) ? onTo(r, key) : r));

/**
 * One being set up, filled in from what a beat keeps of its chase: the ability,
 * how each side wins and the points that come back. Whoever has to be beaten
 * stands on the side they lose with; the rest stay where they were.
 * @param {Draft} d
 * @param {import("./group-ask-math.mjs").Ask} ask
 */
function filledFrom(d, { keys, chase }) {
  if (!chase) return { draft: d, gone: /** @type {string[]} */ ([]) };
  let rows = allOnTo(d.rows, keys[0] ?? "");
  const gone = /** @type {string[]} */ ([]);
  const winning = (/** @type {"a"|"b"} */ side) => {
    const { beaten, ...wins } = chase.wins[side];
    if (!beaten) return wins;
    // a token's own foe is the one of the world it was made of
    const row = rows.find((r) => actorWith(String(actorOf(r)?.id))?.uuid === beaten);
    if (!row) gone.push(String(/** @type {any} */ (foundry.utils.fromUuidSync(/** @type {any} */ (beaten)))?.name ?? ""));
    // last on their side, so that a pool of someone else there stands for it before their own
    if (row) rows = [...rows.filter((r) => r !== row), { ...row, in: true, side: side === "a" ? "b" : "a" }];
    return { ...wins, beaten: row?.id ?? "" };
  };
  const wins = { a: winning("a"), b: winning("b") };
  return { draft: { ...d, rows, trail: chase.trail, wins, back: { ...chase.back, to: chase.back.of } }, gone };
}

const rowSet = (/** @type {Contest} */ c, /** @type {string|null} */ id, /** @type {Partial<Row>} */ change) => settle({ ...c, rows: c.rows.map((r) => (r.id === id ? { ...r, ...change } : r)) });
const actSet = (/** @type {Contest} */ c, /** @type {string|undefined} */ id, /** @type {Partial<Contest["acts"][number]>} */ change) => ({ ...c, acts: c.acts.map((a) => (a.id === id ? { ...a, ...change } : a)) });

/** What each field the GM types in does to one under way: id is its row's, act the other act it is about. */
const TYPED = /** @type {Partial<Record<string, (c: Contest, typed: {id: string, value: string, act: string|undefined}) => Contest>>} */ ({
  difficulty: (c, { id, value }) => rowSet(c, id || c.up, { difficulty: whole(value) }),
  mod: (c, { value }) => rowSet(c, c.up, { mod: int(value) }),
  next: (c, { id, value }) => rowSet(c, id, { next: int(value) }),
  rank: (c, { id, value }) => rowSet(c, id, { rank: value.trim() === "" ? null : whole(value) }),
  extra: (c, { id, value }) => ({ ...c, rows: c.rows.map((r) => (r.id === id ? { ...r, extra: whole(value), had: Math.max(r.had, int(value)) } : r)) }),
  lead: (c, { id, value }) => leadSet(c, id, int(value)),
  rounds: (c, { value }) => ({ ...c, rounds: Math.max(c.round, int(value)) }),
  does: (c, { value, act }) => actSet(c, act, { does: /** @type {any} */ (value) }),
  by: (c, { value, act }) => actSet(c, act, { by: int(value) }),
});

/** The window both tools are. */
export class PursuitApp extends KeepsTyping(RedrawsParts(HandlebarsApplicationMixin(ApplicationV2))) {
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

  static PARTS = partsOf("pursuit", ["setup", "bar", "track", "between", "foot", "turn"], {}, ["pursuit-who", "pursuit-every"]);

  /** @type {"chase"|"race"} */
  static KIND = "chase";

  /** @type {Draft|null} what the GM sets up, before it starts */
  draft = null;

  /** @type {Turn & {of: string, mod: boolean, other: string}} what this seat means to spend, and for whose turn */
  #turn = { ...NOTHING, of: "", mod: false, other: "" };

  /** @type {string[]} what to say of the beat it was filled in from */
  #from = [];

  /** The rounds typed for a race made of the chase. */
  #rounds = 0;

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

  /**
   * Begins setting one up, blank or filled in from a beat.
   * @param {{ask: import("./group-ask-math.mjs").Ask, title: string}|null} [beat]
   */
  setUp(beat = null) {
    const rules = rulesValues();
    this.draft = /** @type {any} */ ({ ...contestFrom({ kind: this.kind, rows: people(), rounds: 0, act: int(rules.chaseAction), where: "test" }) });
    if (this.draft && this.kind === "race") this.draft.rows = this.draft.rows.map((r) => ({ ...r, side: "a" }));
    this.#picked = "";
    this.#from = [];
    if (!beat || !this.draft) return;
    const { draft, gone } = filledFrom(this.draft, beat.ask);
    this.draft = draft;
    this.#from = [t("FromBeat", { name: beat.ask.name || beat.title }), ...gone.map((name) => (name ? t("NotOnScene", { name }) : t("NotInWorld")))];
  }

  /** What this seat means to spend, forgotten when another is up. */
  #mine(/** @type {Contest} */ c) {
    const of = `${c.kind}${c.round}${c.up}${c.rows.find((r) => r.id === c.up)?.key}`;
    if (this.#turn.of !== of) this.#turn = { ...NOTHING, of, mod: false, other: "" };
    return this.#turn;
  }

  /** What the drawing of it goes by besides the contest itself. */
  #look() {
    return { setUp: Boolean(this.draft), picked: this.#picked, turn: this.#turn, from: this.#from, rounds: this.#rounds };
  }

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const base = await super._prepareContext(options);
    if (this.draft) {
      this.draft = withoutGone(this.draft);
      const inside = { ...this.draft, rows: this.draft.rows.filter((r) => r.in) };
      return Object.assign(base, { setup: setupOf(this.#look(), this.draft), between: betweenOf(inside) });
    }
    const c = this.now;
    if (!c) return base;
    this.#mine(c);
    return Object.assign(base, playOf(this.#look(), c));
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

  /** A field changed that any seat may: what it means to spend, and what it tests with. True when it was one. */
  async #onOwn(/** @type {string} */ name, /** @type {string} */ id, /** @type {string} */ value) {
    if (name === "spend") {
      this.#turn.spend = int(value);
      await this.render();
      return true;
    }
    if (this.draft || !(name === "key" || (name === "every" && value))) return false;
    await testWith(id, value);
    return true;
  }

  async #onChange(/** @type {HTMLInputElement|HTMLSelectElement} */ el) {
    const name = el.name || (el.dataset.field ?? "");
    const id = (el.closest("[data-row]")?.getAttribute("data-row") ?? "");
    if ((await this.#onOwn(name, id, el.value)) || !gm()) return;
    if (el.dataset.pools) await this.#onPools(el.dataset.pools, name, el.value);
    else if (this.draft) await this.#onDraft(name, id, el.value);
    else if (name === "other") this.#turn.other = el.value;
    else if (name === "raceRounds") {
      this.#rounds = whole(el.value);
      await this.render();
    } else if (name === "adds") await this.#onAdds(int(el.value));
    else {
      const change = TYPED[name];
      if (change) await save((c) => change(c, { id, value: el.value, act: el.dataset.act }));
      // a number that can't be changes nothing: the field shows again the one that holds
      await this.render();
    }
  }

  /** How a side wins, or what the count of tests between two pools does. */
  #onPools(/** @type {string} */ what, /** @type {string} */ name, /** @type {string} */ value) {
    const n = whole(value);
    return this.#change((c) => {
      const withTyped = () => {
        if (what === "back") return { ...c, back: { ...c.back, [name]: ["of", "to"].includes(name) ? value : n } };
        return what === "made"
          ? { ...c, made: { ...c.made, [c.back.of]: n } }
          : { ...c, wins: { ...c.wins, [what]: { ...c.wins[what], [name]: ["wins", "beaten"].includes(name) ? value : n } } };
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
    const d = /** @type {Draft} */ (this.draft);
    const n = whole(value);
    if (name === "every") d.rows = allOnTo(d.rows, value);
    else if (id) {
      d.rows = d.rows.map((r) => {
        if (r.id !== id) return r;
        const actor = actorOf(r);
        if (name === "key") return onTo(r, value);
        if (name === "rank") return { ...r, rank: value.trim() === "" ? null : n };
        if (name === "give") return { ...r, give: Math.min(n, malusOf(actor)?.value ?? 0) };
        return ["difficulty", "extra"].includes(name) ? { ...r, [name]: n } : r;
      });
    } else if (/^(?:goal|trail)/u.test(name)) {
      const [key] = name.split(".", 1);
      const got = Object.fromEntries([.../** @type {NodeListOf<HTMLInputElement|HTMLSelectElement>} */ (this.element.querySelectorAll(`[name^="${key}"]`))].map((x) => [x.name, x.value]));
      const pick = readPick(got, key, []);
      // a custom number is typed next
      if (name === key && pick?.id === "custom") return;
      Object.assign(d, { [key]: Math.max(0, pick?.n ?? 0) });
    } else if (["rounds", "act"].includes(name)) Object.assign(d, { [name]: n });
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
    this.draft = null;
    // what is typed until it is kept would be in neither the draft nor the chase
    const content = /** @type {HTMLElement} */ (this.element.querySelector(".window-content"));
    content.inert = true;
    try {
      await this.#begin(d);
    } finally {
      content.inert = false;
    }
  }

  /** Starts what was set up. */
  async #begin(/** @type {Draft} */ d) {
    const inside = await onTheirOwn(d.rows.filter((r) => r.in));
    // what a foe spends on a boost leaves its pool now
    const rows = [];
    for (const r of inside) {
      // no more than buys a whole point
      const give = malusUsed(r.give, "general");
      const got = r.extra + (give ? await boost(r, give) : 0);
      if (boosted(r)) await setBoost(actorOf(r), r.key, got);
      rows.push({ ...r, extra: got, had: got });
    }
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

  /** @this {PursuitApp} */
  static async #onRace() {
    const rounds = this.#rounds;
    if (gm() && rounds > 0) {
      this.#rounds = 0;
      await save((c) => toRace(c, rounds));
    }
  }

  static async #onBroke(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    if (gm()) await save((c) => ended(c, /** @type {"a"|"b"|"none"} */ (target.dataset.side)));
  }

  static async #onAgain() {
    if (gm()) await save((c) => oneMore(c));
  }

  static async #onChoose(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    await choose(PursuitApp.#who(target), String(target.dataset.k));
  }

  /** @this {PursuitApp} */
  static async #onFight(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const c = this.now;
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
