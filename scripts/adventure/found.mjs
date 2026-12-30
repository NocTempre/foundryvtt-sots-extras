/**
 * Found clues. A hero has found a clue when a copy of the world's Clue item
 * is on their actor; the copy names its original in
 * `flags["sots-extras"].sourceClue` (the world Clue's uuid). The copies are
 * the record of who found what: the world Clue gains no found field.
 *
 * Giving a clue also marks it found on the GM's scene screen (the dashboard's
 * progress setting, `{by: actorId}`), and taking the last copy back clears
 * that mark, so the screen and the clue board agree with the sheets.
 *
 * Contract, for any subsystem that gives or takes clues; what reads them is in copies.mjs:
 * - `isFound(worldClue)`: whether any actor holds a copy.
 * - `giveClue(worldClue, actors)` (GM): a copy on each actor that has none yet;
 *   returns the copies made.
 * - `takeClue(copy)` (GM): deletes a copy; the found mark clears with the last one.
 */
import { partyHeroes } from "../party.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { CLUE } from "./clue.mjs";
import { KEPT, SOURCE, allKept, copiesOf, findersOf, foundClues, sourceOf } from "./copies.mjs";
import { adventures, idOf } from "./scenes.mjs";
import { DASHBOARD, foundIn, keepsNew } from "../dashboard/table-record.mjs";
import { harmFormula } from "../rules/harm-math.mjs";
import { postHarm } from "../rules/harm.mjs";
import { esc, words } from "../text.mjs";
import { boardHead } from "../sheet/board-parts.mjs";
import { lockHtml } from "../locks.mjs";

const t = words("Found");

/** What a copy leaves out: the GM's own fields, which the hero's owner could read. */
const GM_ONLY = { gm: "", note: "", after: "", also: [], must: [], need: null, fact: "", meant: [], costs: { health: "", morale: "" }, scenes: [], beats: [], place: "", showSkills: null, showCore: null, showFound: null };

/** @param {any} worldClue */
export const isFound = (worldClue) => findersOf(worldClue).length > 0;

/**
 * The adventure a world Clue belongs to, and its key on the scene screen.
 * @param {any} worldClue
 */
function placeOf(worldClue) {
  const journal = adventures().find((/** @type {any} */ j) => String(j.getFlag(MODULE_ID, "adventure")) === String(worldClue.system.book));
  if (!journal) return null;
  return { journal, id: idOf(journal), key: String(worldClue.system.key || worldClue.id) };
}

/**
 * Marks a clue found on the scene screen, unless it is, or clears the mark.
 * @param {any} worldClue
 * @param {{by: string, kept: boolean}|null} mark the finder's actor id, and whether it is kept back; null clears
 * @param {boolean} [again] whether the mark takes the place of one there is
 */
async function markFound(worldClue, mark, again = false) {
  const place = placeOf(worldClue);
  if (!place || !game.user?.isGM) return;
  const all = /** @type {Record<string, any>} */ ({ ...game.settings.get(MODULE_ID, DASHBOARD) });
  const progress = { ...all[place.id], found: { ...all[place.id]?.found } };
  if (mark === null) {
    if (!(place.key in progress.found)) return;
    Reflect.deleteProperty(progress.found, place.key);
  } else if (place.key in progress.found && !again) return;
  else progress.found[place.key] = mark;
  await game.settings.set(MODULE_ID, DASHBOARD, { ...all, [place.id]: progress });
}

/**
 * Whether a clue is kept back by whoever finds it now: as it already is for those who hold it, and never once the table has it;
 * else as the clue says, or the clue board's switch for a clue not just anyone finds. One for some of the heroes is kept back.
 * @param {any} worldClue
 */
export function keepsBack(worldClue) {
  if (!worldClue) return false;
  const { meant, showFound, general } = worldClue.system;
  const copies = copiesOf(worldClue);
  const place = placeOf(worldClue);
  const mark = place ? foundIn(place.journal)[place.key] : undefined;
  if (copies.length || mark) return allKept(copies, meant, mark);
  return showFound === null ? meant.length > 0 || (!general && keepsNew(place?.journal.id)) : !showFound;
}

/**
 * What finding a clue does to its finder, each on a damage card of its own. The whole table reads the card, so it names no clue that is kept back.
 * @param {any} worldClue
 * @param {any} actor
 * @param {boolean} kept
 */
async function cost(worldClue, actor, kept) {
  for (const track of /** @type {const} */ (["health", "morale"])) {
    const formula = harmFormula(worldClue.system.costs[track]);
    if (formula) await postHarm({ name: actor.name, formula, on: actor, track, flavor: game.i18n?.format(`SOTS-EXTRAS.Clue.${kept ? "CostOwn" : "Cost"}`, { what: worldClue.name, name: actor.name }) });
  }
}

/**
 * @param {any} worldClue a Clue item in the world's Items
 * @param {any[]} actors
 * @returns {Promise<any[]>}
 */
export async function giveClue(worldClue, actors) {
  if (!game.user?.isGM || worldClue?.type !== CLUE || worldClue.parent) return [];
  const data = worldClue.toObject();
  delete data._id;
  delete data.folder;
  delete data.ownership;
  Object.assign(data.system, GM_ONLY);
  const kept = keepsBack(worldClue);
  foundry.utils.setProperty(data, `flags.${MODULE_ID}`, { ...data.flags?.[MODULE_ID], [SOURCE]: worldClue.uuid, [KEPT]: kept });
  const had = new Set(findersOf(worldClue).map((a) => a.id));
  const made = [];
  for (const actor of actors) {
    if (had.has(actor.id)) continue;
    made.push(...(await actor.createEmbeddedDocuments("Item", [foundry.utils.deepClone(data)])));
    await cost(worldClue, actor, kept);
  }
  if (made.length) await markFound(worldClue, { by: made[0].parent.id, kept });
  return made;
}

/**
 * Shows the whole table a clue its finders keep back.
 * @param {any[]} copies every hero's copy of it
 */
export async function showClue(copies) {
  if (!game.user?.isGM) return;
  for (const copy of copies) await copy.setFlag(MODULE_ID, KEPT, false);
  // the mark says so as well, for when no hero holds it any more
  const [worldClue] = copies.map(sourceOf).filter(Boolean);
  if (worldClue) await markFound(worldClue, { by: copies[0].parent.id, kept: false }, true);
}

/**
 * @param {any} copy a Clue item on an actor
 */
export async function takeClue(copy) {
  if (!game.user?.isGM || copy?.type !== CLUE || !copy.parent) return;
  const source = copy.getFlag(MODULE_ID, SOURCE);
  await copy.delete();
  const worldClue = source ? /** @type {any} */ (foundry.utils.fromUuidSync(source)) : null;
  if (worldClue && !isFound(worldClue)) await markFound(worldClue, null);
}

/**
 * Asks the GM which heroes find a clue, then gives it to them.
 * @param {any} worldClue
 */
export async function giveDialog(worldClue) {
  const heroes = partyHeroes();
  if (!heroes.length) {
    void ui.notifications?.warn(t("NoHeroes"), { console: false });
    return;
  }
  const holders = new Set(findersOf(worldClue).map((a) => a.id));
  const rows = heroes
    .map((/** @type {any} */ a) => lockHtml(`<label class="sots-give-row"><input type="checkbox" name="${a.id}" ${holders.has(a.id) ? "checked" : ""}> ${esc(a.name)}</label>`, holders.has(a.id) ? game.i18n?.localize("SOTS-EXTRAS.Lock.Why.has") ?? "" : ""))
    .join("");
  const picked = await /** @type {any} */ (foundry.applications.api.DialogV2).prompt({
    window: { title: t("GiveTitle", { name: worldClue.name }) },
    classes: ["sots-extras", "sots-roll-dialog", "sots-board", "sots-give"],
    content: `${boardHead({ name: worldClue.name })}<p>${esc(t("GiveHint"))}</p><div class="sots-give-list">${rows}</div>`,
    ok: {
      label: t("Give"),
      callback: (/** @type {Event} */ _e, /** @type {HTMLButtonElement} */ button) => {
        const boxes = /** @type {HTMLInputElement[]} */ ([...button.form?.querySelectorAll("input[type=checkbox]:enabled") ?? []]);
        return { given: boxes.filter((b) => b.checked).map((b) => b.name), taken: boxes.filter((b) => !b.checked && holders.has(b.name)).map((b) => b.name) };
      },
    },
    rejectClose: false,
  });
  if (!picked) return;
  // one who has it, unlocked and unticked: it is taken back
  const losing = heroes.filter((/** @type {any} */ a) => picked.taken.includes(a.id));
  for (const actor of losing) for (const copy of foundClues(actor).filter((i) => i.getFlag(MODULE_ID, SOURCE) === worldClue.uuid)) await takeClue(copy);
  if (losing.length) ui.notifications?.info(t("Taken", { name: worldClue.name, who: losing.map((/** @type {any} */ a) => a.name).join(", ") }));
  const made = await giveClue(worldClue, picked.given.map((/** @type {string} */ id) => game.actors?.get(id)).filter(Boolean));
  if (made.length) ui.notifications?.info(t("Given", { name: worldClue.name, n: made.length }));
}

/** The world Clue's "Give to…" entry in the Items directory and on its sheet's header. */
export function registerFound() {
  Hooks.on("getItemContextOptions", (/** @type {any} */ _app, /** @type {any[]} */ options) => {
    options.push({
      label: "SOTS-EXTRAS.Found.GiveTo",
      icon: '<i class="fa-solid fa-hand-holding"></i>',
      visible: (/** @type {HTMLElement} */ li) => Boolean(game.user?.isGM) && /** @type {any} */ (game.items?.get(String(li.dataset.entryId)))?.type === CLUE,
      onClick: (/** @type {Event} */ _event, /** @type {HTMLElement} */ li) => { void giveDialog(game.items?.get(String(li.dataset.entryId))); },
    });
  });
}
