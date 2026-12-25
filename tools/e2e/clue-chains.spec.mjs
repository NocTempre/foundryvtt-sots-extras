/**
 * The clue manager's Chains, on a small adventure made up here: what each clue
 * opens is drawn, links are made, turned mandatory and taken away from the
 * picture, and the table's drawer opens a clue by the same rule. Everything
 * the spec made is deleted after.
 */
import { expect, penOn, test, toPageOf } from "./fixtures.mjs";
import { clearMade, makeAdventure } from "./made.mjs";

const HERO = "sots-extras chains hero";
const NAME = "sots-extras chains adventure";

const clue = (/** @type {string} */ key, /** @type {any} */ more = {}) => ({ key, text: `Made-up ${key}.`, abilities: ["charm"], ...more });
const SCENES = [
  { n: 1, title: "Made-up quay", clues: [clue("rope"), clue("ledger"), clue("knife", { abilities: ["taunt"] }), clue("captain", { after: "rope" })] },
  { n: 2, title: "Made-up attic", clues: [clue("chest")] },
];

test("clues are linked from the picture, and open at the table by the links' rule", async ({ gm }) => {
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { stage: g.settings.get("sots-extras", "stage"), active: g.scenes.active?.id };
  });
  try {
    await clearMade(gm, NAME, HERO);
    const made = await makeAdventure(gm, NAME, SCENES);
    await gm.evaluate(async ([name, id]) => {
      const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc" });
      for (let i = 0; i < 100 && pc.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      await pc.items.find((/** @type {any} */ i) => i.name === "Charm").update({ "system.rating": 2, "system.pool": 2 });
      await /** @type {any} */ (game).scenes.get(id).activate();
    }, /** @type {const} */ ([HERO, made.scenes[0]]));
    const held = (/** @type {string} */ key) => gm.evaluate((k) => {
      const s = /** @type {any} */ (game).items.find((/** @type {any} */ i) => i.system.key === k).system;
      return { by: [s.after, ...s.also].filter(Boolean), must: [...s.must], need: s.need, scenes: [...s.scenes] };
    }, key);
    await gm.evaluate(async () => {
      const s = /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard");
      if (s.pane !== "clues") await s.togglePane("clues");
    });
    const pane = gm.locator(".sots-dashboard [data-pane=clues]");
    await pane.locator("[data-action=manage]").click();
    const manager = gm.locator("#sots-extras-clue-manager");
    await manager.locator("[data-view=chains]").click();

    // every clue of both scenes is there, with the one link made before
    const card = (/** @type {string} */ id) => manager.locator(`.sots-chains-sheet [data-card="${id}"]`);
    await expect(manager.locator(".sots-chains-clue")).toHaveCount(5);
    await expect(manager.locator(".sots-chains-scene")).toHaveCount(2);
    await expect(manager.locator(".sots-chains-sheet svg g")).toHaveCount(1);
    await expect(card("knife")).toContainText("Nobody has it");
    expect(await held("captain")).toEqual({ by: ["rope"], must: [], need: null, scenes: [] });

    // linked by clicking one, then the other: optional, with one needed
    const link = async (/** @type {string} */ from, /** @type {string} */ to) => {
      await card(from).click();
      await manager.locator("[data-action=link]").click();
      await card(to).click();
    };
    for (const from of ["ledger", "knife"]) {
      await link(from, "captain");
      await expect.poll(async () => (await held("captain")).by).toContain(from);
      await card(from).click();
    }
    await expect(manager.locator(".sots-chains-rule")).toHaveText("1 of 3 optional");
    await link("captain", "scene:2");
    await expect.poll(async () => (await held("captain")).scenes).toEqual([2]);
    // back round to itself is refused, and the GM may pick another
    await manager.locator("[data-action=link]").click();
    await card("rope").click();
    await expect(manager.locator(".sots-manage-head [role=status]")).toContainText("lead back round");
    expect((await held("rope")).by).toEqual([]);
    await gm.keyboard.press("Escape");
    await expect(manager.locator("[data-action=link]")).toHaveAttribute("aria-pressed", "false");
    await gm.screenshot({ path: "aia-tmp/shots/chains-optional.png" });

    // two of three are asked for, then one is mandatory, which leaves two to count
    const row = (/** @type {string} */ from) => manager.locator(".sots-chains-row").filter({ has: gm.locator(`[data-action=unlink][data-from="${from}"]`) });
    await manager.locator("[data-action=need][aria-label='One more']").click();
    await expect.poll(async () => (await held("captain")).need).toBe(2);
    await row("ledger").locator("[data-action=must]").click();
    await expect.poll(async () => (await held("captain")).must).toEqual(["ledger"]);
    await expect(manager.locator(".sots-chains-rule")).toHaveText("1 mandatory + both optional");
    // one of those needs an ability no hero has, so the party cannot get there, nor to the attic
    await expect(card("captain")).toHaveClass(/is-cut/u);
    await expect(manager.locator(".sots-chains-panel")).toContainText("It stops at");
    await gm.screenshot({ path: "aia-tmp/shots/chains-cut.png" });
    // the chart scrolls by itself: the view's buttons and the panel stay on screen
    for (const part of ["[data-view=list]", "[data-action=link]", "[data-action=need]:last-of-type"]) await expect(manager.locator(part).last()).toBeInViewport({ ratio: 1 });
    await manager.locator("[data-action=need][aria-label='One fewer']").click();
    await expect.poll(async () => (await held("captain")).need).toBe(1);
    await expect(card("captain")).toHaveClass(/is-good/u);
    await expect(card("scene:2")).toHaveClass(/is-good/u);

    // the drawer goes by the same rule: an optional one alone does not open it, the mandatory one with it does
    const line = pane.locator("li[data-clue=captain]");
    await expect(line).toHaveClass(/is-gated/u);
    await expect(line).toContainText("ledger");
    await pane.locator("li[data-clue=rope] [data-state=clue]").click();
    await expect(card("rope")).toContainText("Found");
    await expect(line).toHaveClass(/is-gated/u);
    await pane.locator("li[data-clue=ledger] [data-state=clue]").click();
    await expect(line).not.toHaveClass(/is-gated/u);

    // a deleted mandatory clue is not waited for, and does not count as found
    await pane.locator("li[data-clue=rope] [data-state=none]").click();
    await expect(line).toHaveClass(/is-gated/u);
    await gm.evaluate(() => /** @type {any} */ (game).items.find((/** @type {any} */ i) => i.system.key === "ledger").delete());
    await expect(manager.locator(".sots-chains-clue")).toHaveCount(4);
    await expect(line).toHaveClass(/is-gated/u);
    await expect(line).not.toContainText("ledger");
    // links are taken away where they are listed
    await row("ledger").locator("[data-action=unlink]").click();
    await expect.poll(async () => (await held("captain"))).toEqual({ by: ["rope", "knife"], must: [], need: 1, scenes: [2] });
    await manager.locator("[data-action=unlink][data-to='scene:2']").click();
    await expect.poll(async () => (await held("captain")).scenes).toEqual([]);

    // every chain again, what is said of each scene, and the list as it was
    await manager.locator(".sots-chains-panel [data-action=card]:not([data-to])").click();
    await expect(manager.locator(".sots-chains-panel")).toContainText("no clue leads there yet.");
    await manager.locator("[data-view=list]").click();
    await expect(manager.locator("tr[data-clue=captain]")).toContainText("Waits:");
    // the clue's own sheet has the same two fields
    await gm.evaluate(() => /** @type {any} */ (game).items.find((/** @type {any} */ i) => i.system.key === "captain").sheet.render({ force: true }));
    await penOn(gm.locator(".sots-clue"));
    await toPageOf(gm.locator(".sots-clue input[name='system.need']"));
    await gm.locator(".sots-clue input[name='system.need']").fill("2");
    await gm.locator(".sots-clue input[name='system.need']").press("Tab");
    await expect.poll(async () => (await held("captain")).need).toBe(2);
    await gm.locator(".sots-clue multi-select[name='system.must'] select").selectOption("knife");
    await expect.poll(async () => (await held("captain")).must).toEqual(["knife"]);
    // what players see still goes by the table's setting, until the GM says otherwise for this clue, and again after
    const shown = () => gm.evaluate(() => {
      const s = /** @type {any} */ (game).items.find((/** @type {any} */ i) => i.system.key === "captain")._source.system;
      return [s.showSkills, s.showCore];
    });
    expect(await shown()).toEqual([null, null]);
    for (const [pick, want] of /** @type {const} */ ([["false", false], ["true", true], ["", null]])) {
      await gm.locator(".sots-clue select[name='system.showSkills']").selectOption(pick);
      await expect.poll(shown).toEqual([want, null]);
    }
    await gm.screenshot({ path: "aia-tmp/shots/chains-sheet.png" });
    await gm.evaluate(async () => {
      for (const a of /** @type {any} */ (foundry).applications.instances.values()) if (a.id === "sots-extras-clue-manager" || a.document?.system?.key === "captain") await a.close();
    });
  } finally {
    await clearMade(gm, NAME, HERO);
    await gm.evaluate(async (w) => {
      const g = /** @type {any} */ (game);
      await g.scenes.get(w.active)?.activate();
      await g.settings.set("sots-extras", "stage", w.stage);
    }, was);
  }
});
