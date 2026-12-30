/** The registers the module ships: where each thing stands in each book. */
import { MODULE_ID } from "./sheet/pack.mjs";

/** @typedef {import("./importer/book-pages.mjs").Register} Register */

/** @param {string} path a path under the module */
const fetchJson = (path) => foundry.utils.fetchJsonWithTimeout(foundry.utils.getRoute(`modules/${MODULE_ID}/${path}`));

/** @returns {Promise<Register[]>} every register the module ships */
export async function registers() {
  const ids = /** @type {string[]} */ (await fetchJson("register/index.json"));
  return /** @type {Promise<Register[]>} */ (Promise.all(ids.map((id) => fetchJson(`register/${id}.json`))));
}
