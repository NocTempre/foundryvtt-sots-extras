/**
 * A roll's card gives back the points the roll took, with made-up values: a
 * hero's test paid from two abilities, an attack whose damage was applied, a
 * foe's own pool, a roll the GM deletes, and points spent on more damage. The
 * roll stays as it fell, and nothing comes back twice. All it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";
import { undoLine } from "./undo-line.mjs";

const SHOTS = "aia-tmp/shots/roll-undo";
const RULES = { attackSpendBonus: 3, spendDice: 1 };

test("a roll's points go back where they came from, once", async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const track = { min: -12, value: 30, max: 30 };
  const ids = await stageFight(gm, player, "sots-extras refund check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { "Athletics": 8, "Warfare": 8, "Tactics of Death": 3 }, system: { stats: { hitThreshold: 4 } } },
    { key: "brute", name: "brute", type: "npc", system: { resources: { health: track, morale: track } }, flags: { "sots-extras": { foe: { pools: [{ id: "own", name: "Spite", value: 6, max: 6 }] } } } },
  ]);
  const dialog = player.locator(".sots-roll-dialog");
  const pool = (/** @type {string} */ name) => gm.evaluate(([id, n]) => /** @type {any} */ (game).actors.get(id).items.getName(n).system.pool, [ids.actors.hero, name]);
  const spite = () => gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.getFlag("sots-extras", "foe").pools[0].value, ids.tokens.brute);
  const open = (/** @type {string} */ name) => player.evaluate(async ([id, name]) => {
    const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
    void rollTest(/** @type {any} */ (game).actors.get(id).items.getName(name), { board: true });
  }, [ids.actors.hero, name]);
  const last = () => gm.evaluate(() => /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.getFlag("sots-extras", "undo")?.roll)?.id);
  /** @type {string|undefined} the card before the roll just made: the points go before the new one is there */
  let before;
  const go = async () => {
    before = await last();
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
  };
  const latest = async (/** @type {import("@playwright/test").Page} */ page) => {
    await expect.poll(async () => {
      const id = await last();
      return Boolean(id) && id !== before;
    }).toBe(true);
    const id = await last();
    return page.locator(`#sidebar .chat-message[data-message-id="${id}"]`);
  };
  const total = (/** @type {import("@playwright/test").Locator} */ card) => card.getAttribute("data-message-id").then((id) => gm.evaluate((id) => /** @type {any} */ (game).messages.get(id).rolls[0].total, id));
  try {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules").spendDice)).toBe(1);

    // a test paid from its own ability: the GM gives the points back, and the roll stays
    await open("Athletics");
    await dialog.locator("[name=spend]").fill("3");
    await go();
    await expect.poll(() => pool("Athletics")).toBe(5);
    const card = await latest(player);
    const fell = await total(card);
    await card.screenshot({ path: `${SHOTS}/before.png` });
    // spent again meanwhile: only this roll's own three come back
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Athletics").update({ "system.pool": 4 }), ids.actors.hero);
    await undoLine(gm, card, "Undo the points");
    await expect(card).toContainText("The points are back; the roll stays.");
    await card.screenshot({ path: `${SHOTS}/after.png` });
    expect(await pool("Athletics")).toBe(7);
    expect(await total(card)).toBe(fell);
    await expect(card.getByRole("button", { name: "Undo the points" })).toHaveCount(0);

    // that roll deleted gives nothing twice; one with its points still spent gives them back, no higher than the rating
    await gm.evaluate((id) => /** @type {any} */ (game).messages.get(id).delete(), await card.getAttribute("data-message-id"));
    await open("Athletics");
    await dialog.locator("[name=spend]").fill("2");
    await go();
    await expect.poll(() => pool("Athletics")).toBe(5);
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Athletics").update({ "system.pool": 7 }), ids.actors.hero);
    const gone = await (await latest(player)).getAttribute("data-message-id");
    await gm.evaluate((id) => /** @type {any} */ (game).messages.get(id).delete(), gone);
    await expect.poll(() => pool("Athletics")).toBe(8);

    // an attack paid from two abilities, its damage applied: the damage goes back first
    await aimAt(player, ids.tokens.brute);
    await open("Warfare");
    await dialog.locator("[name=spend]").fill("6");
    const more = dialog.locator("[name=point]");
    await dialog.locator("[data-shows=point]").click();
    await more.selectOption({ index: 1 });
    await go();
    await expect.poll(() => pool("Warfare")).toBe(2);
    expect(await pool("Tactics of Death")).toBe(2);
    const hit = await latest(gm);
    await hit.locator("[data-sots-apply]").first().click();
    await expect(hit).toContainText("Take its damage back to undo the points.");
    await hit.screenshot({ path: `${SHOTS}/applied.png` });
    await hit.locator("[data-sots-undo]").first().click();
    await hit.getByRole("button", { name: "Undo the points" }).click();
    await expect(hit).toContainText("The points are back; the roll stays.");
    expect(await pool("Warfare")).toBe(8);
    expect(await pool("Tactics of Death")).toBe(3);

    // a roll deleted while its damage stands gives nothing, and nor does a chat that is cleared
    const strike = async () => {
      await open("Warfare");
      await dialog.locator("[name=spend]").fill("3");
      await go();
      await expect.poll(() => pool("Warfare")).toBe(5);
      return latest(gm);
    };
    const refill = async () => {
      await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Warfare").update({ "system.pool": 8 }), ids.actors.hero);
      // the player rolls from their own copy
      await expect.poll(() => player.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Warfare").system.pool, ids.actors.hero)).toBe(8);
    };
    const struck = await strike();
    await struck.locator("[data-sots-apply]").first().click();
    await expect(struck).toContainText("Take its damage back to undo the points.");
    await gm.evaluate((id) => /** @type {any} */ (game).messages.get(id).delete(), await struck.getAttribute("data-message-id"));
    await gm.waitForTimeout(1500);
    expect(await pool("Warfare")).toBe(5);
    await refill();
    await strike();
    await gm.evaluate(() => /** @type {any} */ (foundry).documents.ChatMessage.deleteDocuments([], { deleteAll: true }));
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).messages.size)).toBe(0);
    await gm.waitForTimeout(1500);
    expect(await pool("Warfare")).toBe(5);
    await refill();

    // a foe's own points: the GM's to give back, and nothing a player sees
    await aimAt(gm, ids.tokens.hero);
    await gm.evaluate(async (uuid) => {
      const { rollFoeAttack } = await import(new URL("/modules/sots-extras/scripts/sheet/foe-rolls.mjs", location.href).href);
      void rollFoeAttack({ actor: /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor, name: "Club", ability: "warfare", bonus: 1, tracks: ["health"], board: true });
    }, ids.tokens.brute);
    const board = gm.locator(".sots-roll-dialog");
    await board.locator("[name=spend]").fill("2");
    await board.locator("button[data-action=ok]").click();
    await expect.poll(spite).toBe(4);
    // the points go before the card is there
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).messages.size)).toBe(1);
    const club = await latest(gm);
    await expect((await latest(player)).getByRole("button", { name: "Undo the points" })).toHaveCount(0);
    await club.getByRole("button", { name: "Undo the points" }).click();
    await expect.poll(spite).toBe(6);
    await expect(await latest(player)).not.toContainText("The points are back");
  } finally {
    await gm.evaluate(() => {
      for (const x of [.../** @type {any} */ (game).user.targets]) x.setTarget(false, { releaseOthers: false });
    });
    await strikeFight(gm, player, ids);
  }
});

test("points that pay for something come back with it, until it has been used", async ({ gm, player }) => {
  const track = { min: -12, value: 30, max: 30 };
  const ids = await stageFight(gm, player, "sots-extras refund buys", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { "Corruption": 6, "Forgotten Lore": 4 } },
    { key: "brute", name: "brute", type: "npc", system: { resources: { health: track, morale: track } } },
  ]);
  const dialog = player.locator(".sots-roll-dialog");
  const pool = (/** @type {string} */ name) => gm.evaluate(([id, n]) => /** @type {any} */ (game).actors.get(id).items.getName(n).system.pool, [ids.actors.hero, name]);
  const cast = (/** @type {"castCurse"|"drawGlyph"} */ what) => player.evaluate(async ([id, what]) => {
    const curses = await import(new URL("/modules/sots-extras/scripts/rules/curses.mjs", location.href).href);
    void curses[what](/** @type {any} */ (game).actors.get(id).items.getName("Corruption"));
  }, [ids.actors.hero, what]);
  const go = async () => {
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
  };
  const count = (/** @type {string} */ flag) => gm.evaluate((flag) => /** @type {any} */ (game).messages.contents.filter((/** @type {any} */ m) => m.getFlag("sots-extras", flag)).length, flag);
  /** The latest line whose Undo gives points back. */
  const undo = async () => {
    const id = await gm.evaluate(() => /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.getFlag("sots-extras", "undo"))?.id);
    await gm.locator(`#sidebar .chat-message[data-message-id="${id}"]`).getByRole("button", { name: "Undo" }).click();
  };
  const glyph = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.filter((/** @type {any} */ i) => i.system.categoryId === "glyph").map((/** @type {any} */ i) => i.system.fields.lasts), ids.actors.hero);
  const wards = () => gm.evaluate((id) => Object.values(/** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "wards") ?? {}).map((/** @type {any} */ w) => w.left), ids.actors.hero);
  try {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), { glyphDisarm: 4, wardDivisor: 2, tables: { wards: [{ uses: 2, band: null, most: null }], curse: [{ name: "In the dark", points: -1 }] } });
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules").glyphDisarm)).toBe(4);
    const [curses, choices] = [await count("curse"), await count("corruption")];

    // a curse: its card goes, and what the Corruption asked goes with it
    await cast("castCurse");
    await dialog.locator("[name=points]").fill("2");
    await go();
    await expect.poll(() => count("curse")).toBe(curses + 1);
    expect(await pool("Corruption")).toBe(4);
    await undo();
    await expect.poll(() => pool("Corruption")).toBe(6);
    await expect.poll(() => count("curse")).toBe(curses);
    await expect.poll(() => count("corruption")).toBe(choices);

    // a glyph that outlasts the adventure: the point for that comes back alone, then the glyph's own
    await cast("drawGlyph");
    await dialog.locator("[name=points]").fill("3");
    await dialog.locator("[name=lasts]").check();
    await go();
    await expect.poll(glyph).toEqual([true]);
    await expect.poll(() => pool("Corruption")).toBe(3);
    await gm.locator("#sidebar .chat-message", { hasText: "Forgotten Lore" }).last().getByRole("button", { name: "Undo" }).click();
    await expect.poll(glyph).toEqual([false]);
    await expect.poll(() => pool("Forgotten Lore")).toBe(4);
    await gm.locator("#sidebar .chat-message", { hasText: "Corruption" }).filter({ has: gm.getByRole("button", { name: "Undo" }) }).last().getByRole("button", { name: "Undo" }).click();
    await expect.poll(glyph).toEqual([]);
    await expect.poll(() => pool("Corruption")).toBe(6);

    // a ward goes while nobody has drawn on it, and stays paid for once someone has
    const weave = async () => {
      await player.evaluate(async (id) => {
        const { weaveWard } = await import(new URL("/modules/sots-extras/scripts/rules/weave.mjs", location.href).href);
        void weaveWard(/** @type {any} */ (game).actors.get(id));
      }, ids.actors.hero);
      await go();
      await expect.poll(wards).toEqual([2]);
      await expect.poll(() => pool("Forgotten Lore")).toBe(3);
    };
    await weave();
    await undo();
    await expect.poll(wards).toEqual([]);
    await expect.poll(() => pool("Forgotten Lore")).toBe(4);
    await weave();
    await gm.evaluate(async (id) => {
      const { drawOn } = await import(new URL("/modules/sots-extras/scripts/rules/wards.mjs", location.href).href);
      await drawOn(Object.keys(/** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "wards"))[0], -1);
    }, ids.actors.hero);
    await undo();
    await expect(gm.locator("#notifications")).toContainText("has been used since");
    expect(await pool("Forgotten Lore")).toBe(3);
    expect(await wards()).toEqual([1]);
  } finally {
    await strikeFight(gm, player, ids);
  }
});
