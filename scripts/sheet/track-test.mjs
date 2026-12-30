/**
 * A test of someone's Health or Morale.
 */
import { current, hurt } from "./tracks.mjs";
import { follow, followTest } from "../rules/follow.mjs";
import { esc, words } from "../text.mjs";
import { boardHead, pointsRow } from "./board-parts.mjs";
import { paletteColor, paletteIcon } from "../rules/table-store.mjs";
import { int } from "../numbers.mjs";
import { diceFor, formulaOf } from "../rules/twice.mjs";

const t = words("Card");

/**
 * A test of someone's track: a hero's by the ability, a foe's by a die and the
 * points the GM spends off the track.
 * @param {any} actor
 * @param {"health"|"morale"} track
 * @param {number} difficulty
 * @param {import("../rules/follow.mjs").Follows} what what the result decides
 * @param {import("./test-facts.mjs").TestOptions} [options] what a hero's test is, such as one that resists
 */
export async function trackTest(actor, track, difficulty, what, options = {}) {
  const { item, value } = current(actor, track);
  if (item) {
    await followTest(item, difficulty, what, options);
    return;
  }
  const most = Math.max(0, value);
  const got = await foundry.applications.api.DialogV2.prompt(/** @type {any} */ ({
    window: { title: t("EaseTitle", { name: actor.name }) },
    classes: ["sots-extras", "sots-roll-dialog", "sots-board"],
    content: `${boardHead({ name: t(track), who: actor.name, track, attack: true, icon: paletteIcon(track) })}<p>${esc(t("Resist", { track: t(track), n: difficulty }))}</p>${pointsRow({ name: "n", label: t("ResistPoints", { track: t(track), n: most }), value: 0, min: 0, max: most, color: paletteColor(track) })}`,
    ok: { label: t("ResistRoll"), callback: (/** @type {any} */ _e, /** @type {any} */ button) => button.form.elements.n.value },
    rejectClose: false,
  }));
  if (got === null || got === undefined) return;
  const n = Math.max(0, Math.min(most, int(got)));
  if (n) await hurt(actor, track, n);
  const roll = await new foundry.dice.Roll(`${formulaOf(diceFor(actor, ""))}${n ? ` + ${n}` : ""}`).evaluate();
  await roll.toMessage(/** @type {any} */ ({ speaker: foundry.documents.ChatMessage.getSpeaker({ actor }), flavor: t("Resist", { track: t(track), n: difficulty }) }));
  const by = int(roll.total) - difficulty;
  await follow(what, { passed: by >= 0, by, message: null });
}
