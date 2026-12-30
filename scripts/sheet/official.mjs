/**
 * The official character sheet in and out, from a hero sheet's menu: a hero
 * saved on a copy of the user's own blank PDF, and a filled-in one read back.
 */
import { openOfficial } from "../importer/open.mjs";

/** Adds both ways to a hero sheet's menu. */
export function registerOfficial() {
  Hooks.on(/** @type {any} */ ("getHeaderControlsActorSheetV2"), (/** @type {any} */ app, /** @type {any[]} */ controls) => {
    const actor = app.document;
    if (actor.type !== "pc" || actor.pack || !app.options.classes.includes("sots-hero")) return;
    controls.push({ icon: "fa-solid fa-file-export", label: `SOTS-EXTRAS.Official.SaveTitle`, onClick: () => openOfficial("save", actor) });
    if (app.isEditable) controls.push({ icon: "fa-solid fa-file-import", label: `SOTS-EXTRAS.Official.ReadTitle`, onClick: () => openOfficial("read", actor) });
  });
}
