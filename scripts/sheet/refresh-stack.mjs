/**
 * The Refresh tokens on every screen: a stack with a token for each one there,
 * beside it those a chase holds back, drawn hollow, and the hero's own.
 * It only shows them; a hero takes one beside an ability (refresh.mjs). The GM
 * clicks it for a panel with everything that adds tokens or discards them.
 */
import { MODULE_ID } from "./pack.mjs";
import { selectedHero } from "./mini-sheet.mjs";
import { changeRefresh, refreshPool } from "./pools.mjs";
import { namesOf } from "../rules/names.mjs";
import { award, endScene, heroes, release, unused, worthMore } from "../rules/refresh.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { onRules, paletteColor } from "../rules/table-store.mjs";
import { words } from "../text.mjs";
import { whole } from "../numbers.mjs";
import { closestTo } from "../find.mjs";
import { opensAt } from "../window-size.mjs";
import { partsOf, RedrawsParts } from "./parts.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const ID = "sots-extras-refresh";
const PANEL = "sots-extras-refresh-panel";
/** How far each token stands above the one under it, the most room they all have, and the most between the chat box and the cast on a narrow screen, in pixels. */
const { LIFT, ROOM, LOW } = { LIFT: 5, ROOM: 100, LOW: 18 };
/** The gap beside the stack, and the one under it. */
const GAP = 8;
const ABOVE = 6;
/** What a challenge is worth by its size, and what a hero's scene without a fight is: rules values. */
const SIZES = /** @type {const} */ (["awardSmall", "awardMiddling", "awardGreat", "awardGreatest"]);
const QUIET = /** @type {const} */ (["quietLeast", "quietMost"]);

const t = words("Refresh");

/**
 * A pile with a token for each there, the count on the top one; an empty one shows where they go.
 * @param {number} n
 * @param {{label: string, says?: string, held?: boolean}} as
 */
function tower(n, as) {
  const lift = Math.min(LIFT, ROOM / Math.max(1, n));
  return { ...as, count: n, rise: Math.max(0, n - 1) * lift, coins: Array.from({ length: Math.max(1, n) }, (_, i) => ({ at: i * lift, top: i === Math.max(1, n) - 1, none: !n })) };
}

/**
 * The hero whose own tokens stand beside the party's: the selected one, or the user's.
 * @returns {any}
 */
function heroHere() {
  const actor = selectedHero() ?? /** @type {any} */ (game.user?.character);
  return actor?.type === "pc" && actor.isOwner ? actor : null;
}

/** the draw asked for last: an earlier one still rendering is dropped */
let draw = 0;

/** Draws the stack as the pool stands now, or takes it away. */
export async function showStack() {
  if (!game.ready) return;
  const mine = ++draw;
  const pool = refreshPool();
  const [n, held] = [whole(pool?.value), whole(pool?.held)];
  const hero = heroHere();
  const own = hero ? namesOf(hero).tokens : 0;
  const html = await foundry.applications.handlebars.renderTemplate(`modules/${MODULE_ID}/templates/refresh-stack.hbs`, {
    gm: game.user.isGM,
    color: paletteColor("refresh"),
    says: held ? t("SaysHeld", { n, held }) : t("Says", { n }),
    party: tower(n, { label: t("Stack") }),
    waits: held ? tower(held, { label: t("HeldToo"), held: true }) : null,
    own: own ? tower(own, { label: game.user.isGM ? hero.name : t("Yours"), says: t("SaysOwn", { name: hero.name, n: own }) }) : null,
  });
  if (mine !== draw) return;
  const was = document.getElementById(ID);
  const el = was ?? Object.assign(document.createElement("aside"), { id: ID, className: "sots-extras sots-refresh-stack" });
  const focused = el.contains(document.activeElement);
  el.innerHTML = html;
  if (!was) {
    document.getElementById("interface")?.append(el);
    el.addEventListener("click", (event) => {
      if (closestTo(event.target, "button")) void openPanel();
    });
  }
  if (focused) el.querySelector("button")?.focus();
  placeStack();
}

/** Sits the stack at the right, clear of the sidebar and the chat cards beside it, above the hotbar and the small hero view. */
export function placeStack() {
  const el = document.getElementById(ID);
  if (!el) return;
  const rect = (/** @type {string} */ id) => document.getElementById(id)?.getBoundingClientRect();
  const cards = document.getElementById("chat-notifications");
  const side = rect("sidebar")?.left ?? window.innerWidth;
  const beside = cards?.childElementCount && cards.offsetWidth ? Math.min(side, cards.getBoundingClientRect().left) : side;
  const over = (/** @type {number} */ right, /** @type {string[]} */ ids) => ids.map(rect).filter((r) => r?.width && r.right > right - el.offsetWidth && r.left < right).map((r) => /** @type {DOMRect} */ (r).top);
  const low = ["hotbar", "sots-extras-mini"];
  // on a narrow screen there is no room between the hotbar and the chat's box: with no card there, the stack stands on the box
  const onBox = beside < side && !cards?.querySelector(".chat-message") && over(beside - GAP, low).length > 0;
  const right = (onBox ? side : beside) - GAP;
  // there it keeps under the scene screen's cast, its tokens closer together
  const rise = Math.max(0, ...[.../** @type {NodeListOf<HTMLElement>} */ (el.querySelectorAll(".sots-tower"))].map((x) => Number.parseFloat(x.style.getPropertyValue("--sots-extras-rise")) || 0));
  el.style.setProperty("--sots-extras-squeeze", String(onBox && rise > LOW ? LOW / rise : 1));
  el.style.left = `${Math.max(0, right - el.offsetWidth)}px`;
  el.style.bottom = `${window.innerHeight - Math.min(window.innerHeight, ...over(right, onBox ? [...low, "chat-message"] : low)) + ABOVE}px`;
}

class RefreshPanel extends RedrawsParts(HandlebarsApplicationMixin(ApplicationV2)) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: PANEL,
    classes: ["sots-extras", "sots-frame", "sots-refresh-panel"],
    window: { title: "SOTS-EXTRAS.Refresh.Title", icon: "fa-solid fa-coins", minimizable: true },
    position: opensAt("slim"),
    actions: { step: RefreshPanel.#onStep, solve: RefreshPanel.#onSolve, hero: RefreshPanel.#onHero, each: RefreshPanel.#onEach, quiet: RefreshPanel.#onQuiet, release: () => release(), endScene: RefreshPanel.#onEndScene },
  });

  static PARTS = partsOf("refresh-panel", ["ended", "value", "held", "solved", "quiet", "name"]);

  /** Heroes left out of the scene without a fight, by id. */
  /** @type {Set<string>} */
  #idle = new Set();

  /** @type {number|null} tokens for each, once the GM has said */
  #each = null;

  get #active() {
    return heroes().filter((a) => !this.#idle.has(a.id));
  }

  get #rate() {
    return this.#each ?? whole(rulesValues().quietLeast);
  }

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const rules = /** @type {Record<string, unknown>} */ (rulesValues());
    const pool = refreshPool();
    const label = words("Rules.Value");
    return Object.assign(await super._prepareContext(options), {
      color: paletteColor("refresh"),
      value: whole(pool?.value),
      held: whole(pool?.held),
      name: pool?.name ?? "",
      ended: Boolean(pool?.ended),
      unused: unused(),
      rate: whole(rules.refreshRate) > 0,
      sizes: SIZES.filter((k) => whole(rules[k])).map((k) => ({ n: rules[k], label: label(k) })).concat(worthMore().map(({ key, n }) => ({ n, label: t(`Villain.${key}`) }))),
      heroes: heroes().map((a) => ({ id: a.id, name: a.name, on: !this.#idle.has(a.id) })),
      rates: [...new Set(QUIET.map((k) => whole(rules[k])).filter(Boolean))].map((n) => ({ n, on: n === this.#rate })),
      perHero: this.#rate || "",
      quiet: this.#active.length * this.#rate,
    });
  }

  /** @override */
  _attachPartListeners(/** @type {string} */ id, /** @type {HTMLElement} */ part, /** @type {any} */ options) {
    super._attachPartListeners(id, part, options);
    // the name is all of its part
    for (const el of /** @type {NodeListOf<HTMLInputElement>} */ (part.querySelectorAll("input[data-field]"))) {
      el.addEventListener("change", () => {
        if (el.dataset.field === "each") {
          this.#each = whole(el.value);
          void this.render();
          return;
        }
        void changeRefresh(() => (el.dataset.field === "name" ? { name: el.value.trim() } : { value: whole(el.value) }));
      });
    }
  }

  static async #onStep(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    await changeRefresh((pool) => ({ value: whole(pool.value + Number(target.dataset.step)) }));
  }

  /** @this {RefreshPanel} */
  static async #onSolve(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const typed = /** @type {HTMLInputElement|null} */ (this.element.querySelector("[name=solved]"));
    await award("Solved", whole(target.dataset.n ?? typed?.value));
  }

  /** @this {RefreshPanel} */
  static async #onHero(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const id = String(target.dataset.id);
    if (!this.#idle.delete(id)) this.#idle.add(id);
    await this.render();
  }

  /** @this {RefreshPanel} */
  static async #onEach(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    this.#each = whole(target.dataset.n);
    await this.render();
  }

  /** @this {RefreshPanel} */
  static async #onQuiet() {
    const [many, each] = [this.#active.length, this.#rate];
    await award("Quiet", many * each, { many, each });
  }

  static async #onEndScene(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    await endScene(Boolean(target.dataset.keep));
  }
}

const shown = () => /** @type {any} */ (foundry.applications.instances.get(PANEL));

async function openPanel() {
  if (!game.user?.isGM) return;
  const panel = shown() ?? new RefreshPanel();
  await panel.render({ force: true });
  if (panel.minimized) await panel.maximize();
}

let asked = false;

/** The tokens changed: the stack and an open panel follow, and a scene that ended opens the panel for the GM. */
export function followTokens() {
  void showStack();
  const [asks, before] = [Boolean(refreshPool()?.ended), asked];
  asked = asks;
  if (!asks || before || !game.users?.activeGM?.isSelf) {
    void shown()?.render();
    return;
  }
  // over a fight it waits as its title bar, clear of the cards and maps
  void openPanel().then(() => (game.combat?.started ? shown()?.minimize() : null));
}

export function registerRefreshStack() {
  Hooks.once("ready", followTokens);
  // the fight it waited for is over
  Hooks.on("deleteCombat", () => {
    if (refreshPool()?.ended && shown()?.minimized && !game.combat?.started) void openPanel();
  });
  Hooks.on("controlToken", () => {
    void showStack();
  });
  Hooks.on("updateActor", (/** @type {any} */ actor) => {
    if (actor.type === "pc") followTokens();
  });
  Hooks.on("updateUser", (/** @type {any} */ user) => {
    if (user.isSelf) void showStack();
  });
  onRules(followTokens);
  window.addEventListener("resize", placeStack);
  Hooks.on("collapseSidebar", placeStack);
  document.addEventListener("transitionend", (event) => {
    if (/** @type {HTMLElement} */ (event.target).id === "sidebar-content") placeStack();
  });
  // the cards that slide in beside the sidebar push it aside, and it comes back when they go
  Hooks.once("ready", () => {
    const cards = document.getElementById("chat-notifications");
    if (cards) new MutationObserver(placeStack).observe(cards, { childList: true, subtree: true });
    // the hotbar takes a second row on a narrow screen, after the window has its new size
    const bar = document.getElementById("hotbar");
    if (bar) new ResizeObserver(placeStack).observe(bar);
  });
}
