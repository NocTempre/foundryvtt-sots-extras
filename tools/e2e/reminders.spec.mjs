/**
 * The reminder bar: what goes on with a time to it, and the GM's button for
 * each; what has no room stands in the list under it. At 1366 by 768 with the
 * sidebar open, a fight on and chat cards showing it covers no button and
 * nothing covers it. Made-up afflictions; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const NAME = "sots-extras reminders";
const SHOTS = "aia-tmp/shots/reminders";
const ail = (/** @type {string} */ name, /** @type {string} */ categoryId, /** @type {any} */ fields, /** @type {any} */ flags = {}) => ({ name, type: "equipment", system: { categoryId, fields }, flags: { "sots-extras": flags } });
const PEOPLE = /** @type {import("./fight-stage.mjs").Who[]} */ ([
  { key: "Ada", name: "Ada", type: "pc", own: true, abilities: { Health: 10, Morale: 10 } },
  { key: "Bo", name: "Bo", type: "pc", abilities: { Health: 10, Morale: 10 }, items: [
    ail("Made-up fever", "disease", { difficulty: 4, resist: "Health", moves: "day", stage1: "You squeak.", stage2: "You whistle." }, { stage: 1 }),
    ail("Made-up sniffles", "disease", { difficulty: 4, resist: "Health", moves: "scene", stage1: "You sniff." }, { stage: 1 }),
    ail("Made-up venom", "poison", { onset: "2 hours", test: "Difficulty 4 Health", minor: "Hiccups.", severe: "Louder hiccups." }, { taken: true }),
    ail("Made-up curse", "curse", { duration: "a week", effect: "You hum." }),
  ] },
  { key: "foe", name: "Foe", type: "npc" },
]);

const bar = (/** @type {Page} */ page) => page.locator("#sots-extras-reminders");
const line = (/** @type {Page} */ page, /** @type {string} */ text) => bar(page).locator(".sots-reminder", { hasText: text });

/** What lies over the bar, and which of the page's buttons it lies over, a fight's own row included. */
const clash = (/** @type {Page} */ page) => page.evaluate(() => {
  const el = /** @type {HTMLElement} */ (document.getElementById("sots-extras-reminders"));
  const parts = [...el.querySelectorAll(".sots-reminders-row > .sots-reminder, .sots-reminders-more")].filter((x) => x.checkVisibility());
  const over = parts.flatMap((x) => {
    const r = x.getBoundingClientRect();
    return [[r.left + 2, r.top + 2], [r.right - 2, r.bottom - 2], [(r.left + r.right) / 2, (r.top + r.bottom) / 2]].map(([a, b]) => document.elementFromPoint(a, b)).filter((hit) => !hit || !el.contains(hit)).map((hit) => `over it: ${hit?.outerHTML.slice(0, 120) ?? "outside the window"}`);
  });
  const under = [...document.querySelectorAll("button, select, .sots-carousel-turn, .chat-message")].filter((x) => !el.contains(x) && x.checkVisibility()).filter((x) => {
    const b = x.getBoundingClientRect();
    return b.width && parts.some((p) => {
      const r = p.getBoundingClientRect();
      return b.left < r.right - 1 && b.right > r.left + 1 && b.top < r.bottom - 1 && b.bottom > r.top + 1;
    });
  }).map((x) => `under it: ${x.outerHTML.slice(0, 120)}`);
  return [...over, ...under];
});

test("what goes on with a time to it stands on the bar, and the GM presses it as the time passes", async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await stageFight(gm, player, NAME, PEOPLE);
  const wide = gm.viewportSize();
  // the party is these two, whatever the world has
  const party = await gm.evaluate(async (heroes) => {
    const g = /** @type {any} */ (game);
    const was = g.settings.get("sots-extras", "party");
    const made = await /** @type {any} */ (foundry).documents.Actor.create({ name: "sots-extras reminders party", type: "party", ownership: { default: 2 }, system: { actorIds: heroes } });
    await g.settings.set("sots-extras", "party", made.id);
    return { id: made.id, was };
  }, [ids.actors.Ada, ids.actors.Bo]);
  const health = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).system.resources.health.value, ids.actors.Ada);
  const bleed = (/** @type {boolean} */ active) => gm.evaluate(([id, on]) => /** @type {any} */ (game).actors.get(id).toggleStatusEffect("bleeding", { active: on }), /** @type {const} */ ([ids.actors.Ada, active]));
  try {
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "rules", { bleedLoss: 1, bleedEvery: 10 }));
    await gm.setViewportSize({ width: 1366, height: 768 });
    // the player has nothing to be reminded of yet, and never what ails another's hero
    await expect(bar(player)).toHaveCount(0);
    await expect(line(gm, "Made-up fever")).toHaveCount(1);
    await bleed(true);

    // each says how often; what the table counts itself is not there
    await expect(line(gm, `${NAME} Ada`)).toHaveText(/, Bleeding every 10 minutes\s+Lose 1 Health/u);
    await expect(line(gm, "Made-up fever")).toHaveText(/every day\s+Ask for the test/u);
    await expect(line(gm, "Made-up venom")).toHaveText(/Onset: 2 hours\s+Ask for the test/u);
    await expect(line(gm, "Made-up curse")).toHaveText(/Duration: a week\s*$/u);
    await expect(line(gm, "Made-up curse").locator("[data-reminder=ask]")).toHaveCount(0);
    await expect(line(gm, "Made-up sniffles")).toHaveCount(0);
    await expect(bar(player).locator(".sots-reminder")).toHaveCount(1);
    await expect(line(player, "every 10 minutes").locator(".sots-reminder-do")).toHaveCount(0);
    await player.screenshot({ path: `${SHOTS}/player.png` });

    // the sidebar shut and open, with the chat's cards beside it: no button is covered, and nothing covers the bar
    for (const shut of [true, false]) {
      await gm.evaluate((is) => {
        const { sidebar } = /** @type {any} */ (globalThis).ui;
        if (is) sidebar.collapse();
        else sidebar.expand();
      }, shut);
      await gm.evaluate(() => /** @type {any} */ (foundry).documents.ChatMessage.create({ content: "<p>A made-up card.</p>" }));
      await expect.poll(() => clash(gm), { timeout: 5000 }).toEqual([]);
      await gm.screenshot({ path: `${SHOTS}/gm-${shut ? "shut" : "open"}.png` });
    }
    // over the map the fight is a small row along the top
    await gm.evaluate(() => /** @type {any} */ (globalThis).ui.sidebar.collapse());
    await gm.evaluate(async () => {
      const { screen } = await import(new URL("/modules/sots-extras/scripts/dashboard/screen-rail.mjs", location.href).href);
      await screen()?.setBoard(true);
    });
    await expect.poll(() => clash(gm), { timeout: 5000 }).toEqual([]);
    await gm.screenshot({ path: `${SHOTS}/gm-canvas.png` });
    await gm.evaluate(async () => {
      const { screen } = await import(new URL("/modules/sots-extras/scripts/dashboard/screen-rail.mjs", location.href).href);
      await screen()?.setBoard(false);
    });

    // the rest stand in the list, and it opens and shuts
    const more = bar(gm).locator("[data-reminder=more]");
    await expect(line(gm, "Made-up curse")).toBeHidden();
    await more.click();
    await expect(line(gm, "Made-up curse")).toBeVisible();
    await gm.screenshot({ path: `${SHOTS}/list.png` });

    // a click takes what the hero's effect says, a right click asks how much
    const lose = line(gm, `${NAME} Ada`).locator("[data-reminder=lose]");
    await lose.click();
    await expect.poll(health).toBe(9);
    await lose.click({ button: "right" });
    const board = gm.locator(".sots-roll-dialog");
    await expect(board.locator("[name=n]")).toHaveValue("1");
    await board.locator("[name=n]").fill("3");
    await board.locator("button[data-action=ok]").click();
    await expect.poll(health).toBe(6);

    // the test is asked for on a card of its own, the poison's too
    for (const what of ["Made-up fever", "Made-up venom"]) {
      await line(gm, what).locator("[data-reminder=ask]").click();
      await expect(gm.locator("#sidebar .chat-message", { hasText: `tests to resist ${what}.` }).locator("[data-sots-disease=test]")).toBeVisible();
    }
    // a poison that took hold has started, and its card has nothing left to ask
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Made-up venom").setFlag("sots-extras", "effect", "minor"), ids.actors.Bo);
    await expect(line(gm, "Made-up venom")).toHaveCount(0);

    // nobody said how much: the box opens empty
    await bleed(false);
    await expect(bar(player)).toHaveCount(0);
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "rules", {}));
    await bleed(true);
    await expect(line(gm, `${NAME} Ada`)).toHaveText(/, Bleeding\s+Lose Health/u);
    await lose.click();
    await expect(board.locator("[name=n]")).toHaveValue("");
    await board.locator("[data-action=close]").click();
    expect(await health()).toBe(6);
  } finally {
    if (wide) await gm.setViewportSize(wide);
    await gm.evaluate(async ({ id, was }) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "party", was);
      await g.actors.get(id)?.delete();
    }, party);
    await strikeFight(gm, player, ids);
  }
});
