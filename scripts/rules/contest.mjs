/**
 * Contests, chases and races: a window on every seat that keeps whose test is
 * next, who is still in it, and who leads. The GM starts one from the quick
 * references' tools, with the ability it turns on and who takes part; each
 * hero's player rolls from their own line, and the GM rolls for the foes and
 * may change any number. Offered once the rules hold a Difficulty for it.
 * One runs at a time, kept in the world; contest-math.mjs turns it.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { abilityKey } from "../sheet/abilities.mjs";
import { rollFoeTest } from "../sheet/rolls.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { onRelay, relay } from "../relay.mjs";
import { against, inOrder, mayTest, settle, tested } from "./contest-math.mjs";
import { followTest } from "./follow.mjs";
import { rulesValues } from "./rules.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

/** @typedef {import("./contest-math.mjs").Contest} Contest */

const SETTING = "contest";
const ID = "sots-extras-contest";
const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Contest.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));
const int = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);
const actorOf = (/** @type {string} */ uuid) => /** @type {any} */ (foundry.utils.fromUuidSync(uuid));

/**
 * The one under way, or null.
 * @returns {Contest|null}
 */
export function contest() {
  const kept = /** @type {any} */ (game.settings?.get(MODULE_ID, /** @type {any} */ (SETTING)));
  return kept?.rows ? kept : null;
}

/** Whether the rules hold a Difficulty for one. */
export const contestsOffered = () => int(rulesValues().chaseTest) > 0;

/** Whether a chase is on: Refresh tokens wait for its end. */
export const chasing = () => Boolean(contest() && contest()?.kind === "chase" && !contest()?.over);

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
    if (next.over && !now.over) await foundry.documents.ChatMessage.create(/** @type {any} */ ({ content: `<div class="sots-extras sots-band-card"><p>${esc(ending(next))}</p></div>` }));
  });

/** @param {Contest} c */
function ending(c) {
  const names = c.rows.filter((r) => c.over?.includes(r.id)).map((r) => r.name).join(", ");
  if (c.kind !== "chase") return t(names ? "Won" : "NoOne", { names });
  return t(c.rows.some((r) => r.side === "a" && !r.out) ? "Away" : "Caught", { names });
}

/**
 * @param {string} id
 * @param {(row: import("./contest-math.mjs").Row) => Partial<import("./contest-math.mjs").Row>} change
 */
const row = (id, change) => save((c) => settle({ ...c, rows: c.rows.map((r) => (r.id === id ? { ...r, ...change(r) } : r)) }));

/** The hero's ability it turns on. */
const abilityOf = (/** @type {any} */ actor, /** @type {string} */ key) => actor?.items?.find((/** @type {any} */ i) => i.type === "generalAbility" && abilityKey(i, MODULE_ID) === key);

/** The GM asks what it is and who is in it. */
export async function startContest() {
  const heroes = /** @type {any[]} */ (game.actors?.contents ?? []).filter((a) => a.type === "pc" && a.hasPlayerOwner);
  const canvas = /** @type {any} */ (globalThis).canvas;
  const picked = new Set((canvas?.tokens?.controlled ?? []).map((/** @type {any} */ x) => x.actor?.uuid));
  const foes = /** @type {any[]} */ ((canvas?.scene?.tokens?.contents ?? []).map((/** @type {any} */ x) => ({ uuid: x.actor?.uuid, name: x.name, type: x.actor?.type })).filter((/** @type {any} */ x) => x.uuid && x.type === "npc"));
  const people = [...heroes.map((a) => ({ uuid: a.uuid, name: a.name, side: "b" })), ...foes.map((f) => ({ ...f, side: picked.has(f.uuid) || foes.length === 1 ? "a" : "" }))];
  /** @type {Map<string, string>} */
  const abilities = new Map(heroes.flatMap((a) => a.items.filter((/** @type {any} */ i) => i.type === "generalAbility" && !i.system.linkToResource).map((/** @type {any} */ i) => [abilityKey(i, MODULE_ID), i.name])).filter(([k]) => k));
  if (people.length < 2 || !abilities.size) return void ui.notifications?.info(t("NoPeople"));
  const base = int(rulesValues().chaseTest);
  const got = await DialogV2.prompt(/** @type {any} */ ({
    window: { title: t("Start") },
    position: { width: 600 },
    classes: ["sots-extras", "sots-roll-dialog", "sots-contest-dialog"],
    content: `<div class="form-group"><label>${esc(t("Kind"))}</label><select name="kind">${["chase", "race", "contest"].map((k) => `<option value="${k}">${esc(t(`Kinds.${k}`))}</option>`).join("")}</select></div>
<div class="form-group"><label>${esc(t("Ability"))}</label><select name="key">${[...abilities].map(([k, n]) => `<option value="${esc(k)}" ${k === "athletics" ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></div>
<div class="form-group"><label>${esc(t("Rounds"))}</label><input name="rounds" type="number" min="1" step="1" value="3"></div>
<table class="sots-contest-who"><thead><tr><th>${esc(t("Who"))}</th><th>${esc(t("Side"))}</th><th>${esc(t("Difficulty"))}</th></tr></thead><tbody>${people.map((p, i) => `<tr><td>${esc(p.name)}</td><td><select name="side${i}"><option value="">${esc(t("NotIn"))}</option>${["a", "b"].map((s) => `<option value="${s}" ${p.side === s ? "selected" : ""}>${esc(t(`Sides.${s}`))}</option>`).join("")}</select></td><td><input name="difficulty${i}" type="number" min="1" step="1" value="${base}"></td></tr>`).join("")}</tbody></table>`,
    ok: { label: t("Go"), callback: (/** @type {any} */ _e, /** @type {any} */ button) => Object.fromEntries(new FormData(button.form).entries()) },
    rejectClose: false,
  }));
  if (!got) return;
  const answers = /** @type {Record<string, string>} */ (/** @type {unknown} */ (got));
  const kind = /** @type {import("./contest-math.mjs").Kind} */ (answers.kind);
  const all = people.flatMap((p, i) => {
    const side = answers[`side${i}`];
    if (!side) return [];
    const actor = actorOf(p.uuid);
    return [{ id: foundry.utils.randomID(), name: p.name, uuid: p.uuid, side: /** @type {"a"|"b"} */ (side), rank: int(abilityOf(actor, answers.key)?.system.rating), foe: actor?.type !== "pc", difficulty: int(answers[`difficulty${i}`]) || base }];
  });
  const rows = inOrder(all, kind).map(({ id, name, uuid, side, difficulty }) => ({ id, name, uuid, side, difficulty, extra: 0, acts: false, out: false, done: false, lead: 0, last: null }));
  if (rows.length < 2 || (kind !== "race" && new Set(rows.map((r) => r.side)).size < 2)) return void ui.notifications?.warn(t("TwoSides"), { console: false });
  await game.settings?.set(MODULE_ID, /** @type {any} */ (SETTING), /** @type {any} */ ({ kind, key: answers.key, ability: abilities.get(answers.key) ?? "", rounds: Math.max(1, int(answers.rounds)), round: 1, rows, over: null }));
}

class ContestApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: ID,
    classes: ["sots-extras", "sots-frame", "sots-reference", "sots-contest"],
    window: { title: "SOTS-EXTRAS.Contest.Title", icon: "fa-solid fa-person-running", resizable: true, minimizable: true },
    position: { width: 620, height: "auto" },
    actions: { roll: ContestApp.#onRoll, act: ContestApp.#onAct, out: ContestApp.#onOut, end: ContestApp.#onEnd },
  });

  static PARTS = { main: { template: `modules/${MODULE_ID}/templates/contest.hbs` } };

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const base = await super._prepareContext(options);
    const c = contest();
    if (!c) return base;
    const may = mayTest(c);
    const per = int(rulesValues().chaseAction);
    return Object.assign(base, {
      gm: game.user?.isGM,
      race: c.kind === "race",
      sided: c.kind !== "race",
      says: t(c.kind === "race" ? "RoundOf" : "Round", { kind: t(`Kinds.${c.kind}`), ability: c.ability, n: c.round, of: c.rounds }),
      over: c.over ? ending(c) : "",
      columns: 5 + (c.kind === "race" ? 1 : 0) + (game.user?.isGM ? 1 : 0),
      rows: c.rows.map((r) => {
        const mine = Boolean(actorOf(r.uuid)?.isOwner);
        return { ...r, side: t(`Side${c.kind === "chase" ? "Chase" : "Of"}.${r.side}`), total: against(r, per), now: may.includes(r.id), mine: mine && may.includes(r.id), canAct: mine && per > 0 && may.includes(r.id), perAct: per, won: c.over?.includes(r.id), result: r.last === null ? "" : r.last < 0 ? t("Failed", { n: -r.last }) : t("Beat", { n: r.last }) };
      }),
    });
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    for (const el of /** @type {NodeListOf<HTMLInputElement>} */ (this.element.querySelectorAll("input[data-field]"))) {
      el.addEventListener("change", () => void row(String(el.closest("[data-row]")?.getAttribute("data-row")), () => ({ [String(el.dataset.field)]: int(el.value) })));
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
    if (!r || !c || !actor?.isOwner) return;
    const difficulty = against(r, int(rulesValues().chaseAction));
    if (actor.type !== "pc") {
      const total = await rollFoeTest({ actor, name: c.ability, difficulty });
      if (total !== null) await save((now) => tested(now, r.id, total - difficulty));
      return;
    }
    const item = abilityOf(actor, c.key);
    if (!item) return void ui.notifications?.warn(t("NoAbility", { name: actor.name, ability: c.ability }), { console: false });
    await followTest(item, difficulty, ({ message }) => relay("contest", { kind: "test", row: r.id, test: message.id }));
  }

  static async #onAct(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const r = ContestApp.#row(target);
    if (r) await relay("contest", { kind: "act", row: r.id, acts: !r.acts });
  }

  static async #onOut(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const r = ContestApp.#row(target);
    if (r && game.user?.isGM) await row(r.id, (now) => ({ out: !now.out }));
  }

  static async #onEnd() {
    if (game.user?.isGM) await game.settings?.set(MODULE_ID, /** @type {any} */ (SETTING), /** @type {any} */ ({}));
  }
}

/** Opens the window, or begins one if there is none to show. */
export async function openContest() {
  if (contest()) return void (await (shown() ?? new ContestApp()).render({ force: true }));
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
  Hooks.once("ready", () => void (contest() && new ContestApp().render({ force: true })));
  onRelay("contest", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const r = contest()?.rows.find((x) => x.id === data?.row);
    const user = game.users?.get(userId);
    const actor = r ? actorOf(r.uuid) : null;
    if (!r || !user || !actor?.testUserPermission(user, "OWNER")) return;
    if (data.kind === "act") return row(r.id, (now) => (now.done || now.out ? {} : { acts: Boolean(data.acts) }));
    // the test is the player's own, rolled for this hero
    const test = /** @type {any} */ (game.messages?.get(String(data.test)));
    const base = test?.system?.difficulty?.base;
    const item = actorOf(String(test?.system?.abilityUuid ?? ""));
    if (test?.author?.id !== userId || item?.parent?.uuid !== actor.uuid || typeof base !== "number") return;
    return save((now) => tested(now, r.id, int(test.rolls[0]?.total) - base));
  });
}
