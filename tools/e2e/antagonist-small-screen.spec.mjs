/**
 * What the antagonist asked of the adventures that only a screen tells, at the
 * smallest one Foundry takes with its sidebar open: a fight of nineteen foes,
 * a fight left running as the table moves on, a map of twelve rooms beside the
 * party's tokens, and seven long steps. Made-up names; all it made is deleted.
 */
import { each, expect, stagePen, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";
import { goPart } from "./lf.mjs";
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
  for (const one of await each(all)) {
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
        const marks = maps ? bar.locator(`[data-map="${ids.turns.hero}"] [data-map-coin]`) : bar.locator(".sots-carousel-turn.is-foe");
        // a hero is no coin on their own map
        await expect(marks).toHaveCount(19);
        await page.screenshot({ path: `${SHOTS}/fight-${maps ? "maps-" : ""}${seat}.png` });
        expect.soft(await outOfReach(marks), `${seat}, ${maps ? "range maps" : "rows"}`).toEqual([]);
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

test("twelve rooms, their paths and seven long steps can all be reached", { tag: ["@antagonist.adv-pbos-a.20", "@antagonist.adv-pbos-b.20", "@antagonist.adv-web.14", "@antagonist.scene-parts.16"] }, async ({ gm, player }) => {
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
      const list = Array.from({ length: 12 }, (_, i) => ({ id: `room${i + 1}`, n: String(i + 1), title: `Made-up long hut number ${i + 1}`, clues: [], note: "", place: true, spot: { x: 8 + (i % 4) * 28, y: 15 + Math.floor(i / 4) * 35 } }));
      const ways = ["room2", "room3", "room4", "room12"].map((b) => ({ a: "room1", b, note: "", needs: [] }));
      await g.scenes.get(id).update({
        "flags.sots-extras.adventure.sections": [...titles.map((title, i) => ({ id: `beat${i + 1}`, title, clues: [], note: "" })), ...list],
        "flags.sots-extras.adventure.ways": ways,
        "flags.sots-extras.picture": { src, spots: [] },
      });
      await g.scenes.get(id).activate();
    }, /** @type {const} */ ([scene, PLAN, TITLES]));
    // the table is on the scene before its map is shown
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "stage").adventure)).toBe(journal);
    await expect(gm.locator("#sots-extras-dashboard .sots-screen")).toHaveAttribute("data-n", "1");
    await gm.evaluate(async () => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "stage", { ...g.settings.get("sots-extras", "stage"), mode: "map" });
    });
    for (const page of [gm, player]) await sidebar(page, "chat");
    const dash = gm.locator(".sots-dashboard");
    // seven steps and twelve rooms: the row takes the lines it needs, whole, and the map the room under it
    const steps = dash.locator(".sots-screen-beats button[data-part]");
    await expect(dash.locator(".sots-room-pin")).toHaveCount(12);
    await expect(steps).toHaveCount(19);
    await gm.screenshot({ path: `${SHOTS}/rooms-gm.png` });
    expect.soft(await outOfReach(dash.locator(".sots-room-pin")), "pins").toEqual([]);
    expect.soft(await outOfReach(steps), "the row").toEqual([]);
    const apart = await dash.evaluate((el) => {
      const [row, map] = [".sots-screen-beats", ".sots-screen-map"].map((x) => /** @type {Element} */ (el.querySelector(x)).getBoundingClientRect());
      return { under: map.top >= row.bottom, tall: Math.round(map.height) };
    });
    expect.soft(apart.under, "the map stands under the row").toBe(true);
    expect.soft(apart.tall, "and is still a map").toBeGreaterThan(200);
    // even columns: every box as wide as the next, and the names of a column under one another
    const columns = () => dash.locator(".sots-screen-part").evaluateAll((all) => {
      const at = (/** @type {Element|null} */ el) => Math.round(/** @type {Element} */ (el).getBoundingClientRect().left);
      return {
        widths: new Set(all.map((el) => Math.round(el.getBoundingClientRect().width))).size,
        boxes: new Set(all.map(at)).size,
        tall: all.filter((el) => el.getBoundingClientRect().height > 30).length, // the last two rows: three names too long for a line, and one beside them
        names: new Set(all.map((el) => at(el.querySelector(".sots-part-mark + span")))).size,
      };
    });
    expect.soft(await columns(), "three even columns").toEqual({ widths: 1, boxes: 3, tall: 4, names: 3 });
    // the last room by the keys alone, and the paths after it
    await steps.last().press("Enter");
    await dash.locator("[data-action=beatGo]").press("Enter");
    await expect(dash.locator(".sots-screen-beat b")).toHaveText("12. Made-up long hut number 12");
    await stagePen(gm);
    expect.soft(await outOfReach(steps), "the row with the pen on").toEqual([]);
    expect.soft(await columns(), "three even columns with the pen on").toEqual({ widths: 1, boxes: 3, tall: 4, names: 3 });
    const tops = await dash.locator(":is([data-action=beatAdd], [data-action=beatRemove], [data-action=beatMove])").evaluateAll((all) => all.map((el) => Math.round(el.getBoundingClientRect().top)));
    expect.soft(new Set(tops).size, "the card's four buttons on one line").toBe(1);
    await gm.screenshot({ path: `${SHOTS}/paths-gm.png` });
    await stagePen(gm, false);
    // a very long name takes lines of its own, and stays in the row
    const named = (/** @type {string} */ title) => gm.evaluate(async ([id, text]) => {
      const doc = /** @type {any} */ (game).scenes.get(id);
      const sections = foundry.utils.deepClone(doc.getFlag("sots-extras", "adventure").sections);
      sections.at(-1).title = text;
      await doc.update({ "flags.sots-extras.adventure.sections": sections });
    }, /** @type {const} */ ([scene, title]));
    await named("Made-up hut with a name that goes on ".repeat(4));
    await expect(steps.last()).toContainText("goes on Made-up");
    expect.soft(await dash.locator(".sots-screen-beats").evaluate((el) => el.scrollWidth - el.clientWidth), "a long name in the row").toBeLessThanOrEqual(0);
    expect.soft(await outOfReach(steps), "the row with a long name").toEqual([]);
    await named("Made-up long hut number 12");
    // a player reads the names of the rooms shown to them, and no other
    await goPart(gm, "room2");
    const mine = player.locator(".sots-dashboard .sots-screen-beats");
    await expect(mine).toContainText("number 2");
    await expect(mine).not.toContainText("number 3");
    await expect(mine).not.toContainText(TITLES[0]);
    await player.screenshot({ path: `${SHOTS}/rooms-player.png` });

    // each step in turn, whole and named, with the one the table is on marked
    for (const i of [6, 0]) {
      await goPart(gm, i);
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
