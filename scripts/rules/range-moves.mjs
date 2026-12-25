/**
 * What the range maps do to a fight: the state range-math.mjs works on, read
 * from the combat, and each change to it, asked of the GM's client, which
 * works it out from what is there then and saves it in one write. The GM may
 * make any; a player moves their own hero, takes that move back and says who
 * else it brought nearer.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { onRelay, relay } from "../relay.mjs";
import { bandNames, fight } from "./field.mjs";
import { actsWith, againOf } from "./initiative.mjs";
import { apart, back, fieldOf, meet, metresOf, move, standWith, takeAlong, toggleLink } from "./range-math.mjs";
import { rulesValues } from "./rules.mjs";
import { mayUndo } from "./undo.mjs";
import { isFoe } from "./sides.mjs";
import { getTable } from "./table-store.mjs";
import { esc } from "../text.mjs";
import { int } from "../numbers.mjs";

/** @typedef {import("./range-math.mjs").Field} Field */
/** @typedef {{do: "move", map: string, tok: string, n: number, only?: boolean} | {do: "meet", map: string, tok: string, onto: string} | {do: "link"|"along", id: string} | {do: "apart", n: number} | {do: "undo"}} Change */

const FLAG = "field";
/** How far off a saved fight's foes start, by its band; 0 leaves it to be said when the fight opens. */
const STARTS = "startsAt";
/** Heroes with no range between them yet start in each other's company: the second band, not at arm's reach. */
const NEAR = 2;

/**
 * The ranges of a fight, whole.
 * @param {any} combat
 * @returns {Field}
 */
export const rangesOf = (combat) => fieldOf(combat?.getFlag(MODULE_ID, FLAG));

/**
 * Who is in a fight and what its ranges are measured by.
 * @param {any} combat
 * @returns {import("./range-math.mjs").Around}
 */
export function aroundOf(combat) {
  return {
    people: combat.combatants.filter((/** @type {any} */ c) => c.actor).map((/** @type {any} */ c) => {
      const whichSide = () => {
        if (c.actor.type === "pc") return "hero";
        return isFoe(c) ? "foe" : "ally";
      };
      return ({ id: String(c.id), side: whichSide() });
    }),
    up: String(combat.combatant?.id ?? ""),
    also: actsWith(combat.combatant).slice(1).map((/** @type {any} */ c) => String(c.id)),
    at: `${combat.round}.${combat.turn}${againOf(combat) ? `.${againOf(combat)}` : ""}`,
    placing: !combat.combatant && Number(combat.round) <= 1,
    bands: bandNames().length,
    metres: metresOf(getTable("ranges").map((r) => /** @type {number|null} */ (r.distance))),
    far: int(rulesValues().moveFar),
  };
}

/**
 * Whether a user may make a change.
 * @param {any} user
 * @param {any} combat
 * @param {Change} change
 */
export function mayChange(user, combat, change) {
  if (user?.isGM) return true;
  const owns = (/** @type {string|undefined} */ id) => Boolean(combat.combatants.get(String(id))?.actor?.testUserPermission(user, "OWNER"));
  if (change.do === "move") return owns(change.map) || owns(change.tok);
  if (change.do === "undo") return mayUndo(user);
  if (change.do !== "along") return false;
  const { moved } = rangesOf(combat);
  // the last change was theirs: their hero moved, or a range of theirs was set
  return Boolean(moved) && (owns(moved?.me) || Boolean(moved?.only && owns(moved.to)));
}

/**
 * @param {any} combat
 * @param {Change} change
 * @returns {Field}
 */
function after(combat, change) {
  const [field, around] = [rangesOf(combat), aroundOf(combat)];
  // a combatant taken out of the fight leaves its group
  const here = new Set(around.people.map((p) => p.id));
  field.groups = field.groups.map((g) => g.filter((id) => here.has(id))).filter((g) => g.length > 1);
  switch (change.do) {
    case "move": return move(field, around, change);
    case "meet": return meet(field, around, change);
    case "link": return toggleLink(field, change.id);
    case "along": return takeAlong(field, around, change.id);
    case "apart": return apart(field, around, change.n, NEAR);
    default: return back(field);
  }
}

/**
 * Asks for a change to the ranges of the fight that is on.
 * @param {Change} change
 */
export async function changeRanges(change) {
  const combat = fight();
  if (combat) await relay("ranges", { combat: combat.id, change });
}

/** A fight not begun yet takes how far off its foes start, over the tracker. */
function startsField(/** @type {any} */ app, /** @type {HTMLElement} */ element) {
  element.querySelector(".sots-fight-range:not(.sots-fight-bout)")?.remove();
  const combat = app.viewed;
  const names = bandNames();
  if (!game.user?.isGM || !combat || combat.started || !names.length) return;
  const now = Number(combat.getFlag(MODULE_ID, STARTS)) || 0;
  const label = document.createElement("label");
  label.className = "sots-extras sots-fight-range";
  label.innerHTML = `${esc(game.i18n.localize("SOTS-EXTRAS.Maps.Apart"))} <select><option value="0">${esc(game.i18n.localize("SOTS-EXTRAS.Maps.Later"))}</option>${names.map((name, i) => (name ? `<option value="${i + 1}" ${now === i + 1 ? "selected" : ""}>${esc(name)}</option>` : "")).join("")}</select>`;
  label.querySelector("select")?.addEventListener("change", (event) => {
    void combat.setFlag(MODULE_ID, STARTS, Number(/** @type {HTMLSelectElement} */ (event.target).value));
  });
  const head = element.querySelector(".sots-extras-fight-head");
  if (head) head.after(label);
  else element.prepend(label);
}

export function registerRangeMoves() {
  Hooks.on("renderCombatTracker", startsField);
  // everyone Begin brings is there: they stand where the saved fight says
  Hooks.on("updateCombat", (/** @type {any} */ combat, /** @type {any} */ change) => {
    const n = Number(combat.getFlag(MODULE_ID, STARTS)) || 0;
    if (!change.flags?.[MODULE_ID]?.begun || !n || !game.users?.activeGM?.isSelf) return;
    void inTurn(combat, () => combat.setFlag(MODULE_ID, FLAG, apart(rangesOf(combat), aroundOf(combat), n, NEAR)));
  });
  onRelay("ranges", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const combat = fight();
    if (!combat || combat.id !== data?.combat) return undefined;
    return inTurn(combat, async () => {
      if (mayChange(game.users?.get(userId), combat, data.change)) await combat.setFlag(MODULE_ID, FLAG, after(combat, data.change));
    });
  });
  // one copied from another, as a group's rest come late, stands where that one does
  Hooks.on("createCombatant", (/** @type {any} */ c) => {
    const combat = c.parent;
    const from = c.getFlag(MODULE_ID, "from");
    if (!from || !combat?.started || !game.users?.activeGM?.isSelf) return;
    void inTurn(combat, () => combat.setFlag(MODULE_ID, FLAG, { ranges: standWith(rangesOf(combat), aroundOf(combat), String(c.id), String(from)).ranges }));
  });
}
