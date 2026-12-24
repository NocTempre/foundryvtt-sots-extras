/**
 * A hero's Threshold follows the rank of its track by the rules values. One
 * the hero has for another reason, typed on the sheet or brought by an
 * import, stays as it is.
 */
import { MODULE_ID } from "./pack.mjs";
import { thresholdFor } from "./foe-build.mjs";
import { TRACKS } from "./layout.mjs";
import { inTurn } from "./writes.mjs";
import { rulesValues } from "../rules/rules.mjs";

/** The option a changed rank carries: what it was. */
const WAS = "sotsExtrasRankWas";
const valueOf = (/** @type {any} */ stat) => Number(stat?.value ?? stat) || 0;
const trackOf = (/** @type {any} */ item) => (item.type === "generalAbility" && item.system.linkToResource && item.actor?.type === "pc" ? TRACKS.find((x) => x.key === item.system.resourceId) : undefined);

/**
 * Notes which Thresholds a submitted hero sheet types: one that is not what
 * its rank brings is the hero's own from then on, until the two agree again.
 * @param {any} actor
 * @param {any} data what the sheet submits
 */
export function noteOwn(actor, data) {
  for (const { key, threshold } of TRACKS) {
    const typed = data.system?.stats?.[threshold];
    // the form sends every field: one nobody touched says nothing
    if (typed === undefined || valueOf(typed) === valueOf(actor.system.stats?.[threshold])) continue;
    const item = actor.items.find((/** @type {any} */ i) => trackOf(i)?.key === key);
    const due = item ? thresholdFor(Number(item.system.rating) || 0, rulesValues()) : null;
    if (due !== null) foundry.utils.setProperty(data, `flags.${MODULE_ID}.sheet.ownThreshold.${key}`, valueOf(typed) !== due);
  }
  return data;
}

export function registerThresholds() {
  Hooks.on("preUpdateItem", (/** @type {any} */ item, /** @type {any} */ changes, /** @type {any} */ options) => {
    if (changes.system?.rating !== undefined && trackOf(item)) options[WAS] = { ...options[WAS], [item.id]: Number(item.system.rating) || 0 };
  });
  Hooks.on("updateItem", (/** @type {any} */ item, /** @type {any} */ _changes, /** @type {any} */ options, /** @type {string} */ userId) => {
    const was = options[WAS]?.[item.id];
    const track = userId === game.user?.id && was !== undefined ? trackOf(item) : undefined;
    if (!track) return;
    const { actor } = item;
    void inTurn(actor, async () => {
      const [before, due] = [was, Number(item.system.rating) || 0].map((n) => thresholdFor(n, rulesValues()));
      const now = valueOf(actor.system.stats?.[track.threshold]);
      const own = actor.getFlag(MODULE_ID, "sheet")?.ownThreshold?.[track.key];
      // 0 is a hero nobody gave one yet
      if (due !== null && now !== due && !own && (!now || now === before)) await actor.update({ [`system.stats.${track.threshold}`]: due });
    });
  });
}
