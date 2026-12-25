/**
 * A style's sheet is the Style window, with the style in its socket: opened
 * from Foundry's own list of tables, or by a link.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { StyleApp } from "./style-app.mjs";

class StyleSheet extends foundry.applications.api.DocumentSheetV2 {
  /** @override */
  async render() {
    if (!game.user?.isGM) return this;
    const open = /** @type {StyleApp|undefined} */ (foundry.applications.instances.get(StyleApp.DEFAULT_OPTIONS.id));
    const app = open ?? new StyleApp();
    await app.wear(String(this.document.id));
    app.bringToFront();
    return this;
  }
}

/** Only the tables this module makes name it as theirs. */
export function registerStyleSheet() {
  Hooks.once("init", () => {
    foundry.applications.apps.DocumentSheetConfig.registerSheet(foundry.documents.RollTable, MODULE_ID, StyleSheet, { makeDefault: false, label: "SOTS-EXTRAS.Style.Sheet" });
  });
}
