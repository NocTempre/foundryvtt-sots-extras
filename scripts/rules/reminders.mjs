/**
 * The reminder bar: what goes on with a time to it that nothing else counts,
 * and how often each comes round: a hero's bleeding, a disease by the day, a
 * poison that has yet to start and a curse with a length. It keeps no clock
 * and does nothing by itself; when the time has passed in the story, the GM
 * presses the button beside it. A player sees their own heroes' lines.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { partyHeroes } from "../party.mjs";
import { closestTo } from "../find.mjs";
import { minutesSaid, words } from "../text.mjs";
import { boardAsked } from "../sheet/board.mjs";
import { sync } from "./undo.mjs";
import { askTest, isAsked } from "./diseases.mjs";
import { bleedOf } from "./last-band.mjs";
import { loseBlood } from "./defeat.mjs";
import { BLEEDS } from "./effects.mjs";
import { fitting, timeOf } from "./reminder-math.mjs";
import { onRules } from "./table-store.mjs";

const ID = "sots-extras-reminders";
/** The space round the bar, in pixels: Foundry's own round its frame, and between two things on it. */
const EDGE = 16;
const GAP = 8;
/** How long to wait for the rest of what changes at once, in milliseconds. */
const SOON = 50;

const t = words("Reminders");
const effectName = words("Effects");

/** @typedef {{key: string, actor: string, who: string, item: string, icon: string, name: string, time: string, does: string, label: string, bleeds: boolean}} Row does: what its button does, "" for no button */

let open = false;
/** the draw asked for last: an earlier one still rendering is dropped */
let draw = 0;
/** the room the row was last cut to, in pixels; -1 to cut it again */
let cut = -1;

/** Every hero who may bleed: the party's first, then any other, with those that stand on the scene as copies of their own. */
function everyHero() {
  const tokens = /** @type {any[]} */ (game.scenes?.active?.tokens.contents ?? []).filter((x) => !x.actorLink).map((x) => x.actor);
  return [...new Set([...partyHeroes(), ...(game.actors?.contents ?? []), ...tokens])].filter((/** @type {any} */ a) => a?.type === "pc");
}

/** The dead have no more need of a reminder; a ghost still has. */
const isGone = (/** @type {any} */ actor) => actor.getFlag(MODULE_ID, "fate") === "dead" && !actor.getFlag(MODULE_ID, "ghost");

/** @returns {Row[]} what this seat is reminded of, the bleeding first */
function rows() {
  const gm = Boolean(game.user?.isGM);
  const seen = (/** @type {any[]} */ heroes) => heroes.filter((a) => (gm || a.isOwner) && !isGone(a));
  const bleeding = seen(everyHero()).filter((a) => a.statuses.has(BLEEDS)).map((a) => {
    const { n, every } = bleedOf(a);
    return { key: `${a.uuid} ${BLEEDS}`, actor: a.uuid, who: a.name, item: "", icon: "fa-droplet", name: effectName(BLEEDS), time: every ? t("moves", { time: minutesSaid(every) }) : "", does: gm ? "lose" : "", label: n ? t("Lose", { n }) : t("LoseOpen"), bleeds: true };
  });
  const ailing = seen(partyHeroes()).flatMap((a) => [...a.items].flatMap((item) => {
    const at = timeOf(item);
    return at ? [{ key: item.uuid, actor: a.uuid, who: a.name, item: item.uuid, icon: at.icon, name: item.name, time: t(at.field, { time: at.time }), does: gm && at.asks ? "ask" : "", label: t("Ask"), bleeds: false }] : [];
  }));
  return [...bleeding, ...ailing];
}

/** What a press on the bar does. */
async function press(/** @type {Event} */ event) {
  const button = /** @type {HTMLButtonElement|null} */ (closestTo(event.target, "[data-reminder]"));
  if (!button) return;
  const asked = boardAsked();
  const { reminder, actor: uuid, item } = button.dataset;
  if (reminder === "more") {
    open = !open;
    button.setAttribute("aria-expanded", String(open));
    button.parentElement?.querySelector(".sots-reminders-list")?.toggleAttribute("hidden", !open);
    return;
  }
  const actor = sync(String(uuid));
  if (reminder === "open") void actor?.sheet.render(true);
  if (!game.user?.isGM || !actor) return;
  if (reminder === "lose") await loseBlood(actor, asked);
  const ail = reminder === "ask" ? sync(String(item)) : null;
  if (!ail) return;
  if (isAsked(ail)) void ui.notifications?.info(t("Waits", { name: actor.name, item: ail.name }));
  else await askTest(ail);
}

/** Escape shuts the list, and does not reach Foundry, which would open its menu. */
function shut(/** @type {KeyboardEvent} */ event) {
  const more = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (event.currentTarget).querySelector(".sots-reminders-more"));
  if (event.key !== "Escape" || !open || !more || more.hidden) return;
  event.preventDefault();
  event.stopPropagation();
  more.click();
  more.focus();
}

/** Nothing to remind of: the next bar starts with its list shut. */
function takeAway() {
  document.getElementById(ID)?.remove();
  open = false;
}

/** Draws the bar as things stand now, or takes it away. */
async function show() {
  if (!game.ready) return;
  const mine = ++draw;
  const all = rows();
  const html = await foundry.applications.handlebars.renderTemplate(`modules/${MODULE_ID}/templates/reminders.hbs`, { rows: all, open });
  if (mine !== draw) return;
  const was = document.getElementById(ID);
  if (!all.length) {
    takeAway();
  } else {
    const el = was ?? Object.assign(document.createElement("aside"), { id: ID, className: "sots-extras sots-reminders", ariaLabel: t("Title") });
    const on = /** @type {HTMLElement|null} */ (el.contains(document.activeElement) ? document.activeElement : null);
    const [key, what] = [/** @type {HTMLElement|undefined} */ (on?.closest("[data-key]"))?.dataset.key, on?.dataset.reminder];
    el.innerHTML = html;
    if (!was) {
      document.getElementById("interface")?.append(el);
      el.addEventListener("click", (event) => {
        void press(event);
      });
      el.addEventListener("keydown", shut);
    }
    cut = -1;
    placeReminders();
    if (what) /** @type {HTMLElement|undefined} */ ([.../** @type {NodeListOf<HTMLElement>} */ (el.querySelectorAll(`[data-reminder="${what}"]`))].find((b) => /** @type {HTMLElement|null} */ (b.closest("[data-key]"))?.dataset.key === key))?.focus();
  }
  // the scene screen lays itself out round it
  if (all.length || was) Hooks.callAll(/** @type {any} */ (`${MODULE_ID}.reminders`));
}

/** Puts as many of the lines on the bar as there is room for, and the rest in the list under it. */
function split(/** @type {HTMLElement} */ el, /** @type {number} */ room) {
  if (room === cut) return;
  cut = room;
  const [row, list] = [el.querySelector(".sots-reminders-row"), el.querySelector(".sots-reminders-list")];
  const more = /** @type {HTMLElement|null} */ (el.querySelector(".sots-reminders-more"));
  const says = more?.querySelector("span");
  if (!row || !list || !more || !says) return;
  const on = /** @type {HTMLElement|null} */ (el.contains(document.activeElement) ? document.activeElement : null);
  const lines = /** @type {HTMLElement[]} */ ([...row.children, ...list.children]);
  row.append(...lines);
  more.hidden = false;
  says.textContent = t("More", { n: lines.length });
  const n = fitting(lines.map((x) => x.getBoundingClientRect().width + GAP), room + GAP, more.getBoundingClientRect().width + GAP);
  list.append(...lines.slice(n));
  /** @type {HTMLElement} */ (row).hidden = !n;
  more.hidden = n === lines.length;
  says.textContent = t(n ? "More" : "All", { n: lines.length - n });
  list.toggleAttribute("hidden", !open || more.hidden);
  on?.focus();
}

/**
 * Sits the bar in the scene navigation's row, left of the sidebar: clear of
 * Foundry's own buttons, of chat cards stacked that high, and under a fight's
 * small row of turns where that is in its way.
 * @returns {number} where it ends at the bottom, 0 without one
 */
export function placeReminders() {
  const el = document.getElementById(ID);
  if (!el) return 0;
  const rects = (/** @type {string} */ what) => [...document.querySelectorAll(what)].map((x) => x.getBoundingClientRect()).filter((r) => r.width && r.height);
  const low = EDGE + el.offsetHeight;
  const side = rects("#sidebar").at(0)?.left ?? window.innerWidth;
  const right = Math.min(side, ...rects("#chat-notifications .chat-message").filter((r) => r.top < low + GAP).map((r) => r.left)) - GAP;
  const left = Math.max(0, ...rects("#scene-controls, #scene-navigation li, #scene-navigation button, .sots-nav-tools").filter((r) => r.top < low && r.left < right).map((r) => r.right)) + GAP;
  split(el, Math.max(0, right - left));
  el.style.right = `${window.innerWidth - right}px`;
  const at = right - el.offsetWidth;
  const turns = rects("#sots-extras-carousel .sots-carousel-body").filter((r) => r.top < low && r.right > at - GAP && r.left < right);
  el.style.top = `${Math.max(EDGE, ...turns.map((r) => r.bottom + GAP))}px`;
  return el.getBoundingClientRect().bottom;
}

export function registerReminders() {
  const redraw = foundry.utils.debounce(() => {
    void show();
  }, SOON);
  Hooks.once("ready", redraw);
  for (const on of ["ActiveEffect", "Item"]) {
    for (const hook of ["create", "update", "delete"]) {
      Hooks.on(/** @type {any} */ (`${hook}${on}`), (/** @type {any} */ doc) => {
        if (doc.parent) redraw();
      });
    }
  }
  for (const hook of ["createActor", "updateActor", "deleteActor", "updateActorDelta", "createToken", "deleteToken", "canvasReady", "sotsExtrasParty"]) Hooks.on(/** @type {any} */ (hook), redraw);
  onRules(redraw);
  for (const hook of ["renderSceneNavigation", "collapseSceneNavigation", `${MODULE_ID}.carousel`]) Hooks.on(/** @type {any} */ (hook), placeReminders);
  window.addEventListener("resize", placeReminders);
  Hooks.once("ready", () => {
    const cards = document.getElementById("chat-notifications");
    if (cards) new MutationObserver(placeReminders).observe(cards, { childList: true, subtree: true });
    // both slide open and shut
    const slides = new ResizeObserver(placeReminders);
    for (const id of ["sidebar", "scene-navigation"]) {
      const el = document.getElementById(id);
      if (el) slides.observe(el);
    }
  });
}
