/**
 * The Refresh tokens on every screen: a stack with a token for each one there,
 * beside it those a chase holds back, drawn hollow, and the hero's own.
 * It only shows them; a hero takes one beside an ability (refresh.mjs). The GM
 * clicks it for the Party sheet's Pools tab, with everything that adds tokens or discards them.
 */
import { MODULE_ID } from "./pack.mjs";
import { partyActor } from "../party.mjs";
import { selectedHero } from "./mini-sheet.mjs";
import { openParty } from "./party-sheet.mjs";
import { refreshPool } from "./pools.mjs";
import { tower } from "./tower.mjs";
import { namesOf } from "../rules/names.mjs";
import { asking } from "../rules/refresh.mjs";
import { onRules, paletteColor } from "../rules/table-store.mjs";
import { words } from "../text.mjs";
import { whole } from "../numbers.mjs";
import { closestTo } from "../find.mjs";

const ID = "sots-extras-refresh";
/** The most room the tokens have between the chat box and the cast on a narrow screen, in pixels. */
const LOW = 18;
/** The gap beside the stack, and the one under it. */
const GAP = 8;
const ABOVE = 6;

const t = words("Refresh");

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
      if (closestTo(event.target, "button")) void openParty("pools");
    });
  }
  if (focused) el.querySelector("button")?.focus();
  placeStack();
}

/** Where the room for a small view ends at the right: the chat cards beside the sidebar while there are any, else the sidebar. */
export function cardsLeft() {
  const side = document.getElementById("sidebar")?.getBoundingClientRect().left ?? window.innerWidth;
  const cards = document.getElementById("chat-notifications");
  return cards?.querySelector(".chat-message") ? Math.min(side, cards.getBoundingClientRect().left) : side;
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

let asked = false;

/** The tokens changed: the stack and an open Party sheet follow, and a scene that ended opens the sheet's Pools tab for the GM. */
export function followTokens() {
  void showStack();
  const [asks, before] = [asking(), asked];
  asked = asks;
  if (!asks || before || !game.users?.activeGM?.isSelf) return;
  // over a fight it waits as its title bar, clear of the cards and maps; a sheet the GM has open already stays as it is
  const sheet = /** @type {any} */ (partyActor()?.sheet);
  const waits = game.combat?.started && !sheet?.rendered;
  void openParty("pools").then(() => (waits ? sheet?.minimize() : null));
}

export function registerRefreshStack() {
  Hooks.once("ready", followTokens);
  // the fight it waited for is over
  Hooks.on("deleteCombat", () => {
    const sheet = /** @type {any} */ (partyActor()?.sheet);
    if (asking() && sheet?.minimized && !game.combat?.started) void openParty("pools");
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
