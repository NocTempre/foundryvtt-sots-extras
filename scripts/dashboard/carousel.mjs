/**
 * The fight's carousel: every combatant's portrait in a row across the top of
 * the play area, on every seat, while a combat runs. Whoever is up is drawn
 * larger and ringed; who has acted this round fades,
 * the defeated are struck through. Each portrait is Foundry's combat tracker
 * entry drawn larger: the tracker builds it (thumbnail, visibility, defeated,
 * effects) and handles it, so a hover lights the token, a click selects and
 * pans to it, a double click opens the sheet, as in the tracker. The module
 * adds the passing-initiative state (who is up, waiting or done), Health and
 * Morale for a seat that may see them, and a click on a token the seat
 * cannot select targets it instead, so a player picks a foe from here.
 *
 * Over the scene screen's stage it is the fight itself: the heroes on the
 * left, the foes on the right, and between them the card of whoever is up, or
 * of one its seat plays and clicked. From the card that seat attacks, uses
 * specials and sets Health and Morale. Over the map or the canvas it is a
 * small row at the top.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { roleOf } from "../sheet/abilities.mjs";
import { THRESHOLD } from "../sheet/damage-math.mjs";
import { TRACKS, lacksTrack } from "../sheet/layout.mjs";
import { rollFoeAttack, rollTest } from "../sheet/rolls.mjs";
import { bandNames, rangePick, setField, standing } from "../rules/field.mjs";
import { aidFor, setAid } from "../rules/teamwork.mjs";
import { bringWave, comesInWaves } from "../rules/waves.mjs";
import { change as changeWard, loreOf, wardsOf, weaveWard } from "../rules/wards.mjs";
import { attackOf, isAbilityItem, useSpecial } from "../sheet/ability-item.mjs";
import { withWorn } from "../rules/worn.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Carousel.${key}`, data) ?? key;

const wardSays = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Ward.${key}`, data) ?? key;

/**
 * A combatant's place in the round: up now, still to act, or done.
 * @param {any} c
 * @param {any} now
 */
const stateOf = (c, now) => (c === now ? "now" : Number(c.system?.passingTurnsRemaining ?? 0) > 0 ? "waiting" : "acted");

/**
 * A track's points as dots, filled to its value, at most a dozen.
 * @param {any} track
 */
const dots = (track) => Array.from({ length: Math.min(12, Math.max(0, Math.trunc(Number(track?.max) || 0))) }, (_, i) => i < Math.trunc(Number(track?.value) || 0));

/** Foundry's combat tracker, which builds and handles each entry */
const tracker = () => /** @type {any} */ (globalThis).ui?.combat;

const int = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);

/**
 * A combatant's card: what the seat that plays them does on their turn and
 * sets on their tracks; for any other seat, only who they are.
 * @param {any} c
 * @param {any} now who is up
 * @param {any[]} turns the combatants this seat may see
 */
function cardOf(c, now, turns) {
  const actor = c.actor;
  const card = { img: String(actor?.img || c.img), state: c === now ? t(c.isOwner && !game.user?.isGM ? "YourTurn" : "UpNow") : "", own: Boolean(c.isOwner) };
  if (!c.isOwner || !actor) return card;
  const foe = actor.type !== "pc";
  const stat = (/** @type {any} */ who, /** @type {string} */ k) => withWorn(who, k);
  // a foe with no such track has no Threshold there to say
  const thresholdSaid = (/** @type {any} */ who, /** @type {"health"|"morale"} */ k) => (lacksTrack(who, k) ? "–" : String(stat(who, THRESHOLD[k])));
  /** @type {any[]} */
  const items = actor.items.contents;
  const tracks = /** @type {const} */ (["health", "morale"]).filter((key) => !lacksTrack(actor, key)).map((key) => {
    const { value, max } = actor.system.resources?.[key] ?? {};
    const label = t(key === "health" ? "Health" : "Morale");
    // a foe's short track is circles, each setting it; a longer one, and a hero's, which falls below 0, steps by one
    const circles = foe && int(max) > 0 && int(max) <= 12 ? Array.from({ length: int(max) }, (_, i) => ({ n: i + 1, on: i < int(value), label: t("Set", { track: label, n: String(i + 1) }) })) : null;
    return { key, label, value: int(value), max: int(max), circles, down: t("Down", { track: label }), up: t("Up1", { track: label }) };
  });
  const attacks = foe
    ? items.filter((i) => isAbilityItem(i, "attack")).sort((a, b) => a.sort - b.sort).map((i) => ({ id: i.id, name: i.name }))
    : items.filter((i) => i.type === "generalAbility" && roleOf(i, MODULE_ID).hurts.length).map((i) => ({ id: i.id, name: i.name, pool: String(int(i.system.pool)) }));
  const targets = new Set([...(game.user?.targets ?? [])].map((/** @type {any} */ x) => x.id));
  return {
    ...card,
    ...standing(/** @type {any} */ (game).combat, c),
    wards: wardsOf(/** @type {any} */ (game).combat, c).map((w) => ({ id: w.id, left: w.left, label: wardSays("Left", { name: w.by }) })),
    weave: Boolean(loreOf(actor)),
    wave: comesInWaves(actor),
    aid: aidFor(actor).map((a) => ({ id: a.id, dice: a.dice, label: game.i18n?.format("SOTS-EXTRAS.Team.Line", { by: a.by, foe: a.foe }) })),
    gm: Boolean(game.user?.isGM),
    tracks,
    attacks,
    specials: foe ? items.filter((i) => isAbilityItem(i, "special")).sort((a, b) => a.sort - b.sort).map((i) => ({ id: i.id, name: i.name, cost: int(i.system.cost) })) : [],
    pools: foe ? (actor.getFlag(MODULE_ID, "foe")?.pools ?? []).map((/** @type {any} */ x) => ({ name: x.name, pips: dots(x) })) : [],
    // the sheet's own box of Thresholds, Armor and Grit; a track the foe has none of stays blank
    stats: TRACKS.flatMap(({ name, key, threshold, soak, soakLabel }) => [[`${name} Threshold`, threshold], [soakLabel, soak]].map(([label, k]) => ({ label, value: lacksTrack(actor, key) ? "" : String(stat(actor, k)) }))),
    targets: turns.filter((x) => targets.has(x.tokenId)).map((x) => t("TargetLine", { name: String(x.name), h: thresholdSaid(x.actor, "health"), m: thresholdSaid(x.actor, "morale") })),
    // a player aims from the row; the GM's click there selects, and Foundry's own targeting aims
    aim: !game.user?.isGM,
  };
}

/**
 * What the carousel shows of a combat on this seat: the tracker's own entries,
 * those this seat may see, with the round's passing state added.
 * @param {any} combat
 * @param {{large?: boolean, open?: string}} [as] over the stage, and whose card the seat opened in place of who is up
 */
export async function carouselOf(combat, { large = false, open = "" } = {}) {
  if (!combat?.started || !tracker()) return null;
  const now = combat.combatant;
  const targets = new Set([...(game.user?.targets ?? [])].map((/** @type {any} */ x) => x.id));
  const turns = [];
  for (const [i, c] of /** @type {any[]} */ (combat.turns).entries()) {
    if (!c.visible) continue;
    const turn = await tracker()._prepareTurnContext(combat, c, i);
    const state = stateOf(c, now);
    // the tracks, for a seat that may see the actor, as the tracker shows its resource
    const res = c.permission >= CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER ? c.actor?.system?.resources : null;
    const [ward] = wardsOf(combat, c);
    turns.push({ ...turn, ward: ward ? { left: ward.left, label: wardSays("Over", { name: ward.by, n: ward.left }) } : null, foe: c.actor?.type !== "pc", state, targeted: targets.has(c.tokenId), health: res ? dots(res.health) : [], morale: res ? dots(res.morale) : [], label: t(state === "now" ? "Up" : state === "acted" ? "Acted" : "Waiting", { name: String(c.name) }) });
  }
  const round = t("Round", { n: String(combat.round || 1) });
  if (!large) return { round, turns };
  const seen = combat.turns.filter((/** @type {any} */ c) => c.visible);
  const shown = seen.find((/** @type {any} */ c) => c.id === open && c.isOwner) ?? seen.find((/** @type {any} */ c) => c === now);
  // the others by how far they are from the one whose card is open, the nearest first
  const rest = turns.filter((x) => x.id !== shown?.id).map((x) => ({ ...x, range: shown ? rangePick(combat, shown, combat.combatants.get(x.id)) : null }));
  if (bandNames().length) rest.sort((a, b) => (a.range?.at || 99) - (b.range?.at || 99));
  // the hidden are brought in from their own portrait
  const up = shown ? turns.filter((x) => x.id === shown.id).map((x) => ({ ...x, card: cardOf(shown, now, seen) })) : [];
  return { round, large, heroes: rest.filter((x) => !x.foe), up, foes: rest.filter((x) => x.foe) };
}

export class CarouselApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: "sots-extras-carousel",
    tag: "nav",
    classes: ["sots-extras", "sots-carousel"],
    window: { frame: false, positioned: false },
    actions: {
      act: CarouselApp.#onAct,
      weave: CarouselApp.#onWeave,
      wave: CarouselApp.#onWave,
      pip: CarouselApp.#onPip,
      bringIn: CarouselApp.#onBringIn,
    },
  });

  /** Whether it stands in the stage's place. */
  large = false;

  /** The combatant whose card this seat opened, while the same one is up. */
  #open = { id: "", up: "" };

  static PARTS = { main: { template: `modules/${MODULE_ID}/templates/carousel.hbs`, templates: [`modules/${MODULE_ID}/templates/carousel-turn.hbs`] } };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const combat = /** @type {any} */ (game).combat;
    if (this.#open.up !== String(combat?.combatant?.id ?? "")) this.#open = { id: "", up: String(combat?.combatant?.id ?? "") };
    return Object.assign(context, { isGM: Boolean(game.user?.isGM), fight: await carouselOf(combat, { large: this.large, open: this.#open.id }) });
  }

  /**
   * It stands on the page as the scene screen does: over the screen, under Foundry's own frame.
   * @override
   * @param {HTMLElement} element
   */
  _insertElement(element) {
    const existing = document.getElementById(element.id);
    if (existing) existing.replaceWith(element);
    else document.body.append(element);
  }

  /**
   * The combatant a button stands on, where this seat plays them.
   * @param {HTMLElement} target
   */
  static #ours(target) {
    const c = /** @type {any} */ (game).combat?.combatants.get(String(/** @type {HTMLElement|null} */ (target.closest("[data-combatant-id]"))?.dataset.combatantId));
    return c?.isOwner && c.actor ? c : null;
  }

  /**
   * An attack rolls as its sheet rolls it; a special pays its cost and posts its card.
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onAct(_event, target) {
    const actor = CarouselApp.#ours(target)?.actor;
    const item = actor?.items.get(String(target.dataset.item));
    if (!item) return;
    if (actor.type === "pc") return void (await rollTest(item));
    const attack = attackOf(item);
    if (attack) return void (await rollFoeAttack({ actor, ...attack }));
    await useSpecial(actor, item.id);
  }

  /**
   * The hero weaves a ward with their Forgotten Lore.
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onWeave(_event, target) {
    const c = CarouselApp.#ours(target);
    if (c) await weaveWard(c);
  }

  /**
   * The GM brings in more of the one whose card is open.
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onWave(_event, target) {
    const c = CarouselApp.#ours(target);
    if (c) await bringWave(c);
  }

  /**
   * A click on a circle sets the track to it, and on the last filled one takes it down by one, as the sheet's do; − and + step it.
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onPip(_event, target) {
    const actor = CarouselApp.#ours(target)?.actor;
    const track = target.dataset.track === "morale" ? "morale" : "health";
    if (!actor) return;
    const now = int(actor.system.resources[track]?.value);
    const n = Number(target.dataset.n);
    const to = target.dataset.step ? Math.min(now + Number(target.dataset.step), int(actor.system.resources[track]?.max)) : n === now ? n - 1 : n;
    await actor.update({ [`system.resources.${track}.value`]: to });
  }

  /**
   * Brings a hidden combatant in: its tracker row and its token show.
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onBringIn(_event, target) {
    const c = CarouselApp.#ours(target);
    if (!c) return;
    await c.update({ hidden: false });
    if (c.token?.hidden) await c.token.update({ hidden: false });
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    this.element.hidden = !context.fight;
    this.element.classList.toggle("is-large", this.large);
    this.element.setAttribute("aria-label", t("Label"));
    // the tracker's own handlers: a hover lights the token, a click selects and pans to it, a double click opens the sheet
    const entry = (/** @type {Event} */ event) => /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (event.target)?.closest?.(".combatant[data-combatant-id]"));
    const pass = (/** @type {MouseEvent} */ event) => {
      const target = entry(event);
      if (!target || /** @type {HTMLElement} */ (event.target).closest("[data-action], [data-field]")) return;
      // a token this seat cannot select is one it aims at: a click targets it
      const token = /** @type {any} */ (game).combat?.combatants.get(target.dataset.combatantId)?.token?.object;
      if (event.type === "click" && token && !token.document.isOwner) return void token.setTarget(!token.isTargeted, { releaseOthers: true });
      tracker()?._onCombatantMouseDown(event, target);
      // over the stage, one this seat plays opens its card; its card closes back to who is up
      const c = /** @type {any} */ (game).combat?.combatants.get(target.dataset.combatantId);
      if (event.type !== "click" || !this.large || !c?.isOwner) return;
      this.#open.id = this.#open.id === c.id || c.id === this.#open.up ? "" : c.id;
      void this.render();
    };
    // the field's picks: the range to another, the cover and the surprise of the one whose card it is
    this.element.onchange = (event) => {
      const el = /** @type {HTMLSelectElement|HTMLInputElement} */ (event.target);
      const of = (/** @type {Element|null} */ x) => String(/** @type {HTMLElement|null} */ (x?.closest("[data-combatant-id]") ?? null)?.dataset.combatantId ?? "");
      const card = of(this.element.querySelector(".is-card"));
      if (el.dataset.field === "range") void setField({ kind: "range", a: card, b: of(el), n: Number(el.value) });
      if (el.dataset.field === "cover") void setField({ kind: "cover", a: card, track: String(el.dataset.track), n: Number(el.value) });
      if (el.dataset.field === "ward") void changeWard({ kind: "left", id: String(el.dataset.ward), n: Number(el.value) });
      if (el.dataset.field === "aid") void setAid(/** @type {any} */ (game).combat?.combatants.get(card), String(el.dataset.aid), Number(el.value));
      if (el.dataset.field === "surprised") void setField({ kind: "surprised", a: card, n: /** @type {HTMLInputElement} */ (el).checked ? 1 : 0 });
    };
    this.element.onclick = pass;
    this.element.ondblclick = pass;
    // a pointer still over the row as the fight ends: the tracker has no fight to look in
    this.element.onpointerover = (event) => void (tracker()?.viewed && tracker()._onCombatantHoverIn(event));
    this.element.onpointerout = (event) => void (tracker()?.viewed && tracker()._onCombatantHoverOut(event));
    Hooks.callAll(/** @type {any} */ (`${MODULE_ID}.carousel`), this);
  }
}

/** @returns {CarouselApp|undefined} */
const carousel = () => /** @type {any} */ (foundry.applications.instances.get("sots-extras-carousel"));

/**
 * Puts the carousel where the scene screen has room for it.
 * @param {{large: boolean, left: number, top: number, right: number}|null} box
 * @returns {number} its lower edge, 0 while no fight is on
 */
export function placeCarousel(box) {
  const app = carousel();
  if (!app?.rendered || app.element.hidden) return 0;
  if (box) {
    Object.assign(app.element.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${Math.max(0, box.right - box.left)}px` });
    if (app.large !== box.large) {
      app.large = box.large;
      void app.render();
    }
  }
  return app.element.getBoundingClientRect().bottom;
}

export function registerCarousel() {
  const draw = foundry.utils.debounce(() => void (carousel() ?? new CarouselApp()).render({ force: true }), 50);
  Hooks.once("ready", draw);
  // the tracker redraws on every change to the fight; the carousel follows it
  for (const hook of ["renderCombatTracker", "updateCombat", "deleteCombat", "combatStart", "targetToken", "updateActor", "updateItem"]) Hooks.on(/** @type {any} */ (hook), draw);
  // so do the rules it offers range, cover and wards by
  for (const hook of ["createSetting", "updateSetting"]) Hooks.on(/** @type {any} */ (hook), (/** @type {any} */ setting) => void (setting?.key === `${MODULE_ID}.rules` && draw()));
}
