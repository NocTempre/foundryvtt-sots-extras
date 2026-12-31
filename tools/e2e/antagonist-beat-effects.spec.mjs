/**
 * The antagonist's cases of the effects a beat puts on the heroes that were
 * flaws: a loss made worse by the effect that came with it, an effect bought
 * twice or against a foe who is gone, one gone from the rules values, and a
 * card that did not follow the pools. Made up here, and deleted after.
 */
import { expect, stagePen, test } from "./fixtures.mjs";
import { drawer } from "./lf.mjs";
import { asParty, clearMade, makeAdventure } from "./made.mjs";

const NAME = "sots-extras beat effects";
const HERO = "sots-extras effects Ada";
const FOE = "sots-extras effects foe";
const blank = { how: null, rule: null, by: null, points: null, ends: null, asks: false, open: false, foe: false };
const EFFECTS = [
  { ...blank, key: "", name: "Made-up dread", icon: "icons/svg/terror.svg", stat: "moreMorale", how: "add", n: 2, lasts: "scene" },
  { ...blank, key: "", name: "Made-up insight", icon: "icons/svg/eye.svg", stat: "opensFoe", n: 2, lasts: "adventure" },
];

test("a beat's effects: what comes with a loss leaves that loss alone, and nobody pays for nothing", { tag: ["@antagonist.beat-effects.1", "@antagonist.beat-effects.7", "@antagonist.beat-effects.12", "@antagonist.beat-effects.13", "@antagonist.beat-effects.15", "@antagonist.beat-effects.16"] }, async ({ gm, player, steps }) => {
  test.setTimeout(180_000);
  const was = await gm.evaluate(() => ({ stage: /** @type {any} */ (game).settings.get("sots-extras", "stage"), active: /** @type {any} */ (game).scenes.active?.id }));
  const user = await player.evaluate(() => /** @type {any} */ (game).user.id);
  /** @type {(() => Promise<void>)|undefined} */
  let back;
  try {
    for (const h of [HERO, FOE]) await clearMade(gm, NAME, h);
    const { scenes } = await makeAdventure(gm, NAME, [{ n: 1, title: "Made-up temple", clues: [{ key: "a", text: "A made-up clue.", abilities: ["charm"] }] }]);
    const ids = await gm.evaluate(async ([scene, owner, effects, names]) => {
      const [{ setTable }, { getTable }] = await Promise.all(["rules", "table-store"].map((file) => import(new URL(`/modules/sots-extras/scripts/rules/${file}.mjs`, location.href).href)));
      const { Actor } = /** @type {any} */ (foundry).documents;
      await setTable("effects", [...getTable("effects"), ...effects]);
      const foe = await Actor.create({ name: names[1], type: "npc", system: { stats: { hitThreshold: 5, moraleThreshold: 4 } } });
      const pc = await Actor.create({ name: names[0], type: "pc", ownership: { default: 0, [owner]: 3 } });
      for (let n = 0; n < 100 && pc.items.size < 35; n++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      for (const [ability, n] of Object.entries({ Athletics: 4, Health: 9, Morale: 9, Charm: 3 })) await pc.items.getName(ability).update({ "system.max": 15, "system.rating": n, "system.pool": n });
      const at = /** @type {any} */ (game).scenes.get(scene);
      const flag = at.getFlag("sots-extras", "adventure");
      const sections = Object.values(flag.sections).map((/** @type {any} */ s, i) => (i ? s : { ...s, asks: [
        { id: "one", name: "Made-up hush", kind: "each", keys: ["athletics"], difficulty: 40, damage: "4", track: "morale", leaves: "Made-up dread" },
        { id: "two", name: "Made-up dream", kind: "buy", keys: ["charm"], need: 1, leaves: "Made-up insight", against: foe.uuid },
        { id: "three", name: "Made-up gap", kind: "each", keys: ["athletics"], difficulty: 40, leaves: "Made-up nothing" },
      ] }));
      await at.setFlag("sots-extras", "adventure", { sections });
      await at.activate();
      return { hero: String(pc.id), foe: String(foe.id) };
    }, /** @type {const} */ ([scenes[0], user, EFFECTS, [HERO, FOE]]));
    back = await asParty(gm, [ids.hero]);
    for (const page of [gm, player]) {
      await page.evaluate(() => {
        const { sidebar } = /** @type {any} */ (globalThis).ui;
        sidebar.changeTab("chat", "primary");
        sidebar.expand();
      });
    }
    await drawer(gm, "notes");
    const pane = gm.locator("#sots-extras-dashboard [data-pane=notes]");
    const card = player.locator("#sidebar #chat .chat-message:has(.sots-ask-head)").last();
    const button = card.locator('[data-sots-group-ask="0"]');
    const pool = (/** @type {string} */ name) => gm.evaluate(([id, item]) => Number(/** @type {any} */ (game).actors.get(id).items.getName(item).system.pool), /** @type {const} */ ([ids.hero, name]));
    const post = async (/** @type {number} */ i, /** @type {string} */ title) => {
      await pane.locator("[data-ask-do=post]").nth(i).click();
      await expect(card.locator(".sots-ask-head")).toHaveText(title);
    };

    steps.step("the loss of the failed test itself is not raised by the effect that comes with it", async () => {
      await post(0, "Made-up hush");
      await button.click();
      await expect(card).toContainText("Made-up dread +2");
      await gm.locator("#sidebar #chat .chat-message [data-sots-apply=morale]").last().click();
      await expect.poll(() => pool("Morale")).toBeLessThan(9);
      expect(await pool("Morale")).toBe(5);
    });

    steps.step("a card says each may pay, and follows the pool", async () => {
      await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Charm").update({ "system.pool": 0 }), ids.hero);
      await post(1, "Made-up dream");
      await expect(card).toContainText("Any hero may pay 1 Charm for Made-up insight.");
      await expect(card).toContainText("nothing to do it with");
      await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Charm").update({ "system.pool": 3 }), ids.hero);
      await expect(button).toBeVisible();
    });

    steps.step("what a hero has already is not sold to them again", async () => {
      await button.click();
      await expect.poll(() => pool("Charm")).toBe(2);
      await pane.locator("[data-ask-do=post]").nth(1).click();
      await expect(card).toContainText("has it already");
      await expect(button).toHaveCount(0);
    }, { needs: ["a card says each may pay, and follows the pool"] });

    steps.step("with the foe gone nobody pays, and the GM is told", async () => {
      await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).effects.contents.find((/** @type {any} */ e) => e.name.startsWith("Made-up insight")).delete(), ids.hero);
      await expect(button).toBeVisible();
      await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).delete(), ids.foe);
      await button.click();
      await expect(gm.locator("#notifications")).toContainText("which foe");
      expect(await pool("Charm")).toBe(2);
    }, { needs: ["what a hero has already is not sold to them again"] });

    steps.step("an effect gone from the rules values shows as gone in the editor", async () => {
      await stagePen(gm);
      await expect(pane.locator("fieldset[data-ask=three] [data-ask-set=leaves] option:checked")).toHaveText("Gone from the rules values");
      await stagePen(gm, false);
    });
    await steps.play();
  } finally {
    await back?.();
    await gm.evaluate(async ([{ stage, active }, names, people]) => {
      const g = /** @type {any} */ (game);
      const [{ setTable }, { getTable }] = await Promise.all(["rules", "table-store"].map((file) => import(new URL(`/modules/sots-extras/scripts/rules/${file}.mjs`, location.href).href)));
      await setTable("effects", getTable("effects").filter((/** @type {any} */ r) => !names.includes(r.name)));
      await g.settings.set("sots-extras", "stage", stage);
      // the heroes go first: a scene that changes ends their effects, and would write to someone gone
      for (const x of g.actors.filter((/** @type {any} */ y) => people.includes(y.name))) await x.delete();
      if (active) await g.scenes.get(active)?.activate();
    }, /** @type {const} */ ([was, EFFECTS.map((e) => e.name), [HERO, FOE]]));
    for (const h of [HERO, FOE]) await clearMade(gm, NAME, h);
  }
});
