/**
 * The Party sheet's Factions tab: the heroes across and the factions down, the
 * running adventure's first (core p. 211 and 366), each hero's points with one
 * in a cell and their Repute last. A click spends a point and a right-click
 * gives it back: the GM's any, a player's their own hero's Allies and Favors.
 * The heroes' sheets keep the points, and the adventure's journal its list.
 */
import { adventureFactions, setAdventureFactions } from "../adventure/factions.mjs";
import { titleScene } from "../adventure/title.mjs";
import { running } from "../dashboard/table-record.mjs";
import { allegianceKey } from "../importer/allegiance.mjs";
import { CUSTOM } from "../pick-math.mjs";
import { paletteColor } from "../rules/table-store.mjs";
import { askGm, gmHere, onAskGm } from "../relay.mjs";
import { rowChange } from "../rules/undo.mjs";
import { esc, words } from "../text.mjs";
import { sayFaction } from "./faction-line.mjs";
import { factionsFor } from "./factions.mjs";
import { heroRepute, sayRepute, useRepute } from "./lifestyle.mjs";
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
const maySpend = (/** @type {any} */ actor, /** @type {Kind} */ kind, /** @type {any} */ user = game.user) => Boolean(user?.isGM || (user && actor.testUserPermission(user, "OWNER") && !isAgainst(kind)));

/** Whether this seat may move a point: a Favor or a Grudge is the GM's to give (core p. 99). */
const mayStep = (/** @type {any} */ actor, /** @type {Kind} */ kind, /** @type {number} */ step, /** @type {any} */ user = game.user) => maySpend(actor, kind, user) && (step < 0 || !isOneUse(kind) || Boolean(user?.isGM));

/** A faction's page as this seat may open it: none for one that is not shown to it. */
function pageOf(/** @type {string} */ uuid) {
  const page = uuid && !game.user?.isGM ? /** @type {any} */ (foundry.utils.fromUuidSync(uuid, { strict: false })) : null;
  // of a compendium only the list may be there, which says nothing of who sees it
  return page && !(page.visible ?? /** @type {any} */ (foundry.utils.parseUuid(uuid))?.collection?.visible) ? "" : uuid;
}

/**
 * The first picture in a faction's journal entry, where this seat may see it.
 * @param {string} uuid
 * @returns {Promise<string>}
 */
async function faceOf(uuid) {
  const entry = uuid && /** @type {any} */ (await foundry.utils.fromUuid(uuid));
  const pages = /** @type {any[]} */ (entry?.pages?.contents ?? []).filter((p) => p.type === "image" && p.src && p.testUserPermission(game.user, "OBSERVER"));
  return String(pages.sort((a, b) => a.sort - b.sort)[0]?.src ?? "");
}

/**
 * One kind's pips: in the Allies' colour or the Enemies'; one that is gone once used is a use's, in a ring of that colour.
 * @param {{kind: Kind, now: number, most: number}} points
 * @param {string} label
 */
function kindPips({ kind, now, most }, label) {
  const once = isOneUse(kind);
  const color = paletteColor(isAgainst(kind) ? "enemy" : "ally");
  return pipsHtml({ rating: most, pool: now, once, label, ...(once ? { ring: color } : { color }) });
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
export async function factionsContext(heroes, shapes) {
  const journal = adventure();
  const own = journal ? adventureFactions(journal) : [];
  const stand = heroes.map(heroOf);
  const { adventure: here, world } = standings(stand, { adventure: own, world: worldFactions(heroes) });
  // one whose page is kept from this seat is no row for it, unless a hero of its own knows the faction
  const known = (/** @type {import("./standings.mjs").Row} */ r) => !r.uuid || Boolean(pageOf(r.uuid)) || r.cells.some((points, n) => points.length > 0 && heroes[n].isOwner);
  const faces = new Map(await Promise.all([...here, ...world].filter(known).map(async (r) => /** @type {const} */ ([r.uuid, await faceOf(pageOf(r.uuid))]))));
  // a faction without a picture leaves its place blank beside the ones that have one
  const pictured = [...faces.values()].some(Boolean);
  const rows = (/** @type {import("./standings.mjs").Row[]} */ list) => list.filter(known).map((r) => ({ ...r, uuid: pageOf(r.uuid), pictured, face: faces.get(r.uuid), cells: drawn(heroes, r.cells, r.name) }));
  const ids = new Map(own.map((f) => [allegianceKey(f.name), f.id]));
  const repute = reputes(stand);
  const change = shapes && Boolean(journal);
  return {
    legend: /** @type {Kind[]} */ (["ally", "enemy", "favor", "grudge"]).map((kind) => ({ name: t(kind), pips: kindPips({ kind, now: 1, most: 1 }, "") })),
    parts: [
      ...(here.length || change ? [{ part: "adventure", title: t("In", { adventure: String(titleScene(journal)?.name ?? journal.name) }), rows: rows(here).map((r) => (change ? { ...r, id: ids.get(allegianceKey(r.name)) } : r)), add: change ? addList(world.map((r) => r.name)) : "" }] : []),
      ...(world.some(known) ? [{ part: "world", title: here.length || change ? t("World") : "", rows: rows(world) }] : []),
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

/**
 * Moves one point on a hero's sheet, after any other that is on its way there.
 * @param {any} actor
 * @param {Kind} kind
 * @param {string} entry the Allegiance's id
 * @param {1|-1} step
 * @returns {Promise<import("../rules/undo.mjs").Change[]>} none where there is no such point
 */
const movePoint = (actor, kind, entry, step) =>
  inTurn(actor, async () => {
    const change = stepPoint(heroOf(actor), kind, entry, step);
    if (!change) return [];
    if (change.list === "repute") return useRepute(actor, -step);
    const path = `flags.${MODULE_ID}.sheet.allegiances`;
    await actor.update({ [path]: change.value });
    return [rowChange(actor, path, entry, change.field, change)];
  });

/** A click on points spends one and says so in the chat; a right-click gives one back. */
export async function onStepPoint(/** @type {PointerEvent} */ event, /** @type {HTMLElement} */ target) {
  event.preventDefault();
  const { hero = "", entry = "", factionName: name = "" } = target.dataset;
  const kind = /** @type {Kind} */ (target.dataset.kind);
  const actor = /** @type {any} */ (game.actors?.get(hero));
  const step = event.button === 2 ? 1 : -1;
  if (!actor || !mayStep(actor, kind, step)) return;
  // the GM's client moves it while there is one: of two seats that click at once, neither writes over the other
  const changes = (await (gmHere() ? askGm("point", { hero, kind, entry, step }) : movePoint(actor, kind, entry, step))) ?? [];
  if (step > 0 || !changes.length) return;
  if (kind === "high" || kind === "low") await sayRepute(actor, kind, changes);
  else await sayFaction(actor, { name, side: isAgainst(kind) ? "against" : "for" }, changes, { once: isOneUse(kind), secret: Boolean(game.user?.isGM) && isAgainst(kind) });
}

export function registerPartyFactions() {
  onAskGm("point", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const actor = /** @type {any} */ (game.actors?.get(String(data?.hero)));
    const step = data?.step === 1 ? 1 : -1;
    return actor && mayStep(actor, data.kind, step, game.users?.get(userId)) ? movePoint(actor, data.kind, String(data.entry), step) : Promise.resolve([]);
  });
}
