/**
 * Foe pools in play. Refresh tokens: the GM marks a foe defeated in the combat tracker and its
 * tokens go on the party's stack, once; a click beside a General ability takes
 * one, through the GM, whose Party sheet has the rest on its Pools tab. What the
 * spec made is deleted, its Party too. A foe's special is a row the GM edits,
 * and pays its cost from the pool it names.
 */
import fs from "node:fs";
import { expect, test, toPageOf, toTab } from "./fixtures.mjs";
import { asParty } from "./made.mjs";
import { closeParty, poolsNow, setPools, tokensNow } from "./pools.mjs";
import { undoLine } from "./undo-line.mjs";

const FOE = "sots-extras refresh foe";
const HERO = "sots-extras refresh hero";
const OTHER = "sots-extras refresh other";
const SCENE = "sots-extras refresh scene";
const SHOTS = "aia-tmp/shots/refresh";

test("a defeated foe's tokens reach the party, a player takes them, and the GM adds, holds and discards them", { tag: ["@core.59.13", "@core.94.9", "@core.98.2", "@core.98.4", "@core.98.5", "@lf.7.4"] }, async ({ gm, player }) => {
  const rulesWas = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  const sceneWas = await gm.evaluate(() => /** @type {any} */ (game).scenes.active?.id ?? null);
  /** @type {string|null} */
  let combat = null;
  /** @type {null | (() => Promise<void>)} */
  let leave = null;
  try {
    const ids = await gm.evaluate(async ([foe, hero, other, playerId]) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const a of g.actors.filter((/** @type {any} */ x) => [foe, hero, other].includes(x.name))) await a.delete();
      // a made-up rate: each token restores one point
      await g.settings.set("sots-extras", "rules", { refreshRate: 1, awardSmall: 4, quietLeast: 2, quietMost: 3 });
      await F.documents.Actor.create({ name: foe, type: "npc", flags: { "sots-extras": { foe: { refresh: 3 } } } });
      const pc = await F.documents.Actor.create({ name: hero, type: "pc", ownership: { [playerId]: 3 } });
      for (let i = 0; i < 100 && pc.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      await pc.items.find((/** @type {any} */ i) => i.name === "Athletics").update({ "system.rating": 4, "system.pool": 1 });
      return [pc.id, (await F.documents.Actor.create({ name: other, type: "pc" })).id];
    }, /** @type {const} */ ([FOE, HERO, OTHER, await player.evaluate(() => String(/** @type {any} */ (game).user.id))]));
    leave = await asParty(gm, ids);
    combat = await gm.evaluate(async (foe) => {
      const npc = /** @type {any} */ (game).actors.getName(foe);
      const c = await /** @type {any} */ (globalThis).CONFIG.Combat.documentClass.create({ active: true });
      const [one] = await c.createEmbeddedDocuments("Combatant", [{ actorId: npc.id }]);
      await one.update({ defeated: true });
      await one.update({ defeated: false });
      await one.update({ defeated: true });
      return String(c.id);
    }, FOE);
    const pool = () => tokensNow(gm);
    await expect.poll(pool).toBe(3);

    fs.mkdirSync(SHOTS, { recursive: true });
    const stack = (/** @type {import("@playwright/test").Page} */ page) => page.locator("#sots-extras-refresh .is-party");
    for (const page of [gm, player]) {
      await expect(stack(page).locator(".sots-tower i").last()).toHaveText("3");
      await expect(stack(page).locator(".sots-tower i")).toHaveCount(3);
    }
    // only the GM's opens anything
    await expect(player.locator("#sots-extras-refresh button")).toHaveCount(0);

    // a click takes one, a second right after it another; both are one line in the chat
    const athletics = () => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).items.find((/** @type {any} */ i) => i.name === "Athletics").system.pool, HERO);
    await player.evaluate((name) => /** @type {any} */ (game).actors.getName(name).sheet.render({ force: true, position: { left: 110, top: 10, width: 800, height: 620 } }), HERO);
    const row = player.locator(".sots-hero:not(.sots-foe) .sots-grow-row", { hasText: "Athletics" });
    await toTab(player.locator(".sots-hero:not(.sots-foe)"), "general");
    const take = row.locator("[data-action=takeToken]");
    // nothing to refill, no button
    await expect(player.locator(".sots-hero:not(.sots-foe) [data-action=takeToken]")).toHaveCount(1);
    await player.screenshot({ path: `${SHOTS}/player-sheet.png` });
    await take.click({ clickCount: 2 });
    await expect.poll(pool).toBe(1);
    await expect.poll(athletics).toBe(3);
    const took = () => gm.evaluate(() => /** @type {any} */ (game).messages.filter((/** @type {any} */ m) => m.getFlag("sots-extras", "took")).map((/** @type {any} */ m) => m.id));
    expect(await took()).toHaveLength(1);
    // the GM may put them back
    const card = (await took())[0];
    await player.evaluate(() => {
      const bar = /** @type {any} */ (globalThis).ui.sidebar;
      bar.changeTab("chat", "primary");
      bar.expand();
    });
    const line = player.locator(`#sidebar .chat-message[data-message-id="${card}"]`);
    await expect(line).toContainText("Athletics gains 2, now 3 of 4");
    await line.scrollIntoViewIfNeeded();
    await player.screenshot({ path: `${SHOTS}/player-took.png` });
    await undoLine(gm, line);
    await expect.poll(pool).toBe(3);
    await expect.poll(athletics).toBe(1);

    // a right click asks how many, and what they give may be typed over
    await take.click({ button: "right" });
    const board = player.locator(".sots-take-board");
    await board.locator("[data-stack='1']").first().click();
    await expect(board.locator("[name=points]")).toHaveValue("2");
    await expect(board.locator("[data-says]")).toContainText("goes from 1 to 3 of 4");
    await player.screenshot({ path: `${SHOTS}/player-board.png` });
    await board.locator("[name=points]").fill("3");
    await board.locator("button[data-action=ok]").click();
    await expect.poll(athletics).toBe(4);
    await expect.poll(pool).toBe(1);
    await expect(take).toHaveCount(0);

    // the GM's stack opens the Party sheet's Pools tab: a challenge, a scene without a fight, and a number by hand
    await stack(gm).click();
    const sheet = gm.locator(".sots-party");
    const tab = sheet.locator(".sots-party-pools");
    await expect(tab).toBeVisible();
    await tab.locator("[data-do=solve][data-n='4']").click();
    await expect.poll(pool).toBe(5);
    await expect(tab.locator("[data-action=idleHero][aria-pressed=true]")).toHaveCount(2);
    const three = tab.locator("[data-do=quiet][data-n='3']");
    await expect(three).toHaveText("+6, 3 each");
    // a hero left out of the scene is not counted
    await tab.locator("[data-action=idleHero]", { hasText: OTHER }).click();
    await expect(three).toHaveText("+3, 3 each");
    await three.click();
    await expect.poll(pool).toBe(8);
    await tab.locator("[data-pool-field=value]").first().fill("6");
    await tab.locator("[data-pool-field=value]").first().press("Tab");
    await expect.poll(pool).toBe(6);
    await tab.locator("[data-do=step][data-step='1']").click();
    await expect.poll(pool).toBe(7);
    await tab.locator("[data-do=step][data-step='-1']").click();
    await expect.poll(pool).toBe(6);

    // another pool of the party's: named, filled and reordered, its points spent by a click and given back by a right click
    const pools = async () => (await poolsNow(gm)).pools.slice(1).map((p) => [p.name, p.value, p.max]);
    for (const [i, name] of ["Lamp oil", "Rope"].entries()) {
      await tab.locator(".sots-party-more").click();
      const row = tab.locator("[data-pool]").nth(i);
      for (const [field, value] of [["name", name], ["max", "3"], ["value", "2"]]) {
        await row.locator(`[data-pool-field=${field}]`).fill(value);
        await row.locator(`[data-pool-field=${field}]`).press("Tab");
      }
      await expect.poll(async () => (await pools())[i]).toEqual([name, 2, 3]);
    }
    const oil = tab.locator("[data-pool]").first().locator("[data-do=spend]");
    await oil.click();
    await expect.poll(pools).toEqual([["Lamp oil", 1, 3], ["Rope", 2, 3]]);
    await oil.click({ button: "right" });
    await expect.poll(pools).toEqual([["Lamp oil", 2, 3], ["Rope", 2, 3]]);
    await gm.screenshot({ path: `${SHOTS}/gm-pen.png` });
    await tab.locator("[data-pool]").nth(1).locator(".sots-handle").dragTo(tab.locator("[data-pool]").first());
    await expect.poll(pools).toEqual([["Rope", 2, 3], ["Lamp oil", 2, 3]]);
    await tab.locator("[data-pool]").nth(1).locator("[data-do=remove]").click();
    await expect.poll(pools).toEqual([["Rope", 2, 3]]);
    // locked, the numbers and names are no fields, and the points still spend
    await sheet.locator("[data-action=toggleLock]").click();
    await expect(tab.locator("[data-pool-field]")).toHaveCount(0);
    await expect(tab.locator(".sots-party-more")).toHaveCount(0);
    await gm.screenshot({ path: `${SHOTS}/gm-pools.png` });

    // a player sees the same pools, and no button
    await player.evaluate((name) => {
      const g = /** @type {any} */ (game);
      g.actors.getName(name).sheet.close();
      return g.actors.get(g.settings.get("sots-extras", "party")).sheet.render({ force: true });
    }, HERO);
    await player.locator('.sots-party [data-action=tab][data-tab="pools"]').click();
    const theirs = player.locator(".sots-party .sots-party-pools");
    await expect(theirs.locator(".sots-tower i")).toHaveCount(6);
    await expect(theirs.locator("[data-pool]")).toHaveCount(1);
    await expect(theirs.locator("button, input")).toHaveCount(0);
    await player.screenshot({ path: `${SHOTS}/player-pools.png` });
    await closeParty(player);

    // in a chase what is earned waits, and is let go when it is over
    const held = async () => (await poolsNow(gm)).pools[0].held ?? 0;
    await gm.evaluate(async (names) => {
      const g = /** @type {any} */ (game);
      const [a, b] = names.map((n) => g.actors.getName(n));
      const line = (/** @type {any} */ x, /** @type {string} */ side) => ({ id: x.id, name: x.name, uuid: x.uuid, side, difficulty: 4, extra: 0, acts: false, out: false, done: false, lead: 0, last: null });
      await g.settings.set("sots-extras", "contest", { kind: "chase", key: "athletics", ability: "Athletics", rounds: 3, round: 2, rows: [line(a, "a"), line(b, "b")], over: null });
    }, [FOE, HERO]);
    await expect(gm.locator("#sots-extras-chase")).toBeVisible();
    await gm.locator("#sots-extras-chase .window-header [data-action=close]").click();
    await tab.locator("[data-do=solve][data-n='4']").click();
    await expect.poll(held).toBe(4);
    expect(await pool()).toBe(6);
    await expect(stack(player).locator(".sots-tower i.is-held")).toHaveCount(4);
    await gm.screenshot({ path: `${SHOTS}/gm-held.png` });
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "contest", {}));
    await expect.poll(held).toBe(0);
    await expect.poll(pool).toBe(10);

    // a new scene: the GM is asked, and a discard can be undone
    await closeParty(gm);
    await gm.evaluate(async (name) => {
      const g = /** @type {any} */ (game);
      const scene = await /** @type {any} */ (foundry).documents.Scene.create({ name, active: false, tokenVision: false });
      await g.actors.getName("sots-extras refresh hero").setFlag("sots-extras", "names", { tokens: 2 });
      await scene.update({ active: true });
    }, SCENE);
    const askOn = (/** @type {import("@playwright/test").Page} */ page) => page.locator("#sots-extras-refresh .sots-refresh-ask");
    const asks = askOn(gm);
    await expect(asks).toContainText("Tokens left from the last scene: 12");
    await expect(askOn(player)).toHaveCount(0);
    // it is small, and the Party sheet stays shut
    await expect(sheet).toHaveCount(0);
    await gm.screenshot({ path: `${SHOTS}/gm-ended.png` });
    await asks.locator("[data-end-scene=discard]").click();
    await expect(asks).toHaveCount(0);
    await expect.poll(pool).toBe(0);
    // the 0 in the empty place is written like the word under it, light on the scene
    const zero = stack(gm).locator(".sots-tower i").last();
    await expect(zero).toHaveText("0");
    const colorOf = (/** @type {Element} */ e) => getComputedStyle(e).color;
    await expect.poll(async () => await zero.evaluate(colorOf) === await stack(gm).locator("small").last().evaluate(colorOf)).toBe(true);
    const own = () => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).getFlag("sots-extras", "names").tokens, HERO);
    expect(await own()).toBe(0);
    // its card is posted after the tokens are gone
    await expect.poll(() => gm.evaluate(() => Number(/** @type {any} */ (game).messages.contents.at(-1).getFlag("sots-extras", "undo")?.tokens?.n))).toBeLessThan(0);
    await gm.evaluate(async () => {
      const { relay } = await import(new URL("/modules/sots-extras/scripts/relay.mjs", location.href).href);
      await relay("undo", { message: /** @type {any} */ (game).messages.contents.at(-1).id });
    });
    await expect.poll(pool).toBe(10);
    await expect.poll(own).toBe(2);

    // a party with no pool left gets one for the next foe's tokens
    await setPools(gm, []);
    await gm.evaluate(async (name) => {
      const g = /** @type {any} */ (game);
      const npc = g.actors.getName(name);
      await npc.setFlag("sots-extras", "foe", { refreshed: false });
      const [one] = g.combat.combatants.contents;
      await one.update({ defeated: false });
      await one.update({ defeated: true });
    }, FOE);
    await expect.poll(pool).toBe(3);

    // in a fight it stands there too, and keeps the tokens
    await closeParty(gm);
    await gm.evaluate(async (name) => {
      await /** @type {any} */ (game).combat.startCombat();
      const scene = await /** @type {any} */ (foundry).documents.Scene.create({ name, active: false, tokenVision: false });
      await scene.update({ active: true });
    }, SCENE);
    await expect(asks).toBeVisible();
    await gm.screenshot({ path: `${SHOTS}/gm-fight.png` });
    await gm.evaluate(async () => {
      await /** @type {any} */ (game).combat.delete();
    });
    await asks.locator("[data-end-scene=keep]").click();
    await expect(asks).toHaveCount(0);
    expect(await pool()).toBe(3);
  } finally {
    await player.evaluate(async () => {
      const F = /** @type {any} */ (foundry);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2) await app.close();
    });
    await gm.evaluate(async ([foe, hero, other, id, rules, scene, sceneId]) => {
      const g = /** @type {any} */ (game);
      if (id) await g.combats.get(id)?.delete();
      await g.settings.set("sots-extras", "contest", {});
      if (sceneId) await g.scenes.get(sceneId)?.update({ active: true });
      for (const s of g.scenes.filter((/** @type {any} */ x) => x.name === scene)) await s.delete();
      // a card deleted while another seat still slides it in breaks core's notification
      await new Promise((r) => {
        setTimeout(r, 600);
      });
      for (const m of g.messages.filter((/** @type {any} */ x) => x.speaker?.alias === foe)) await m.delete();
      for (const a of g.actors.filter((/** @type {any} */ x) => [foe, hero, other].includes(x.name))) await a.delete();
      await g.settings.set("sots-extras", "rules", rules);
    }, /** @type {const} */ ([FOE, HERO, OTHER, combat, rulesWas, SCENE, sceneWas]));
    await closeParty(gm);
    await leave?.();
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
    await toPageOf(row(0));
    await row(0).locator("select[data-item-field=pool]").selectOption("p");
    await expect.poll(async () => (await state()).specials[0][2]).toBe("p");
    const edit = sheet.locator("[data-action=toggleLock]");
    await edit.click();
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
    // the GM adds a special by hand, with Edit pressed, names it and sets its cost
    await edit.click();
    await toPageOf(row(0));
    await sheet.locator("[data-action=addSpecial]").click();
    await expect(sheet.locator(".sots-special")).toHaveCount(3);
    await row(2).locator("input[data-item-field=name]").fill("Leap");
    await row(2).locator("input[data-item-field=name]").press("Tab");
    await expect.poll(async () => (await state()).specials[2]?.[0]).toBe("Leap");
    await row(2).locator("input[data-item-field=cost]").fill("1");
    await row(2).locator("input[data-item-field=cost]").press("Tab");
    await expect.poll(async () => (await state()).specials[2]?.[1]).toBe(1);
    await sheet.locator(".sots-specials").screenshot({ path: "aia-tmp/shots/foe-specials.png" });
    // a definition dropped from the sidebar lands as a linked copy
    await gm.evaluate((n) => {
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
    await toPageOf(sheet.locator(".sots-track[data-what=health]"));
    await sheet.locator(".sots-track[data-what=health] .sots-track-floor input").fill("-5");
    await sheet.locator(".sots-track[data-what=health] .sots-track-floor input").press("Tab");
    await expect.poll(() => gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).system.resources?.health?.min, FOE)).toBe(-5);
    await sheet.locator(".sots-foe-top").screenshot({ path: "aia-tmp/shots/foe-floor.png" });
  } finally {
    await gm.evaluate(async (foe) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2) await app.close();
      // a card deleted while another seat still slides it in breaks core's notification
      await new Promise((r) => {
        setTimeout(r, 600);
      });
      for (const m of g.messages.filter((/** @type {any} */ x) => x.speaker?.alias === foe)) await m.delete();
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === foe)) await a.delete();
      for (const f of g.folders.filter((/** @type {any} */ x) => x.type === "Item" && x.getFlag("sots-extras", "abilities") === "special" && !x.getFlag("sots-extras", "book"))) await f.delete({ deleteSubfolders: true, deleteContents: true });
    }, FOE);
  }
});
