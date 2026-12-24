/**
 * The bar along the bottom of the scene screen: the GM takes a hero away from
 * the table with the cross on their portrait and drops them back on the row,
 * the player's screen following, and the gold frame marks only who is
 * speaking and the hero the GM looks through, not a hero with something to
 * try. Everything the spec made is deleted after.
 */
import { expect, test } from "./fixtures.mjs";
import { asParty, clearMade, makeAdventure } from "./made.mjs";

const NAME = "sots-extras bar adventure";
const HEROES = ["sots-extras bar Ada", "sots-extras bar Bo"];
// longer than a card is wide
const PERSON = "sots-extras bar keeper of a made-up background";

test("a hero leaves the bar by the cross and comes back by a drop, and gold marks who is on", async ({ gm, player }) => {
  const was = await gm.evaluate(() => { const g = /** @type {any} */ (game); return { stage: g.settings.get("sots-extras", "stage"), dashboard: g.settings.get("sots-extras", "dashboard"), rules: g.settings.get("sots-extras", "rules"), active: g.scenes.active?.id }; });
  const clean = async () => { for (const h of [...HEROES, PERSON]) await clearMade(gm, NAME, h); };
  let unparty = async () => {};
  try {
    await clean();
    const made = await makeAdventure(gm, NAME, [{ n: 1, title: "Made-up quay", clues: [{ key: "ghost", text: "A made-up ghost weeps here.", abilities: ["spirit-sight"], showSkills: true }] }]);
    const ids = await gm.evaluate(async ([names, person, scene]) => {
      const d = /** @type {any} */ (foundry).documents;
      const out = [];
      for (const [i, name] of /** @type {string[]} */ (names).entries()) {
        const pc = await d.Actor.create({ name, type: "pc" });
        for (let n = 0; n < 100 && pc.items.size < 35; n++) await new Promise((r) => setTimeout(r, 100));
        // Ada alone has something to try
        await pc.items.getName("Spirit Sight").update({ "system.rating": i ? 0 : 1, "system.pool": i ? 0 : 1 });
        out.push(pc.id);
      }
      const keeper = await d.Actor.create({ name: person, type: "npc" });
      await /** @type {any} */ (game).scenes.get(scene).update({ "flags.sots-extras.adventure.cast": [keeper.uuid] });
      return out;
    }, /** @type {const} */ ([HEROES, PERSON, made.scenes[0]]));
    unparty = await asParty(gm, ids);
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), made.scenes[0]);
    const bar = gm.locator("#sots-extras-dashboard .sots-screen-foot");
    const heroes = (/** @type {import("@playwright/test").Page} */ page) => page.locator("#sots-extras-dashboard .sots-screen-heroes .sots-screen-name");
    const tile = (/** @type {string} */ name) => bar.locator(".sots-screen-tile", { hasText: name });
    await expect(heroes(gm)).toHaveText(HEROES);
    await expect(heroes(player)).toHaveText(HEROES);

    // a long name leaves its card the size of the others
    const widths = await bar.locator(".sots-screen-tile").evaluateAll((all) => all.map((el) => Math.round(el.getBoundingClientRect().width)));
    expect(new Set(widths).size, `card widths ${widths.join(", ")}`).toBe(1);
    await bar.screenshot({ path: "aia-tmp/shots/cast-bar-sizes.png" });

    // gold is for who is on: nobody yet, though Ada has something to try
    const gold = () => bar.locator(".sots-screen-tile").evaluateAll((all) => all.filter((el) => { const s = getComputedStyle(el); return s.outlineStyle !== "none" && Number.parseFloat(s.outlineWidth) > 0; }).map((el) => String(el.querySelector(".sots-screen-name")?.textContent)));
    await expect(tile(HEROES[0])).toHaveClass(/is-try/);
    expect(await gold()).toEqual([]);
    await tile(PERSON).locator("[data-action=speak]").click();
    await expect.poll(gold).toEqual([PERSON]);
    await tile(HEROES[1]).locator("[data-action=look]").click();
    await expect.poll(async () => (await gold()).toSorted()).toEqual([HEROES[1], PERSON].toSorted());
    await tile(HEROES[1]).locator("[data-action=look]").click();
    await tile(PERSON).locator("[data-action=speak]").click();
    await expect.poll(gold).toEqual([]);

    // the cross, which only the GM has, takes Bo from the table on both seats
    await expect(player.locator("#sots-extras-dashboard [data-action=unseat]")).toHaveCount(0);
    await tile(HEROES[1]).hover();
    await tile(HEROES[1]).locator("[data-action=unseat]").click();
    await expect(heroes(gm)).toHaveText([HEROES[0]]);
    await expect(heroes(player)).toHaveText([HEROES[0]]);

    // someone who is no hero, dropped on the row, stays out of it; Bo comes back
    const drop = (/** @type {string} */ name) => gm.evaluate((n) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.setData("text/plain", JSON.stringify({ type: "Actor", uuid: /** @type {any} */ (game).actors.getName(n).uuid }));
      document.querySelector("#sots-extras-dashboard [data-sots-seat]")?.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }));
    }, name);
    await drop(PERSON);
    await drop(HEROES[1]);
    await expect(heroes(gm)).toHaveText(HEROES);
    await expect(heroes(player)).toHaveText(HEROES);
  } finally {
    await unparty();
    await clean();
    await gm.evaluate(async (w) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "stage", w.stage);
      await g.settings.set("sots-extras", "dashboard", w.dashboard);
      await g.settings.set("sots-extras", "rules", w.rules);
      if (w.active) await g.scenes.get(w.active)?.activate();
    }, was);
  }
});
