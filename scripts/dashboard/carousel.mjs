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
 * cannot select targets it instead, so a player picks a foe from here. A GM,
 * who can select them all, aims with the crosshair on each portrait.
 *
 * Over the scene screen's stage it is the fight itself: the heroes on the
 * left, the foes on the right, and between them the card of whoever is up, or
 * of one its seat plays and clicked. Once the ranges have names the range maps
 * (range-maps.mjs) stand under the card in place of the two sides. From the card that seat attacks, uses
 * specials and sets Health and Morale. Over the map or the canvas it is a
 * small row at the top.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { roleOf } from "../sheet/abilities.mjs";
import { TRACKS, lacksTrack } from "../sheet/layout.mjs";
import { rollTest } from "../sheet/test-roll.mjs";
import { useAny } from "../sheet/rolls.mjs";
import { boardAsked, planShown } from "../sheet/board.mjs";
import { itemColor } from "../sheet/ability-groups.mjs";
import { onRules } from "../rules/table-store.mjs";
import { setCover, setSurprised, standing } from "../rules/field.mjs";
import { aidFor, setAid } from "../rules/teamwork.mjs";
import { enlivenOpening } from "./opening.mjs";
import { enlivenMaps, mapsOf, newSeat } from "./range-maps.mjs";
import { isFoe } from "../rules/sides.mjs";
import { isUp } from "../rules/initiative.mjs";
import { bringWave, comesAgain } from "../rules/waves.mjs";
import { change as changeWard, loreOf, weaveWard } from "../rules/weave.mjs";
import { wardsOf } from "../rules/wards.mjs";
import { effectField, setEffect } from "../rules/in-effect.mjs";
import { seesFoe } from "../rules/sees.mjs";
import { update } from "../sheet/lists.mjs";
import { takeShown, takeToken } from "../rules/refresh.mjs";
import { changePools, foeCard, foeField, marksOf, playFoe, thresholdSaid, trackColor } from "../sheet/foe-card.mjs";
import { wornNow } from "../rules/round-boost.mjs";
import { KeepsTyping } from "../sheet/writes.mjs";
import { said } from "../style/style.mjs";
import { words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { partsOf, RedrawsParts } from "../sheet/parts.mjs";
import { closestTo, mayHold } from "../find.mjs";
import { SOON } from "../soon.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const t = words("Carousel");

const wardSays = words("Ward");

/**
 * A combatant's place in the round: up now, still to act, or done.
 * @param {any} c
 * @param {any} now
 */
const stateOf = (c, now) => {
  if (c === now || isUp(c)) return "now";
  return Number(c.system?.passingTurnsRemaining ?? 0) > 0 ? "waiting" : "acted";
};

/** Foundry's combat tracker, which builds and handles each entry */
const tracker = () => /** @type {any} */ (globalThis).ui?.combat;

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
  // a foe's is its sheet's own card, by the name it goes by here
  if (actor?.type === "npc") return { ...card, foe: { ...foeCard(actor, { editable: Boolean(c.isOwner) }), opens: Boolean(c.isOwner), name: String(c.name), state: card.state } };
  if (!c.isOwner || !actor) return card;
  const stat = (/** @type {any} */ who, /** @type {string} */ k) => wornNow(who, k);
  /** @type {any[]} */
  const items = actor.items.contents;
  const tracks = /** @type {const} */ (["health", "morale"]).filter((key) => !lacksTrack(actor, key)).map((key) => {
    const { value, max } = actor.system.resources?.[key] ?? {};
    const label = t(key === "health" ? "Health" : "Morale");
    return { key, label, color: said(trackColor(key, int(value))), value: int(value), max: int(max), down: t("Down", { track: label }), up: t("Up1", { track: label }) };
  });
  const attacks = items.filter((i) => i.type === "generalAbility" && roleOf(i, MODULE_ID).hurts.length).map((i) => ({ id: i.id, name: i.name, color: itemColor(i), pool: String(int(i.system.pool)), take: takeShown(i), plan: planShown(i, `data-action="act" data-item="${i.id}"`) }));
  const targets = new Set([...(game.user?.targets ?? [])].map((/** @type {any} */ x) => x.id));
  return {
    ...card,
    ...standing(/** @type {any} */ (game).combat, c),
    wards: wardsOf(actor).map((w) => ({ id: w.id, left: w.left, label: wardSays("Left", { name: w.by }) })),
    weave: Boolean(loreOf(actor)),
    wave: comesAgain(actor),
    aid: aidFor(actor).map((a) => ({ id: a.id, dice: a.dice, label: game.i18n?.format("SOTS-EXTRAS.Team.Line", { by: a.by, foe: a.foe }) })),
    gm: Boolean(game.user?.isGM),
    tracks,
    attacks,
    spends: /** @type {const} */ (["investigativeAbility", "generalAbility"]).filter((kind) => items.some((i) => i.type === kind && !i.system.linkToResource)).map((kind) => ({ kind, label: t(kind === "generalAbility" ? "SpendGeneral" : "SpendInvestigative") })),
    // the sheet's own box of Thresholds, Armor and Grit; a track the foe has none of stays blank
    stats: TRACKS.flatMap(({ name, key, threshold, soak, soakLabel }) => [[`${name} Threshold`, threshold], [soakLabel, soak]].map(([label, k]) => ({ label, value: lacksTrack(actor, key) ? "" : String(stat(actor, k)) }))),
    targets: turns.filter((x) => targets.has(x.tokenId)).map((x) => t("TargetLine", { name: String(x.name), h: thresholdSaid(x.actor, "health", stat), m: thresholdSaid(x.actor, "morale", stat) })),
    aim: t(game.user?.isGM ? "AimGm" : "Aim"),
  };
}

/** What a click on a portrait does, said by its place in the round. */
const TURNS = /** @type {const} */ ({ now: "Up", acted: "Acted", waiting: "Waiting" });

/**
 * One portrait: the tracker's own entry, with the round's passing state added.
 * @param {any} combat
 * @param {any} c
 * @param {number} i its place in the tracker
 * @param {Set<string>} targets the tokens this seat aims at
 */
async function portraitOf(combat, c, i, targets) {
  const turn = await tracker()._prepareTurnContext(combat, c, i);
  const state = stateOf(c, combat.combatant);
  // the tracks, for a seat that may see the actor, as the tracker shows its resource
  const res = c.permission >= CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER ? c.actor?.system?.resources : null;
  const ward = wardsOf(c.actor).at(0);
  return {
    ...turn,
    // the number that tells foes of one kind apart stands outside what a long name loses
    numbered: /^(?<stem>.*\S)\s+(?<nth>\d+)$/u.exec(String(c.name))?.groups,
    ward: ward ? { left: ward.left, label: wardSays("Over", { name: ward.by, n: ward.left }) } : null,
    foe: isFoe(c),
    state,
    targeted: targets.has(c.tokenId),
    aim: game.user?.isGM && c.token?.object ? t("AimAt", { name: String(c.name) }) : "",
    marks: marksOf(c.actor, Boolean(res)),
    ...(seesFoe(c.actor, "rest") ? {} : { effects: { icons: [], tooltip: "" } }),
    label: t(TURNS[state], { name: String(c.name) }),
  };
}

/**
 * What the carousel shows of a combat on this seat: the tracker's own entries,
 * those this seat may see, with the round's passing state added.
 * @param {any} combat
 * @param {{large?: boolean, open?: string, seat?: import("./range-maps.mjs").Seat}} [as] over the stage, whose card the seat opened in place of who is up, and what it picked on the range maps
 */
export async function carouselOf(combat, { large = false, open = "", seat = newSeat() } = {}) {
  if (!combat?.started || !tracker()) return null;
  const now = combat.combatant;
  const targets = new Set([...(game.user?.targets ?? [])].map((/** @type {any} */ x) => x.id));
  const turns = [];
  for (const [i, c] of /** @type {any[]} */ (combat.turns).entries()) {
    if (c.visible) turns.push(await portraitOf(combat, c, i, targets));
  }
  const round = t("Round", { n: String(combat.round || 1) });
  if (!large) return { round, turns };
  const seen = combat.turns.filter((/** @type {any} */ c) => c.visible);
  const shown = seen.find((/** @type {any} */ c) => c.id === open && c.isOwner) ?? seen.find((/** @type {any} */ c) => c === now);
  const rest = turns.filter((x) => x.id !== shown?.id);
  // the hidden are brought in from their own portrait
  const up = shown ? turns.filter((x) => x.id === shown.id).map((x) => ({ ...x, card: cardOf(shown, now, seen) })) : [];
  return { round, large, maps: mapsOf(combat, turns, seat), heroes: rest.filter((x) => !x.foe), up, foes: rest.filter((x) => x.foe) };
}

/**
 * A field of a foe's card, changed: in play, or a number of what is in effect.
 * @param {any} actor
 * @param {any} el
 */
function changed(actor, el) {
  const { poolField, altField } = el.dataset;
  const at = el.closest("[data-entry]")?.getAttribute("data-entry") ?? "";
  if (poolField === "value") return changePools(actor, (pools) => update("pools", pools, at, { value: Math.max(0, int(el.value)) }));
  if (altField === "on") return actor.update({ [`flags.${MODULE_ID}.foe.alt.${at}.on`]: el.checked });
  return effectField({ document: actor, isEditable: true }, el) ?? foeField(actor, el);
}

/** The row of portraits, one entry per combatant. */
export class CarouselApp extends KeepsTyping(RedrawsParts(HandlebarsApplicationMixin(ApplicationV2))) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: "sots-extras-carousel",
    tag: "nav",
    classes: ["sots-extras", "sots-carousel"],
    window: { frame: false, positioned: false },
    actions: {
      act: CarouselApp.#onAct,
      takeToken: CarouselApp.#onTake,
      useAny: CarouselApp.#onUseAny,
      aim: CarouselApp.#onAim,
      weave: CarouselApp.#onWeave,
      wave: CarouselApp.#onWave,
      together: CarouselApp.#onFoe,
      askFoes: CarouselApp.#onFoe,
      pip: CarouselApp.#onPip,
      bringIn: CarouselApp.#onBringIn,
      attack: CarouselApp.#onFoe,
      damage: CarouselApp.#onFoe,
      special: CarouselApp.#onFoe,
      openItem: CarouselApp.#onFoe,
      track: CarouselApp.#onFoe,
      pool: CarouselApp.#onFoe,
      defeated: CarouselApp.#onFoe,
      seen: CarouselApp.#onFoe,
      spend: CarouselApp.#onFoe,
      resetRefresh: CarouselApp.#onFoe,
      endEffect: CarouselApp.#onEndEffect,
      form: CarouselApp.#onFoe,
      ends: CarouselApp.#onFoe,
      notes: CarouselApp.#onSheet,
      toggleLock: CarouselApp.#onSheet,
    },
  });

  /** Whether it stands in the stage's place. */
  large = false;

  /** The combatant whose card this seat opened, while the same one is up. */
  #open = { id: "", up: "" };

  /** What this seat picked on the range maps. */
  #seat = newSeat();

  static PARTS = partsOf("carousel", ["round", "row", "heroes", "up", "foes", "maps"], { frame: [""] }, ["carousel-turn", "range-maps", "opening", "range-unit", "marks"]);

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const combat = /** @type {any} */ (game).combat;
    if (this.#open.up !== String(combat?.combatant?.id ?? "")) this.#open = { id: "", up: String(combat?.combatant?.id ?? "") };
    return Object.assign(context, { isGM: Boolean(game.user?.isGM), fight: await carouselOf(combat, { large: this.large, open: this.#open.id, seat: this.#seat }) });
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
   * A hero's attack rolls as their sheet rolls it.
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onAct(_event, target) {
    const actor = CarouselApp.#ours(target)?.actor;
    const item = actor?.items.get(String(target.dataset.item));
    if (!item) return;
    await rollTest(item);
  }

  /**
   * A hero takes a Refresh token for an ability, as beside it on their sheet.
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onTake(_event, target) {
    const item = CarouselApp.#ours(target)?.actor?.items.get(String(/** @type {HTMLElement|null} */ (target.closest("[data-item]"))?.dataset.item));
    if (item) await takeToken(item, boardAsked());
  }

  /**
   * Any other ability, picked in the window it opens.
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onUseAny(_event, target) {
    const actor = CarouselApp.#ours(target)?.actor;
    if (actor) await useAny(actor, target.dataset.kind === "generalAbility" ? "generalAbility" : "investigativeAbility");
  }

  /**
   * What the foe's card does in play, as on its sheet.
   * @param {Event} event
   * @param {HTMLElement} target
   */
  static async #onFoe(event, target) {
    await playFoe(CarouselApp.#ours(target)?.actor, target, event);
  }

  /**
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onEndEffect(_event, target) {
    const actor = CarouselApp.#ours(target)?.actor;
    if (actor) await setEffect(actor, target.closest("[data-entry]")?.getAttribute("data-entry") ?? "", 0);
  }

  /**
   * The foe's notes and its fields open in its own window.
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onSheet(_event, target) {
    await CarouselApp.#ours(target)?.actor?.sheet?.open(target.dataset.action === "notes" ? "notes" : "edit");
  }

  /**
   * The GM aims at a combatant, or no longer: Shift keeps the others aimed at, as Foundry's own targeting does.
   * @param {PointerEvent} event
   * @param {HTMLElement} target
   */
  static #onAim(event, target) {
    const token = CarouselApp.#ours(target)?.token?.object;
    token?.setTarget(!token.isTargeted, { releaseOthers: !event.shiftKey });
  }

  /**
   * The hero weaves a ward with their Forgotten Lore.
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onWeave(_event, target) {
    const c = CarouselApp.#ours(target);
    if (c) await weaveWard(c.actor);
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
    const nextValue = () => {
      if (target.dataset.step) return Math.min(now + Number(target.dataset.step), int(actor.system.resources[track]?.max));
      return n === now ? n - 1 : n;
    };
    const to = nextValue();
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
    // the fight can end, and the window close, while it draws
    if (!mayHold(this, "element")) return;
    this.element.hidden = !context.fight;
    this.element.classList.toggle("is-large", this.large);
    this.element.setAttribute("aria-label", t("Label"));
    // the tracker's own handlers: a hover lights the token, a click selects and pans to it, a double click opens the sheet
    const entry = (/** @type {Event} */ event) => closestTo(event.target, ".combatant[data-combatant-id]");
    const pass = (/** @type {MouseEvent} */ event) => {
      const target = entry(event);
      if (!target || /** @type {HTMLElement} */ (event.target).closest("[data-action], [data-field]")) return;
      // a token this seat cannot select is one it aims at: a click targets it
      const token = /** @type {any} */ (game).combat?.combatants.get(target.dataset.combatantId)?.token?.object;
      if (event.type === "click" && token && !token.document.isOwner) {
        void token.setTarget(!token.isTargeted, { releaseOthers: true });
        return;
      }
      tracker()?._onCombatantMouseDown(event, target);
      // over the stage, one this seat plays opens its card; its card closes back to who is up
      const c = /** @type {any} */ (game).combat?.combatants.get(target.dataset.combatantId);
      if (event.type !== "click" || !this.large || !c?.isOwner) return;
      this.#open.id = this.#open.id === c.id || c.id === this.#open.up ? "" : c.id;
      void this.render();
    };
    // the field's picks: the cover and the surprise of the one whose card it is
    this.element.onchange = (event) => {
      const el = /** @type {HTMLSelectElement|HTMLInputElement} */ (event.target);
      const of = (/** @type {Element|null} */ x) => (x?.closest("[data-combatant-id]")?.getAttribute("data-combatant-id") ?? "");
      const card = of(this.element.querySelector(".is-card"));
      const who = /** @type {any} */ (game).combat?.combatants.get(card)?.actor;
      if (who?.type === "npc" && who.isOwner && !el.closest(".sots-range-maps")) {
        void changed(who, el);
        return;
      }
      if (el.dataset.field === "cover") void setCover(who, el.dataset.track, Number(el.value));
      if (el.dataset.field === "ward") void changeWard({ kind: "left", id: String(el.dataset.ward), n: Number(el.value) });
      if (el.dataset.field === "aid") void setAid(/** @type {any} */ (game).combat?.combatants.get(card), String(el.dataset.aid), Number(el.value));
      if (el.dataset.field === "surprised") void setSurprised(who, /** @type {HTMLInputElement} */ (el).checked);
    };
    if (options.parts.includes("maps")) {
      enlivenMaps(this.element, this.#seat, () => {
        void this.render();
      });
      enlivenOpening(this.element);
    }
    this.element.onclick = pass;
    this.element.ondblclick = pass;
    // a portrait or a coin is a button to the keys too
    this.element.onkeydown = (event) => {
      const el = /** @type {HTMLElement} */ (event.target);
      if (!["Enter", " "].includes(event.key) || !el.matches("[role=button][data-combatant-id]")) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) el.click();
    };
    // a pointer still over the row as the fight ends or the tracker turns to another: it looks only for whom its own fight has
    this.element.onpointerover = (event) => {
      const id = closestTo(event.target, "[data-combatant-id]")?.getAttribute("data-combatant-id");
      if (id && tracker()?.viewed?.combatants.has(id)) tracker()._onCombatantHoverIn(event);
    };
    this.element.onpointerout = (event) => {
      if (tracker()?.viewed) tracker()._onCombatantHoverOut(event);
    };
    Hooks.callAll(/** @type {any} */ (`${MODULE_ID}.carousel`), this);
  }
}

/** @returns {CarouselApp|undefined} */
const carousel = () => /** @type {any} */ (foundry.applications.instances.get("sots-extras-carousel"));

/**
 * Puts the carousel where the scene screen has room for it.
 * @param {{large: boolean, left: number, top: number, right: number, bottom?: number}|null} box bottom: how far down it may reach before it scrolls
 * @returns {number} its lower edge, 0 while no fight is on
 */
export function placeCarousel(box) {
  const app = carousel();
  if (!app?.rendered || app.element.hidden) return 0;
  if (box) {
    Object.assign(app.element.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${Math.max(0, box.right - box.left)}px`, maxHeight: box.bottom ? `${Math.max(0, box.bottom - box.top)}px` : "" });
    if (app.large !== box.large) {
      app.large = box.large;
      void app.render();
    }
  }
  return app.element.getBoundingClientRect().bottom;
}

export function registerCarousel() {
  const draw = foundry.utils.debounce(() => {
    void (carousel() ?? new CarouselApp()).render({ force: true });
  }, SOON);
  Hooks.once("ready", draw);
  // the tracker redraws on every change to the fight; the carousel follows it
  for (const hook of ["renderCombatTracker", "updateCombat", "deleteCombat", "combatStart", "targetToken", "updateActor", "updateItem", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) Hooks.on(/** @type {any} */ (hook), draw);
  // so do the rules it offers range, cover and wards by
  // a token turned Friendly or Hostile changes sides
  Hooks.on("updateToken", (/** @type {any} */ _token, /** @type {any} */ changes) => {
    if ("disposition" in changes) draw();
  });
  onRules(draw);
}
