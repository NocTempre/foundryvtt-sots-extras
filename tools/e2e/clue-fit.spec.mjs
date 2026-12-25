/**
 * Who a clue goes to: the GM's drawer names the heroes who can find it with
 * their rank in what finds it, the highest rank first and a General ability
 * after every rank, and how many clues each has found. The pick stays the
 * GM's. Everything the spec made is deleted after.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { drawer } from "./lf.mjs";
import { asParty, clearMade, makeAdventure } from "./made.mjs";

const NAME = "sots-extras fit adventure";
const FACTION = "sots-extras fit faction";
// in the party's order; Charm's and Taunt's ranks and what is left of Charm, Stealth's rating, the Ally's rank
const HEROES = [
  { name: "sots-extras fit Ada", charm: 1, left: 1, taunt: 0, stealth: 0, ally: 0 },
  { name: "sots-extras fit Bo", charm: 3, left: 1, taunt: 1, stealth: 0, ally: 0 },
  { name: "sots-extras fit Cy", charm: 0, left: 0, taunt: 0, stealth: 8, ally: 0 },
  { name: "sots-extras fit Di", charm: 1, left: 0, taunt: 0, stealth: 0, ally: 2 },
];
const [ADA, BO, CY, DI] = HEROES.map((h) => h.name);

test("the best fitting hero comes first, with their rank, and the GM sees who has found little", { tag: ["@core.51.5"] }, async ({ gm }) => {
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { stage: g.settings.get("sots-extras", "stage"), dashboard: g.settings.get("sots-extras", "dashboard"), active: g.scenes.active?.id };
  });
  fs.mkdirSync("aia-tmp/shots", { recursive: true });
  const clean = async () => {
    for (const h of HEROES) await clearMade(gm, NAME, h.name);
    await gm.evaluate(async (name) => {
      for (const j of /** @type {any} */ (game).journal.filter((/** @type {any} */ x) => x.name === name)) await j.delete();
    }, FACTION);
  };
  let unparty = () => Promise.resolve();
  try {
    await clean();
    const faction = await gm.evaluate(async (name) => (await /** @type {any} */ (foundry).documents.JournalEntry.create({ name })).uuid, FACTION);
    const made = await makeAdventure(gm, NAME, [{ n: 1, title: "Made-up quay", clues: [
      { key: "one", text: "A made-up smile.", abilities: ["charm"] },
      { key: "any", text: "A made-up back way in.", abilities: ["charm", "stealth"], allegiances: [faction] },
      { key: "both", text: "A made-up quarrel.", abilities: ["charm", "taunt"], together: true },
      { key: "none", text: "A made-up rune.", abilities: ["spirit-sight"] },
    ] }]);
    const ids = await gm.evaluate(async ([heroes, uuid]) => {
      const out = [];
      for (const h of /** @type {any[]} */ (heroes)) {
        const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name: h.name, type: "pc" });
        for (let n = 0; n < 100 && pc.items.size < 35; n++) {
          await new Promise((r) => {
            setTimeout(r, 100);
          });
        }
        await pc.items.getName("Charm").update({ "system.rating": h.charm, "system.pool": h.left });
        await pc.items.getName("Taunt").update({ "system.rating": h.taunt, "system.pool": h.taunt });
        await pc.items.getName("Stealth").update({ "system.rating": h.stealth, "system.pool": h.stealth });
        await pc.items.getName("Spirit Sight").update({ "system.rating": 0, "system.pool": 0 });
        if (h.ally) await pc.setFlag("sots-extras", "sheet", { allegiances: [{ id: "a", name: "faction", uuid, side: "for", rating: h.ally, pool: h.ally, unranked: 0 }] });
        out.push(pc.id);
      }
      return out;
    }, /** @type {const} */ ([HEROES, faction]));
    unparty = await asParty(gm, ids);
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), made.scenes[0]);
    await drawer(gm, "clues");
    const pane = gm.locator("#sots-extras-dashboard [data-pane=clues]");
    const row = (/** @type {string} */ key) => pane.locator(`li[data-clue=${key}]`);
    const hero = (/** @type {string} */ key, /** @type {string} */ name) => row(key).locator(".sots-clue-finder", { hasText: name });

    // the highest rank first, the party's order where they are level
    await expect(row("one").locator(".sots-clue-finder")).toContainText([BO, ADA, DI]);
    await expect(hero("one", BO), "the rank, whatever is spent of it").toHaveText(`${BO} 3`);
    await expect(hero("one", DI)).toHaveText(`${DI} 1`);
    await expect(row("one").locator(".sots-pip")).toHaveCount(0);
    // a rank before a General ability however high, each named
    await expect(row("any").locator(".sots-clue-finder")).toContainText([BO, DI, ADA, CY]);
    await expect(hero("any", DI)).toContainText("faction");
    await expect(hero("any", CY)).toContainText("Stealth 8");
    // needed together: each hero with every part they have
    await expect(hero("both", BO)).toContainText("Charm 3");
    await expect(hero("both", BO)).toContainText("Taunt 1");
    await expect(row("none").locator(".sots-clue-sub")).toContainText("no one here");
    // nobody is picked for the GM
    await expect(pane.locator("[data-action=look][aria-pressed=true]")).toHaveCount(0);

    // who has found what, once for each hero, a clue's finder kept in what the row opens to
    const pick = (/** @type {number} */ i) => pane.locator(`[data-action=look][data-hero="${ids[i]}"]`);
    await expect(pick(1)).toHaveAttribute("aria-description", /: 0$/u);
    await expect(pick(1).locator("b")).toHaveCount(0);
    await gm.screenshot({ path: "aia-tmp/shots/clue-fit.png" });
    await pick(1).click();
    await row("one").locator("[data-state=clue]").click();
    await expect(pick(1).locator("b")).toHaveText("1");
    await expect(pick(0).locator("b")).toHaveCount(0);
    await expect(row("one").locator(".sots-clue-finder")).toHaveCount(0);
    await row("one").locator("[data-action=clueRead]").click();
    await expect(row("one").locator(".sots-clue-read .sots-clue-finder")).toHaveCount(3);
    const wide = await pane.locator(".sots-screen-scroll").evaluate((e) => e.scrollWidth - e.clientWidth);
    expect(wide, "nothing runs out of the drawer").toBeLessThanOrEqual(0);
    await gm.screenshot({ path: "aia-tmp/shots/clue-fit-found.png" });
  } finally {
    await unparty();
    await clean();
    await gm.evaluate(async (w) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "stage", w.stage);
      await g.settings.set("sots-extras", "dashboard", w.dashboard);
      if (w.active) await g.scenes.get(w.active)?.activate();
    }, was);
  }
});
