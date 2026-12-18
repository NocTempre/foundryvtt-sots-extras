/**
 * The fight's carousel: every combatant's portrait in a row across the top of
 * the play area, on every seat, while a combat runs. Whoever is up is drawn
 * larger and ringed in the scene's accent; who has acted this round fades,
 * the defeated are struck through. A click targets the combatant's token, a
 * double click opens their sheet. It reads Foundry's combat and changes
 * nothing of its own.
 */
import { MODULE_ID } from "../sheet/pack.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Carousel.${key}`, data) ?? key;

/** @param {unknown} src a portrait, unless it is one of the generic icons */
const art = (src) => (/^\/?(icons\/svg\/|systems\/)/.test(String(src ?? "")) ? "" : String(src ?? ""));

/**
 * A combatant's place in the round: up now, still to act, or done.
 * @param {any} c
 * @param {any} now
 */
const stateOf = (c, now) => (c === now ? "now" : Number(c.system?.passingTurnsRemaining ?? 0) > 0 ? "waiting" : "acted");

/**
 * What the carousel shows of a combat on this seat: the GM sees hidden combatants, marked; players do not.
 * @param {any} combat
 */
export function carouselOf(combat) {
  if (!combat?.started) return null;
  const gm = Boolean(game.user?.isGM);
  const now = combat.combatant;
  const targets = new Set([...(game.user?.targets ?? [])].map((/** @type {any} */ x) => x.id));
  return {
    round: t("Round", { n: String(combat.round || 1) }),
    turns: combat.turns
      .filter((/** @type {any} */ c) => gm || !c.hidden)
      .map((/** @type {any} */ c) => ({
        id: c.id,
        token: c.tokenId ?? "",
        name: c.name,
        img: art(c.img ?? c.actor?.img),
        initial: String(c.name ?? "").trim().charAt(0).toUpperCase(),
        foe: c.actor?.type !== "pc",
        state: stateOf(c, now),
        hidden: Boolean(c.hidden),
        defeated: Boolean(c.isDefeated),
        targeted: targets.has(c.tokenId),
        label: t(stateOf(c, now) === "now" ? "Up" : stateOf(c, now) === "acted" ? "Acted" : "Waiting", { name: String(c.name) }),
      })),
  };
}

export class CarouselApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: "sots-extras-carousel",
    tag: "nav",
    classes: ["sots-extras", "sots-carousel"],
    window: { frame: false, positioned: false },
    actions: { target: CarouselApp.#onTarget },
  });

  static PARTS = { main: { template: `modules/${MODULE_ID}/templates/carousel.hbs` } };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    return Object.assign(context, { fight: carouselOf(/** @type {any} */ (game).combat) });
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
    // a double click opens the combatant's sheet, for whoever may see it
    this.element.ondblclick = (event) => {
      const id = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-combatant]")?.getAttribute("data-combatant");
      const actor = /** @type {any} */ (game).combat?.combatants.get(id)?.actor;
      if (actor?.testUserPermission(game.user, "OBSERVER")) void actor.sheet.render({ force: true });
    };
    Hooks.callAll(/** @type {any} */ (`${MODULE_ID}.carousel`), this);
  }

  /**
   * Targets the combatant's token on this seat, or takes the target off.
   * @this {CarouselApp}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static #onTarget(_event, target) {
    const token = /** @type {any} */ (globalThis).canvas?.tokens?.get(target.dataset.token);
    if (!token) return;
    token.setTarget(!token.isTargeted, { releaseOthers: true });
  }
}

/** @returns {CarouselApp|undefined} */
const carousel = () => /** @type {any} */ (foundry.applications.instances.get("sots-extras-carousel"));

export function registerCarousel() {
  const draw = foundry.utils.debounce(() => void (carousel() ?? new CarouselApp()).render({ force: true }), 50);
  Hooks.once("ready", draw);
  for (const hook of ["createCombat", "updateCombat", "deleteCombat", "combatStart", "createCombatant", "updateCombatant", "deleteCombatant", "targetToken", "canvasReady"]) Hooks.on(/** @type {any} */ (hook), draw);
  // a portrait or a name changed on an actor in the fight
  Hooks.on("updateActor", (/** @type {any} */ actor) => {
    if (/** @type {any} */ (game).combat?.combatants.some((/** @type {any} */ c) => c.actor === actor)) draw();
  });
}
