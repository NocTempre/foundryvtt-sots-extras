/**
 * Waves of Mooks: the foes who fall to a single hit come in by so many for
 * each hero, again and again while the fight lasts. From the fight screen the
 * GM brings in another wave of the one whose card is open. Offered once the
 * rules say how many make a wave.
 */
import { fight } from "./field.mjs";
import { isMook } from "./options.mjs";
import { rulesValues } from "./rules.mjs";

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Wave.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));
const int = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);

/**
 * Whether a foe is one a single hit fells, so that it comes in waves.
 * @param {any} actor
 */
export function comesInWaves(actor) {
  return Boolean(game.user?.isGM) && int(rulesValues().waveLow) > 0 && isMook(actor);
}

/**
 * Asks how many come, and brings them in: a token each, beside the first, and a place in the fight.
 * @param {any} c the combatant they are like
 */
export async function bringWave(c) {
  const combat = fight();
  const scene = c?.token?.parent;
  const base = /** @type {any} */ (game.actors?.get(c?.actorId));
  if (!combat || !scene || !base || !comesInWaves(c.actor)) return;
  const { waveLow, waveHigh } = rulesValues();
  const heroes = Math.max(1, combat.combatants.filter((/** @type {any} */ x) => x.actor?.type === "pc").length);
  const n = int(await foundry.applications.api.DialogV2.prompt(/** @type {any} */ ({
    window: { title: t("Title", { name: base.name }) },
    classes: ["sots-extras", "sots-roll-dialog"],
    content: `<div class="form-group"><label>${esc(t("Many"))}</label><input name="n" type="number" min="1" max="40" step="1" value="${waveLow * heroes}"></div><p>${esc(t("Hint", { low: waveLow * heroes, high: Math.max(waveLow, int(waveHigh)) * heroes, heroes }))}</p>`,
    ok: { label: t("Bring"), callback: (/** @type {any} */ _e, /** @type {any} */ button) => button.form.elements.n.value },
    rejectClose: false,
  })));
  if (n < 1) return;
  const size = int(scene.grid?.size) || 100;
  const already = scene.tokens.filter((/** @type {any} */ x) => x.actorId === base.id).length;
  const row = 5;
  const data = await Promise.all(Array.from({ length: Math.min(40, n) }, async (_, i) => ({
    ...(await base.getTokenDocument({ x: c.token.x + size * (1 + (i % row)), y: c.token.y + size * (1 + Math.floor(i / row)) })).toObject(),
    // each falls on its own, whether or not the foe's own token is linked
    actorLink: false,
    name: `${base.name} ${already + i + 1}`,
  })));
  const tokens = await scene.createEmbeddedDocuments("Token", data);
  await combat.createEmbeddedDocuments("Combatant", tokens.map((/** @type {any} */ x) => ({ actorId: base.id, tokenId: x.id, sceneId: scene.id, hidden: x.hidden })));
  ui.notifications?.info(t("Came", { n: tokens.length, name: base.name }), { console: false });
}
