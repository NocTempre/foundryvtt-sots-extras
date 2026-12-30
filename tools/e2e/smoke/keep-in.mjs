/** Keeps what a button does inside the game while the smoke presses it: pages of the web, files asked for, files saved. */

import { unnamed } from "../seat.mjs";

/** @typedef {import("@playwright/test").Page} Page */

/**
 * Lets nothing leave the game. A window Foundry detaches is the game's own: it
 * stays until its sheet is closed, since a sheet whose window went before it
 * had loaded never closes, and what its console says counts as the seat's. A
 * page a link opens is closed once it is there; one of the server's own must be there.
 * @param {{page: Page, problems: string[]}} seat
 * @param {(line: string) => void} log takes a line on each page that opened
 * @returns {() => Promise<void>} ends it, and closes what is still open
 */
export function keepIn({ page, problems }, log) {
  const context = page.context();
  const { origin } = new URL(page.url());
  const opened = async (/** @type {Page} */ other) => {
    // a link's page does not know who opened it
    const detached = other.evaluate(() => Boolean(globalThis.opener)).catch(() => false);
    const say = async (/** @type {string} */ line) => {
      if (await detached) problems.push(unnamed(line));
    };
    // where it broke tells the game's own from the module's and the tests'
    other.on("pageerror", (e) => {
      void say(`pageerror in a detached window: ${e.message} ${/\bat .*/u.exec(e.stack ?? "")?.[0] ?? ""}`);
    });
    other.on("console", (m) => {
      if (["error", "warning"].includes(m.type())) void say(`${m.type()} in a detached window: ${m.text()} ${m.location().url}`);
    });
    await other.waitForLoadState().catch(() => undefined);
    const url = other.url();
    log(`${(await detached) ? "detached" : "a link opened"}: ${url}`);
    if (await detached) return;
    const status = await other.evaluate(() => /** @type {any} */ (performance.getEntriesByType("navigation")[0])?.responseStatus).catch(() => 0);
    if (url.startsWith(`${origin}/`) && status >= 400) problems.push(unnamed(`a link led nowhere: ${status} ${url}`));
    await other.close();
  };
  const listen = (/** @type {Page} */ other) => {
    void opened(other);
  };
  const saved = (/** @type {import("@playwright/test").Download} */ file) => {
    void file.cancel();
  };
  // listened to, no window of the system's opens
  const asked = () => undefined;
  const stay = (/** @type {import("@playwright/test").Dialog} */ dialog) => {
    void dialog.dismiss();
  };
  context.on("page", listen);
  page.on("download", saved);
  page.on("filechooser", asked);
  page.on("dialog", stay);
  return async () => {
    context.off("page", listen);
    page.off("download", saved);
    page.off("filechooser", asked);
    page.off("dialog", stay);
    for (const other of context.pages()) if (other !== page) await other.close();
  };
}
