/**
 * The GM's clue drawer on a small adventure made up here: each clue is one row
 * with three states, a lead found shows the players only that there is more to
 * learn, the two switches show them what finds it and that it is core, and a
 * clue found opens the ones that wait for it, in any scene, and the way out.
 * Everything the spec made is deleted after.
 */
import fs from "node:fs";
import { expect, test, toPageOf } from "./fixtures.mjs";
import { drawer } from "./lf.mjs";
import { clearMade, makeAdventure } from "./made.mjs";

const HERO = "sots-extras drawer hero";
const NAME = "sots-extras drawer adventure";
const SCENES = [
  { n: 1, title: "Made-up quay", clues: [
    { key: "body", text: "SECRET body.", gm: "SECRET note", abilities: ["charm"], core: true },
    { key: "scent", lead: "A made-up scent.", text: "Made-up rare oil.", abilities: ["charm"], scenes: [2] },
    { key: "rank", text: "SECRET rank.", abilities: ["charm"], rank: 3 },
    { key: "twin", text: "SECRET twin.", abilities: ["taunt"], fact: "oil" },
  ] },
  { n: 2, title: "Made-up attic", clues: [{ key: "chest", text: "Made-up chest.", abilities: ["charm"], after: "gone", also: ["scent"] }] },
];

test("a clue goes from not found to lead to found, and players read only what they have", { tag: ["@antagonist.window-pages.9", "@antagonist.window-pages.10"] }, async ({ gm, player }) => {
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { stage: g.settings.get("sots-extras", "stage"), active: g.scenes.active?.id };
  });
  const playerId = await player.evaluate(() => /** @type {any} */ (game).user.id);
  fs.mkdirSync("aia-tmp/shots", { recursive: true });
  try {
    await clearMade(gm, NAME, HERO);
    const made = await makeAdventure(gm, NAME, SCENES);
    const hero = await gm.evaluate(async ([name, id]) => {
      const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 0, [id]: 3 } });
      for (let i = 0; i < 100 && pc.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      await pc.items.find((/** @type {any} */ i) => i.name === "Charm").update({ "system.rating": 2, "system.pool": 2 });
      await /** @type {any} */ (game).users.get(id).update({ character: pc.id });
      return pc.id;
    }, /** @type {const} */ ([HERO, playerId]));
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), made.scenes[0]);
    await drawer(gm, "clues");
    await drawer(player, "clues");
    const pane = gm.locator("#sots-extras-dashboard [data-pane=clues]");
    const mine = player.locator("#sots-extras-dashboard [data-pane=clues]");
    const row = (/** @type {string} */ key) => pane.locator(`li[data-clue=${key}]`);
    const open = mine.locator("[data-leads=open]");
    const known = mine.locator("[data-leads=known]");
    const seat = () => player.evaluate(() => {
      const g = /** @type {any} */ (game);
      return JSON.stringify([g.settings.get("sots-extras", "stage"), g.journal.contents.filter((/** @type {any} */ j) => j.visible), g.user.character]);
    });

    // a lead the GM wrote gives itself; nothing else does
    await expect(open).toContainText("A made-up scent.");
    await expect(row("scent")).toHaveClass(/is-lead/u);
    await expect(row("body")).toHaveClass(/is-none/u);
    await expect(pane.locator(".sots-dashboard-owed")).toContainText("No way out");
    // a lead with no words of its own tells the players only that there is more
    await row("body").locator("[data-state=lead]").click();
    await expect(open).toContainText("There is more to learn");
    expect(await seat()).not.toContain("SECRET");
    // both switches start hidden, and show what they say
    await expect(open).not.toContainText("Charm");
    await gm.screenshot({ path: "aia-tmp/shots/clue-drawer-start.png" });
    await player.screenshot({ path: "aia-tmp/shots/clue-drawer-player-start.png" });
    await toPageOf(pane.locator("[data-action=hints]"));
    await pane.locator("[data-action=hints]").click();
    await expect(open).toContainText("Try Charm");
    await expect(open).not.toContainText("Core");
    await pane.locator("[data-action=cores]").click();
    await expect(open).toContainText("Core");

    // the drawer's first page is the clues': at Foundry's smallest screen three of them show whole
    await toPageOf(row("scent"));
    const size = gm.viewportSize();
    await gm.setViewportSize({ width: 1366, height: 768 });
    await expect.poll(() => pane.evaluate((el) => {
      const { bottom } = /** @type {Element} */ (el.querySelector(".sots-screen-scroll")).getBoundingClientRect();
      return [...el.querySelectorAll("li[data-clue]")].filter((li) => li.getBoundingClientRect().bottom <= bottom + 1).length;
    })).toBeGreaterThanOrEqual(3);
    if (size) await gm.setViewportSize(size);

    // a hero picked dims what they cannot find, a rating too low included, and gets the credit
    const picks = pane.locator(`[data-action=look][data-hero="${hero}"]`);
    // a hero without a picture shows a letter, never a broken one
    expect(await pane.locator("[data-action=look] img").evaluateAll((all) => all.filter((img) => !(/** @type {HTMLImageElement} */ (img).naturalWidth)).length)).toBe(0);
    const fill = () => picks.evaluate((e) => getComputedStyle(e).backgroundColor);
    const pale = await fill();
    await toPageOf(picks);
    await picks.click();
    await expect(picks).toHaveAttribute("aria-pressed", "true");
    // what picking a hero does is said where it is done
    await expect(picks).toHaveAttribute("data-tooltip-text", /a clue marked found goes to them/u);
    await expect.poll(fill, "a hero picked looks picked").not.toBe(pale);
    await expect(row("twin")).toHaveClass(/is-dim/u);
    await expect(row("rank")).toHaveClass(/is-dim/u);
    await expect(row("scent")).not.toHaveClass(/is-dim/u);
    await row("scent").locator("[data-state=clue]").click();
    await expect(row("scent").locator(".sots-clue-sub")).toContainText(`Found by ${HERO}`);
    await expect(known).toContainText("Made-up rare oil.");
    await expect(open).not.toContainText("A made-up scent.");
    await expect(pane.locator(".sots-dashboard-clear")).toContainText("Made-up attic");
    // the scene a clue points at is named as a way on, too
    await expect(pane.locator(".sots-scene-out[data-scene='2']")).toHaveCount(1);
    const copies = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.filter((/** @type {any} */ i) => i.type === "sots-extras.clue").map((/** @type {any} */ i) => ({ scenes: i.system.scenes, fact: i.system.fact })), hero);
    expect(await copies()).toEqual([{ scenes: [], fact: "" }]);
    // Foundry's pale headings do not show on the page: these are in the page's own ink
    const ink = (/** @type {import("@playwright/test").Locator} */ el) => el.evaluate((x) => getComputedStyle(x).color);
    expect(await ink(mine.locator("h5").first())).toBe(await ink(mine.locator("h4").first()));
    await row("scent").locator("[data-action=clueRead]").click();
    await expect(row("scent").locator(".sots-clue-read")).toContainText("Made-up rare oil.");
    await gm.screenshot({ path: "aia-tmp/shots/clue-drawer-found.png" });
    await player.screenshot({ path: "aia-tmp/shots/clue-drawer-player-found.png" });

    // the clue in the next scene, which waited for it, is open there; what was left behind stays in reach
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), made.scenes[1]);
    await expect(row("chest")).not.toHaveClass(/is-gated/u);
    await pane.locator("[data-action=earlier]").click();
    await expect(row("body")).toBeVisible();
    await expect(row("scent")).toHaveCount(0);
    await gm.screenshot({ path: "aia-tmp/shots/clue-drawer-earlier.png" });

    // back to lead: the answer leaves the players and the hero, and the clue behind it waits again
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), made.scenes[0]);
    await row("scent").locator("[data-state=lead]").click();
    await expect(known).not.toContainText("Made-up rare oil.");
    await expect(open).toContainText("A made-up scent.");
    await expect.poll(copies).toEqual([]);
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), made.scenes[1]);
    await expect(row("chest")).toHaveClass(/is-gated/u);
    await expect(row("chest").locator(".sots-clue-sub")).toContainText("Waits for");
    expect(await seat()).not.toContain("SECRET");
  } finally {
    await gm.evaluate((id) => /** @type {any} */ (game).users.get(id).update({ character: null }), playerId);
    await clearMade(gm, NAME, HERO);
    await gm.evaluate(async (w) => {
      const g = /** @type {any} */ (game);
      await g.scenes.get(w.active)?.activate();
      await g.settings.set("sots-extras", "stage", w.stage);
    }, was);
  }
});
