/**
 * What a piece of gear does when its box on the Gear list is pressed: cover on
 * its own tokens, an effect on the hero after a test and on a target, a fire
 * on the GM's Hazards window. Made-up things; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

const SHOTS = "aia-tmp/shots/item-effects";
const gear = (/** @type {string} */ name, /** @type {string} */ categoryId, /** @type {any} */ fields, /** @type {any[]} */ ranks = []) => ({ name, type: "equipment", system: { categoryId, fields }, flags: { "sots-extras": { ranks: ranks.map((r) => ({ from: "", to: "", n: 1, ...r })) } } });

test("a box on a piece of gear says what it does, and a press does it", { tag: ["@core.137.5"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras item effects", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Athletics: 6, Stealth: 6, Health: 10, Morale: 8 }, system: { stats: { hitThreshold: 3 } } },
    { key: "hound", name: "Hound", type: "npc", system: { stats: { hitThreshold: 3 }, resources: { health: { min: -12, value: 9, max: 9 } } } },
  ]);
  const hero = ids.actors.hero;
  const sheet = player.locator(".sots-hero").first();
  const line = (/** @type {string} */ name) => sheet.locator("[data-gear]", { has: player.locator(`input[value="${name}"]`) });
  const used = (/** @type {string} */ name) => gm.evaluate(([id, n]) => Number(/** @type {any} */ (game).actors.get(id).items.getName(n).getFlag("sots-extras", "used") ?? 0), /** @type {const} */ ([hero, name]));
  const cover = () => gm.evaluate(async (id) => {
    const { nowOf } = await import(new URL("/modules/sots-extras/scripts/rules/effects.mjs", location.href).href);
    return Number(nowOf(/** @type {any} */ (game).actors.get(id)).cover?.health ?? 0);
  }, hero);
  try {
    // the rules' numbers and two effects of the test's own: a world without a book has none
    const row = { icon: "", rule: null, lasts: "scene", by: null, points: null, ends: null, asks: false, open: false, foe: false };
    const [mine, theirs] = ["madeupDisguise", "madeupScent"];
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), { coverMost: 3, coverHealth: 1, gearFire: 2, tables: { burns: [
      { name: "Made-up pitch", difficulty: 4, rounds: "5" },
      { key: "madeupTar", name: "Made-up tar", difficulty: 6, rounds: "2", modifier: 3 },
    ], effects: [
      { ...row, key: mine, name: "Made-up disguise", stat: "armor", how: "add", n: 2 },
      { ...row, key: theirs, name: "Made-up scent", stat: "hitThreshold", how: "less", n: 1 },
    ] } });
    await gm.evaluate(([id, items]) => /** @type {any} */ (game).actors.get(id).createEmbeddedDocuments("Item", items), /** @type {const} */ ([hero, [
      gear("Turtle lid", "protective", { armor: 1, meets: true }, [{ kind: "opens", what: "cover" }, { kind: "points", to: "intimidation" }]),
      gear("Straw beard", "general", {}, [{ kind: "self", what: mine, test: "stealth" }]),
      gear("Sour bait", "general", { uses: 2 }, [{ kind: "target", what: theirs }]),
      gear("Hot jar", "general", { uses: 1 }, [{ kind: "opens", what: "burn", fire: "madeupTar" }]),
    ]]));
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true, position: { left: 60, top: 10, width: 900, height: 740 } }), hero);
    await sheet.locator("[data-action=tab][data-tab=inventory]").first().click();

    // cover: the token pressed is how strong it is, and the last one pressed again takes one off
    const tokens = line("Turtle lid").locator("[data-action=cover]");
    await expect(tokens).toHaveCount(3);
    await tokens.nth(1).click();
    await expect.poll(cover).toBe(2);
    await expect(tokens.and(player.locator(".filled"))).toHaveCount(2);
    await sheet.screenshot({ path: `${SHOTS}/gear.png` });
    await tokens.nth(1).click();
    await expect.poll(cover).toBe(1);
    await tokens.nth(0).click();
    await expect.poll(cover).toBe(0);

    // nobody targeted: nothing is used
    await player.evaluate(() => {
      for (const x of /** @type {any} */ (globalThis).canvas.tokens.placeables) x.setTarget(false, { releaseOthers: true });
    });
    await line("Sour bait").locator("[data-action=use][data-row]").click();
    await expect(player.locator("#notifications")).toContainText(/target/iu);
    expect(await used("Sour bait")).toBe(0);
    await player.evaluate((uuid) => {
      for (const x of /** @type {any} */ (globalThis).canvas.tokens.placeables) if (x.document.uuid === uuid) x.setTarget(true, { releaseOthers: true });
    }, ids.tokens.hound);
    await line("Sour bait").locator("[data-action=use][data-row]").click();
    await expect.poll(() => used("Sour bait")).toBe(1);
    const said = player.locator("#sidebar .chat-message", { hasText: "Sour bait" }).last();
    await expect(said).toContainText("Hound");
    await gm.locator("#sidebar .chat-message", { hasText: "Sour bait" }).last().getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => used("Sour bait")).toBe(0);

    // the beard: its test first, and what it puts on once that is passed
    await line("Straw beard").locator("[data-action=use][data-row]").click();
    const roll = player.locator(".sots-roll-dialog");
    await expect(roll).toContainText("Stealth");
    await roll.locator("[name=difficulty]").fill("1");
    await roll.locator("button[data-action=ok]").click();
    await expect(player.locator("#sidebar .chat-message", { hasText: "Straw beard" }).last()).toBeVisible();

    // the jar: the GM's own window opens, with its name in it
    await line("Hot jar").locator("[data-action=use][data-row]").click();
    const hazards = gm.locator(".sots-hazard-dialog");
    await expect(hazards).toBeVisible();
    // a row kept from before the table had keys has one to be picked by
    expect(await gm.evaluate(async () => {
      const { getTable } = await import(new URL("/modules/sots-extras/scripts/rules/table-store.mjs", location.href).href);
      return getTable("burns").map((/** @type {any} */ r) => r.key);
    })).toEqual(["burns1", "madeupTar"]);
    // it burns as the row it names, wherever that stands in the table
    await expect(hazards.locator("[name=goes] option:checked")).toContainText("Made-up tar");
    await expect(hazards.locator("[name=goesRounds]")).toHaveValue("2");
    await expect(hazards.locator("[name=modifier]")).toHaveValue("3");
    await gm.screenshot({ path: `${SHOTS}/hazards.png` });
    await hazards.locator('[data-action="close"]').click();
    await expect.poll(() => used("Hot jar")).toBe(1);
  } finally {
    await strikeFight(gm, player, ids);
  }
});
