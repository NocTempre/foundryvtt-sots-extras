/**
 * The official character sheets a user has saved to fill in copies of: one
 * blank page each, taken from a PDF of their own. The GM's are files on the
 * server, in the folder of the book PDFs, and a world setting lists them; a
 * player's stay in that player's browser, unless the GM lets everyone use the
 * server's. None is ever written on.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { SHELF, picker } from "./shelf.mjs";

/** @typedef {{id: string, name: string, path?: string, blob?: Blob}} Saved path: on the server; blob: in this browser */
/** @typedef {{shared: boolean, list: {id: string, name: string, path: string}[]}} Listed shared: players may use them */

const SETTING = "officialSheets";
const FOLDER = `${SHELF}/sheets`;
/** The browser's own store. */
const STORE = "sheets";

/** @returns {Listed} */
const listed = () => /** @type {any} */ (game.settings?.get(MODULE_ID, SETTING)) ?? { shared: false, list: [] };

/**
 * Asks this browser's store one thing.
 * @param {(store: IDBObjectStore) => IDBRequest} ask
 * @returns {Promise<any>}
 */
function inBrowser(ask) {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(MODULE_ID, 1);
    opening.onupgradeneeded = () => {
      opening.result.createObjectStore(STORE, { keyPath: "id" });
    };
    opening.onerror = () => {
      reject(opening.error ?? new Error("no store"));
    };
    opening.onsuccess = () => {
      const db = opening.result;
      const deal = db.transaction(STORE, "readwrite");
      const asked = ask(deal.objectStore(STORE));
      deal.oncomplete = () => {
        db.close();
        resolve(asked.result);
      };
      deal.onabort = () => {
        db.close();
        reject(deal.error ?? new Error("not kept"));
      };
    };
  });
}

/** Whether players may use the GM's sheets. */
export const sharesSheets = () => listed().shared;

/** Lets players use the GM's sheets, or no longer. */
export const shareSheets = (/** @type {boolean} */ shared) => game.settings?.set(MODULE_ID, SETTING, /** @type {any} */ ({ ...listed(), shared }));

/** @returns {Promise<Saved[]>} the sheets this user may fill in, in the order they were added */
export async function savedSheets() {
  const { shared, list } = listed();
  if (game.user?.isGM) return list;
  const own = /** @type {Saved[]} */ (await inBrowser((store) => store.getAll()).catch(() => []));
  return [...own, ...(shared ? list : [])];
}

/**
 * A saved sheet's PDF.
 * @param {Saved} sheet
 * @returns {Promise<Blob|null>} null when its file is gone
 */
export async function sheetFile({ path, blob }) {
  if (blob) return blob;
  const answer = await fetch(foundry.utils.getRoute(path ?? "")).catch(() => null);
  return answer?.ok ? answer.blob() : null;
}

/**
 * Saves a blank sheet: the GM's on the server, a player's in this browser.
 * @param {string} name
 * @param {Uint8Array<ArrayBuffer>} page a PDF of that page alone
 * @returns {Promise<string>} its id
 */
export async function saveSheet(name, page) {
  const id = foundry.utils.randomID();
  const type = "application/pdf";
  if (!game.user?.isGM) {
    await inBrowser((store) => store.put({ id, name, blob: new Blob([page], { type }) }));
    return id;
  }
  for (const folder of [SHELF, FOLDER]) await picker().createDirectory("data", folder).catch(() => null); // it is there already
  // false when the server took none
  const file = await picker().upload("data", FOLDER, new File([page], `${id}.pdf`, { type }), {}, { notify: false });
  if (file === false) throw new Error("not saved");
  const now = listed();
  await game.settings.set(MODULE_ID, SETTING, /** @type {any} */ ({ ...now, list: [...now.list, { id, name, path: String(file.path) }] }));
  return id;
}

/** Whether this user may take a sheet off their list. */
export const mayForget = (/** @type {Saved} */ { blob }) => Boolean(blob) || Boolean(game.user?.isGM);

/**
 * Takes a sheet off the list. Foundry deletes no files, so the server's stays in its folder.
 * @param {Saved} sheet
 */
export async function forgetSheet({ id, blob }) {
  if (blob) {
    await inBrowser((store) => store.delete(id));
    return;
  }
  const now = listed();
  await game.settings?.set(MODULE_ID, SETTING, /** @type {any} */ ({ ...now, list: now.list.filter((s) => s.id !== id) }));
}

/** @param {() => void} changed called when the GM's list changes */
export function registerSavedSheets(changed) {
  game.settings?.register(MODULE_ID, SETTING, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: { shared: false, list: [] }, onChange: changed }));
}
