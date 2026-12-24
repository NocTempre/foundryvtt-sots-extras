/**
 * The official character sheet in and out, from a hero sheet's menu: a hero
 * saved on a copy of the user's own blank PDF, and a filled-in one read back.
 */
import { registerSavedSheets } from "../importer/sheet-keep.mjs";
import { OfficialRead } from "./official-read.mjs";
import { OfficialSave } from "./official-save.mjs";

const open = (/** @type {typeof OfficialRead|typeof OfficialSave} */ App, /** @type {any} */ actor) => new App(actor).render({ force: true });

/**
 *
 */
export function registerOfficial() {
  Hooks.once("init", () => {
    registerSavedSheets(() => {
      for (const app of foundry.applications.instances.values()) if (app instanceof OfficialSave) void app.refresh();
    });
  });
  Hooks.on(/** @type {any} */ ("getHeaderControlsActorSheetV2"), (/** @type {any} */ app, /** @type {any[]} */ controls) => {
    const actor = app.document;
    if (actor.type !== "pc" || actor.pack || !app.options.classes.includes("sots-hero")) return;
    controls.push({ icon: "fa-solid fa-file-export", label: `SOTS-EXTRAS.Official.SaveTitle`, onClick: () => open(OfficialSave, actor) });
    if (app.isEditable) controls.push({ icon: "fa-solid fa-file-import", label: `SOTS-EXTRAS.Official.ReadTitle`, onClick: () => open(OfficialRead, actor) });
  });
}
