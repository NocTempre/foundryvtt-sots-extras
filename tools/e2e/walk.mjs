/** The making-a-hero walk opened on a hero, for a spec that reads what it counts. */

/** Rows of the steps table, one for each check named. */
export const stepRows = (/** @type {string[]} */ ...checks) => checks.map((check, i) => ({ step: `${i + 1}.`, text: `A made-up step (${check}).`, check }));

/**
 * Opens the walk as its tool does, on the hero whose sheet is open.
 * @param {import("@playwright/test").Page} page
 */
export async function openWalk(page) {
  await page.evaluate(() => /** @type {any} */ (globalThis).ui.controls.controls.sotsReferences.tools["topic-making-a-hero"].onChange(new Event("change"), true));
  const walk = page.locator("#sots-extras-reference-heroSteps");
  return {
    walk,
    /** Opens a step and finds one of its counts. */
    line: async (/** @type {number} */ step, /** @type {string} */ key) => {
      const row = walk.locator(`tr[data-step="${step}"]`);
      if (await walk.locator("tr.is-here").getAttribute("data-step") !== String(step)) await row.locator(".sots-walk-line").click();
      return row.locator(`[data-line=${key}]`);
    },
    close: () => page.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-reference-heroSteps")?.close()),
  };
}
