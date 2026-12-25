/**
 * A contest of two sides: a window on every seat that keeps whose test is next
 * and who is still in it. The GM starts one from the Stage Manager's tools,
 * with the ability it turns on and who takes part; each hero's player rolls
 * from their own line, and the GM rolls for the foes and may change any
 * number. Offered once the rules hold a Difficulty for it. One runs at a time,
 * kept in the world where a chase or race is too (chase.mjs); contest-math.mjs
 * turns it.
 */
import { WithPen } from "../frame.mjs";
import { heroesHere } from "../party.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { abilityKey, generalsOf } from "../sheet/abilities.mjs";
import { boardHead } from "../sheet/board-parts.mjs";
import { ask, rollFoeTest } from "../sheet/rolls.mjs";
import { inTurn, KeepsTyping } from "../sheet/writes.mjs";
import { onRelay, relay } from "../relay.mjs";
import { against, closed, inOrder, isTwoSided, joined, lastSet, mayTest, opened, raised, settle, tested, upSet } from "./contest-math.mjs";
import { rankIn } from "./chase-people.mjs";
import { answersFor, followTest, onFollowed } from "./follow.mjs";
import { rulesValues } from "./rules.mjs";
import { isFoe, isHostile } from "./sides.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { onBest } from "../sheet/best-thing.mjs";
import { selectedActors } from "./field.mjs";
import { postCard } from "../chat.mjs";
import { opensAt, WIDTHS } from "../window-size.mjs";
import { partsOf, RedrawsParts } from "../sheet/parts.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** @typedef {import("./contest-math.mjs").Contest} Contest */

const SETTING = "contest";
const ID = "sots-extras-contest";
const t = words("Contest");
const actorOf = (/** @type {string} */ uuid) => /** @type {any} */ (foundry.utils.fromUuidSync(uuid));

const kept = () => /** @type {any} */ (game.settings?.get(MODULE_ID, /** @type {any} */ (SETTING)));

/**
 * The one under way, or null.
 * @returns {Contest|null}
 */
export const contest = () => (kept()?.rows && kept().kind === "contest" ? kept() : null);

/** Whether the rules hold a Difficulty for one. */
export const contestsOffered = () => int(rulesValues().chaseTest) > 0;

/** Whether a chase is on: Refresh tokens wait for its end. */
export const chasing = () => kept()?.kind === "chase" && !kept().over;

const shown = () => /** @type {any} */ (foundry.applications.instances.get(ID));

/**
 * Changes it, one change at a time; the GM's client only.
 * @param {(now: Contest) => Contest} change
 */
const save = (change) =>
  inTurn(contest, async () => {
    const now = contest();
    if (!now) return;
    const next = change(now);
    if (next === now) return;
    await game.settings?.set(MODULE_ID, /** @type {any} */ (SETTING), /** @type {any} */ (next));
    if (next.over && !now.over) await postCard(null, `<p>${esc(ending(next))}</p>`);
  });

/** @param {Contest} c */
function ending(c) {
  const names = c.rows.filter((r) => c.over?.includes(r.id)).map((r) => r.name).join(", ");
  return t(names ? "Won" : "NoOne", { names });
}

/**
 * @param {string} id
 * @param {(row: import("./contest-math.mjs").Row) => Partial<import("./contest-math.mjs").Row>} change
 */
const row = (id, change) => save((c) => settle({ ...c, rows: c.rows.map((r) => (r.id === id ? { ...r, ...change(r) } : r)) }));

/** The hero's ability it turns on. */
const abilityOf = (/** @type {any} */ actor, /** @type {string} */ key) => actor?.items?.find((/** @type {any} */ i) => i.type === "generalAbility" && abilityKey(i, MODULE_ID) === key);

/** Who could be in one, each with the side they are likely on, and what the heroes can test. */
function peopleHere() {
  const heroes = heroesHere();
  const canvas = /** @type {any} */ (globalThis).canvas;
  const picked = selectedActors();
  const foes = /** @type {any[]} */ ((canvas?.scene?.tokens?.contents ?? []).map((/** @type {any} */ x) => ({ uuid: x.actor?.uuid, name: x.name, type: x.actor?.type, ally: !isFoe(x), against: isHostile(x) })).filter((/** @type {any} */ x) => x.uuid && x.type === "npc"));
  const people = [...heroes.map((a) => ({ uuid: a.uuid, name: a.name, side: "b" })), ...foes.map((f) => {
    const whichSide = () => {
      if (f.ally) return "b";
      return picked.has(f.uuid) || foes.filter((x) => x.against).length === 1 ? "a" : "";
    };
    return ({ ...f, side: whichSide() });
  })];
  /** @type {Map<string, string>} */
  const abilities = new Map(heroes.flatMap((a) => generalsOf(a).map((i) => /** @type {[string, string]} */ ([abilityKey(i, MODULE_ID), i.name]))).filter(([k]) => k));
  return { people, abilities };
}

/** Someone as a contest keeps them. */
const personOf = (/** @type {{name: string, uuid: string}} */ { name, uuid }, /** @type {"a"|"b"} */ side, /** @type {number} */ difficulty) => ({ id: foundry.utils.randomID(), name, uuid, side, difficulty, extra: 0, out: false, done: false, last: null });

/** What says who of them goes first. */
const placeOf = (/** @type {string} */ uuid, /** @type {string} */ key) => {
  const actor = actorOf(uuid);
  return { uuid, rank: rankIn(actor, key), foe: actor?.type !== "pc" };
};

/** The GM asks what it is and who is in it. */
async function startContest() {
  if (kept()?.rows) {
    void ui.notifications?.info(game.i18n?.localize("SOTS-EXTRAS.Pursuit.OneAtATime") ?? "");
    return;
  }
  const { people, abilities } = peopleHere();
  if (people.length < 2 || !abilities.size) {
    void ui.notifications?.info(t("NoPeople"));
    return;
  }
  const base = int(rulesValues().chaseTest);
  const got = await ask(
    t("Start"),
    `${boardHead({ name: t("Start"), category: "General" })
    }<div class="form-group"><label>${esc(t("Ability"))}</label><select name="key">${[...abilities].map(([k, n]) => `<option value="${esc(k)}" ${k === "athletics" ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></div>
<table class="sots-contest-who"><thead><tr><th>${esc(t("Who"))}</th><th>${esc(t("Side"))}</th><th>${esc(t("Difficulty"))}</th></tr></thead><tbody>${people.map((p, i) => `<tr><td>${esc(p.name)}</td><td><select name="side${i}"><option value="">${esc(t("NotIn"))}</option>${["a", "b"].map((s) => `<option value="${s}" ${p.side === s ? "selected" : ""}>${esc(t(`Sides.${s}`))}</option>`).join("")}</select></td><td><input name="difficulty${i}" type="number" min="1" step="1" value="${base}"></td></tr>`).join("")}</tbody></table>
<div class="form-group"><label>${esc(t("First"))}</label><select name="bolts"><option value="">${esc(t("Lowest"))}</option>${people.map((p) => `<option value="${esc(p.uuid)}">${esc(p.name)}</option>`).join("")}</select></div>
<p class="hint">${esc(t("FirstHint"))}</p>`,
    t("Go"),
    {},
    { cls: "sots-contest-dialog", width: WIDTHS.form },
  );
  if (!got) return;
  const answers = /** @type {Record<string, string>} */ (/** @type {unknown} */ (got));
  const all = people.flatMap((p, i) => {
    const side = answers[`side${i}`];
    if (!side) return [];
    return [{ ...placeOf(p.uuid, answers.key), row: personOf(p, /** @type {"a"|"b"} */ (side), int(answers[`difficulty${i}`]) || base) }];
  });
  const rows = inOrder(all, answers.bolts).map(({ row: r }) => r);
  if (new Set(rows.map((r) => r.side)).size < 2) {
    void ui.notifications?.warn(t("TwoSides"), { console: false });
    return;
  }
  await game.settings?.set(MODULE_ID, /** @type {any} */ (SETTING), /** @type {any} */ ({ kind: "contest", key: answers.key, ability: abilities.get(answers.key) ?? "", round: 1, rows, over: null }));
}

/**
 * With the pen on, someone is put on a side or taken out of it: whoever was not in it comes in, with the Difficulty the rules start from.
 * @param {string} id a row's, or the uuid of one who is in none
 * @param {string} side
 */
const sideSet = (id, side) => save((c) => {
  if (!side) return { ...c, rows: c.rows.filter((r) => r.id !== id) };
  const on = /** @type {"a"|"b"} */ (side);
  if (c.rows.some((r) => r.id === id)) return { ...c, rows: c.rows.map((r) => (r.id === id ? { ...r, side: on } : r)) };
  const who = peopleHere().people.find((p) => p.uuid === id);
  if (!who) return c;
  const mine = placeOf(id, c.key);
  return joined(c, personOf(who, on, int(rulesValues().chaseTest)), (r) => inOrder([placeOf(r.uuid, c.key), mine])[1] === mine);
});

/** What each field does with what is typed in it: id is the row's. */
const TYPED = /** @type {Record<string, (id: string, value: string) => Promise<void>>} */ ({
  difficulty: (id, value) => row(id, () => ({ difficulty: Math.max(1, int(value)) })),
  extra: (id, value) => row(id, () => ({ extra: int(value) })),
  last: (id, value) => save((c) => lastSet(c, id, value.trim() ? int(value) : null)),
  side: sideSet,
  round: (_id, value) => save((c) => ({ ...c, round: Math.max(1, int(value)) })),
  key: (_id, value) => save((c) => ({ ...c, key: value, ability: peopleHere().abilities.get(value) ?? c.ability })),
});

class ContestApp extends WithPen(KeepsTyping(RedrawsParts(HandlebarsApplicationMixin(ApplicationV2))), "editBoard") {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: ID,
    classes: ["sots-extras", "sots-frame", "sots-reference", "sots-contest"],
    window: { title: "SOTS-EXTRAS.Contest.Title", icon: "fa-solid fa-scale-balanced", resizable: true, minimizable: true },
    position: opensAt("form"),
    actions: { roll: ContestApp.#onRoll, out: ContestApp.#onOut, up: ContestApp.#onUp, editBoard: ContestApp.#onPen, end: ContestApp.#onEnd },
  });

  static PARTS = partsOf("contest", ["round", "rows"]);

  /** @override */
  get mayEdit() {
    return Boolean(game.user?.isGM);
  }

  get editing() {
    return Boolean(game.user?.isGM && contest()?.open);
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    const pen = /** @type {HTMLButtonElement|null} */ (this.element.querySelector(":scope > .window-header [data-action=editBoard]"));
    if (pen) pen.disabled = Boolean(contest()?.over);
    // nothing ends while the pen is on
    const end = /** @type {HTMLButtonElement|null} */ (this.element.querySelector("[data-action=end]"));
    if (end) end.disabled = this.editing;
  }

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const base = await super._prepareContext(options);
    const c = contest();
    if (!c) return base;
    const may = mayTest(c);
    const { editing } = this;
    const sides = Object.fromEntries([["", t("NotIn")], ["a", t("Sides.a")], ["b", t("Sides.b")]]);
    const here = editing ? peopleHere() : null;
    return Object.assign(base, {
      gm: game.user?.isGM,
      says: t("Round", { ability: c.ability, n: c.round }),
      editing, sides, round: c.round, key: c.key, waits: c.open && !editing ? t("Changing") : "",
      abilities: here ? { [c.key]: c.ability, ...Object.fromEntries(here.abilities) } : {},
      others: (here?.people ?? []).filter((p) => c.rows.every((r) => r.uuid !== p.uuid)),
      over: c.over ? ending(c) : "",
      rows: c.rows.map((r) => {
        const mine = Boolean(actorOf(r.uuid)?.isOwner);
        const resultSays = () => {
          if (r.last === null) return "";
          return r.last < 0 ? t("Failed", { n: -r.last }) : t("Beat", { n: r.last });
        };
        return { ...r, on: r.side, side: t(`Sides.${r.side}`), total: against(r), now: may === r.id, mine: mine && may === r.id && !c.open, types: editing || (game.user?.isGM && !c.open && may === r.id), next: t("Next", { name: r.name }), won: c.over?.includes(r.id), result: resultSays() };
      }),
    });
  }

  /** @override */
  _attachPartListeners(/** @type {string} */ id, /** @type {HTMLElement} */ part, /** @type {any} */ options) {
    super._attachPartListeners(id, part, options);
    for (const el of /** @type {NodeListOf<HTMLInputElement|HTMLSelectElement>} */ (part.querySelectorAll("[data-field]"))) {
      el.addEventListener("change", () => {
        // drawn again also where nothing changed, so that a box shows what is kept
        void TYPED[String(el.dataset.field)](String(el.closest("[data-row]")?.getAttribute("data-row")), el.value).then(() => this.render());
      });
    }
  }

  /** @param {HTMLElement} target */
  static #row(target) {
    return contest()?.rows.find((r) => r.id === target.closest("[data-row]")?.getAttribute("data-row"));
  }

  static async #onRoll(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const r = ContestApp.#row(target);
    const c = contest();
    const actor = r ? actorOf(r.uuid) : null;
    if (!r || !c || c.open || !actor?.isOwner) return;
    const difficulty = against(r);
    if (actor.type !== "pc") {
      const total = await rollFoeTest({ actor, name: c.ability, ability: c.key, difficulty });
      if (total !== null) await save((now) => tested(now, r.id, total - difficulty));
      return;
    }
    const item = abilityOf(actor, c.key);
    if (!item) {
      void ui.notifications?.warn(t("NoAbility", { name: actor.name, ability: c.ability }), { console: false });
      return;
    }
    await followTest(item, difficulty, { kind: "contest", row: r.id });
  }

  static async #onOut(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const r = ContestApp.#row(target);
    if (r && game.user?.isGM) await row(r.id, (now) => ({ out: !now.out }));
  }

  static async #onUp(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const r = ContestApp.#row(target);
    if (r && game.user?.isGM) await save((c) => (c.open ? upSet(c, r.id) : c));
  }

  static async #onPen() {
    const c = contest();
    if (!c || !game.user?.isGM) return;
    if (c.open && !isTwoSided(c)) void ui.notifications?.warn(t("NeedsSides"), { console: false });
    else await save((now) => (now.open ? closed(now) : opened(now)));
  }

  static async #onEnd() {
    if (game.user?.isGM) await game.settings.set(MODULE_ID, /** @type {any} */ (SETTING), /** @type {any} */ ({}));
  }
}

/** Opens the window, or begins one if there is none to show. */
export async function openContest() {
  if (contest()) {
    await (shown() ?? new ContestApp()).render({ force: true });
    return;
  }
  if (game.user?.isGM && contestsOffered()) await startContest();
}

export function registerContests() {
  Hooks.once("init", () => {
    game.settings?.register(MODULE_ID, /** @type {any} */ (SETTING), /** @type {any} */ ({
      scope: "world", config: false, type: Object, default: {},
      onChange: () => {
        if (!contest()) void shown()?.close();
        else if (shown()) void shown().render();
        else if (contest()?.round === 1 && contest()?.rows.every((r) => r.last === null)) void new ContestApp().render({ force: true });
        if (ui.controls) void /** @type {any} */ (ui.controls).render({ reset: true });
      },
    }));
  });
  Hooks.once("ready", () => {
    if (contest()) void new ContestApp().render({ force: true });
  });
  // a best thing in life used on a test that had counted
  onBest((test, n) => {
    void save((now) => raised(now, test, n));
  });
  onFollowed("contest", (what, { message }) => relay("contest", { row: what.row, test: message.id }));
  onRelay("contest", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const r = contest()?.rows.find((x) => x.id === data?.row);
    const user = game.users?.get(userId);
    const actor = r ? actorOf(r.uuid) : null;
    if (!r || !user || !actor?.testUserPermission(user, "OWNER")) return undefined;
    // the test is the player's own, rolled for this hero
    const test = /** @type {any} */ (game.messages?.get(String(data.test)));
    const base = test?.system?.difficulty?.base;
    const item = actorOf(String(test?.system?.abilityUuid ?? ""));
    if (!answersFor(user, test) || item?.parent?.uuid !== actor.uuid || typeof base !== "number") return undefined;
    return save((now) => tested(now, r.id, int(test.rolls[0]?.total) - base, test.id));
  });
}
