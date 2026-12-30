/**
 * What the antagonist found in the left buttons and the quick references'
 * windows: raw words and unsigned numbers in a table, empty pages that tell a
 * player to do what only the GM can, a tooltip that does not say which table
 * it means, a button that closed a window its user could not see, and a
 * window over the chat. Made-up values; the world's own are put back.
 */
import { closeReferences, expect, openReference, test } from "./fixtures.mjs";
import { setting } from "./integration/page.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const SCENE = "sots-extras left buttons scene";
const TESTS = "topic-tests-and-injury";
const FIGHTING = "topic-fighting";
const TABLES = {
  difficulty: [{ n: 2, name: "Breezy" }, { n: 4, name: "Fair" }],
  investigativeDamage: Array.from({ length: 30 }, (_, i) => ({ name: `Made-up ${i + 1}`, spend: "Words of a made-up spend that go on for a while.", adds: "+1" })),
  curse: [{ name: "Made-up haste", points: -1 }, { name: "Made-up candle", points: 1 }, { name: "Made-up last word", points: 2, dies: true }],
  buildPoints: [{ players: "3", points: 9 }],
  corruptionArea: [{ spend: 1, single: "1 die", point: "1" }],
};

const tool = (/** @type {Page} */ page, /** @type {string} */ id) => page.locator(`#scene-controls-tools [data-tool="${id}"]`);
const win = (/** @type {Page} */ page, /** @type {string} */ id) => page.locator(`[id="sots-extras-reference-${id}"]`);

/** Opens the quick references' group, so that its buttons are out. */
async function openGroup(/** @type {Page} */ page) {
  const group = page.locator('#scene-controls [data-control="sotsReferences"]');
  if ((await group.getAttribute("aria-pressed")) !== "true") await group.click();
  await expect(tool(page, TESTS)).toBeVisible();
}

/** Runs with a world's rules of our own, on a scene of our own, with the quick references' buttons out on both seats. */
async function withRules(/** @type {Page} */ gm, /** @type {Page} */ player, /** @type {object} */ rules, /** @type {() => Promise<void>} */ run) {
  const [was, books] = await Promise.all([setting(gm, "rules"), setting(gm, "rulesBooks")]);
  const put = (/** @type {string} */ key, /** @type {unknown} */ value) => gm.evaluate(([k, v]) => /** @type {any} */ (game).settings.set("sots-extras", k, v), /** @type {const} */ ([key, value]));
  const from = await gm.evaluate(() => /** @type {any} */ (game).scenes.active?.id ?? "");
  try {
    // Foundry's scene controls answer only with a scene on view, and a world may have none
    await gm.evaluate(async (name) => {
      await (await /** @type {any} */ (foundry).documents.Scene.create({ name, width: 1000, height: 800, tokenVision: false })).activate();
    }, SCENE);
    for (const page of [gm, player]) {
      await expect.poll(() => page.evaluate((name) => {
        const c = /** @type {any} */ (globalThis).canvas;
        return Boolean(c.ready && !c.loading && c.scene?.name === name);
      }, SCENE), { timeout: 30_000 }).toBe(true);
    }
    await put("rulesBooks", {});
    await put("rules", rules);
    for (const page of [gm, player]) await openGroup(page);
    await run();
  } finally {
    for (const page of [gm, player]) {
      await closeReferences(page);
      await page.evaluate(async () => {
        if (/** @type {any} */ (globalThis).canvas.ready) await /** @type {any} */ (globalThis).ui.controls.activate({ control: "tokens" });
      });
    }
    await gm.evaluate(async ([name, before]) => {
      const g = /** @type {any} */ (game);
      if (before) await g.scenes.get(before)?.activate();
      for (const s of g.scenes.filter((/** @type {any} */ x) => x.name === name)) await s.delete();
    }, /** @type {const} */ ([SCENE, from]));
    await put("rulesBooks", books);
    await put("rules", was);
  }
}

test("a table's yes and no and its changes to a number read as words and signs", { tag: ["@antagonist.left-buttons.2"] }, async ({ gm, player }) => {
  await withRules(gm, player, { tables: TABLES }, async () => {
    const rows = (await openReference(gm, "curse")).locator("tbody tr");
    await expect(rows).toHaveText([/^\s*Made-up haste\s*−1\s*$/u, /^\s*Made-up candle\s*\+1\s*$/u, /^\s*Made-up last word\s*\+2\s*Yes\s*$/u]);
  });
});

test("a column says what its numbers are for", { tag: ["@antagonist.left-buttons.4", "@antagonist.left-buttons.5"] }, async ({ gm, player }) => {
  await withRules(gm, player, { tables: TABLES }, async () => {
    await expect((await openReference(gm, "corruptionArea")).locator("thead th").nth(1)).toHaveText("One target, added to the attack");
    await expect((await openReference(gm, "buildPoints")).locator("thead th").nth(1)).toHaveText("Investigative points");
  });
});

test("an empty page tells each seat what it can do", { tag: ["@antagonist.left-buttons.13"] }, async ({ gm, player }) => {
  await withRules(gm, player, {}, async () => {
    for (const id of ["difficulty", "corruption"]) {
      await expect((await openReference(player, id)).locator("p").first()).toHaveText(/: nothing here yet\.$/u);
      await expect((await openReference(gm, id)).locator("p").first()).toContainText("right-click its button in the scene controls");
    }
  });
});

test("a button's tooltip names the page its right click edits", { tag: ["@antagonist.left-buttons.8"] }, async ({ gm, player }) => {
  await withRules(gm, player, { tables: TABLES }, async () => {
    await openReference(gm, "healthBands");
    await expect(tool(gm, TESTS)).toHaveAttribute("data-tooltip", "Tests and injury. Right-click to edit Health and Morale.");
    await openReference(gm, "difficulty");
    await openReference(gm, "investigativeDamage");
    await expect(tool(gm, TESTS)).toHaveAttribute("data-tooltip", "Tests and injury. Right-click to edit Difficulty.");
    await expect(tool(gm, FIGHTING)).toHaveAttribute("data-tooltip", "Fighting. Right-click to edit Investigative points.");
  });
});

test("the button of a window that lies under another brings it up, and then closes it", { tag: ["@antagonist.left-buttons.9"] }, async ({ gm, player }) => {
  await withRules(gm, player, { tables: TABLES }, async () => {
    await openReference(gm, "difficulty");
    await openReference(gm, "investigativeDamage");
    // wherever it was put, over the other one now
    await gm.evaluate(([under, over]) => {
      const at = (/** @type {string} */ id) => /** @type {any} */ (foundry).applications.instances.get(`sots-extras-reference-${id}`);
      const { left, top } = at(under).position;
      at(over).setPosition({ left, top });
    }, /** @type {const} */ ([TESTS, FIGHTING]));
    await tool(gm, TESTS).click();
    await expect(win(gm, TESTS)).toBeVisible();
    await expect(tool(gm, TESTS)).toHaveAttribute("aria-pressed", "true");
    const z = (/** @type {string} */ id) => win(gm, id).evaluate((el) => Number(getComputedStyle(el).zIndex));
    await expect.poll(async () => (await z(TESTS)) > (await z(FIGHTING))).toBe(true);
    await tool(gm, TESTS).click();
    await expect(win(gm, TESTS)).toHaveCount(0);
    await expect(tool(gm, TESTS)).toHaveAttribute("aria-pressed", "false");
  });
});

test("a window opens clear of the chat, and stays on the screen as its page grows", { tag: ["@antagonist.left-buttons.17"] }, async ({ gm, player }) => {
  await gm.setViewportSize({ width: 1366, height: 768 });
  await withRules(gm, player, { tables: TABLES }, async () => {
    await openReference(gm, "damageSteps");
    const right = () => win(gm, FIGHTING).evaluate((el) => el.getBoundingClientRect().right - /** @type {Element} */ (document.getElementById("sidebar")).getBoundingClientRect().left);
    await expect.poll(right).toBeLessThanOrEqual(0);
    // dragged low, then a long page: all of it is on the screen, and its last row can be reached
    await gm.evaluate((id) => /** @type {any} */ (foundry).applications.instances.get(id).setPosition({ top: 560 }), `sots-extras-reference-${FIGHTING}`);
    const long = await openReference(gm, "investigativeDamage");
    await expect.poll(() => win(gm, FIGHTING).evaluate((el) => Math.round(el.getBoundingClientRect().bottom - window.innerHeight))).toBeLessThanOrEqual(0);
    await long.locator("tbody tr").last().scrollIntoViewIfNeeded();
    await expect(long.locator("tbody tr").last()).toBeInViewport({ ratio: 1 });
    await expect(long.locator("thead")).toBeInViewport({ ratio: 1 });
  });
});
