/**
 * What a drop on the hero sheet does: an item on a group, a Talent or a combat row, a document on a list,
 * and a list's own row moved by its grip.
 */
import { abilityKey } from "./abilities.mjs";
import { add, isList, move, update } from "./lists.mjs";
import { placesOf, sortAfter } from "./groups.mjs";
import { MODULE_ID } from "./pack.mjs";
import { isOrigin } from "./origin.mjs";
import { dropOrigin } from "./origin-give.mjs";
import { barredBy } from "../rules/option-play.mjs";
import { copyOf, isAbilityItem } from "./ability-item.mjs";
import { CLUE } from "../adventure/clue.mjs";
import { giveClue } from "../adventure/found.mjs";
import { words } from "../text.mjs";

const t = words("Sheet");

/** The drag data type of a list row moved by its grip. */
export const ENTRY_DRAG = "SotsExtrasEntry";

/** @typedef {import("./hero-sheet.mjs").HeroSheet} HeroSheet */

/**
 * The element a drop landed in.
 * @param {DragEvent} event
 * @param {string} selector
 */
const landedIn = (event, selector) => (event.target instanceof Element ? /** @type {HTMLElement|null} */ (event.target.closest(selector)) : null);

/**
 * Says that a compendium's document cannot be linked: a link is read as the sheet draws, which cannot open a compendium.
 * @param {string} name
 */
function notFromCompendium(name) {
  ui.notifications?.warn(t("Link.Compendium", { name }), { console: false });
}

/**
 * A Talent item dropped on a Talent: the ability links to it and takes its name.
 * @param {any} owner the ability, null while it cannot be changed
 * @param {any} doc
 */
async function linkTalent(owner, doc) {
  if (doc.inCompendium) {
    notFromCompendium(doc.name);
    return;
  }
  const ref = doc.parent ? String(doc.getFlag(MODULE_ID, "source") ?? doc.uuid) : doc.uuid;
  const unlocks = [...(owner?.system.unlocks ?? [])];
  unlocks[0] = { ...unlocks[0], description: doc.name };
  if (owner) await owner.update({ [`flags.${MODULE_ID}.talent`]: ref, "system.unlocks": unlocks });
}

/**
 * An attack item dropped on a combat ability: the hero's weapon for it.
 * @param {any} actor
 * @param {any} skill
 * @param {any} doc
 */
async function takeWeapon(actor, skill, doc) {
  const key = abilityKey(skill, MODULE_ID);
  if (!key) return;
  if (doc.parent?.uuid === actor.uuid) await doc.update({ "system.ability": key });
  else await actor.createEmbeddedDocuments("Item", [{ ...copyOf(doc, { ability: key }), name: doc.name }]);
}

/**
 * Numbers the rows of a box as shown where two stand at one place, so a drop lands where it is dropped.
 * @param {any} actor
 * @param {Element[]} rows
 */
async function numberRows(actor, rows) {
  const places = placesOf(rows.map((el) => actor.items.get(el.getAttribute("data-item-id"))).filter(Boolean).map((i) => ({ id: i.id, sort: i.sort ?? 0 })));
  if (places.length) await actor.updateEmbeddedDocuments("Item", places);
}

/**
 * Before a piece of gear moves among the others: what was made in one go has no place of its own yet.
 * @param {any} actor
 * @param {DragEvent} event
 * @param {any} item
 */
async function moveGear(actor, event, item) {
  const rows = [...(landedIn(event, "[data-gear]")?.parentElement?.querySelectorAll(":scope > [data-gear]") ?? [])];
  if (rows.some((el) => el.getAttribute("data-gear") === item.id)) await numberRows(actor, rows);
}

/**
 * One of the hero's own abilities dropped on a group joins it. A new hero's abilities arrive unsorted (all 0).
 * @param {any} actor
 * @param {any} doc
 * @param {HTMLElement} box the group
 * @param {number} sort the place after the group's last
 */
async function joinGroup(actor, doc, box, sort) {
  const category = String(box.dataset.category);
  if (doc.system.categoryId !== category) await doc.update({ "system.categoryId": category, sort });
  await numberRows(actor, [...box.querySelectorAll("[data-item-id]")]);
}

/**
 * An ability dropped on a group: one of the hero's own moves there and takes its place among the rows,
 * one from a compendium or the sidebar is added there. Anything else drops as Foundry drops it.
 * @param {HeroSheet} app
 * @param {DragEvent} event
 * @param {any} doc
 * @param {() => Promise<any>} usual Foundry's own drop
 */
async function dropAbility(app, event, doc, usual) {
  const box = landedIn(event, "[data-category]");
  if (!box || doc.type !== box.dataset.type || !app.isEditable) return usual();
  const actor = /** @type {any} */ (app.document);
  const category = String(box.dataset.category);
  const sort = sortAfter(actor.items.filter((/** @type {any} */ i) => i.type === doc.type && i.system.categoryId === category && i.id !== doc.id));
  if (doc.parent?.uuid === actor.uuid) {
    await joinGroup(actor, doc, box, sort);
    return usual();
  }
  const data = doc.inCompendium ? /** @type {any} */ (game.items).fromCompendium(doc, { clearFolder: true }) : doc.toObject();
  foundry.utils.mergeObject(data, { sort, system: { categoryId: category } });
  const [made] = await actor.createEmbeddedDocuments("Item", [data]);
  return made ?? null;
}

/**
 * Whether an item from elsewhere is kept off the hero, its optional rule being off; it says so.
 * @param {any} item
 */
function keptOff(item) {
  const rule = barredBy(item);
  if (rule) ui.notifications?.warn(game.i18n?.format("SOTS-EXTRAS.Options.Barred", { name: String(item.name), rule: game.i18n.localize(`SOTS-EXTRAS.Options.${rule}.Name`) }) ?? "", { console: false });
  return Boolean(rule);
}

/**
 * An item dropped on the sheet.
 * @param {HeroSheet} app
 * @param {DragEvent} event
 * @param {any} item
 * @param {() => Promise<any>} usual Foundry's own drop
 */
export async function dropItem(app, event, item, usual) {
  // what an optional rule brings takes that rule; what a hero has already may be moved about
  const here = item.parent?.uuid === app.document.uuid;
  if (!here && keptOff(item)) return null;
  if (isOrigin(item)) {
    // an origin dropped anywhere on the sheet becomes the hero's; an Ancestry asks how, once in play
    if (app.isEditable && !here) await dropOrigin(app.document, item);
    return null;
  }
  const talent = landedIn(event, "[data-talent-drop]");
  if (talent && isAbilityItem(item, "talent")) {
    await linkTalent(app.isEditable ? app.itemOf(talent) : null, item);
    return null;
  }
  const combat = landedIn(event, ".sots-grow-row[data-item-id]");
  if (combat && isAbilityItem(item, "attack") && app.isEditable) {
    await takeWeapon(app.document, app.itemOf(combat), item);
    return null;
  }
  // a world clue dropped on a hero: the GM gives it; a clue already on an actor drops as Foundry drops it
  if (item.type === CLUE && !item.parent) {
    if (game.user?.isGM) await giveClue(item, [app.document]);
    return null;
  }
  if (item.type === CLUE) return usual();
  if (here && app.isEditable) await moveGear(app.document, event, item);
  return dropAbility(app, event, item, usual);
}

/**
 * A page dropped on an ability's row: the page is what the ability does, shown on its hover.
 * @param {any} item the ability, null while it cannot be changed
 * @param {string|undefined} uuid
 */
async function linkPage(item, uuid) {
  if (uuid?.startsWith("Compendium.")) notFromCompendium(String(item?.name ?? ""));
  else if (item && uuid) await item.setFlag(MODULE_ID, "ref", uuid);
}

/**
 * A row, page or journal dropped where the sheet takes it.
 * @param {HeroSheet} app
 * @param {DragEvent} event
 * @param {any} data
 * @param {any} list the list it landed on
 * @returns {Promise<unknown>|null} null for anything else
 */
function dropLink(app, event, data, list) {
  if (data?.type === ENTRY_DRAG) {
    // a list row dragged by its grip, dropped on another row of the same list
    const target = landedIn(event, "[data-entry]")?.getAttribute("data-entry");
    const own = app.isEditable && data.actor === app.document.uuid && data.list === list;
    return own && target && isList(list) ? app.changeList(list, (now) => move(list, now, data.id, target)) : Promise.resolve();
  }
  const row = landedIn(event, ".sots-row[data-item-id], .sots-grow-row[data-item-id], .sots-track[data-item-id]");
  if (data?.type === "JournalEntryPage" && row) return linkPage(app.isEditable ? app.itemOf(row) : null, data.uuid);
  if (data?.type === "JournalEntry" && landedIn(event, "[data-journal-drop]")) {
    return app.isEditable && data.uuid ? /** @type {any} */ (app.document).setFlag(MODULE_ID, "journal", data.uuid) : Promise.resolve();
  }
  return null;
}

/**
 * What a Sphere affects, null for any other item.
 * @param {any} item
 */
function sphereOf(item) {
  if (item?.type !== "equipment" || item.system.categoryId !== "sphere") return null;
  return { health: Boolean(item.system.fields?.health), morale: Boolean(item.system.fields?.morale) };
}

/** The lists a document may be dropped on, which then keep its link. */
const LINKED = ["allegiances", "spheres", "languages"];

/**
 * A document dropped on Allegiances or Sorcerous Spheres becomes an entry
 * that keeps its link; anything else goes to the sheet's usual drop, so an
 * item dropped on the sheet (Gear) is added as the system adds it.
 * @param {HeroSheet} app
 * @param {DragEvent} event
 * @param {() => Promise<any>} usual Foundry's own drop
 */
export async function dropOn(app, event, usual) {
  const list = /** @type {any} */ (landedIn(event, "[data-list-name]")?.getAttribute("data-list-name"));
  const data = /** @type {any} */ (foundry.applications.ux.TextEditor.implementation.getDragEventData(event));
  // Foundry's own drop reads the event, so nothing is waited for before it
  const linked = dropLink(app, event, data, list);
  if (linked) {
    await linked;
    return;
  }
  const dropped = data?.type === "Item" && app.isEditable ? /** @type {any} */ (await foundry.utils.fromUuid(data.uuid)) : null;
  // a Sphere goes on the Spheres list wherever it is dropped, marked for what it affects
  const sphere = sphereOf(dropped);
  if (sphere && list !== "spheres") {
    await app.changeList("spheres", (now) => add("spheres", now, foundry.utils.randomID(), { name: dropped.name, uuid: dropped.uuid, ...sphere }));
    return;
  }
  if (!LINKED.includes(list)) {
    await usual();
    return;
  }
  if (!app.isEditable) return;
  const doc = dropped ?? (data?.uuid ? /** @type {any} */ (await foundry.utils.fromUuid(data.uuid)) : null);
  if (!doc?.name) return;
  const entry = { name: doc.name, uuid: doc.uuid, ...sphere };
  // dropped on a line already there: that line links to it, keeping its side and rating
  const onto = landedIn(event, "[data-entry]")?.getAttribute("data-entry");
  await app.changeList(list, (now) => (onto ? update(list, now, onto, entry) : add(list, now, foundry.utils.randomID(), entry)));
}
