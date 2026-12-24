/**
 * More of a foe already in the fight: from the fight screen the GM brings in
 * as many as they say of the one whose card is open, each with its own token
 * and tracks. Mooks, who fall to a single hit, come in waves of so many for
 * each hero: once the rules say how many, that is the number offered.
 */
import { fight } from "./field.mjs";
import { together } from "./initiative.mjs";
import { isMook } from "./options.mjs";
import { rulesValues } from "./rules.mjs";
import { boardHead } from "../sheet/board-parts.mjs";
import { paletteColor, paletteIcon } from "./table-store.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";

/** The most a wave brings, and how many stand in a row. */
const MOST = 40;
const ROW = 5;

const t = words("Wave");

/**
 * Whether a foe is one a single hit fells, so that it comes in waves.
 * @param {any} actor
 */
export function comesInWaves(actor) {
  return Boolean(game.user?.isGM) && int(rulesValues().waveLow) > 0 && isMook(actor);
}

/** Whether the GM may bring in more like this one. */
export const comesAgain = (/** @type {any} */ actor) => Boolean(game.user?.isGM) && actor?.type === "npc";

/**
 * Asks how many come, and brings them in: a token each, beside the first, and a place in the fight.
 * @param {any} c the combatant they are like
 */
export async function bringWave(c) {
  const combat = fight();
  const scene = c?.token?.parent;
  const base = /** @type {any} */ (game.actors?.get(c?.actorId));
  if (!combat || !scene || !base || !comesAgain(c.actor)) return;
  const [waveLow, waveHigh] = [int(rulesValues().waveLow), int(rulesValues().waveHigh)];
  const heroes = Math.max(1, combat.combatants.filter((/** @type {any} */ x) => x.actor?.type === "pc").length);
  const wave = comesInWaves(c.actor);
  const n = int(await foundry.applications.api.DialogV2.prompt(/** @type {any} */ ({
    window: { title: t("Title", { name: base.name }) },
    classes: ["sots-extras", "sots-roll-dialog", "sots-board"],
    content: `${boardHead({ name: base.name, color: paletteColor("foe"), icon: paletteIcon("foe") || "icons/svg/skull.svg" })}<div class="form-group"><label>${esc(t("Many"))}</label><input name="n" type="number" min="1" max="${MOST}" step="1" value="${wave ? waveLow * heroes : 1}" autofocus></div>${wave ? `<p>${esc(t("Hint", { low: waveLow * heroes, high: Math.max(waveLow, waveHigh) * heroes, heroes }))}</p>` : ""}`,
    ok: { label: t("Bring"), callback: (/** @type {any} */ _e, /** @type {any} */ button) => button.form.elements.n.value },
    rejectClose: false,
  })));
  if (n < 1) return;
  const size = int(scene.grid?.size) || 100;
  const already = scene.tokens.filter((/** @type {any} */ x) => x.actorId === base.id).length;
  const data = await Promise.all(Array.from({ length: Math.min(MOST, n) }, async (_, i) => ({
    ...(await base.getTokenDocument({ x: c.token.x + size * (1 + (i % ROW)), y: c.token.y + size * (1 + Math.floor(i / ROW)) })).toObject(),
    // each falls on its own, whether or not the foe's own token is linked
    actorLink: false,
    name: `${base.name} ${already + i + 1}`,
  })));
  const tokens = await scene.createEmbeddedDocuments("Token", data);
  const came = await combat.createEmbeddedDocuments("Combatant", tokens.map((/** @type {any} */ x) => ({ actorId: base.id, tokenId: x.id, sceneId: scene.id, hidden: x.hidden })));
  if (came.length > 1 && isMook(c.actor)) await together(combat, came, String(base.name));
  ui.notifications?.info(t("Came", { n: tokens.length, name: base.name }), { console: false });
}
