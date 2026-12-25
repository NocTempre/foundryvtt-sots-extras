/**
 * The panel of a quick reference that is no Rollable Table of the world: single
 * rules values, or the rows the module starts a table with.
 */
import { bringIn } from "../importer/bring-in.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { icons, Toggled, VALUES } from "./reference-group.mjs";
import { needs, pageOf } from "./rules.mjs";
import { isWide, panelId, tableContent } from "./table-sheet.mjs";
import { getTable, specOf } from "./table-store.mjs";
import { words } from "../text.mjs";
import { opensAt } from "../window-size.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const t = words("Reference");

/**
 * What a reference that is no Rollable Table shows now; empty while the world holds none of it.
 * @param {string} id
 * @returns {import("./table-sheet.mjs").Content}
 */
function contentOf(id) {
  const spec = specOf(id);
  if (spec) return tableContent(spec, getTable(id));
  const values = VALUES[id]?.parts ?? {};
  const parts = Object.entries(values).map(([part, lines]) => ({
    title: t(`${id}.${part}.Title`),
    says: Object.entries(lines).flatMap(([line, keys]) => {
      const read = needs(keys);
      return read ? [t(`${id}.${part}.${line}`, Object.fromEntries(Object.entries(read).map(([k, n]) => [k, String(n)])))] : [];
    }),
  })).filter((p) => p.says.length);
  const keys = new Set(Object.values(values).flatMap((lines) => Object.values(lines).flat()));
  return { page: [...new Set([...keys].map(pageOf))].join(", "), ...(parts.length ? { parts } : {}) };
}

/** The panel of a quick reference that is no Rollable Table of the world. */
export class ReferenceApp extends Toggled(HandlebarsApplicationMixin(ApplicationV2)) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    classes: ["sots-extras", "sots-frame", "sots-reference"],
    window: { resizable: true, minimizable: true },
    position: opensAt("slim"),
    actions: { bringIn },
  });

  static PARTS = { main: { template: `modules/${MODULE_ID}/templates/reference.hbs` } };

  /** @param {string} key */
  constructor(key) {
    super(/** @type {any} */ ({ id: panelId(key), window: { title: `SOTS-EXTRAS.Reference.${key}.Title`, icon: `fa-solid ${icons()[key]}` }, position: opensAt(isWide(contentOf(key)) ? "form" : "slim") }));
    this.key = key;
  }

  /** Where the book prints it. */
  get printed() {
    return contentOf(this.key).page;
  }

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    return Object.assign(await super._prepareContext(options), contentOf(this.key));
  }
}
