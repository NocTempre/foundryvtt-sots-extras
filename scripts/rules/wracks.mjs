/**
 * An ability whose points wear its hero down: while points of it are spent,
 * the hero's most Health or Morale is that many lower, and it comes back as
 * they do (an online article's Divinity). Which of the two is the hero's pick,
 * kept in the ability's role. The track keeps how much was taken off its
 * rating, and how many points went with it, so an Undo or a new adventure
 * gives back exactly that. The client that spent the points writes it.
 */
import { roleOf } from "../sheet/abilities.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { worn } from "./wracks-math.mjs";
import { int } from "../numbers.mjs";

/** The flag on a track: how many of its ranks are taken off, and of its points. */
const FLAG = "worn";

const wracks = (/** @type {any} */ item) => (item?.type === "investigativeAbility" ? roleOf(item, MODULE_ID) : null)?.wracks === true;

/** The ranks a track has lost for now: what it holds and what these make its whole rating. */
export const wornOff = (/** @type {any} */ item) => int(item?.getFlag?.(MODULE_ID, FLAG)?.ranks);

/** Brings a hero's tracks in line with the points spent. */
async function keep(/** @type {any} */ actor) {
  const from = /** @type {any[]} */ ([...actor.items]).filter(wracks);
  const updates = [];
  for (const track of /** @type {const} */ (["health", "morale"])) {
    const item = /** @type {any} */ (actor.items.find((/** @type {any} */ i) => i.system?.linkToResource && i.system.resourceId === track));
    if (!item) continue;
    const spent = from.filter((i) => roleOf(i, MODULE_ID).track === track).reduce((/** @type {number} */ n, i) => n + Math.max(0, int(i.system.rating) - int(i.system.pool)), 0);
    const was = item.getFlag(MODULE_ID, FLAG);
    const next = worn({ rating: int(item.system.rating), pool: int(item.system.pool), ranks: int(was?.ranks), points: int(was?.points) }, spent);
    if (next) updates.push({ "_id": item.id, "system.rating": next.rating, "system.pool": next.pool, [`flags.${MODULE_ID}.${FLAG}`]: { ranks: next.ranks, points: next.points } });
  }
  if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
}

/** Watches every way a hero's points or abilities change. */
export function registerWracks() {
  const look = (/** @type {any} */ item, /** @type {string} */ userId) => {
    if (userId === game.user?.id && item.parent?.type === "pc" && item.type === "investigativeAbility") void inTurn(item.parent, () => keep(item.parent));
  };
  Hooks.on("updateItem", (/** @type {any} */ item, /** @type {any} */ change, /** @type {any} */ _options, /** @type {string} */ userId) => {
    if (change.system || change.flags?.[MODULE_ID]?.role) look(item, userId);
  });
  const came = (/** @type {any} */ item, /** @type {any} */ _options, /** @type {string} */ userId) => {
    look(item, userId);
  };
  Hooks.on("createItem", came);
  Hooks.on("deleteItem", came);
}
