/** Keeps what a button does inside the game while the smoke presses it: pages of the web, files asked for, files saved. */

import { unnamed } from "../seat.mjs";

/** @typedef {import("@playwright/test").Page} Page */

/** How long a browser window may take to go, and Foundry to hear of it. */
const GOES = 5000;

/**
 * Closes the browser windows beside the seats' as a person does: Foundry hears
 * of a detached one only from `beforeunload`, which Playwright leaves out unless
 * told, and a sheet it did not hear of stays behind in a window that is gone.
 * @param {Page} page the seat's own
 * @param {Page[]} others
 */
export async function closeApart(page, others) {
  if (!others.length) return;
  await Promise.all(others.map(async (other) => {
    other.on("dialog", (dialog) => {
      void dialog.accept();
    });
    const gone = other.waitForEvent("close", { timeout: GOES }).catch(() => undefined);
    await other.close({ runBeforeUnload: true });
    await gone;
    if (!other.isClosed()) await other.close();
  }));
  await page.waitForFunction(() => /** @type {any} */ (foundry).applications.detached.windows.size === 0, null, { timeout: GOES }).catch(() => undefined);
}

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
    await closeApart(page, context.pages().filter((other) => other !== page));
  };
}
