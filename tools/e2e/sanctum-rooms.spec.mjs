/**
 * What a sanctum holds besides points: its floor plan, a Supporting Character
 * let into it, an Allegiance, and Corruption with the Sphere it opens; and a
 * clue found by a rank kept in one of its rooms, by the hero who is there alone.
 */
import { expect, test } from "./fixtures.mjs";
import { hands } from "./hand/hands.mjs";
import { drawer } from "./lf.mjs";
import { asParty, clearMade, makeAdventure } from "./made.mjs";

const NAME = "sots-extras sanctum rooms";
const HEROES = [`${NAME} Ada`, `${NAME} Bo`];
const GUEST = `${NAME} guest`;
const RULES = { sanctumGeneral: 1, sanctumGeneralMost: 4, sanctumRank: 3, sanctumRankMost: 2, sanctumRaise: 1 };

test("a sanctum has a floor plan, guests, Allegiances and Spheres, and its rooms find clues", async ({ gm }, info) => {
  test.setTimeout(240_000);
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { set: Object.fromEntries(["stage", "dashboard", "rules", "sanctum"].map((k) => [k, g.settings.get("sots-extras", k)])), active: g.scenes.active?.id };
  });
  const clean = async () => {
    for (const h of [...HEROES, GUEST]) await clearMade(gm, NAME, h);
  };
  /** @type {(() => Promise<void>)|undefined} */
  let unparty;
  const flag = () => gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return g.actors.get(g.settings.get("sots-extras", "party")).getFlag("sots-extras", "sanctum");
  });
  try {
    await clean();
    await gm.evaluate(async (rules) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", rules);
      await g.settings.set("sots-extras", "sanctum", true);
    }, RULES);
    const made = await makeAdventure(gm, NAME, [{ n: 1, title: `${NAME} quay`, clues: [{ key: "word", text: "A made-up word in the right ear.", abilities: ["charm"] }] }, { n: 2, title: `${NAME} plan`, clues: [] }]);
    const { ids, guest } = await gm.evaluate(async ([names, other]) => {
      const { Actor } = /** @type {any} */ (foundry).documents;
      const out = [];
      for (const name of names) {
        const pc = await Actor.create({ name, type: "pc", flags: { "sots-extras": { sheet: { allegiances: [{ id: "a", name: "Rope makers", side: "for", rating: 1, pool: 1 }] } } } });
        for (let n = 0; n < 100 && pc.items.size < 35; n++) {
          await new Promise((r) => {
            setTimeout(r, 100);
          });
        }
        await pc.items.getName("Charm").update({ "system.rating": 0, "system.pool": 0 });
        await pc.items.getName("Sorcery").update({ "system.rating": 3, "system.pool": 3 });
        out.push(pc.id);
      }
      return { ids: out, guest: (await Actor.create({ name: other, type: "npc" })).uuid };
    }, /** @type {const} */ ([HEROES, GUEST]));
    unparty = await asParty(gm, ids);
    await gm.evaluate(async ([id, here]) => {
      const g = /** @type {any} */ (game);
      await g.scenes.get(id).activate();
      const party = g.actors.get(g.settings.get("sots-extras", "party"));
      await party.setFlag("sots-extras", "sanctum", { points: 12, sites: [{ id: "cistern", name: "The Dry Cistern", here: [here] }] });
      await party.sheet.render({ force: true });
    }, /** @type {const} */ ([made.scenes[0], ids[0]]));
    await gm.locator('.sots-party [data-action=tab][data-tab="sanctum"]').click();
    const tab = gm.locator(".sots-party .sots-party-sanctum");
    const dialog = gm.locator(".sots-roll-dialog");
    const ok = dialog.locator("button[data-action=ok]");

    // the first click asks which scene is the floor plan, the next one opens it
    await tab.locator("[data-action=floorPlan]").click();
    await dialog.locator("[name=scene]").selectOption({ label: `${NAME} plan` });
    await ok.click();
    await expect.poll(async () => (await flag()).sites[0].scene).toBe(`Scene.${made.scenes[1]}`);
    await tab.locator("[data-action=floorPlan]").click();
    const viewed = () => gm.evaluate(() => /** @type {any} */ (game).scenes.viewed?.id);
    await expect.poll(viewed).toBe(made.scenes[1]);
    await gm.waitForFunction(() => /** @type {any} */ (globalThis).canvas.ready);
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).view(), made.scenes[0]);
    await expect.poll(viewed).toBe(made.scenes[0]);
    await gm.waitForFunction(() => /** @type {any} */ (globalThis).canvas.ready);

    // a Supporting Character dropped on the tab is let in, and shown out again
    await hands(gm).drop(tab, { type: "Actor", uuid: guest });
    const here = tab.locator(".sots-hall-here label", { hasText: GUEST });
    await expect(here.locator("input")).toBeChecked();
    await tab.locator("[data-action=dropGuest]").click();
    await expect(here).toHaveCount(0);

    // an Allegiance and Corruption go into rooms, the second with its Sphere
    const put = async (/** @type {string} */ ability, /** @type {string} */ place, sphere = "") => {
      await tab.locator("[data-action=putPoints]").click();
      await dialog.locator("[name=ability]").selectOption(await dialog.locator("[name=ability] option", { hasText: ability }).first().getAttribute("value"));
      await dialog.locator("[name=place]").fill(place);
      if (sphere) await dialog.locator("[name=sphere]").fill(sphere);
      else await expect(dialog.locator("[name=sphere]")).toBeHidden();
      await ok.click();
      await expect(dialog).toHaveCount(0);
      await expect(tab.locator("[data-hall-entry]", { hasText: place })).toHaveCount(1);
    };
    await put("Rope makers", "The Net Loft");
    await put("Corruption", "The Flooded Cell", "Tides");
    await put("Charm", "The Blue Parlour");
    expect((await flag()).abilities.map((/** @type {any} */ e) => e.kind)).toEqual(["ally", "investigative", "investigative"]);
    await expect(tab).toContainText("Tides");
    await gm.locator(".sots-party").screenshot({ path: info.outputPath("rooms.png") });

    // that Sphere is one to cast by, for whoever is there
    const spheres = async (/** @type {string} */ id) => {
      await gm.evaluate(async (who) => {
        const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
        void rollTest(/** @type {any} */ (game).actors.get(who).items.getName("Sorcery"), { board: true });
      }, id);
      await expect(ok).toBeVisible();
      const all = await dialog.locator("[name=sphere] option").allTextContents();
      if (id === ids[0]) await dialog.screenshot({ path: info.outputPath("sphere.png") });
      await dialog.locator(".window-header [data-action=close]").click();
      await expect(dialog).toHaveCount(0);
      return all.filter((x) => x.includes("Tides")).length;
    };
    expect(await spheres(ids[0])).toBe(1);
    expect(await spheres(ids[1])).toBe(0);

    // the room's rank finds the clue for the hero who is there, and for nobody once they leave
    await gm.evaluate(() => {
      const g = /** @type {any} */ (game);
      return g.actors.get(g.settings.get("sots-extras", "party")).sheet.close();
    });
    await drawer(gm, "clues");
    const found = gm.locator("#sots-extras-dashboard [data-pane=clues] li[data-clue=word] .sots-clue-sub");
    await expect(found).toContainText(HEROES[0]);
    await expect(found).not.toContainText(HEROES[1]);
    await gm.locator("#sots-extras-dashboard").screenshot({ path: info.outputPath("clue.png") });
    await gm.evaluate(() => {
      const g = /** @type {any} */ (game);
      return g.actors.get(g.settings.get("sots-extras", "party")).setFlag("sots-extras", "sanctum", { sites: [{ id: "cistern", name: "The Dry Cistern", here: [] }] });
    });
    await expect(found).not.toContainText(HEROES[0]);
  } finally {
    await gm.evaluate(async () => {
      for (const app of [.../** @type {any} */ (foundry).applications.instances.values()]) if (/sots-(?:party|roll-dialog)/u.test(app.element?.className ?? "")) await app.close();
    });
    await unparty?.();
    await gm.evaluate(async ({ set, active }) => {
      const g = /** @type {any} */ (game);
      for (const [k, v] of Object.entries(set)) await g.settings.set("sots-extras", k, v);
      if (active) await g.scenes.get(active)?.activate();
      else await g.scenes.active?.update({ active: false });
    }, was);
    await clean();
  }
});
