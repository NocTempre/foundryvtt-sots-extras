/**
 * The scenes page of the guide walked as written, on an example adventure of
 * two scenes with the table in the first. The scene bar is unfolded before.
 */
import { makeAdventure } from "../made.mjs";
import { expect, test as base, walkGuide } from "./page.mjs";
import { quiet } from "../quiet.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const test = base.extend(/** @type {import("@playwright/test").Fixtures<{table: void}, Record<never, never>, {gm: Page, player: Page}>} */ ({
  table: [async ({ gm }, use) => {
    const { scenes } = await makeAdventure(gm, "Example adventure", [{ n: 1, title: "Example quay", clues: [] }, { n: 2, title: "Example attic", clues: [] }]);
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), scenes[0]);
    await expect.poll(() => where(gm)).toEqual({ table: "Example quay", seen: "Example quay" });
    // the bar may be folded, and lists the adventure's scenes a moment after it starts to run
    await expect.poll(async () => {
      if (await gm.locator("#scene-navigation .scene", { hasText: "Example attic" }).isVisible()) return true;
      await gm.locator("#scene-navigation [data-action=toggleExpand]").click();
      return false;
    }, { intervals: [1000] }).toBe(true);
    await use();
    // back to the table's scene: a scene still looked at when it is deleted stays the one being prepared
    await gm.evaluate(() => /** @type {any} */ (game).scenes.active.view());
    await expect.poll(async () => {
      const at = await where(gm);
      return at.seen === at.table;
    }).toBe(true);
    await expect(gm.locator(".sots-scene-prep")).toHaveCount(0);
  }, { auto: true }],
}));

/** Where the table is, and what this seat looks at once it is drawn. */
const where = (/** @type {Page} */ page) => page.evaluate(() => {
  const c = /** @type {any} */ (globalThis).canvas;
  return { table: /** @type {any} */ (game).scenes.active?.name, seen: c.ready && !c.loading ? c.scene?.name : "" };
});

/** The scenes on the map this seat holds, by number. */
const trail = (/** @type {Page} */ page) => page.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "stage").trail?.map((/** @type {any} */ x) => x.n));

test("scenes: look at another scene", async ({ gm, player }) => {
  await expect.poll(() => trail(player)).toEqual([1]);
  await walkGuide(gm, "scenes", "look-at-another-scene");
  await expect.poll(() => where(gm)).toEqual({ table: "Example quay", seen: "Example attic" });
  await expect(gm.locator(".sots-scene-prep")).toContainText("The table is in Example quay.");
  // time for anything of it to reach the players, who are to see nothing
  await quiet();
  expect(await trail(player)).toEqual([1]);
  expect(await where(player)).toEqual({ table: "Example quay", seen: "Example quay" });
});

test("scenes: go back to the table", async ({ gm }) => {
  await gm.evaluate(() => /** @type {any} */ (game).scenes.getName("Example attic").view());
  await expect(gm.locator(".sots-scene-prep")).toHaveCount(1);
  await walkGuide(gm, "scenes", "go-back-to-the-table");
  await expect.poll(() => where(gm)).toEqual({ table: "Example quay", seen: "Example quay" });
  await expect(gm.locator(".sots-scene-prep")).toHaveCount(0);
});

test("scenes: move the table to a scene", async ({ gm, player }) => {
  await walkGuide(gm, "scenes", "move-the-table-to-a-scene");
  await expect.poll(() => where(gm)).toEqual({ table: "Example attic", seen: "Example attic" });
  await expect.poll(() => where(player)).toEqual({ table: "Example attic", seen: "Example attic" });
  await expect.poll(() => trail(player)).toEqual([1, 2]);
  await expect(gm.locator(".sots-scene-prep")).toHaveCount(0);
});
