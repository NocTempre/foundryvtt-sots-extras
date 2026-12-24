/**
 * The Party sheet's Factions tab: the heroes across and the factions down, the
 * running adventure's first (core p. 211 and 366), each hero's points with one
 * in a cell and their Repute last. A click spends a point and a right-click
 * gives it back: the GM's any, a player's their own hero's Allies and Favors.
 * The heroes' sheets keep the points, and the adventure's journal its list.
 */
import { adventureFactions, setAdventureFactions } from "../adventure/factions.mjs";
import { titleScene } from "../adventure/title.mjs";
import { running } from "../dashboard/dashboard.mjs";
import { allegianceKey } from "../importer/allegiance.mjs";
import { CUSTOM } from "../pick-math.mjs";
import { paletteColor } from "../rules/table-store.mjs";
import { rowChange } from "../rules/undo.mjs";
import { esc, words } from "../text.mjs";
import { sayFaction } from "./buy.mjs";
import { factionsFor } from "./factions.mjs";
import { heroRepute, stepRepute } from "./lifestyle.mjs";
import { add, move, remove } from "./lists.mjs";
import { MODULE_ID } from "./pack.mjs";
import { pipsHtml } from "./pips.mjs";
import { isAgainst, isOneUse, reputes, standings, stepPoint } from "./standings.mjs";
import { inTurn } from "./writes.mjs";

/** @typedef {import("./standings.mjs").Kind} Kind */
/** @typedef {import("./standings.mjs").Points} Points */

export const FACTION_DRAG = "sotsFaction";
const LIST = "factions";
const t = words("Party.Factions");

/** @returns {any} the adventure whose factions the GM sees first; a player is never told which they are */
const adventure = () => (game.user?.isGM ? running() : null);

const sheetOf = (/** @type {any} */ actor) => actor.getFlag(MODULE_ID, "sheet") ?? {};
const heroOf = (/** @type {any} */ actor) => ({ allegiances: sheetOf(actor).allegiances, repute: heroRepute(actor) });

/** Whether this seat may spend a hero's points of a kind. */
const maySpend = (/** @type {any} */ actor, /** @type {Kind} */ kind) => (game.user?.isGM ? true : Boolean(actor.isOwner) && !isAgainst(kind));

/**
 * One kind's pips: in the Allies' colour or the Enemies', a minus on those against the heroes; one that is gone once used is a use's, in a ring of that colour.
 * @param {{kind: Kind, now: number, most: number}} points
 * @param {string} label
 */
function kindPips({ kind, now, most }, label) {
  const [against, once] = [isAgainst(kind), isOneUse(kind)];
  const color = paletteColor(against ? "enemy" : "ally");
  return pipsHtml({ rating: most, pool: now, against, once, label, ...(once ? { ring: color } : { color }) });
}

/**
 * A row's cells as the template draws them.
 * @param {any[]} heroes
 * @param {Points[][]} cells
 * @param {string} faction
 */
const drawn = (heroes, cells, faction) => cells.map((points, n) => points.map((p) => {
  const hero = heroes[n];
  const label = t(faction ? "Points" : "ReputePoints", { name: hero.name, kind: t(p.kind), faction, n: p.now, of: p.most });
  return { ...p, hero: hero.id, faction, label, hint: `${label}. ${t(isOneUse(p.kind) ? "SpendOnce" : "Spend")}`, may: maySpend(hero, p.kind), pips: kindPips(p, label) };
}));

/** The pick list that adds a faction: the world's others, and Custom with a name of its own. */
function addList(/** @type {string[]} */ names) {
  const [name, label] = [esc(game.i18n?.localize("SOTS-EXTRAS.Pick.Name")), esc(t("Add"))];
  return `<select data-add-faction="pick" aria-label="${label}"><option value="">${label}</option>${names.map((n) => `<option>${esc(n)}</option>`).join("")}<option value="${CUSTOM}">${esc(game.i18n?.localize("SOTS-EXTRAS.Pick.Custom"))}</option></select><input type="text" class="sots-pick-own" data-add-faction="own" placeholder="${name}" aria-label="${name}">`;
}

/** @returns {{name: string, uuid: string}[]} the factions of the lands the heroes are in */
const worldFactions = (/** @type {any[]} */ heroes) => heroes.flatMap((h) => factionsFor(sheetOf(h).land));

/**
 * What the tab shows.
 * @param {any[]} heroes
 * @param {boolean} shapes whether the adventure's list can be changed here
 */
export function factionsContext(heroes, shapes) {
  const journal = adventure();
  const own = journal ? adventureFactions(journal) : [];
  const stand = heroes.map(heroOf);
  const { adventure: here, world } = standings(stand, { adventure: own, world: worldFactions(heroes) });
  const rows = (/** @type {import("./standings.mjs").Row[]} */ list) => list.map((r) => ({ ...r, cells: drawn(heroes, r.cells, r.name) }));
  const ids = new Map(own.map((f) => [allegianceKey(f.name), f.id]));
  const repute = reputes(stand);
  const change = shapes && Boolean(journal);
  return {
    legend: /** @type {Kind[]} */ (["ally", "enemy", "favor", "grudge"]).map((kind) => ({ name: t(kind), pips: kindPips({ kind, now: 1, most: 1 }, "") })),
    parts: [
      ...(here.length || change ? [{ part: "adventure", title: t("In", { adventure: String(titleScene(journal)?.name ?? journal.name) }), rows: rows(here).map((r) => (change ? { ...r, id: ids.get(allegianceKey(r.name)) } : r)), add: change ? addList(world.map((r) => r.name)) : "" }] : []),
      ...(world.length ? [{ part: "world", title: here.length || change ? t("World") : "", rows: rows(world) }] : []),
      ...(repute.some((c) => c.length) ? [{ part: "repute", title: t("Repute"), rows: [{ name: t("HighLow"), uuid: "", none: false, cells: drawn(heroes, repute, "") }] }] : []),
    ],
  };
}

/**
 * Changes the adventure's list; the first change makes what its clues link to the GM's own list.
 * @param {(list: import("./lists.mjs").Faction[]) => import("./lists.mjs").Faction[]} change
 */
async function changeList(change) {
  const journal = adventure();
  if (journal) await inTurn(journal, () => setAdventureFactions(journal, change(adventureFactions(journal))));
}

export const dropFaction = (/** @type {string} */ id) => changeList((list) => remove(LIST, list, id));
export const moveFaction = (/** @type {string} */ id, /** @type {string} */ onto) => changeList((list) => move(LIST, list, id, onto));

/** Adds the faction picked in the list, or the one typed; Custom waits for its name. */
export async function addFaction(/** @type {HTMLInputElement} */ field) {
  const name = field.value.trim();
  if (field.dataset.addFaction === "pick" && name === CUSTOM) {
    /** @type {HTMLElement|null} */ (field.parentElement?.querySelector(".sots-pick-own"))?.focus();
    return;
  }
  if (!name) return;
  const known = factionsFor("").find((f) => allegianceKey(f.name) === allegianceKey(name));
  await changeList((list) => (list.some((f) => allegianceKey(f.name) === allegianceKey(name)) ? list : add(LIST, list, foundry.utils.randomID(), { name, uuid: known?.uuid ?? "" })));
}

/** A click on points spends one and says so in the chat; a right-click gives one back. */
export async function onStepPoint(/** @type {PointerEvent} */ event, /** @type {HTMLElement} */ target) {
  event.preventDefault();
  const { hero = "", entry = "", factionName: name = "" } = target.dataset;
  const kind = /** @type {Kind} */ (target.dataset.kind);
  const actor = /** @type {any} */ (game.actors?.get(hero));
  if (!actor || !maySpend(actor, kind)) return;
  const step = event.button === 2 ? 1 : -1;
  await inTurn(actor, async () => {
    const change = stepPoint(heroOf(actor), kind, entry, step);
    if (!change) return;
    if (change.list === "repute") {
      await stepRepute(actor, step);
      return;
    }
    const path = `flags.${MODULE_ID}.sheet.allegiances`;
    await actor.update({ [path]: change.value });
    if (step < 0) await sayFaction(actor, { name, side: isAgainst(kind) ? "against" : "for" }, [rowChange(actor, path, entry, change.field, change)], isOneUse(kind));
  });
}
