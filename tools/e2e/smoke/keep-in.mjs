/** Keeps what a button does inside the game while the smoke presses it: pages of the web, files asked for, files saved. */

/** @typedef {import("@playwright/test").Page} Page */

/**
 * Lets nothing leave the game. A window Foundry detaches is the game's own: it
 * stays until its sheet is closed, since a sheet whose window went before it
 * had loaded never closes, and what its console says counts as the seat's.
 * @param {{page: Page, problems: string[]}} seat
 * @returns {() => Promise<void>} ends it, and closes what is still open
 */
export function keepIn({ page, problems }) {
  const context = page.context();
  const { origin } = new URL(page.url());
  const isOurs = (/** @type {Page} */ other) => other.url() === "about:blank" || other.url().startsWith(`${origin}/`);
  const opened = async (/** @type {Page} */ other) => {
    // where it broke tells the game's own from the module's and the tests'
    other.on("pageerror", (e) => problems.push(`pageerror in a detached window: ${e.message} ${/\bat .*/u.exec(e.stack ?? "")?.[0] ?? ""}`));
    other.on("console", (m) => {
      if (isOurs(other) && ["error", "warning"].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`);
    });
    await other.waitForLoadState().catch(() => undefined);
    if (!isOurs(other)) await other.close();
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
