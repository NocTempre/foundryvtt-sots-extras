/**
 * A hero's ranks, Health and Morale and Allegiances filled in from one of the
 * rules' templates, all of it open to change after; the line in the chat puts
 * the sheet back as it was. The templates are the GM's table, so a world
 * without them offers none.
 */
import { boardHead } from "./board-parts.mjs";
import { ask } from "./rolls.mjs";
import { MODULE_ID } from "./pack.mjs";
import { abilityKey } from "./abilities.mjs";
import { TRACKS, keyOf } from "./layout.mjs";
import { occupation, professionOf } from "./hero-build.mjs";
import { add, read } from "./lists.mjs";
import { ranksIn, sidesIn } from "./template-text.mjs";
import { factionLink } from "./factions.mjs";
import { getTable } from "../rules/table-store.mjs";
import { change, tell } from "../rules/undo.mjs";
import { esc, words } from "../text.mjs";

const t = words("Homes.Template");

/** The templates with a name. */
export const templates = () => getTable("heroTemplates").filter((r) => r.name);

/**
 * Asks before a hero's ranks and Allegiances are written over, then writes the template's.
 * @param {any} actor
 * @param {string} name the template's
 * @returns {Promise<boolean>} whether it did
 */
export async function startFrom(actor, name) {
  const row = templates().find((r) => r.name === name);
  if (!row) return false;
  const [ranks, sides] = [[...ranksIn(row.tracks), ...ranksIn(row.abilities)], sidesIn(row.allies).filter((x) => x.rating > 0)];
  // a hero with none of them yet has nothing to lose
  const has = actor.items.some((/** @type {any} */ i) => i.type.endsWith("Ability") && Number(i.system.rating) > 0) || read("allegiances", actor.getFlag(MODULE_ID, "sheet")?.allegiances).length > 0;
  const title = t("Title", { name });
  if (has && !(await ask(title, `${boardHead({ name: title, who: actor.name, icon: "icons/svg/mystery-man.svg", color: "var(--sots-extras-ink)" })}<p>${esc(t("Sure", { name: actor.name }))}</p>`, t("Start")))) return false;
  const of = new Map(ranks.map((r) => [keyOf(r.name), r.rank]));
  const known = new Set();
  const updates = /** @type {any[]} */ (actor.items.contents).filter((i) => ["investigativeAbility", "generalAbility"].includes(i.type)).map((i) => {
    const track = i.system.linkToResource ? TRACKS.find((x) => x.key === i.system.resourceId) : null;
    const key = track ? track.key : [abilityKey(i, MODULE_ID), keyOf(i.name)].find((k) => of.has(k)) ?? "";
    known.add(key);
    return { "_id": i.id, "system.rating": of.get(key) ?? 0, "system.pool": of.get(key) ?? 0 };
  });
  // every rank changes in one write; each is noted before it, to put back
  /** @type {import("../rules/undo.mjs").Change[]} */
  const changes = updates.flatMap(({ _id, ...u }) => Object.entries(u).map(([path, now]) => ({ uuid: String(actor.items.get(_id).uuid), path, was: foundry.utils.getProperty(actor.items.get(_id).toObject(), path), now }))).filter((c) => c.was !== c.now);
  await actor.updateEmbeddedDocuments("Item", updates);
  const allegiances = sides.reduce((list, s) => add("allegiances", list, foundry.utils.randomID(), { ...s, pool: s.rating, unranked: 0, uuid: factionLink(s.name) }), /** @type {any[]} */ ([]));
  changes.push(...(await change(actor, { [`flags.${MODULE_ID}.sheet.allegiances`]: allegiances })));
  // the template's name stands for a Profession only where none was picked
  const trade = occupation(actor);
  const free = !professionOf(actor);
  if (free && trade) changes.push(...(await change(trade, { name })));
  const made = trade || !free ? [] : await actor.createEmbeddedDocuments("Item", [{ type: "personalDetail", name, system: { slotIndex: -1 } }]);
  await tell(actor, `<p>${esc(t("Did", { name: actor.name, template: name }))}</p>`, { changes, made: made.map((/** @type {any} */ i) => String(i.uuid)) });
  // an ability the hero's sheet does not have is said, not dropped in silence
  const missed = ranks.filter((r) => r.rank && !known.has(keyOf(r.name)));
  if (missed.length) ui.notifications?.info(t("Missed", { list: missed.map((r) => `${r.name} ${r.rank}`).join(", ") }));
  return true;
}
