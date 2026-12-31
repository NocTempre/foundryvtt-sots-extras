/**
 * What an item does to a hero's ranks and points: the list on its window filled
 * in by hand, and then what the sheet, the clues, the spend board, Repute and a
 * use of it make of that. Made-up items and values; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";
import { undoLine } from "./undo-line.mjs";

const SHOTS = "aia-tmp/shots/item-ranks";
const gear = (/** @type {string} */ name, /** @type {any[]} */ ranks = [], fields = {}) => ({ name, type: "equipment", system: { categoryId: "sorcerous", fields }, flags: { "sots-extras": { ranks } } });
const blade = (/** @type {string} */ name, /** @type {any[]} */ ranks) => ({ name, type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", tracks: ["health"] }, flags: { "sots-extras": { ranks } } });
const CROWN = [{ kind: "counts", from: "nobility", to: "servility", n: 1 }, { kind: "repute", from: "", to: "", n: -2 }];
const MIRROR = [{ kind: "spends", from: "group:Social", to: "prophecy", n: 1 }];

/**
 * @param {import("@playwright/test").Page} gm
 * @param {import("@playwright/test").Page} player
 * @param {any[]} items
 */
async function begin(gm, player, items) {
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras item ranks", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Nobility: 2, Servility: 1, Charm: 2, Vigilance: 1 }, flags: { "sots-extras": { sheet: { wealth: 4 } } }, items },
  ]);
  for (const page of [gm, player]) await page.setViewportSize({ width: 1366, height: 768 });
  await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "rules", {}));
  await player.locator('#sidebar-tabs [data-tab="chat"]').click();
  const id = ids.actors.hero;
  const sheet = player.locator(".sots-hero").first();
  const row = (/** @type {string} */ name) => sheet.locator(".sots-row", { has: player.locator(".sots-name", { hasText: name }) }).first();
  const line = (/** @type {string} */ name) => sheet.locator("[data-gear]", { has: player.locator(`input[value="${name}"]`) });
  return {
    ids,
    id,
    sheet,
    row,
    line,
    roll: player.locator(".sots-roll-dialog"),
    pool: (/** @type {string} */ name) => gm.evaluate(([i, n]) => /** @type {any} */ (game).actors.get(i).items.getName(n).system.pool, /** @type {const} */ ([id, name])),
    // an Undo puts back a thing never used as it was: with no count at all
    flag: (/** @type {string} */ name, /** @type {string} */ key) => gm.evaluate(([i, n, k]) => /** @type {any} */ (game).actors.get(i).items.getName(n).getFlag("sots-extras", k) ?? (k === "used" ? 0 : undefined), /** @type {const} */ ([id, name, key])),
    open: () => player.evaluate((i) => /** @type {any} */ (game).actors.get(i).sheet.render({ force: true, position: { left: 60, top: 10, width: 900, height: 740 } }), id),
    tab: (/** @type {string} */ name) => sheet.locator(`[data-action=tab][data-tab=${name}]`).first().click(),
    /** What the clues are checked against, on the GM's side. */
    ratings: () => gm.evaluate(async (i) => {
      const { heroes } = await import(new URL("/modules/sots-extras/scripts/dashboard/table-heroes.mjs", location.href).href);
      return heroes().find((/** @type {any} */ h) => h.id === i)?.ratings;
    }, id),
    async turn(/** @type {string} */ name, on = true) {
      await line(name).locator("[data-action=turnOn]").first().click();
      await expect(line(name).locator("[data-action=turnOn]").first()).toHaveAttribute("aria-pressed", String(on));
    },
  };
}

test("the list on an item is filled in by hand, and does what the same rows already filled in do", async ({ gm, player }) => {
  const at = await begin(gm, player, [gear("Paper crown"), gear("Tin crown", CROWN), blade("Mirror spade", [])]);
  const { ids, id, flag } = at;
  const window = async (/** @type {string} */ name) => {
    await gm.evaluate(([i, n]) => /** @type {any} */ (game).actors.get(i).items.getName(n).sheet.render({ force: true, position: { left: 60, top: 20 } }), /** @type {const} */ ([id, name]));
    const box = gm.locator(".application", { has: gm.locator(".sots-ranks") }).last().locator(".sots-ranks");
    await expect(box).toBeVisible();
    return box;
  };
  const field = (/** @type {import("@playwright/test").Locator} */ box, /** @type {number} */ n, /** @type {string} */ name) => box.locator(`[data-ranks-row="${n}"] [data-ranks-field="${name}"]`);
  try {
    const box = await window("Paper crown");
    await expect(box.locator("[data-ranks-row]")).toHaveCount(0);
    await box.locator("[data-ranks-add]").click();
    await field(box, 0, "from").selectOption("nobility");
    await expect.poll(async () => (await flag("Paper crown", "ranks"))?.[0]?.from).toBe("nobility");
    await field(box, 0, "to").selectOption("servility");
    await expect.poll(async () => (await flag("Paper crown", "ranks"))?.[0]?.to).toBe("servility");
    await box.locator("[data-ranks-add]").click();
    await field(box, 1, "kind").selectOption("repute");
    // a row asks only what its kind needs
    await expect(box.locator('[data-ranks-row="1"] [data-ranks-field]')).toHaveCount(2);
    await field(box, 1, "n").fill("-2");
    await field(box, 1, "n").press("Tab");
    await expect.poll(() => flag("Paper crown", "ranks")).toEqual(await flag("Tin crown", "ranks"));
    await gm.screenshot({ path: `${SHOTS}/item.png` });
    // reordered, and one taken off again
    await box.locator('[data-ranks-row="1"] .sots-ranks-handle').dragTo(box.locator('[data-ranks-row="0"]'));
    await expect.poll(async () => (await flag("Paper crown", "ranks")).map((/** @type {any} */ r) => r.kind)).toEqual(["repute", "counts"]);
    await box.locator('[data-ranks-row="0"] [data-ranks-remove]').click();
    await expect.poll(async () => (await flag("Paper crown", "ranks")).length).toBe(1);
    await gm.evaluate(([i]) => /** @type {any} */ (game).actors.get(i).items.getName("Paper crown").sheet.close(), /** @type {const} */ ([id]));

    // a weapon has the same list, and a whole group may be picked
    const other = await window("Mirror spade");
    await other.locator("[data-ranks-add]").click();
    await field(other, 0, "kind").selectOption("spends");
    await expect.poll(async () => (await flag("Mirror spade", "ranks"))?.[0]?.kind).toBe("spends");
    await field(other, 0, "from").selectOption("group:Social");
    await expect.poll(async () => (await flag("Mirror spade", "ranks"))?.[0]?.from).toBe("group:Social");
    await field(other, 0, "to").selectOption("prophecy");
    await expect.poll(() => flag("Mirror spade", "ranks")).toEqual(MIRROR);
    await gm.screenshot({ path: `${SHOTS}/weapon.png` });
    await gm.evaluate(([i]) => /** @type {any} */ (game).actors.get(i).items.getName("Mirror spade").sheet.close(), /** @type {const} */ ([id]));
  } finally {
    await strikeFight(gm, player, ids);
  }
});

test("ranks, points and Repute follow what a hero carries and has turned on, and are their own again without it", { tag: ["@core.142.14", "@core.145.11"] }, async ({ gm, player }) => {
  const at = await begin(gm, player, [gear("Tin crown", CROWN), gear("Odd glove", [{ kind: "rank", from: "", to: "liars-tell", n: 1 }]), blade("Mirror spade", MIRROR), gear("Cracked marble", [{ kind: "points", from: "", to: "ridiculous-luck", n: 2 }], { wealth: 3 })]);
  const { ids, id, sheet, row, line, roll, pool, flag, ratings, open, tab, turn } = at;
  const spend = async (/** @type {string} */ name) => {
    await expect(roll).toHaveCount(0);
    await player.evaluate(async ([i, n]) => {
      const { spendInvestigative } = await import(new URL("/modules/sots-extras/scripts/sheet/spend-board.mjs", location.href).href);
      void spendInvestigative(/** @type {any} */ (game).actors.get(i).items.getName(n), { board: true });
    }, /** @type {const} */ ([id, name]));
    await expect(roll).toBeVisible();
  };
  const ok = async () => {
    await roll.locator("button[data-action=ok]").click();
    await expect(roll).toHaveCount(0);
  };
  const said = (/** @type {string} */ text) => player.locator("#sidebar .chat-message", { hasText: text }).last();
  try {
    await open();
    expect(await ratings()).toMatchObject({ "nobility": 2, "servility": 1, "liars-tell": 1 });
    await tab("inventory");
    // only what would make the hero someone else is turned on: the rest of the list counts as it is
    for (const name of ["Odd glove", "Mirror spade", "Cracked marble"]) await expect(line(name).locator("[data-action=turnOn]")).toHaveCount(0);
    await turn("Tin crown");
    await player.screenshot({ path: `${SHOTS}/gear.png` });

    // the marks on the sheet, and what a clue asks for
    await tab("abilities");
    await expect(row("Nobility").locator(".sots-as")).toHaveText("as Servility");
    await expect(row("Liar’s Tell").locator(".sots-pip.is-lent")).toHaveCount(1);
    await expect(sheet.locator("[data-application-part=effects]")).toContainText("Tin crown: Nobility as Servility, low Repute 2");
    await row("Trustworthy").scrollIntoViewIfNeeded();
    await player.screenshot({ path: `${SHOTS}/abilities.png` });
    expect(await ratings()).toMatchObject({ "nobility": 0, "servility": 3, "liars-tell": 1 });

    // a point of what counts as another says so, and Undo gives that same point back
    await spend("Nobility");
    await expect(roll).toContainText("Servility, by Tin crown");
    await ok();
    await expect(said("as Servility, by Tin crown")).toContainText("hero spends 1 point of Nobility");
    await expect.poll(() => pool("Nobility")).toBe(1);
    await undoLine(gm, said("as Servility, by Tin crown"));
    await expect.poll(() => pool("Nobility")).toBe(2);
    expect(await pool("Servility")).toBe(1);

    // any Social point may be spent as another ability's; one of another group may not
    await spend("Vigilance");
    await expect(roll.locator("[name=as]")).toHaveCount(0);
    await roll.locator('[data-action="close"]').click();
    await spend("Charm");
    await roll.locator("[data-switch]", { hasText: "Prophecy, by Mirror spade" }).click();
    await player.screenshot({ path: `${SHOTS}/spend.png` });
    await ok();
    await expect(said("as Prophecy, by Mirror spade")).toContainText("hero spends 1 point of Charm");
    await expect.poll(() => pool("Charm")).toBe(1);

    // the crown's Repute, whatever the hero's life
    await tab("lifestyle");
    await expect(sheet.locator(".sots-life")).toContainText("By Tin crown");
    await player.screenshot({ path: `${SHOTS}/repute.png` });

    // a use pays with the item; its Undo gives the use back, and Wealth given away recharges it
    await tab("inventory");
    await line("Cracked marble").locator("[data-action=use]").click();
    await expect(roll).toContainText("Ridiculous Luck");
    await player.screenshot({ path: `${SHOTS}/use.png` });
    await ok();
    await expect.poll(() => flag("Cracked marble", "used")).toBe(1);
    await expect(said("uses Cracked marble")).toContainText("as 2 points of Ridiculous Luck");
    expect(await pool("Ridiculous Luck")).toBe(0);
    await undoLine(gm, said("uses Cracked marble"));
    await expect.poll(() => flag("Cracked marble", "used")).toBe(0);
    await line("Cracked marble").locator("[data-action=use]").click();
    await ok();
    await expect.poll(() => flag("Cracked marble", "used")).toBe(1);
    await line("Cracked marble").locator("[data-action=recharge]").click();
    await expect.poll(() => flag("Cracked marble", "used")).toBe(0);
    expect(await gm.evaluate((i) => Number(/** @type {any} */ (game).actors.get(i).getFlag("sots-extras", "sheet").wealth), id)).toBe(1);

    // off again, only what lasts is left
    await turn("Tin crown", false);
    expect(await ratings()).toMatchObject({ "nobility": 2, "servility": 1, "liars-tell": 1 });
    await tab("abilities");
    await expect(sheet.locator(".sots-as")).toHaveCount(0);
    await expect(sheet.locator(".sots-pip.is-lent")).toHaveCount(1);
  } finally {
    await strikeFight(gm, player, ids);
  }
});
