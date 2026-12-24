/**
 * A ready-made hero copied onto a player's own: its ranks, Allegiances, gear,
 * words, name and picture. The hero it is copied from stays as it is, and the
 * line in the chat puts the other back.
 */
import { change, tell } from "../rules/undo.mjs";
import { CLUE } from "../adventure/clue.mjs";
import { MODULE_ID } from "./pack.mjs";
import { abilityKey } from "./abilities.mjs";
import { started } from "./hero-build.mjs";
import { read } from "./lists.mjs";
import { inTurn, removal } from "./writes.mjs";
import { thresholdFor } from "./foe-build.mjs";
import { TRACKS } from "./layout.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { PRESET } from "../gumshoe/preset.mjs";
import { boardHead } from "./board-parts.mjs";
import { ask } from "./rolls.mjs";
import { esc, words } from "../text.mjs";

const t = words("Walk.Copy");
const isAbility = (/** @type {any} */ i) => i.type === "investigativeAbility" || i.type === "generalAbility";

/** The imported heroes this user may see, by name. */
export const readyHeroes = () => /** @type {any[]} */ (game.actors?.contents ?? []).filter((a) => a.type === "pc" && a.getFlag(MODULE_ID, "import")?.id && a.visible).sort((a, b) => a.name.localeCompare(b.name, game.i18n?.lang));

/**
 * What an item is on any hero's sheet: an ability by its key or its name, a
 * detail by its place; "" for what a hero carries.
 * @param {any} item
 */
const placeOf = (item) => (isAbility(item) ? `${item.type}.${item.system.linkToResource ? item.system.resourceId : abilityKey(item, MODULE_ID) || item.name}` : item.type === "personalDetail" ? `detail.${item.system.slotIndex}` : "");

/**
 * The leaves of one object that another does not hold, by flat paths.
 * @param {string} at where they stand in the document
 * @param {any} from
 * @param {any} to
 */
const differing = (at, from, to) => {
  const has = foundry.utils.flattenObject(to ?? {});
  return Object.fromEntries(Object.entries(foundry.utils.flattenObject(from ?? {})).filter(([k, v]) => !foundry.utils.equals(/** @type {any} */ (v), has[k])).map(([k, v]) => [`${at}.${k}`, v]));
};

/**
 * An item as a new hero has it: every point there to spend.
 * @param {any} item
 */
function fresh(item) {
  const { _id, folder, ownership, _stats, ...data } = item.toObject();
  void [_id, folder, ownership, _stats];
  if (isAbility(item)) data.system.pool = data.system.rating;
  return data;
}

/**
 * The sheet's own values as a new hero has them: nothing spent, checked off or advanced.
 * @param {any} from
 */
function freshSheet(from) {
  const sheet = foundry.utils.deepClone(from.getFlag(MODULE_ID, "sheet") ?? {});
  return {
    ...sheet,
    best: read("best", sheet.best).map((b) => ({ ...b, mark: false })),
    allegiances: read("allegiances", sheet.allegiances).map((a) => ({ ...a, pool: a.rating, unranked: 0 })),
    spheres: read("spheres", sheet.spheres),
    adjectives: sheet.adjectives ?? "",
  };
}

/**
 * Copies a ready-made hero onto another, asking first where something stands already.
 * @param {any} actor
 * @param {any} from
 * @returns {Promise<boolean>} whether it was copied
 */
export async function copyHero(actor, from) {
  const title = t("Title", { name: from.name });
  if (started(actor) && !(await ask(title, `${boardHead({ name: title, who: actor.name, icon: "icons/svg/mystery-man.svg", color: "var(--sots-extras-ink)" })}<p>${esc(t("Sure", { name: actor.name, from: from.name }))}</p>`, t("Copy")))) return false;
  const was = String(actor.name);
  const stats = foundry.utils.deepClone(actor.toObject().system.stats ?? {});
  const mine = new Map(actor.items.contents.map((/** @type {any} */ i) => [placeOf(i), i]));
  /** @type {any[]} */
  const updates = [];
  /** @type {any[]} */
  const create = [];
  const kept = new Set();
  for (const item of from.items.contents) {
    const data = fresh(item);
    const at = placeOf(item);
    const own = at && mine.get(at);
    if (!own) create.push(data);
    else {
      kept.add(own.id);
      const now = own.toObject();
      updates.push({ _id: own.id, ...(now.name === data.name ? {} : { name: data.name }), ...differing("system", data.system, now.system), ...differing(`flags.${MODULE_ID}`, data.flags?.[MODULE_ID], now.flags?.[MODULE_ID]) });
    }
  }
  // an ability the ready-made hero does not have goes to none; anything else it does not have goes
  const rest = actor.items.contents.filter((/** @type {any} */ i) => !kept.has(i.id));
  updates.push(...rest.filter(isAbility).map((/** @type {any} */ i) => ({ _id: i.id, "system.rating": 0, "system.pool": 0 })));
  // a Profession the other does not have goes blank, as a new hero has it
  updates.push(...rest.filter((/** @type {any} */ i) => i.type === "personalDetail" && i.system.slotIndex === -1).map((/** @type {any} */ i) => ({ _id: i.id, name: PRESET.occupationLabel })));
  const off = rest.filter((/** @type {any} */ i) => !isAbility(i) && i.type !== "personalDetail" && i.type !== CLUE);
  const ended = off.map((/** @type {any} */ i) => ({ on: String(actor.uuid), type: /** @type {const} */ ("Item"), data: i.toObject() }));
  /** @type {import("../rules/undo.mjs").Change[]} */
  const changes = updates.flatMap(({ _id, ...u }) => {
    const item = actor.items.get(_id);
    const before = item.toObject();
    return Object.entries(u).map(([path, now]) => ({ uuid: String(item.uuid), path, was: foundry.utils.getProperty(before, path), now }));
  }).filter((c) => !foundry.utils.equals(/** @type {any} */ (c.was), /** @type {any} */ (c.now)));
  await actor.updateEmbeddedDocuments("Item", updates.filter((u) => Object.keys(u).length > 1));
  if (off.length) await actor.deleteEmbeddedDocuments("Item", off.map((/** @type {any} */ i) => i.id));
  const made = create.length ? await actor.createEmbeddedDocuments("Item", create) : [];
  // the ranks bring Thresholds of their own; what the ready-made hero has comes after them
  await inTurn(actor, async () => {
    const now = actor.toObject();
    const own = now.flags?.[MODULE_ID]?.sheet ?? {};
    const sheet = freshSheet(from);
    const system = from.toObject().system;
    const rules = rulesValues();
    for (const { key, threshold } of TRACKS) {
      const rank = Number(from.items.find((/** @type {any} */ i) => i.type === "generalAbility" && i.system.linkToResource && i.system.resourceId === key)?.system.rating) || 0;
      system.stats = { ...system.stats, [threshold]: Number(system.stats?.[threshold]) || thresholdFor(rank, rules) || 0 };
    }
    // what only the hero it is copied onto has goes
    const only = (/** @type {string} */ at, /** @type {any} */ has, /** @type {any} */ like) => Object.keys(has ?? {}).filter((k) => !(k in (like ?? {}))).map((k) => [`${at}.${k}`, removal()]);
    changes.push(...(await change(actor, {
      name: from.name,
      img: from.img,
      "prototypeToken.name": from.name,
      "prototypeToken.texture.src": from.prototypeToken.texture.src,
      ...differing("system", system, now.system),
      ...differing(`flags.${MODULE_ID}.sheet`, sheet, own),
      ...Object.fromEntries([...only(`flags.${MODULE_ID}.sheet`, own, sheet), ...only("system.stats", now.system.stats, system.stats)]),
    })));
    // put back as they were before the ranks changed them
    for (const { threshold } of TRACKS) {
      const path = `system.stats.${threshold}`;
      const at = changes.find((c) => c.uuid === String(actor.uuid) && c.path === path);
      if (at) at.was = stats[threshold];
      else if (stats[threshold] !== system.stats[threshold]) changes.push({ uuid: String(actor.uuid), path, was: stats[threshold], now: system.stats[threshold] });
    }
  });
  await tell(actor, `<p>${esc(t("Did", { name: was, from: from.name }))}</p>`, { changes, made: made.map((/** @type {any} */ i) => String(i.uuid)), ended });
  return true;
}
