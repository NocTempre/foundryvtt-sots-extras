/**
 * What a new hero starts with, noted in the hero's own journal once it is
 * made: a line of what each part of the sheet came to. Making the hero again
 * puts a new line in the old one's place.
 */
import { MODULE_ID } from "./pack.mjs";
import { buildOf } from "./hero-build.mjs";
import { granted, ungranted } from "./hero-journal.mjs";

/** The flag that keeps the line's id. */
const LINE = "startLine";

/** Takes the line out again. */
async function dropStart(/** @type {any} */ actor) {
  const id = String(actor.getFlag(MODULE_ID, LINE) ?? "");
  if (!id) return;
  await ungranted(actor, id);
  await actor.unsetFlag(MODULE_ID, LINE);
}

/**
 * Notes what the hero has, beside nothing the GM may still give.
 * @param {any} actor
 */
export async function noteStart(actor) {
  const what = (buildOf(actor)?.lines ?? []).filter((l) => l.have > 0).map((l) => `${l.have} ${l.label}`);
  if (!what.length) return;
  await dropStart(actor);
  const id = await granted(actor, { why: game.i18n?.localize("SOTS-EXTRAS.Walk.Start") ?? "", what });
  if (id) await actor.setFlag(MODULE_ID, LINE, id);
  else ui.notifications?.info("SOTS-EXTRAS.Walk.NoJournal", { localize: true });
}
