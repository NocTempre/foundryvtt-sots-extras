/**
 * A hero as the official character sheet has them, taken from the actor, and
 * what a sheet says written back onto one: each change to the place the hero
 * sheet itself keeps it, all of them in one line of the chat.
 */
import { MODULE_ID, PACK, stableId } from "../sheet/pack.mjs";
import { ABILITY_KEYS, abilityKey } from "../sheet/abilities.mjs";
import { abilityOf } from "../sheet/ability-groups.mjs";
import { isGear } from "../sheet/afflictions.mjs";
import { factionLink } from "../sheet/factions.mjs";
import { professionOf, sorceryOf, typeProfession } from "../sheet/hero-build.mjs";
import { advancement, sheetOf, wealthOf } from "../sheet/homes.mjs";
import { leading } from "../sheet/life.mjs";
import { add, marked, read } from "../sheet/lists.mjs";
import { noteOwn } from "../sheet/threshold.mjs";
import { originOf } from "../sheet/origin.mjs";
import { temporaryOf } from "../sheet/temporary.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { getTable } from "../rules/table-store.mjs";
import { changeItems, noted, tell } from "../rules/undo.mjs";
import { esc } from "../text.mjs";
import { int, whole } from "../numbers.mjs";

/** @typedef {import("./sheet-hero.mjs").SheetHero} SheetHero */
/** @typedef {{key: string, was: any, now: any}} Change */
/** @typedef {import("./sheet-hero.mjs").Ally} Ally */

const FRAILTY = "spot-frailty";
const STATS = ["hitThreshold", "armor", "moraleThreshold", "grit"];
const AT = `flags.${MODULE_ID}.sheet`;
const HURTS = /** @type {const} */ ({ health: "Health", morale: "Morale" });

/** A name without its case and spaces, as the sheet's lines are told apart. */
const plain = (/** @type {any} */ s) => String(s).toLowerCase().replace(/\s+/gu, " ").trim();
/** An ability's key on the sheet: Health and Morale go by their track. */
const keyOn = (/** @type {any} */ item) => (item.system.linkToResource ? String(item.system.resourceId) : abilityKey(item, MODULE_ID));
const abilitiesOn = (/** @type {any} */ actor) => /** @type {any[]} */ (actor.items.filter((/** @type {any} */ i) => String(i.type).endsWith("Ability") && !temporaryOf(i)));
const named = (/** @type {any} */ actor, /** @type {string} */ name) => abilitiesOn(actor).find((i) => plain(i.name) === plain(name));
const gearOn = (/** @type {any} */ actor) => /** @type {any[]} */ (actor.items.filter(isGear)).sort((a, b) => a.sort - b.sort);
const isAncestry = (/** @type {any} */ actor) => (originOf(actor)?.system.kind ?? sheetOf(actor).origin) === "ancestry";

/** The Lifestyle level of a name or a number, counted from 1; 0 for none the table has. */
export const levelOf = (/** @type {any} */ said) => {
  const levels = getTable("lifestyle");
  return levels.findIndex((l, i) => plain(l.name) === plain(said) || String(i + 1) === plain(said)) + 1;
};

/**
 * @param {any} actor
 * @returns {SheetHero}
 */
export function heroOnSheet(actor) {
  const sheet = sheetOf(actor);
  const allies = read("allegiances", sheet.allegiances).filter((a) => a.name.trim());
  const spheres = read("spheres", sheet.spheres).filter((s) => s.name.trim());
  /** Sorcery and Spot Frailty are for Health, Morale, or whichever was picked. */
  const picks = (/** @type {any} */ item) => (item ? [String(item.getFlag(MODULE_ID, "role")?.track ?? "")] : []);
  const [aims, spots] = [marked(spheres).length ? marked(spheres) : picks(sorceryOf(actor)), picks(abilityOf(actor, FRAILTY))];
  const abilities = abilitiesOn(actor);
  const points = (/** @type {any} */ i) => ({ rating: int(i.system.rating), pool: int(i.system.pool) });
  const names = (/** @type {{name: string}[]} */ list) => list.map((e) => e.name.trim()).filter(Boolean);
  return {
    said: {
      name: String(actor.name),
      [isAncestry(actor) ? "ancestry" : "profession"]: professionOf(actor),
      adjectives: String(sheet.adjectives ?? ""),
      trueName: Boolean(sheet.trueName),
      wealth: wealthOf(sheet.wealth),
      lifestyle: String(getTable("lifestyle")[whole(sheet.lifestyleLevel) - 1]?.name ?? ""),
      ap: advancement(sheet).left,
      ...Object.fromEntries(STATS.map((key) => [key, int(actor.system.stats?.[key]?.value ?? actor.system.stats?.[key])])),
      ...Object.fromEntries(Object.entries(HURTS).flatMap(([track, word]) => [[`spheres${word}`, aims.includes(track)], [`frailty${word}`, spots.includes(track)]])),
    },
    ranks: Object.fromEntries(abilities.filter((i) => keyOn(i)).map((i) => [keyOn(i), points(i)])),
    others: abilities.filter((i) => !keyOn(i) && int(i.system.rating) > 0).map((i) => ({ name: String(i.name), rating: int(i.system.rating) })),
    best: read("best", sheet.best).map((b) => b.text.trim()).filter(Boolean),
    allegiances: allies.filter((a) => a.rating > 0 || !a.unranked).map(({ name, side, rating, pool }) => ({ name: name.trim(), side, rating, pool })),
    owed: allies.filter((a) => a.unranked).map(({ name, side, unranked }) => ({ name: name.trim(), side, rating: unranked })),
    gear: names(gearOn(actor)),
    spheres: names(spheres),
    languages: names(read("languages", sheet.languages)),
    changes: read("changes", sheet.changes).map((c) => c.text.trim()).filter(Boolean),
  };
}

/** The lists kept on the hero's sheet, and what each keeps its line under. */
const LISTS = /** @type {const} */ ({ best: "text", spheres: "name", languages: "name", changes: "text" });

/**
 * A list's lines with a sheet's changes made: a new one at the end, a changed one where it stood.
 * @param {keyof typeof LISTS} list
 * @param {unknown} stored
 * @param {Change[]} changes
 */
function changeLines(list, stored, changes) {
  const field = LISTS[list];
  return changes.reduce((lines, { was, now }) => {
    const at = was === undefined ? -1 : lines.findIndex((e) => plain(e[field]) === plain(was));
    if (now === undefined) return lines.filter((_, i) => i !== at);
    return at < 0 ? add(list, lines, foundry.utils.randomID(), { [field]: String(now) }) : lines.with(at, { ...lines[at], [field]: String(now) });
  }, read(list, stored));
}

/**
 * Allegiances, Favors and Grudges with a sheet's changes made.
 * @param {unknown} stored
 * @param {Change[]} changes
 */
function changeAllies(stored, changes) {
  let lines = read("allegiances", stored);
  for (const { key, was, now } of changes) {
    /** @type {Ally} */
    const { name, side, rating } = now ?? was;
    const n = now === undefined ? 0 : whole(rating);
    let at = lines.findIndex((e) => e.side === side && plain(e.name) === plain(name));
    if (at < 0) at = (lines = add("allegiances", lines, foundry.utils.randomID(), { name, side, uuid: factionLink(name) })).length - 1;
    const e = lines[at];
    const next = key === "owed" ? { ...e, unranked: n } : { ...e, rating: n, pool: Math.max(0, int(e.pool) + n - int(e.rating)) };
    lines = now === undefined && !next.rating && !next.unranked ? lines.filter((_, i) => i !== at) : lines.with(at, next);
  }
  return lines;
}

/**
 * What the changes make of the hero's abilities.
 * @param {any} actor
 * @param {Change[]} changes
 * @returns {Promise<{updates: ({_id: string} & Record<string, unknown>)[], create: any[]}>}
 */
async function abilityChanges(actor, changes) {
  /** @type {Map<string, {_id: string} & Record<string, unknown>>} */
  const updates = new Map();
  const create = [];
  const put = (/** @type {any} */ item, /** @type {Record<string, unknown>} */ data) => updates.set(item.id, { ...updates.get(item.id), _id: item.id, ...data });
  for (const { key, was, now } of changes) {
    const [what, id = ""] = key.split(".");
    const other = /** @type {{name: string, rating: number}} */ (now ?? was);
    const item = what === "others" ? named(actor, other.name) : abilitiesOn(actor).find((i) => keyOn(i) === id);
    if (what === "ranks" || what === "others") {
      const rating = whole(what === "others" ? now && other.rating : now);
      // what was spent stays spent
      if (item) put(item, { "system.rating": rating, "system.pool": int(item.system.pool) + rating - int(item.system.rating) });
      else if (what === "others") create.push({ type: "generalAbility", name: other.name, system: { rating, pool: rating } });
      else if (ABILITY_KEYS.has(id)) {
        const pack = /** @type {any} */ (game.packs)?.get(`${MODULE_ID}.${PACK}`);
        const printed = (await pack?.getDocument(stableId(id)))?.toObject();
        if (printed) create.push(foundry.utils.mergeObject({ ...printed, _id: undefined }, { system: { rating, pool: rating } }));
      }
    }
    if (what === "pools" && item) put(item, { "system.pool": int(now) });
  }
  return { updates: [...updates.values()], create };
}

/**
 * Which of Health and Morale an ability is for, once a sheet's marks are made.
 * @param {SheetHero} has
 * @param {Map<string, unknown>} said
 * @param {string} what "spheres" or "frailty"
 * @returns {("health"|"morale")[]|null} null where the sheet changes nothing
 */
function aimed(has, said, what) {
  const words = Object.entries(HURTS).map(([track, word]) => ({ track: /** @type {"health"|"morale"} */ (track), at: `${what}${word}` }));
  return words.some(({ at }) => said.has(at)) ? words.filter(({ at }) => (said.has(at) ? said.get(at) : has.said[at]) === true).map(({ track }) => track) : null;
}

/** The value one ability is set to: a pick of one track, or either. */
const pickOf = (/** @type {string[]} */ tracks) => (tracks.length === 1 ? tracks[0] : "");

/**
 * The hero's own fields with a sheet's boxes and lists written in.
 * @param {any} actor
 * @param {Change[]} changes
 * @param {Map<string, unknown>} said the boxes, by their key
 * @param {("health"|"morale")[]|null} aims
 */
function fieldChanges(actor, changes, said, aims) {
  const sheet = sheetOf(actor);
  /** @type {Record<string, unknown>} */
  const update = {};
  if (said.get("name")) Object.assign(update, { "name": said.get("name"), "prototypeToken.name": said.get("name") });
  for (const key of ["adjectives", "trueName"]) if (said.has(key)) update[`${AT}.${key}`] = said.get(key);
  if (said.has("wealth")) update[`${AT}.wealth`] = whole(said.get("wealth"));
  const level = levelOf(said.get("lifestyle"));
  // as the sheet's own list keeps it; the level they lead already leaves the Repute they have
  if (said.has("lifestyle") && level !== whole(sheet.lifestyleLevel)) for (const [key, value] of Object.entries(leading(String(level)))) update[`${AT}.${key}`] = value;
  if (said.has("ap")) update[`${AT}.advanceEarned`] = whole(said.get("ap")) + advancement(sheet).earned - advancement(sheet).left;
  const stats = Object.fromEntries(STATS.filter((key) => said.has(key)).map((key) => [key, whole(said.get(key))]));
  if (Object.keys(stats).length) Object.assign(update, foundry.utils.flattenObject(noteOwn(actor, { system: { stats } })));
  for (const list of /** @type {(keyof typeof LISTS)[]} */ (Object.keys(LISTS))) {
    const own = changes.filter((c) => c.key === list);
    if (own.length) update[`${AT}.${list}`] = changeLines(list, sheet[list], own);
  }
  if (aims) {
    const spheres = /** @type {any[]} */ (update[`${AT}.spheres`] ?? read("spheres", sheet.spheres));
    if (spheres.length) update[`${AT}.spheres`] = spheres.map((s) => ({ ...s, health: aims.includes("health"), morale: aims.includes("morale") }));
  }
  const allies = changes.filter((c) => c.key === "allegiances" || c.key === "owed");
  if (allies.length) update[`${AT}.allegiances`] = changeAllies(sheet.allegiances, allies);
  return update;
}

/**
 * Writes what a sheet says onto a hero.
 * @param {any} actor
 * @param {Change[]} changes the ones to make, as they were left after checking
 * @param {string} says the line in the chat
 */
export async function applySheet(actor, changes, says) {
  const has = heroOnSheet(actor);
  const said = new Map(changes.filter((c) => c.key.startsWith("said.")).map((c) => [c.key.slice("said.".length), c.now]));
  const { updates, create } = await abilityChanges(actor, changes);
  const [aims, spots] = [aimed(has, said, "spheres"), aimed(has, said, "frailty")];
  const track = (/** @type {any} */ item, /** @type {string[]|null} */ tracks) => (item && tracks ? [{ _id: String(item.id), [`flags.${MODULE_ID}.role.track`]: pickOf(tracks) }] : []);
  const all = [...updates, ...track(sorceryOf(actor), aims), ...track(abilityOf(actor, FRAILTY), spots)];
  // gear: a changed name stays the same thing
  const gear = changes.filter((c) => c.key === "gear");
  const carried = (/** @type {unknown} */ name) => gearOn(actor).find((i) => plain(i.name) === plain(name));
  const off = gear.flatMap(({ was, now }) => (was !== undefined && now === undefined ? carried(was) ?? [] : []));
  all.push(...gear.flatMap(({ was, now }) => (was !== undefined && now !== undefined && carried(was) ? [{ _id: String(carried(was).id), name: String(now) }] : [])));
  // what the sheet lists is what makes the hero who they are, as typed in the builder
  create.push(...gear.filter((c) => c.was === undefined).map((c) => ({ type: "equipment", name: String(c.now), system: { categoryId: "general" }, flags: { [MODULE_ID]: { iconic: true } } })));
  const ended = off.map((i) => ({ on: String(actor.uuid), type: /** @type {const} */ ("Item"), data: i.toObject() }));

  const update = Object.keys(fieldChanges(actor, changes, said, aims));
  const tracks = ["system.stats.hitThreshold", "system.stats.moraleThreshold"];
  /** @type {import("../rules/undo.mjs").Change[]} */
  const items = [];
  /** @type {any[]} */
  let made = [];
  const own = await noted(actor, [...new Set([...update, ...tracks, `${AT}.origin`])], async () => {
    items.push(...await changeItems(actor, all));
    if (off.length) await actor.deleteEmbeddedDocuments("Item", off.map((i) => i.id));
    if (create.length) made = await actor.createEmbeddedDocuments("Item", create);
    // the ranks bring Thresholds of their own; what the sheet says comes after them
    await inTurn(actor, () => actor.update(fieldChanges(actor, changes, said, aims)));
  });
  for (const kind of ["profession", "ancestry"]) if (said.has(kind)) items.push(...await nameOrigin(actor, String(said.get(kind)), kind));
  await tell(actor, `<p>${esc(says)}</p>`, { changes: [...items, ...own], made: made.map((i) => String(i.uuid)), ended });
}

/**
 * Types a hero's Profession or Ancestry, as on the hero sheet.
 * @param {any} actor
 * @param {string} name
 * @param {string} kind
 */
async function nameOrigin(actor, name, kind) {
  const held = actor.items.find((/** @type {any} */ i) => i.type === "personalDetail" && i.system.slotIndex === -1);
  const changes = held ? await noted(held, ["name"], () => typeProfession(actor, name)) : [];
  if (!held) await typeProfession(actor, name);
  return [...changes, ...await noted(actor, [`${AT}.origin`], () => actor.update({ [`${AT}.origin`]: kind }))];
}
