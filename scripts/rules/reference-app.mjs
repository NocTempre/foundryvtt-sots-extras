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
import { menuOf } from "../menu.mjs";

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
  const keys = new Set(keysOf(id));
  return { page: [...new Set([...keys].map(pageOf))].join(", "), ...(parts.length ? { parts } : {}) };
}

/** The rules values a reference shows, in its order; none for a table's rows. */
const keysOf = (/** @type {string} */ id) => Object.values(VALUES[id]?.parts ?? {}).flatMap((lines) => Object.values(lines).flat());

/** Whether a reference shows values that are typed in Rules values. */
export const editsValues = (/** @type {string} */ id) => keysOf(id).length > 0;

/** Opens Rules values at those a reference shows. */
export const editValues = (/** @type {string} */ id) => menuOf("rules").openOn(keysOf(id)[0] ?? "");

/** The panel of a quick reference that is no Rollable Table of the world. */
export class ReferenceApp extends Toggled(HandlebarsApplicationMixin(ApplicationV2)) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    classes: ["sots-extras", "sots-frame", "sots-reference", "sots-loose"],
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
