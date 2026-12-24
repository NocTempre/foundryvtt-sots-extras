/**
 * A foe pasted from the foe builder on the web: its text read, a foe of the
 * world's own made of it, and its sheet opened, where every value can be changed.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { attackItems, specialItems } from "../sheet/ability-item.mjs";
import { listOf, words } from "../text.mjs";
import { foeFields } from "./foe.mjs";
import { foeIn } from "./foe-text.mjs";
import { labelOf } from "./keep.mjs";
import { PasteApp } from "./paste-app.mjs";
import { opensAt } from "../window-size.mjs";

const t = words("WebTools");

/** Where the stat block is pasted; one that can be read becomes a foe at once. */
export class FoeTextApp extends PasteApp {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: `${MODULE_ID}-foe-text`,
    classes: ["sots-extras", "sots-frame", "sots-official", "sots-foe-text"],
    window: { title: "SOTS-EXTRAS.WebTools.Bring.foe", icon: "fa-solid fa-skull", resizable: true },
    position: opensAt("note"),
  });

  static PARTS = { body: { template: `modules/${MODULE_ID}/templates/foe-text.hbs` } };

  #busy = false;

  /**
   * Makes the foe once the text holds one.
   * @override
   */
  changed(/** @type {HTMLInputElement} */ field) {
    if (this.#busy || !field.value.trim()) return;
    const foe = foeIn(field.value);
    if (foe) void this.#make(foeFields(foe));
    else ui.notifications?.warn(t("NoFoe"), { console: false });
  }

  async #make(/** @type {ReturnType<typeof foeFields>} */ { update, specials, attacks, misses }) {
    this.#busy = true;
    const items = [...await specialItems(specials, "", ""), ...await attackItems(attacks)];
    const actor = /** @type {any} */ (await foundry.documents.Actor.create(/** @type {any} */ ({ ...foundry.utils.expandObject(update), type: "npc", items })));
    await this.close();
    await actor?.sheet.render({ force: true });
    if (misses.length) ui.notifications?.warn(t("Missed", { list: listOf(misses.map(labelOf)) }), { console: false });
  }
}
