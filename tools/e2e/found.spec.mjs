/**
 * Found clues on the hero sheet: the GM gives a world Clue to one hero from
 * the clue's own "Give to…", the copy names its original and drops the GM's
 * notes, the player sees it on their hero's Inventory page under its scene,
 * another hero gets nothing, and taking it back clears it. Also shoots the
 * player's sheet in each layout (page tabs scrolled, Inventory, full sheet,
 * mini view, whose trained abilities show their circles and refill on a
 * right-click) to aia-tmp/shots/found. What it made is deleted after.
 */
import { expect, test } from "./fixtures.mjs";

const HERO = "sots-extras found hero";
const OTHER = "sots-extras found other";
const CLUE = "sots-extras found clue";
const SHOTS = "aia-tmp/shots/found";
const FOUND = "/modules/sots-extras/scripts/adventure/found.mjs";

test("the GM gives a clue to one hero; their player sees it on the Inventory page, nobody else gets it", async ({ gm, player }) => {
  const playerId = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const was = await player.evaluate(() => ({ layout: /** @type {any} */ (game).settings.get("sots-extras", "sheetLayout"), mini: /** @type {any} */ (game).settings.get("sots-extras", "sheetMini") }));
  const ids = await gm.evaluate(async ([hero, other, clue, id]) => {
    const g = /** @type {any} */ (game);
    for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DocumentSheetV2) await app.close();
    for (const a of g.actors.filter((/** @type {any} */ x) => x.name === hero || x.name === other)) await a.delete();
    for (const i of g.items.filter((/** @type {any} */ x) => x.name === clue)) await i.delete();
    const Actor = /** @type {any} */ (foundry.documents.Actor);
    const pc = await Actor.create({ name: hero, type: "pc", ownership: { default: 0, [id]: 3 } });
    const npc = await Actor.create({ name: other, type: "pc" });
    for (let i = 0; i < 100 && (pc.items.size < 35 || npc.items.size < 35); i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
    await pc.items.find((/** @type {any} */ x) => x.name === "Athletics").update({ system: { rating: 4, pool: 3 } });
    await pc.items.find((/** @type {any} */ x) => x.name === "Health").update({ system: { rating: 10, pool: 7 } });
    await pc.items.find((/** @type {any} */ x) => x.name === "Morale").update({ system: { rating: 8, pool: 8 } });
    const item = await /** @type {any} */ (foundry.documents.Item).create({ name: clue, type: "sots-extras.clue", system: { scene: 2, text: "The ledger names the buyer.", gm: "GM only: the buyer lies.", note: "after the fight" } });
    await item.sheet.render({ force: true });
    return { hero: pc.id, other: npc.id, clue: item.id, uuid: item.uuid };
  }, /** @type {const} */ ([HERO, OTHER, CLUE, playerId]));

  try {
    // Give to…, from the clue sheet's header menu: tick the hero, give
    const sheet = gm.locator(".sots-clue");
    await expect(sheet).toBeVisible();
    await sheet.locator("[data-action=toggleControls]").click();
    await gm.getByRole("listitem").filter({ hasText: "Give to…" }).click();
    const dialog = gm.locator(".sots-give");
    await dialog.locator(`input[name="${ids.hero}"]`).check();
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(() => gm.evaluate(async ([uuid, path]) => {
      const { findersOf } = await import(path);
      return findersOf(/** @type {any} */ (foundry.utils).fromUuidSync(uuid)).map((/** @type {any} */ a) => a.id);
    }, /** @type {const} */ ([ids.uuid, FOUND]))).toEqual([ids.hero]);
    const copy = await gm.evaluate(([hero, uuid]) => {
      const c = /** @type {any} */ (game).actors.get(hero).items.find((/** @type {any} */ i) => i.type === "sots-extras.clue");
      return { source: c.getFlag("sots-extras", "sourceClue"), gm: c.system.gm, note: c.system.note, scene: c.system.scene, text: c.system.text, same: c.uuid === uuid };
    }, /** @type {const} */ ([ids.hero, ids.uuid]));
    expect(copy).toEqual({ source: ids.uuid, gm: "", note: "", scene: 2, text: "The ledger names the buyer.", same: false });
    expect(await gm.evaluate((other) => /** @type {any} */ (game).actors.get(other).items.filter((/** @type {any} */ i) => i.type === "sots-extras.clue").length, ids.other)).toBe(0);

    // the player's hero sheet, page tabs: the Abilities page scrolls under the fixed top
    await player.evaluate(async (id) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "sheetLayout", "tabbed");
      await g.settings.set("sots-extras", "sheetMini", {});
      const { sheet } = g.actors.get(id);
      await sheet.render({ force: true, position: { left: 10, top: 10, width: 900 } });
      // it opens at the height it picks itself; here it is shorter than its page, whatever that holds
      const body = sheet.element.querySelector(".sots-tabs-body");
      const page = body.querySelector(".sots-tab.active");
      sheet.setPosition({ height: sheet.element.offsetHeight - body.clientHeight + page.scrollHeight - 80 });
    }, ids.hero);
    // the other hero, as the player's world has it: no clue on it
    expect(await player.evaluate((id) => (/** @type {any} */ (game).actors.get(id)?.items.filter((/** @type {any} */ i) => i.type === "sots-extras.clue") ?? []).length, ids.other)).toBe(0);
    const hero = player.locator(".sots-hero:not(.sots-foe)");
    await expect(hero.locator(".sots-tabs [data-tab=abilities].active")).toBeVisible();
    const body = hero.locator(".sots-tabs-body");
    await expect.poll(() => body.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeGreaterThan(0);
    await body.evaluate((e) => {
      e.scrollTo(0, 400);
    });
    await expect.poll(() => body.evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
    await expect(hero.locator(".sots-tracks")).toBeInViewport();
    await hero.screenshot({ path: `${SHOTS}/player-abilities-scrolled.png` });

    // the Inventory page: the clue under its scene, opened from the list, without the GM's notes
    await hero.locator(".sots-tabs [data-tab=inventory]").click();
    const found = hero.locator(".sots-clues");
    await expect(found.locator(".sots-clue-scene h3")).toHaveText("Scene 2");
    await expect(found.locator(".sots-found-name")).toHaveText(CLUE);
    await expect(found.locator("[data-action=takeClue]")).toHaveCount(0);
    await hero.screenshot({ path: `${SHOTS}/player-inventory-clues.png` });
    await found.locator(".sots-found-name").click();
    const clueSheet = player.locator(".sots-clue");
    await expect(clueSheet.locator("[name='system.text']")).toHaveValue("The ledger names the buyer.");
    await expect(clueSheet.locator("[name='system.gm']")).toHaveCount(0);
    await clueSheet.locator("[data-action=close]").click();

    // the full sheet: every page at once, the portrait back on the right
    await player.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "sheetLayout", "full"));
    await expect(hero).toHaveClass(/is-full/u);
    await expect(hero.locator(".sots-clues")).toBeVisible();
    await expect(hero.locator(".sots-investigative").first()).toBeVisible();
    await hero.screenshot({ path: `${SHOTS}/player-full.png` });
    await player.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "sheetLayout", "tabbed"));

    // the small view: portrait, Health and Morale, what the hero is trained in
    await hero.locator(".sots-tabbar [data-action=toggleMini]").click();
    await expect(hero).toHaveClass(/is-mini/u);
    // a circle for each point of a trained ability, filled while unspent; untrained abilities stay off
    const athletics = hero.locator(".sots-mini-trained li", { hasText: "Athletics" });
    await expect(athletics.locator(".sots-pip")).toHaveCount(4);
    await expect(athletics.locator(".sots-pip.filled")).toHaveCount(3);
    await expect(hero.locator(".sots-mini-trained li", { hasText: "Burglary" })).toHaveCount(0);
    await expect(hero.locator(".sots-mini-tracks .sots-mini-track")).toHaveCount(2);
    await hero.screenshot({ path: `${SHOTS}/player-mini.png` });
    // a right-click refills the ability to its rating and leaves the rating alone
    await athletics.locator(".sots-pip").first().click({ button: "right" });
    await expect(athletics.locator(".sots-pip.filled")).toHaveCount(4);
    expect(await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Athletics").system.rating, ids.hero)).toBe(4);
    await hero.locator(".sots-hero-mini [data-action=openFull]").click();
    await expect(hero).not.toHaveClass(/is-mini/u);

    // the GM takes it back: the copy goes, the clue is found by nobody
    await gm.evaluate(async ([hero, path]) => {
      const { takeClue } = await import(path);
      const copy = /** @type {any} */ (game).actors.get(hero).items.find((/** @type {any} */ i) => i.type === "sots-extras.clue");
      await takeClue(copy);
    }, /** @type {const} */ ([ids.hero, FOUND]));
    await expect(found.locator(".sots-found-clue")).toHaveCount(0);
    expect(await gm.evaluate(async ([uuid, path]) => (await import(path)).isFound(/** @type {any} */ (foundry.utils).fromUuidSync(uuid)), /** @type {const} */ ([ids.uuid, FOUND]))).toBe(false);
  } finally {
    await player.evaluate(async (w) => {
      for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DocumentSheetV2) await app.close();
      await /** @type {any} */ (game).settings.set("sots-extras", "sheetLayout", w.layout);
      await /** @type {any} */ (game).settings.set("sots-extras", "sheetMini", w.mini);
    }, was);
    await gm.evaluate(async (x) => {
      const g = /** @type {any} */ (game);
      for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DocumentSheetV2) await app.close();
      await g.actors.get(x.hero)?.delete();
      await g.actors.get(x.other)?.delete();
      await g.items.get(x.clue)?.delete();
    }, ids);
  }
});
