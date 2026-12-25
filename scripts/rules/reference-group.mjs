/**
 * The quick references' group in Foundry's scene controls: which there are,
 * and the toggle that shows whether each one's panel is open.
 */
import { panelId } from "./table-sheet.mjs";
import { TABLES } from "./table-store.mjs";

/** The group's name in the scene controls. */
export const GROUP = "sotsReferences";

/** The references made of single values: each part's lines, and the values a line reads. */
export const VALUES = /** @type {Partial<Record<string, {icon: string, parts: Record<string, Record<string, string[]>>}>>} */ ({
  corruption: {
    icon: "fa-wand-sparkles",
    parts: {
      spend: { damage: ["corruptionBonus"] },
      internal: { test: ["internalBase", "internalStep"] },
      external: { test: ["externalBase", "externalStep"], loss: ["externalLoss"] },
    },
  },
});

/** Every reference's icon this seat has, by id, in the order the controls list them. */
export const icons = () => ({ ...Object.fromEntries(Object.values(TABLES).flatMap((x) => (x.reference && (!x.reference.gm || game.user?.isGM) ? [[x.id, x.reference.icon]] : []))), ...Object.fromEntries(Object.entries(VALUES).map(([id, v]) => [id, v?.icon ?? ""])) });

/** A reference's open panel, if it has one. */
export const panel = (/** @type {string} */ id) => /** @type {any} */ (foundry.applications.instances.get(panelId(id)));

/** Marks in the scene controls which panels are open, however they were opened or closed. */
export function syncGroup() {
  const rail = /** @type {any} */ (ui.controls);
  const tools = rail?.controls?.[GROUP]?.tools ?? {};
  for (const id of Object.keys(icons())) {
    const active = Boolean(panel(id)?.rendered);
    if (tools[id]) tools[id].active = active;
    if (rail?.control?.name === GROUP) rail.element?.querySelector(`button.tool[data-tool="${id}"]`)?.setAttribute("aria-pressed", String(active));
  }
}

/**
 * A panel the scene controls keep a toggle for.
 * @template {new (...args: any[]) => any} T
 * @param {T} Base
 */
export const Toggled = (Base) =>
  class extends Base {
    async _onFirstRender(/** @type {any} */ context, /** @type {any} */ options) {
      await super._onFirstRender(context, options);
      syncGroup();
    }

    _onClose(/** @type {any} */ options) {
      void super._onClose(options);
      // off the list of open windows only once this returns
      setTimeout(syncGroup);
    }
  };
