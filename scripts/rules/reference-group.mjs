/**
 * The quick references' group in Foundry's scene controls: which buttons there
 * are and what stands under each, as the GM's rows place them, and the toggle
 * that shows whether each one's window is open.
 */
import { words } from "../text.mjs";
import { panelId } from "./table-sheet.mjs";
import { getTable, seedTable, specOf } from "./table-store.mjs";
import { topicsOf } from "./topic-math.mjs";

const t = words("Reference");

/** The group's name in the scene controls. */
export const GROUP = "sotsReferences";

/** The references made of single values: each part's lines, and the values a line reads. */
export const VALUES = /** @type {Partial<Record<string, {icon: string, parts: Record<string, Record<string, string[]>>}>>} */ ({
  corruption: {
    icon: "fa-wand-sparkles",
    parts: {
      spend: { damage: ["corruptionBonus"] },
      internal: { test: ["internalBase", "internalStep"] },
      external: { test: ["externalBase", "externalStep"], loss: ["externalLoss"] },
    },
  },
});

/** The reference that is a walk through steps, not a table to read. */
export const WALK = "heroSteps";

/** The buttons the module starts with: each one's icon, and its pages with what stands on them. */
const START = {
  tests: { icon: "gauge-high", pages: { difficulty: ["difficulty"], bands: ["healthBands", "moraleBands"] } },
  fighting: { icon: "hand-fist", pages: { damage: ["damageSteps"], points: ["investigativeDamage"], danger: ["dangerLevels"] } },
  sorcery: { icon: "hat-wizard", pages: { casting: ["sorcerySteps"], corruption: ["corruption"], range: ["corruptionArea"], places: ["corruptionStages"], curses: ["curse"] } },
  heroes: { icon: "coins", pages: { investigative: ["investigativeList"], general: ["generalList"], build: ["buildPoints"], lifestyle: ["lifestyle"], coins: ["coins"] } },
  play: { icon: "circle-question", pages: { how: ["howToPlay"], web: ["webTools"] } },
  walk: { icon: "list-ol", pages: { steps: [WALK] } },
};
seedTable("referenceTopics", () => Object.entries(START).flatMap(([key, { icon, pages }]) =>
  Object.entries(pages).flatMap(([page, shows]) => shows.map((one) => ({ topic: t(`Topic.${key}.Title`), icon, page: t(`Topic.${key}.${page}`), shows: one })))));

/** What a reference is called. */
export const referenceName = (/** @type {string} */ id) => t(`${id}.Title`);

/** The buttons this seat has, each with the pages of its window. */
export const topics = () => topicsOf(getTable("referenceTopics"), (id) => !specOf(id)?.reference?.gm || Boolean(game.user?.isGM), referenceName);

/** Whether a button leads through the steps of making a hero: they stand under it alone. */
export const isWalk = (/** @type {import("./topic-math.mjs").Topic} */ { pages }) => pages.every((p) => p.shows.every((id) => id === WALK));

/** The window a button opens. */
export const topicId = (/** @type {string} */ id) => `sots-extras-reference-${id}`;

/** A button's window, if it is open. */
export const panel = (/** @type {import("./topic-math.mjs").Topic} */ topic) => /** @type {any} */ (foundry.applications.instances.get(isWalk(topic) ? panelId(WALK) : topicId(topic.id)));

/**
 * The page each button's window was last read on, by the button's id.
 * @type {Map<string, string>}
 */
const lastRead = new Map();

/** The page a button's window opens on: the one last read, else its first. */
export const pageRead = (/** @type {import("./topic-math.mjs").Topic} */ { id, pages }) => pages.find((p) => p.id === lastRead.get(id)) ?? pages[0];

/** Keeps the page a button's window is read on. */
export function readOn(/** @type {string} */ topic, /** @type {string} */ page) {
  lastRead.set(topic, page);
  syncGroup();
}

/** Every window of the quick references that is out, with its place on the screen. */
const out = (/** @type {any} */ but) => /** @type {any[]} */ ([...foundry.applications.instances.values()]).filter((x) => x.element?.classList.contains("sots-reference") && x !== but && x.rendered && !x.minimized).map((x) => ({ el: x.element, at: x.element.getBoundingClientRect() }));

/** Whether another window of the quick references lies over a part of this one. */
export function isCovered(/** @type {any} */ app) {
  const own = app.element.getBoundingClientRect();
  const level = (/** @type {Element} */ el) => Number(getComputedStyle(el).zIndex) || 0;
  return out(app).some(({ el, at }) => level(el) > level(app.element) && at.left < own.right && own.left < at.right && at.top < own.bottom && own.top < at.bottom);
}

/** Marks in the scene controls which windows are open, however they were opened or closed, and says to the GM which page a right click edits. */
export function syncGroup() {
  const rail = /** @type {any} */ (ui.controls);
  const tools = rail?.controls?.[GROUP]?.tools ?? {};
  for (const topic of topics()) {
    const active = Boolean(panel(topic)?.rendered);
    if (tools[topic.id]) tools[topic.id].active = active;
    const button = rail?.control?.name === GROUP ? rail.element?.querySelector(`button.tool[data-tool="${topic.id}"]`) : null;
    if (!button) continue;
    button.setAttribute("aria-pressed", String(active));
    if (game.user?.isGM && !isWalk(topic)) button.dataset.tooltip = t("ToolEdits", { name: topic.name, page: pageRead(topic).name });
  }
}

/** The space between two panels, in pixels. */
const GAP = 8;
/** How far a panel stands down and to the right of another it has to cover, so that the one under it can still be pressed. */
const STEP = 32;

/**
 * Moves a panel that opens over the chat off it, and one that opens over other references beside the last of them, or under it, where there is room for the whole of it; else a step down and to the right of the last.
 * @param {any} app
 */
function besideOthers(app) {
  const others = out(app).map(({ at }) => at);
  const right = document.getElementById("sidebar")?.getBoundingClientRect().left ?? window.innerWidth;
  const own = app.element.getBoundingClientRect();
  const free = (/** @type {{left: number, top: number}} */ at) =>
    at.left >= 0 && at.top >= 0 && at.left + own.width <= right && at.top + own.height <= window.innerHeight
    && others.every((o) => at.left >= o.right || at.left + own.width <= o.left || at.top >= o.bottom || at.top + own.height <= o.top);
  if (free(own)) return;
  if (!others.length) {
    // one that belongs beside a sheet stays there: on a small screen the sheet and the chat leave no room for both
    if (app.isBeside) return;
    // the first one stands clear of the chat, where there is room
    const least = document.getElementById("scene-controls")?.getBoundingClientRect().right ?? 0;
    if (own.right > right) app.setPosition({ left: Math.max(least + GAP, right - own.width - GAP) });
    return;
  }
  const at = others.toReversed().flatMap((o) => [{ left: o.right + GAP, top: o.top }, { left: o.left - GAP - own.width, top: o.top }, { left: o.left, top: o.bottom + GAP }, { left: o.left, top: o.top - GAP - own.height }]).find(free);
  const last = others.at(-1);
  app.setPosition(at ?? { left: last.left + STEP, top: last.top + STEP });
}

/**
 * A window of the quick references: the scene controls show whether it is open, and it leaves the others to be read.
 * @template {new (...args: any[]) => any} T
 * @param {T} Base
 */
export const Toggled = (Base) =>
  class extends Base {
    async _onFirstRender(/** @type {any} */ context, /** @type {any} */ options) {
      await super._onFirstRender(context, options);
      syncGroup();
      // Foundry gives it its place once this returns
      setTimeout(() => {
        if (this.rendered) besideOthers(this);
      });
    }

    _onClose(/** @type {any} */ options) {
      void super._onClose(options);
      // off the list of open windows only once this returns
      setTimeout(syncGroup);
    }
  };
