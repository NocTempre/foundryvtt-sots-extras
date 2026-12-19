/**
 * Foe pools in play. Refresh tokens: the GM marks a foe defeated in the combat tracker and its
 * tokens go to the party's pool, once; a player claims tokens from the pool
 * to refill a General ability, through the GM. What the spec made is deleted
 * and the party's pools put back after. A foe's special is a row the GM edits,
 * and pays its cost from the pool it names.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";

const FOE = "sots-extras refresh foe";
const HERO = "sots-extras refresh hero";

test("a defeated foe's tokens reach the party, and a player claims them", async ({ gm, player }) => {
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "partyPools"));
  const rulesWas = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  /** @type {string|null} */
  let combat = null;
  try {
    combat = await gm.evaluate(async ([foe, hero, playerId]) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const a of g.actors.filter((/** @type {any} */ x) => [foe, hero].includes(x.name))) await a.delete();
      await g.settings.set("sots-extras", "partyPools", [{ id: "p1", name: "Tokens", value: 0, max: 0 }]);
      // a made-up rate: each token restores one point
      await g.settings.set("sots-extras", "rules", { refreshRate: 1 });
      const npc = await F.documents.Actor.create({ name: foe, type: "npc", flags: { "sots-extras": { foe: { refresh: 3 } } } });
      const pc = await F.documents.Actor.create({ name: hero, type: "pc", ownership: { [playerId]: 3 } });
      for (let i = 0; i < 100 && pc.items.size < 35; i++) await new Promise((r) => setTimeout(r, 100));
      await pc.items.find((/** @type {any} */ i) => i.name === "Athletics").update({ "system.rating": 4, "system.pool": 1 });
      const c = await /** @type {any} */ (globalThis).CONFIG.Combat.documentClass.create({ active: true });
      const [one] = await c.createEmbeddedDocuments("Combatant", [{ actorId: npc.id }]);
      await one.update({ defeated: true });
      await one.update({ defeated: false });
      await one.update({ defeated: true });
      return c.id;
    }, /** @type {const} */ ([FOE, HERO, await player.evaluate(() => String(/** @type {any} */ (game).user.id))]));
    const pool = () => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "partyPools")[0].value);
    await expect.poll(pool).toBe(3);

    // the player refills Athletics by two
    await player.evaluate((name) => /** @type {any} */ (game).actors.getName(name).sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 900 } }), HERO);
    const sheet = player.locator(".sots-hero:not(.sots-foe)");
    await sheet.locator("[data-pool=p1] [data-action=claimPool]").click();
    const dialog = player.locator(".sots-roll-dialog");
    await dialog.locator("[name=item]").selectOption({ label: "Athletics (1/4)" });
    await dialog.locator("[name=n]").fill("2");
    fs.mkdirSync("aia-tmp/shots", { recursive: true });
    await player.screenshot({ path: "aia-tmp/shots/refresh-claim.png" });
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(pool).toBe(1);
    await expect.poll(() => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).items.find((/** @type {any} */ i) => i.name === "Athletics").system.pool, HERO)).toBe(3);
    await expect(sheet.locator("[data-pool=p1]")).toContainText("1");
    await player.screenshot({ path: "aia-tmp/shots/refresh-claimed.png" });

    // a party with no pool left gets one for the next foe's tokens
    await gm.evaluate(async (name) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "partyPools", []);
      const npc = g.actors.getName(name);
      await npc.setFlag("sots-extras", "foe", { refreshed: false });
      const [one] = g.combat.combatants.contents;
      await one.update({ defeated: false });
      await one.update({ defeated: true });
    }, FOE);
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "partyPools")[0]?.value ?? 0)).toBe(3);
  } finally {
    await player.evaluate(async () => {
      const F = /** @type {any} */ (foundry);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2) await app.close();
    });
    await gm.evaluate(async ([foe, hero, pools, id, rules]) => {
      const g = /** @type {any} */ (game);
      if (id) await g.combats.get(id)?.delete();
      // a card deleted while another seat still slides it in breaks core's notification
      await new Promise((r) => setTimeout(r, 600));
      for (const m of g.messages.filter((/** @type {any} */ x) => x.speaker?.alias === foe)) await m.delete();
      for (const a of g.actors.filter((/** @type {any} */ x) => [foe, hero].includes(x.name))) await a.delete();
      await g.settings.set("sots-extras", "partyPools", pools);
      await g.settings.set("sots-extras", "rules", rules);
    }, /** @type {const} */ ([FOE, HERO, was, combat, rulesWas]));
  }
});

test("a foe's special is an item that pays its cost from the pool it names", async ({ gm }) => {
  try {
    // a foe given its specials and attack the way the importer gives them: items linked to definitions
    await gm.evaluate(async (foe) => {
      const g = /** @type {any} */ (game);
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === foe)) await a.delete();
      const actor = await /** @type {any} */ (foundry).documents.Actor.create({ name: foe, type: "npc", flags: { "sots-extras": { foe: { pools: [{ id: "a", name: "Spare", value: 9, max: 9 }, { id: "p", name: "Reserve", value: 3, max: 3 }] } } } });
      const items = await import(new URL("/modules/sots-extras/scripts/sheet/ability-item.mjs", location.href).href);
      await items.giveSpecials(actor, [{ name: "Glow", cost: 2, pool: "a", note: "bright" }, { name: "Hover", cost: 0, pool: "a", note: "" }]);
      await items.giveAttacks(actor, [{ ability: "warfare", bonus: 1, modifier: 2, fixed: 0 }]);
    }, FOE);
    const state = () => gm.evaluate((n) => {
      const a = /** @type {any} */ (game).actors.getName(n);
      const specials = a.items.filter((/** @type {any} */ i) => i.type === "sots-extras.ability" && i.system.kind === "special").sort((/** @type {any} */ x, /** @type {any} */ y) => x.sort - y.sort);
      return {
        pools: a.getFlag("sots-extras", "foe").pools.map((/** @type {any} */ p) => p.value),
        specials: specials.map((/** @type {any} */ i) => [i.name, i.system.cost, i.system.pool, i.system.note]),
        linked: specials.map((/** @type {any} */ i) => /** @type {any} */ (foundry).utils.fromUuidSync(i.getFlag("sots-extras", "source"))?.name ?? null),
        attacks: a.items.filter((/** @type {any} */ i) => i.type === "sots-extras.ability" && i.system.kind === "attack").map((/** @type {any} */ i) => [i.name, i.system.ability, i.system.bonus, i.system.damage.modifier, [...i.system.tracks], /** @type {any} */ (foundry).utils.fromUuidSync(i.getFlag("sots-extras", "source"))?.name ?? null]),
      };
    }, FOE);
    await expect.poll(async () => (await state()).specials).toEqual([["Glow", 2, "a", "bright"], ["Hover", 0, "a", ""]]);
    expect((await state()).linked).toEqual(["Glow", "Hover"]);
    // its attacks too: an item per combat ability, linked to the world's attack, hurting the track it names
    expect((await state()).attacks).toEqual([["Warfare", "warfare", 1, 2, ["health"], "Warfare"]]);
    await gm.evaluate(async (n) => {
      await /** @type {any} */ (game).actors.getName(n).sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 700 } });
    }, FOE);
    fs.mkdirSync("aia-tmp/shots", { recursive: true });
    const sheet = gm.locator(".sots-foe");
    const row = (/** @type {number} */ n) => sheet.locator(".sots-special").nth(n);
    await expect(sheet.locator(".sots-special")).toHaveCount(2);
    await expect(sheet.locator("textarea[name*=abilities]")).toHaveCount(0);
    // the GM picks the pool that pays: it is the one charged, never the first that could
    await row(0).locator("select[data-item-field=pool]").selectOption("p");
    await expect.poll(async () => (await state()).specials[0][2]).toBe("p");
    await row(0).locator("[data-action=special]").click();
    await expect.poll(async () => (await state()).pools).toEqual([9, 1]);
    await expect(gm.locator("#chat .sots-special-card, #sidebar .sots-special-card").last()).toContainText("Glow: 2 from Reserve");
    // Reserve has 1 left: Glow cannot be paid, and nothing is taken
    await row(0).locator("[data-action=special]").click();
    await gm.waitForTimeout(300);
    expect((await state()).pools).toEqual([9, 1]);
    // a free special only posts its card
    await row(1).locator("[data-action=special]").click();
    await expect(gm.locator("#chat .sots-special-card, #sidebar .sots-special-card").last()).toContainText("uses Hover.");
    // one whose cost depends on its use asks: closed, nothing is used; answered, that is paid
    await gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).items.getName("Hover").update({ "system.asks": true, "system.note": "0, or 1 in a hurry" }), FOE);
    const cost = gm.locator(".sots-roll-dialog");
    const cards = () => gm.evaluate(() => /** @type {any} */ (game).messages.size);
    const had = await cards();
    await row(1).locator("[data-action=special]").click();
    await expect(cost).toContainText("0, or 1 in a hurry");
    await gm.screenshot({ path: "aia-tmp/shots/special-cost.png" });
    await cost.locator("[data-action=close]").click();
    await expect(cost).toHaveCount(0);
    expect(await cards()).toBe(had);
    await row(1).locator("[data-action=special]").click();
    await cost.locator("[name=cost]").fill("1");
    await cost.locator("button[data-action=ok]").click();
    await expect.poll(async () => (await state()).pools).toEqual([8, 1]);
    // the GM adds a special by hand, names it and sets its cost
    await sheet.locator("[data-action=addSpecial]").click();
    await expect(sheet.locator(".sots-special")).toHaveCount(3);
    await row(2).locator("input[data-item-field=name]").fill("Leap");
    await row(2).locator("input[data-item-field=name]").press("Tab");
    await expect.poll(async () => (await state()).specials[2]?.[0]).toBe("Leap");
    await row(2).locator("input[data-item-field=cost]").fill("1");
    await row(2).locator("input[data-item-field=cost]").press("Tab");
    await expect.poll(async () => (await state()).specials[2]?.[1]).toBe(1);
    await sheet.locator(".sots-foe-top").screenshot({ path: "aia-tmp/shots/foe-specials.png" });
    // a definition dropped from the sidebar lands as a linked copy
    await gm.evaluate(async (n) => {
      const g = /** @type {any} */ (game);
      const def = g.items.find((/** @type {any} */ i) => i.type === "sots-extras.ability" && !i.parent && i.name === "Glow");
      const sheetApp = g.actors.getName(n).sheet;
      const drop = new DragEvent("drop", { dataTransfer: new DataTransfer(), bubbles: true, cancelable: true });
      drop.dataTransfer?.setData("text/plain", JSON.stringify({ type: "Item", uuid: def.uuid }));
      sheetApp.element.querySelector(".sots-specials").dispatchEvent(drop);
    }, FOE);
    await expect.poll(async () => (await state()).specials.length).toBe(4);
    expect((await state()).linked[3]).toBe("Glow");
    for (const n of [3, 2]) {
      await row(n).hover();
      await row(n).locator("[data-action=removeItem]").click();
    }
    await expect(sheet.locator(".sots-special")).toHaveCount(2);
    // the special's own sheet: the page that says what it does, and the definition it came from
    await row(0).locator("[data-action=openItem]").click();
    await expect(gm.locator(".sots-ability-sheet")).toContainText("Copied from");
    // the GM sets how low the foe's Health can fall
    await sheet.locator(".sots-track[data-what=health] .sots-track-floor input").fill("-5");
    await sheet.locator(".sots-track[data-what=health] .sots-track-floor input").press("Tab");
    await expect.poll(() => gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).system.resources?.health?.min, FOE)).toBe(-5);
    await sheet.locator(".sots-tracks").screenshot({ path: "aia-tmp/shots/foe-floor.png" });
  } finally {
    await gm.evaluate(async (foe) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2) await app.close();
      // a card deleted while another seat still slides it in breaks core's notification
      await new Promise((r) => setTimeout(r, 600));
      for (const m of g.messages.filter((/** @type {any} */ x) => x.speaker?.alias === foe)) await m.delete();
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === foe)) await a.delete();
      for (const f of g.folders.filter((/** @type {any} */ x) => x.type === "Item" && x.getFlag("sots-extras", "abilities") === "special" && !x.getFlag("sots-extras", "book"))) await f.delete({ deleteSubfolders: true, deleteContents: true });
    }, FOE);
  }
});
