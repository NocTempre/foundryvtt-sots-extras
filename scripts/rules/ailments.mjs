/**
 * What the test to resist an affliction comes to: a disease goes a stage
 * better or worse, or no worse where a passed test only holds it, and a poison settles into its minor or its severe effect.
 * Both are kept on the hero's own copy of the item, where the sheet's buttons
 * change them by hand, and a line in the chat says what happened.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { affliction, resisted } from "../sheet/afflictions.mjs";
import { relay } from "../relay.mjs";
import { followTest, onFollowed } from "./follow.mjs";
import { change as changeOn, tell } from "./undo.mjs";
import { harmOf } from "./harm-math.mjs";
import { harmId, putHarm } from "./harm-effect.mjs";
import { swap } from "./effects.mjs";
import { esc, words } from "../text.mjs";
import { int, whole } from "../numbers.mjs";

const t = words("Sheet.Ails");

/**
 * The hero tests Health or Morale against what ails them, and it follows the result.
 * @param {any} item the affliction, on the hero
 * @param {any} track the hero's Health or Morale
 * @param {number} difficulty
 * @param {string} [card] the id of the card that asked for it
 */
export function resistAffliction(item, track, difficulty, card = "") {
  return followTest(track, difficulty, { kind: "ailment", item: item.uuid, card }, { resist: true, disease: item.system.categoryId === "disease" });
}

/**
 * Takes one of a poison's own antidotes: what it goes on doing ends, and it is off the hero.
 * @param {any} item the poison, on the hero
 */
export async function takeAntidote(item) {
  const left = int(item.system.fields.antidotes);
  if (left < 1) return;
  const changes = await changeOn(item, { "system.fields.antidotes": left - 1, [`flags.${MODULE_ID}.effect`]: "", [`flags.${MODULE_ID}.taken`]: false });
  await tell(item.parent, `<p>${esc(t("Cured", { name: item.parent.name, item: item.name }))}</p>`, { changes, ...(await swap(item.parent, [harmId(item.id)])) });
}

export function registerAilments() {
  onFollowed("ailment", async ({ item, card }, { passed }) => {
    if (card) await relay("diseaseDone", { message: card });
    const now = /** @type {any} */ (foundry.utils.fromUuidSync(item));
    if (!now) return;
    const ail = affliction(now);
    const change = resisted(ail, passed);
    if (!change) {
      if (passed && ail.holds && ail.stage) await tell(now.parent, `<p>${esc(t("Held", { name: now.parent.name, item: now.name }))}</p><p>${esc(t("Stays", { n: ail.stage, most: ail.stages }))}</p>`);
      return;
    }
    const changes = await changeOn(now, Object.fromEntries(Object.entries(change).map(([k, v]) => [`flags.${MODULE_ID}.${k}`, v])));
    const { stage, stages, stageText, effect, lines } = affliction(now);
    // what the item says goes on, goes on
    const harm = effect ? harmOf(now.system.fields, /** @type {"minor"|"severe"} */ (effect)) : null;
    const wakes = effect === "severe" ? whole(now.system.fields.severeWakes) : 0;
    const none = { formula: "", rounds: null, more: 0, lower: [], adds: 0, long: false };
    const on = harm || wakes ? await putHarm(now.parent, { from: now.id, name: now.name, icon: now.img, harm: harm ?? none, bare: true, wakes }) : null;
    const lineOf = () => {
      if (effect) return `${t(`Field.${effect}`)}: ${lines.find((l) => l.field === effect)?.text ?? ""}`;
      return stage ? `${t("Stage", { n: stage, most: stages })}: ${stageText}` : t("Clear");
    };
    const says = lineOf();
    await tell(now.parent, `<p>${esc(t(passed ? "Held" : "Gave", { name: now.parent.name, item: now.name }))}</p><p>${esc(says)}</p>`, { changes, made: on ? [on.uuid] : [] });
  });
}
