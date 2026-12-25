/**
 * What the antagonist found on the reminder bar: a test asked for twice for
 * one day, a list the keyboard could not shut, and a time that could be read
 * as a running clock; and what it tried that holds. Made-up afflictions; all
 * it made is deleted.
 */
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";
import { asParty } from "./made.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const ail = (/** @type {string} */ name, /** @type {string} */ categoryId, /** @type {any} */ fields, /** @type {any} */ flags = {}) => ({ name, type: "equipment", system: { categoryId, fields }, flags: { "sots-extras": flags } });
const fever = (/** @type {string} */ name, /** @type {string} */ moves) => ail(name, "disease", { difficulty: 4, resist: "Health", moves, stage1: "You squeak.", stage2: "You whistle." }, { stage: 1 });
const LONG = "Made-up curse of the seventh lantern on the long quay";

const bar = (/** @type {Page} */ page) => page.locator("#sots-extras-reminders");
const line = (/** @type {Page} */ page, /** @type {string} */ text) => bar(page).locator(".sots-reminder", { hasText: text });
const bleeds = (/** @type {Page} */ gm, /** @type {string} */ id, /** @type {boolean} */ active) => gm.evaluate(([a, on]) => /** @type {any} */ (game).actors.get(a).toggleStatusEffect("bleeding", { active: on }).then(() => undefined), /** @type {const} */ ([id, active]));

/**
 * A bleeding hero of the player's, and one of the GM's with all that has a time to it.
 * @param {Page} gm
 * @param {Page} player
 * @param {(ids: Awaited<ReturnType<typeof stageFight>>) => Promise<void>} play
 */
async function withBar(gm, player, play) {
  const ids = await stageFight(gm, player, "sots-extras bar check", [
    { key: "Ada", name: "Ada", type: "pc", own: true, abilities: { Health: 10, Morale: 10 } },
    { key: "Bo", name: "Bo", type: "pc", abilities: { Health: 10, Morale: 10 }, items: [
      fever("Made-up fever", "day"),
      ail("Made-up venom", "poison", { onset: "2 hours", test: "Difficulty 4 Health", minor: "Hiccups.", severe: "Louder hiccups." }, { taken: true }),
      ail(LONG, "curse", { duration: "until the next full moon has set over the harbour" }),
      ail("Made-up hex", "curse", { duration: "  " }),
    ] },
  ]);
  let leave = () => Promise.resolve();
  const wide = gm.viewportSize();
  try {
    leave = await asParty(gm, [ids.actors.Ada, ids.actors.Bo]);
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "rules", { bleedLoss: 1, bleedEvery: 10 }));
    await gm.setViewportSize({ width: 1366, height: 768 });
    await bleeds(gm, ids.actors.Ada, true);
    await expect(bar(gm).locator(".sots-reminder")).toHaveCount(4);
    if (await bar(gm).locator("[data-reminder=more][aria-expanded=false]").isVisible()) await bar(gm).locator("[data-reminder=more]").click();
    await play(ids);
  } finally {
    if (wide) await gm.setViewportSize(wide);
    await leave();
    await strikeFight(gm, player, ids);
  }
}

test("a test that is still waiting is not asked for a second time", { tag: ["@antagonist.reminder-bar.3"] }, async ({ gm, player }) => {
  await withBar(gm, player, async ({ actors }) => {
    const asked = gm.locator("#sidebar .chat-message", { hasText: "tests to resist Made-up fever" });
    // a day of rest asks for it first
    await gm.evaluate(async (id) => {
      const { askResist } = await import(new URL("/modules/sots-extras/scripts/rules/diseases.mjs", location.href).href);
      await askResist([/** @type {any} */ (game).actors.get(id)], "day");
    }, actors.Bo);
    await expect(asked).toHaveCount(1);
    await line(gm, "Made-up fever").locator("[data-reminder=ask]").click();
    await expect(gm.locator("#notifications .notification", { hasText: "is still waiting in the chat" })).toBeVisible();
    await expect(asked).toHaveCount(1);
  });
});

test("Escape shuts the list and leaves Foundry's own menu shut", { tag: ["@antagonist.reminder-bar.11"] }, async ({ gm, player }) => {
  await withBar(gm, player, async ({ actors }) => {
    const more = bar(gm).locator("[data-reminder=more]");
    const ask = line(gm, "Made-up fever").locator("[data-reminder=ask]");
    await ask.focus();
    // something else changes: the list stays open and the keyboard where it was
    await bleeds(gm, actors.Bo, true);
    await expect(bar(gm).locator(".sots-reminder")).toHaveCount(5);
    await expect(ask).toBeFocused();
    await gm.keyboard.press("Escape");
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await expect(more).toBeFocused();
    await expect(gm.locator("#menu, dialog#menu")).toBeHidden();
  });
});

test("a button says that no clock runs, and when to press it", { tag: ["@antagonist.reminder-bar.18", "@antagonist.reminder-bar.19"] }, async ({ gm, player }) => {
  await withBar(gm, player, async () => {
    for (const what of ["Ada", "Made-up fever", "Made-up venom"]) {
      await gm.mouse.move(400, 600);
      await line(gm, what).locator(".sots-reminder-do").hover();
      await expect(gm.locator("#tooltip")).toContainText("No clock runs: press this once that time has passed in the story.", { timeout: 3000 });
    }
  });
});

test("the bar keeps in step with its heroes", { tag: ["@antagonist.reminder-bar.2"] }, async ({ gm, player }) => {
  await withBar(gm, player, async ({ actors }) => {
    const health = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).system.resources.health.value, actors.Ada);
    // a blank length is none, and the longest line can be read whole
    await expect(line(gm, "Made-up hex")).toHaveCount(0);
    const last = line(gm, LONG);
    await expect(last).toContainText("Duration: until the next full moon has set over the harbour");
    await last.scrollIntoViewIfNeeded();
    expect(await last.evaluate((el) => {
      const [r, box] = [el.getBoundingClientRect(), /** @type {HTMLElement} */ (el.parentElement).getBoundingClientRect()];
      return el.scrollWidth <= el.clientWidth && r.bottom <= box.bottom && r.bottom <= window.innerHeight;
    })).toBe(true);
    // two quick clicks are one loss; each card's Undo gives its own back
    const lose = line(gm, "Ada").locator("[data-reminder=lose]");
    await lose.dblclick();
    await expect.poll(health).toBe(9);
    await lose.click();
    await expect.poll(health).toBe(8);
    const cards = gm.locator("#sidebar .chat-message", { hasText: "After 10 minutes" });
    await expect(cards).toHaveCount(2);
    await cards.last().getByRole("button", { name: "Undo" }).click();
    await expect.poll(health).toBe(9);
    // a new name, a disease that moves by the scene, and one that is gone
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).update({ name: "sots-extras bar check Adela" }), actors.Ada);
    await expect(line(gm, "Adela")).toHaveCount(1);
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Made-up fever").update({ "system.fields.moves": "scene" }), actors.Bo);
    await expect(line(gm, "Made-up fever")).toHaveCount(0);
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Made-up venom").delete(), actors.Bo);
    await expect(line(gm, "Made-up venom")).toHaveCount(0);
    await expect(line(player, "Adela")).toHaveCount(1);
    await bleeds(gm, actors.Ada, false);
    for (const page of [gm, player]) await expect(line(page, "Adela")).toHaveCount(0);
  });
});
