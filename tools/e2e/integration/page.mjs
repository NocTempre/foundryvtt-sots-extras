/**
 * What an integration spec works with: the module's own functions, called in
 * a seat's page, with the world's rules values put back after.
 */
import { test as base } from "../fixtures.mjs";

export { expect } from "../fixtures.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const SETTINGS = ["rules", "rulesBooks"];

/**
 * Calls a function a script of the module exports, in the page the module runs in.
 * @param {Page} page
 * @param {string} file under scripts/
 * @param {string} name
 * @param {...unknown} args
 * @returns {Promise<any>}
 */
export const call = (page, file, name, ...args) =>
  page.evaluate(async ({ file, name, args }) => (await import(new URL(`/modules/sots-extras/scripts/${file}`, location.href).href))[name](...args), { file, name, args });

export const setting = (/** @type {Page} */ page, /** @type {string} */ key) => page.evaluate((k) => /** @type {any} */ (game).settings.get("sots-extras", k), key);

/** Each test starts with no rules value set and no book imported; the world's own come back after. */
export const test = base.extend(/** @type {import("@playwright/test").Fixtures<{blank: void}, Record<never, never>, {gm: Page, player: Page}>} */ ({
  blank: [async ({ gm }, use) => {
    const was = await Promise.all(SETTINGS.map((key) => setting(gm, key)));
    const put = (/** @type {unknown[]} */ values) => gm.evaluate(async ([keys, values]) => {
      for (const [i, key] of keys.entries()) await /** @type {any} */ (game).settings.set("sots-extras", key, values[i]);
    }, /** @type {const} */ ([SETTINGS, values]));
    try {
      await put([{}, {}]);
      await use();
    } finally {
      await put(was);
    }
  }, { auto: true }],
}));
