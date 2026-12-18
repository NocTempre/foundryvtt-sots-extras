/**
 * The fight's carousel: every combatant's portrait in a row across the top of
 * the play area, on every seat, while a combat runs. Whoever is up is drawn
 * larger and ringed in the scene's accent; who has acted this round fades,
 * the defeated are struck through. Each portrait is Foundry's combat tracker
 * entry drawn larger: the tracker builds it (thumbnail, visibility, defeated,
 * effects) and handles it, so a hover lights the token, a click selects and
 * pans to it, a double click opens the sheet, as in the tracker. The module
 * adds the passing-initiative state (who is up, waiting or done), Health and
 * Morale for a seat that may see them, and a click on a token the seat
 * cannot select targets it instead, so a player picks a foe from here.
 */
import { MODULE_ID } from "../sheet/pack.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Carousel.${key}`, data) ?? key;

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

/**
 * What the carousel shows of a combat on this seat: the tracker's own entries,
 * those this seat may see, with the round's passing state added.
 * @param {any} combat
 */
export async function carouselOf(combat) {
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
    turns.push({ ...turn, foe: c.actor?.type !== "pc", state, targeted: targets.has(c.tokenId), health: res ? dots(res.health) : [], morale: res ? dots(res.morale) : [], label: t(state === "now" ? "Up" : state === "acted" ? "Acted" : "Waiting", { name: String(c.name) }) });
  }
  return { round: t("Round", { n: String(combat.round || 1) }), turns };
}

export class CarouselApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: "sots-extras-carousel",
    tag: "nav",
    classes: ["sots-extras", "sots-carousel"],
    window: { frame: false, positioned: false },
  });

  static PARTS = { main: { template: `modules/${MODULE_ID}/templates/carousel.hbs` } };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    return Object.assign(context, { fight: await carouselOf(/** @type {any} */ (game).combat) });
  }

  /**
   * Foundry's own top region holds it, over the canvas and the scene screen alike.
   * @override
   * @param {HTMLElement} element
   */
  _insertElement(element) {
    const top = document.getElementById("ui-top");
    const existing = document.getElementById(element.id);
    if (existing) existing.replaceWith(element);
    else if (top) top.prepend(element);
    else document.body.append(element);
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    this.element.hidden = !context.fight;
    this.element.setAttribute("aria-label", t("Label"));
    // the tracker's own handlers: a hover lights the token, a click selects and pans to it, a double click opens the sheet
    const entry = (/** @type {Event} */ event) => /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (event.target)?.closest?.(".combatant[data-combatant-id]"));
    const pass = (/** @type {MouseEvent} */ event) => {
      const target = entry(event);
      if (!target) return;
      // a token this seat cannot select is one it aims at: a click targets it
      const token = /** @type {any} */ (game).combat?.combatants.get(target.dataset.combatantId)?.token?.object;
      if (event.type === "click" && token && !token.document.isOwner) return void token.setTarget(!token.isTargeted, { releaseOthers: true });
      tracker()?._onCombatantMouseDown(event, target);
    };
    this.element.onclick = pass;
    this.element.ondblclick = pass;
    this.element.onpointerover = (event) => tracker()?._onCombatantHoverIn(event);
    this.element.onpointerout = (event) => tracker()?._onCombatantHoverOut(event);
    Hooks.callAll(/** @type {any} */ (`${MODULE_ID}.carousel`), this);
  }
}

/** @returns {CarouselApp|undefined} */
const carousel = () => /** @type {any} */ (foundry.applications.instances.get("sots-extras-carousel"));

export function registerCarousel() {
  const draw = foundry.utils.debounce(() => void (carousel() ?? new CarouselApp()).render({ force: true }), 50);
  Hooks.once("ready", draw);
  // the tracker redraws on every change to the fight; the carousel follows it
  for (const hook of ["renderCombatTracker", "deleteCombat", "combatStart", "targetToken"]) Hooks.on(/** @type {any} */ (hook), draw);
}
