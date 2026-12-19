/**
 * What the test to resist an affliction comes to: a disease goes a stage
 * better or worse, and a poison settles into its minor or its severe effect.
 * Both are kept on the hero's own copy of the item, where the sheet's buttons
 * change them by hand, and a line in the chat says what happened.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { affliction, resisted } from "../sheet/afflictions.mjs";
import { followTest } from "./follow.mjs";

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Sheet.Ails.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));

/**
 * The hero tests Health or Morale against what ails them, and it follows the result.
 * @param {any} item the affliction, on the hero
 * @param {any} track the hero's Health or Morale
 * @param {number} difficulty
 */
export function resistAffliction(item, track, difficulty) {
  return followTest(track, difficulty, async ({ passed }) => {
    const now = item.parent?.items.get(item.id);
    if (!now) return;
    const change = resisted(affliction(now), passed);
    if (!change) return;
    await now.update({ [`flags.${MODULE_ID}`]: change });
    const { stage, stages, stageText, effect, lines } = affliction(now);
    const says = effect
      ? `${t(`Field.${effect}`)}: ${lines.find((l) => l.field === effect)?.text ?? ""}`
      : stage ? `${t("Stage", { n: stage, most: stages })}: ${stageText}` : t("Clear");
    await foundry.documents.ChatMessage.create(/** @type {any} */ ({
      speaker: foundry.documents.ChatMessage.getSpeaker({ actor: now.parent }),
      content: `<div class="sots-extras sots-band-card"><p>${esc(t(passed ? "Held" : "Gave", { name: now.parent.name, item: now.name }))}</p><p>${esc(says)}</p></div>`,
    }));
  }, { disease: item.system.categoryId === "disease" });
}
