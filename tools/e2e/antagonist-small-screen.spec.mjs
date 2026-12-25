/**
 * What the antagonist asked of the adventures that only a screen tells, at the
 * smallest one Foundry takes with its sidebar open: a fight of nineteen foes,
 * a fight left running as the table moves on, a map of twelve rooms beside the
 * party's tokens, and seven long steps. Made-up names; all it made is deleted.
 */
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";
import { clearMade, makeAdventure } from "./made.mjs";
import { sidebar } from "./play.mjs";
import { poolsBack, poolsNow, setPools } from "./pools.mjs";

/** @typedef {import("@playwright/test").Locator} Locator */

const NAME = "sots-extras antagonist small screen";
const SHOTS = "aia-tmp/shots/antagonist-small-screen";
const SMALLEST = { width: 1366, height: 768 };
const RANGES = { tables: { ranges: ["Nose", "Room", "Street"].map((name) => ({ name, distance: null })) } };
const PLAN = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="500"><rect width="900" height="500" fill="#cbbf9f"/></svg>')}`;
const TITLES = ["Before the made-up doors open", "What the made-up porter saw", "The long walk around the quay", "Two made-up letters and a key", "Asking the neighbours about it", "The cellar nobody talks about", "What had really happened there"];

/** What of these the keys cannot bring wholly into sight, by its label; what is under something else counts. */
const outOfReach = async (/** @type {Locator} */ all) => {
  const lost = [];
  for (const one of await all.all()) {
    await one.focus();
    const seen = () => one.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const spots = [[r.left + r.width / 2, r.top + r.height / 2], [r.left + 4, r.top + r.height / 2], [r.right - 4, r.top + r.height / 2]];
      return el === document.activeElement && spots.every(([x, y]) => el.contains(document.elementFromPoint(x, y)));
    });
    if (!(await expect.poll(seen, { timeout: 2000 }).toBe(true).then(() => true, () => false))) lost.push(await one.evaluate((el) => el.getAttribute("aria-label") ?? el.textContent.trim()));
  }
  return lost;
};

test("nineteen foes can all be reached, and a fight waits where it was left", { tag: ["@antagonist.adv-btl.4", "@antagonist.adv-pbos-b.17"] }, async ({ gm, player }) => {
  test.setTimeout(240_000);
  const sizes = [gm.viewportSize(), player.viewportSize()];
  const foes = Array.from({ length: 19 }, (_, i) => ({ key: `prowler${i + 1}`, name: `Made-up Prowler ${i + 1}`, type: /** @type {const} */ ("npc"), system: { resources: { health: { min: 0, value: 5, max: 5 } } } }));
  for (const page of [gm, player]) await page.setViewportSize(SMALLEST);
  const ids = await stageFight(gm, player, NAME, [{ key: "hero", name: "Bram", type: "pc", own: true }, ...foes]);
  const other = `${NAME} next`;
  const state = () => gm.evaluate(([combat, tokens]) => {
    const c = /** @type {any} */ (game).combats.get(combat);
    return { on: c.started, round: c.round, health: Object.values(tokens).map((/** @type {any} */ uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.system.resources?.health.value) };
  }, /** @type {const} */ ([ids.combat, ids.tokens]));
  try {
    for (const rules of [{}, RANGES]) {
      await gm.evaluate((r) => /** @type {any} */ (game).settings.set("sots-extras", "rules", r), rules);
      const maps = "tables" in rules;
      for (const [seat, page] of Object.entries({ gm, player })) {
        const bar = page.locator("#sots-extras-carousel");
        await expect(bar.locator(".has-maps")).toHaveCount(maps ? 1 : 0);
        const each = maps ? bar.locator(`[data-map="${ids.turns.hero}"] [data-map-coin]`) : bar.locator(".sots-carousel-turn.is-foe");
        // a hero is no coin on their own map
        await expect(each).toHaveCount(19);
        await page.screenshot({ path: `${SHOTS}/fight-${maps ? "maps-" : ""}${seat}.png` });
        expect.soft(await outOfReach(each), `${seat}, ${maps ? "range maps" : "rows"}`).toEqual([]);
      }
    }

    // the table moves on with the fight running, and a name on its card is pressed there
    await gm.evaluate((id) => /** @type {any} */ (foundry).utils.fromUuidSync(id).actor.update({ "system.resources.health.value": 2 }), ids.tokens.prowler3);
    const before = await state();
    const made = await makeAdventure(gm, other, [{ n: 1, title: "Made-up morning after", clues: [] }]);
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), made.scenes[0]);
    for (const page of [gm, player]) {
      await page.waitForFunction((id) => /** @type {any} */ (globalThis).canvas.ready && /** @type {any} */ (globalThis).canvas.scene?.id === id, made.scenes[0]);
      await expect(page.locator("#sots-extras-carousel .sots-carousel-turn")).toHaveCount(0);
    }
    const pass = gm.locator("#sidebar #chat [data-sots-pass]:enabled");
    if (await pass.count()) await pass.last().click();
    await gm.screenshot({ path: `${SHOTS}/moved-on-gm.png` });
    expect(await state()).toEqual(before);
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), ids.scene);
    for (const page of [gm, player]) await expect(page.locator("#sots-extras-carousel [data-map]").first()).toBeVisible();
    expect(await state()).toEqual(before);
  } finally {
    for (const [i, page] of [gm, player].entries()) {
      const size = sizes[i];
      if (size) await page.setViewportSize(size);
    }
    await strikeFight(gm, player, ids);
    await clearMade(gm, other);
  }
});

test("twelve rooms, their paths and seven long steps can all be reached", { tag: ["@antagonist.adv-pbos-a.20", "@antagonist.adv-pbos-b.20", "@antagonist.adv-web.14"] }, async ({ gm, player }) => {
  test.setTimeout(180_000);
  const sizes = [gm.viewportSize(), player.viewportSize()];
  const pools = await poolsNow(gm);
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { set: ["stage", "dashboard"].map((key) => [key, g.settings.get("sots-extras", key)]), active: g.scenes.active?.id };
  });
  try {
    await clearMade(gm, NAME);
    for (const page of [gm, player]) await page.setViewportSize(SMALLEST);
    // a player with no hero is asked for one, over the map
    await player.evaluate(() => {
      for (const a of /** @type {any} */ (foundry).applications.instances.values()) if (a.constructor.name === "UserConfig") void a.close({ animate: false });
    });
    const { journal, scenes: [scene] } = await makeAdventure(gm, NAME, [{ n: 1, title: "Made-up camp", clues: [] }]);
    await setPools(gm, [{ id: "party", value: 25 }]);
    await gm.evaluate(async ([id, src, titles]) => {
      const g = /** @type {any} */ (game);
      const list = Array.from({ length: 12 }, (_, i) => ({ id: `room${i + 1}`, n: String(i + 1), name: `Made-up long hut number ${i + 1}`, x: 8 + (i % 4) * 28, y: 15 + Math.floor(i / 4) * 35, holds: [], shown: i < 2 }));
      const ways = ["room2", "room3", "room4", "room12"].map((b) => ({ a: "room1", b, note: "", needs: [], open: false }));
      await g.scenes.get(id).update({
        "flags.sots-extras.adventure.sections": titles.map((title, i) => ({ id: `beat${i + 1}`, title, clues: [], note: "" })),
        "flags.sots-extras.picture": { src, spots: [] },
        "flags.sots-extras.rooms": { list, ways, here: "room1" },
      });
      await g.scenes.get(id).activate();
    }, /** @type {const} */ ([scene, PLAN, TITLES]));
    // the table is on the scene before its map is shown
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "stage").adventure)).toBe(journal);
    await gm.evaluate(async () => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "stage", { ...g.settings.get("sots-extras", "stage"), mode: "map" });
    });
    for (const page of [gm, player]) await sidebar(page, "chat");
    const dash = gm.locator(".sots-dashboard");
    const menu = dash.locator(".sots-room-menu");
    await expect(dash.locator(".sots-room-pin")).toHaveCount(12);
    await expect(menu.locator("li")).toHaveCount(11);
    await gm.screenshot({ path: `${SHOTS}/rooms-gm.png` });
    expect.soft(await outOfReach(dash.locator(".sots-room-pin")), "pins").toEqual([]);
    expect.soft(await outOfReach(menu.locator("button")), "the menu of rooms").toEqual([]);
    // the last room by the keys alone, and the paths after it
    await menu.locator("li", { hasText: "number 12" }).getByRole("button", { name: "Go", exact: true }).press("Enter");
    await expect(menu.locator("h3")).toHaveText("12. Made-up long hut number 12");
    await menu.getByRole("button", { name: "Set the paths" }).press("Enter");
    expect.soft(await outOfReach(menu.locator("button, input[type=checkbox]")), "the paths").toEqual([]);
    await gm.screenshot({ path: `${SHOTS}/paths-gm.png` });
    await menu.getByRole("button", { name: "Done" }).press("Enter");
    // a player reads the names of the rooms shown to them, and no other
    await expect(player.locator(".sots-dashboard .sots-room-menu")).toContainText("number 2");
    await expect(player.locator(".sots-dashboard .sots-room-menu")).not.toContainText("number 3");

    // each step in turn, whole and named, with the one the table is on marked
    const steps = dash.locator(".sots-screen-beats button");
    await expect(steps).toHaveCount(7);
    expect.soft(await outOfReach(steps), "steps").toEqual([]);
    for (const i of [6, 0]) {
      await steps.nth(i).press("Enter");
      await expect(steps.nth(i)).toHaveAttribute("aria-current", "step");
      expect.soft(await steps.nth(i).evaluate((el) => el.scrollWidth - el.clientWidth), TITLES[i]).toBeLessThanOrEqual(0);
    }
    await gm.screenshot({ path: `${SHOTS}/steps-gm.png` });
  } finally {
    for (const [i, page] of [gm, player].entries()) {
      const size = sizes[i];
      if (size) await page.setViewportSize(size);
    }
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id)?.activate(), was.active);
    await clearMade(gm, NAME);
    await poolsBack(gm, pools);
    await gm.evaluate(async (w) => {
      for (const [key, value] of w.set) await /** @type {any} */ (game).settings.set("sots-extras", key, value);
    }, was);
  }
});
