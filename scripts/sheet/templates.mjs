/**
 * A new hero started from one of the rules' templates: its ranks, Health and
 * Morale, Allegiances and name of trade written on the sheet, to change from
 * there. The templates are the GM's table, so a world without them offers none.
 */
import { MODULE_ID } from "./pack.mjs";
import { abilityKey } from "./abilities.mjs";
import { TRACKS, keyOf } from "./layout.mjs";
import { thresholdFor } from "./foe-build.mjs";
import { add } from "./lists.mjs";
import { ranksIn, sidesIn } from "./template-text.mjs";
import { allegianceKey } from "../importer/allegiance.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { getTable } from "../rules/table-store.mjs";

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Homes.Template.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));

/** The templates with a name. */
export const templates = () => getTable("heroTemplates").filter((r) => r.name);

/** The imported Allegiances' pages, by name. */
async function allegiancePages() {
  const packs = /** @type {any[]} */ (game.packs?.contents ?? []).filter((p) => /^world\.sots-.+-allegiances$/.test(p.collection));
  const lists = await Promise.all(packs.map(async (p) => [...(await p.getIndex())].map((e) => /** @type {[string, string]} */ ([allegianceKey(e.name), p.getUuid(e._id)]))));
  return new Map(lists.flat());
}

/**
 * Asks before a hero's ranks and Allegiances are written over, then writes the template's.
 * @param {any} actor
 * @param {string} name the template's
 */
export async function startFrom(actor, name) {
  const row = templates().find((r) => r.name === name);
  if (!row) return;
  const ranks = ranksIn(row.abilities);
  const sides = sidesIn(row.allies);
  const told = [row.told, [...ranksIn(row.tracks), ...ranks].map((r) => `${r.name} ${r.rank}`).join(", "), sides.map((s) => `${s.name} ${s.side === "for" ? "+" : "−"}${s.rating}`).join(", ")].filter(Boolean);
  const sure = await foundry.applications.api.DialogV2.confirm(/** @type {any} */ ({
    window: { title: t("Title", { name }) },
    classes: ["sots-extras", "sots-roll-dialog"],
    content: `${told.map((p) => `<p>${esc(String(p))}</p>`).join("")}<p>${esc(t("Sure", { name: actor.name }))}</p>`,
    rejectClose: false,
  }));
  if (!sure) return;
  const of = new Map([...ranksIn(row.tracks), ...ranks].map((r) => [keyOf(r.name), r.rank]));
  const known = new Set();
  const changes = /** @type {any[]} */ (actor.items.contents).filter((i) => ["investigativeAbility", "generalAbility"].includes(i.type)).map((i) => {
    const track = i.system.linkToResource ? TRACKS.find((x) => x.key === i.system.resourceId) : null;
    const key = track ? track.key : [abilityKey(i, MODULE_ID), keyOf(i.name)].find((k) => of.has(k)) ?? "";
    known.add(key);
    return { _id: i.id, "system.rating": of.get(key) ?? 0, "system.pool": of.get(key) ?? 0 };
  });
  await actor.updateEmbeddedDocuments("Item", changes);
  const pages = await allegiancePages();
  const allegiances = sides.reduce((list, s) => add("allegiances", list, foundry.utils.randomID(), { ...s, pool: s.rating, unranked: 0, uuid: pages.get(allegianceKey(s.name)) ?? "" }), /** @type {any[]} */ ([]));
  // the Threshold each track's points bring, once the rules values say
  const stats = { health: "hitThreshold", morale: "moraleThreshold" };
  const met = Object.entries(stats).flatMap(([track, stat]) => {
    const at = of.has(track) ? thresholdFor(/** @type {number} */ (of.get(track)), rulesValues()) : null;
    return at === null ? [] : [[`system.stats.${stat}`, at]];
  });
  await actor.update({ [`flags.${MODULE_ID}.sheet.allegiances`]: allegiances, ...Object.fromEntries(met) });
  const trade = actor.items.find((/** @type {any} */ i) => i.type === "personalDetail" && i.system.slotIndex === -1);
  if (trade) await trade.update({ name });
  else await actor.createEmbeddedDocuments("Item", [{ type: "personalDetail", name, system: { slotIndex: -1 } }]);
  // an ability the hero's sheet does not have is said, not dropped in silence
  const missed = ranks.filter((r) => !known.has(keyOf(r.name)));
  if (missed.length) ui.notifications?.info(t("Missed", { list: missed.map((r) => `${r.name} ${r.rank}`).join(", ") }));
}
