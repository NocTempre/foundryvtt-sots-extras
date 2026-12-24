/**
 * Healing with made-up rules values (the book's come by import): a player's
 * hero heals themself with Bind Wounds, then heals the GM's hero, which goes
 * through the GM; the second band divides what healing restores. What the
 * spec made is deleted after.
 */
import fs from "node:fs";
import { expect, test, toTab } from "./fixtures.mjs";

const HEALER = "sots-extras heal healer";
const PATIENT = "sots-extras heal patient";
const SCENE = "sots-extras heal scene";
const RULES = { healOther: 3, healSelf: 2, healDivisor: 3, talentRank: 9, tables: { healthBands: [{}, { edge: 1 }, { edge: 4 }, { edge: 8 }] } };

test("Bind Wounds heals the healer and, through the GM, another", { tag: ["@core.37.14", "@core.37.15", "@core.38.2", "@lf.7.8"] }, async ({ gm, player }) => {
  const playerId = await player.evaluate(() => String(/** @type {any} */ (game).user.id));
  const was = await gm.evaluate(() => ({ rules: /** @type {any} */ (game).settings.get("sots-extras", "rules"), scene: /** @type {any} */ (game).scenes.active?.id ?? null }));
  try {
    const token = await gm.evaluate(async ([healer, patient, scene, rules, id]) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const a of g.actors.filter((/** @type {any} */ x) => [healer, patient].includes(x.name))) await a.delete();
      await g.settings.set("sots-extras", "rules", rules);
      const one = await F.documents.Actor.create({ name: healer, type: "pc", ownership: { [id]: 3 } });
      const two = await F.documents.Actor.create({ name: patient, type: "pc" });
      for (let i = 0; i < 100 && (one.items.size < 35 || two.items.size < 35); i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      const health = (/** @type {any} */ a) => a.items.find((/** @type {any} */ i) => i.system.linkToResource && i.system.resourceId === "health");
      await one.items.find((/** @type {any} */ i) => i.name === "Bind Wounds").update({ "system.rating": 4, "system.pool": 4 });
      await health(one).update({ "system.rating": 10, "system.pool": 5 });
      await health(two).update({ "system.rating": 10, "system.pool": -5 });
      const s = await F.documents.Scene.create({ name: scene, width: 1000, height: 800, tokenVision: false });
      const made = await s.createEmbeddedDocuments("Token", [{ actorId: one.id, actorLink: true, x: 100, y: 100 }, { actorId: two.id, actorLink: true, x: 300, y: 100 }]);
      // the tokens first: a seat still changing scene can't draw new ones
      await s.activate();
      return made.find((/** @type {any} */ t) => t.actorId === two.id).id;
    }, /** @type {const} */ ([HEALER, PATIENT, SCENE, RULES, playerId]));
    const health = (/** @type {string} */ name) => gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).items.find((/** @type {any} */ i) => i.system.linkToResource && i.system.resourceId === "health").system.pool, name);
    await expect.poll(() => player.evaluate((id) => Boolean(/** @type {any} */ (globalThis).canvas?.tokens?.get(id)), token)).toBe(true);
    await player.evaluate(async ([name]) => {
      await /** @type {any} */ (game).actors.getName(name).sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 900 } });
    }, /** @type {const} */ ([HEALER]));
    const sheet = player.locator(".sots-hero:not(.sots-foe)");
    await toTab(sheet, "general");
    const row = sheet.locator(".sots-grow-row", { hasText: "Bind Wounds" });
    const dialog = player.locator(".sots-roll-dialog");

    fs.mkdirSync("aia-tmp/shots", { recursive: true });
    await sheet.locator(".sots-general").screenshot({ path: "aia-tmp/shots/heal-rows.png" });

    // themself: two points at 2 each
    // the test dialog's second button restores Health instead
    await row.locator(".sots-name").click({ button: "right" });
    await dialog.locator("button[data-action=heal]").click();
    await expect(dialog).toHaveCount(1);
    await dialog.locator("[name=points]").fill("2");
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => health(HEALER)).toBe(9);

    // the GM's hero, in the second band: two points at 3 each, divided by 3
    await player.evaluate((id) => /** @type {any} */ (globalThis).canvas.tokens.get(id).setTarget(true, { releaseOthers: true }), token);
    // the test dialog's second button restores Health instead
    await row.locator(".sots-name").click({ button: "right" });
    await dialog.locator("button[data-action=heal]").click();
    await expect(dialog).toHaveCount(1);
    await expect(dialog).toHaveCount(1);
    await dialog.locator("[name=patient]").selectOption({ label: PATIENT });
    await dialog.locator("[name=points]").fill("2");
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(() => health(PATIENT)).toBe(-3);
    expect(await gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).items.find((/** @type {any} */ i) => i.name === "Bind Wounds").system.pool, HEALER)).toBe(0);
  } finally {
    await player.evaluate(async () => {
      const F = /** @type {any} */ (foundry);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2 || app.options?.classes?.includes("sots-roll-dialog")) await app.close();
      for (const t of /** @type {any} */ (game).user.targets) t.setTarget(false);
    });
    await gm.evaluate(async ([healer, patient, scene, before]) => {
      const g = /** @type {any} */ (game);
      if (before.scene) await g.scenes.get(before.scene)?.activate();
      for (const s of g.scenes.filter((/** @type {any} */ x) => x.name === scene)) await s.delete();
      // a card deleted while another seat still slides it in breaks core's notification
      await new Promise((r) => {
        setTimeout(r, 600);
      });
      for (const m of g.messages.filter((/** @type {any} */ x) => [healer, patient].includes(x.speaker?.alias))) await m.delete();
      for (const a of g.actors.filter((/** @type {any} */ x) => [healer, patient].includes(x.name))) await a.delete();
      await g.settings.set("sots-extras", "rules", before.rules);
    }, /** @type {const} */ ([HEALER, PATIENT, SCENE, was]));
  }
});

test("only Bind Wounds' Talent heals the healer in full, and a heal that restores nothing spends nothing", async ({ gm }) => {
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  try {
    await gm.evaluate(async ([name]) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
      await g.settings.set("sots-extras", "rules", { healOther: 3, healSelf: 2, talentRank: 3 });
      // a player's hero, so that heroes a book brought are not taken for the party
      const pc = await F.documents.Actor.create({ name, type: "pc", ownership: { [g.users.find((/** @type {any} */ u) => !u.isGM).id]: 3 } });
      for (let i = 0; i < 100 && pc.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      const track = (/** @type {string} */ id) => pc.items.find((/** @type {any} */ i) => i.system.linkToResource && i.system.resourceId === id);
      for (const n of ["Bind Wounds", "Sway"]) await pc.items.find((/** @type {any} */ i) => i.name === n).update({ "system.rating": 4, "system.pool": 4 });
      await track("health").update({ "system.rating": 10, "system.pool": 4 });
      await track("morale").update({ "system.rating": 10, "system.pool": 4 });
      await pc.sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 900 } });
    }, /** @type {const} */ ([HEALER]));
    const read = () =>
      gm.evaluate((name) => {
        const pc = /** @type {any} */ (game).actors.getName(name);
        const pool = (/** @type {(i: any) => boolean} */ f) => pc.items.find(f).system.pool;
        return [pool((/** @type {any} */ i) => i.system.resourceId === "health" && i.system.linkToResource), pool((/** @type {any} */ i) => i.system.resourceId === "morale" && i.system.linkToResource), pool((/** @type {any} */ i) => i.name === "Bind Wounds"), pool((/** @type {any} */ i) => i.name === "Sway")];
      }, HEALER);
    const sheet = gm.locator(".sots-hero:not(.sots-foe)");
    const dialog = gm.locator(".sots-roll-dialog");
    const heal = async (/** @type {string} */ ability) => {
      await toTab(sheet, "general");
      await sheet.locator(".sots-grow-row", { hasText: ability }).locator(".sots-name").click({ button: "right" });
      await dialog.locator("button[data-action=heal]").click();
      await expect(dialog).toHaveCount(1);
      await dialog.locator("button[data-action=ok]").click();
      await expect(dialog).toHaveCount(0);
    };
    // Bind Wounds at the Talent rank: oneself at the other rate; Sway: oneself at the own rate
    await heal("Bind Wounds");
    await expect.poll(read).toEqual([7, 4, 3, 4]);
    await heal("Sway");
    await expect.poll(read).toEqual([7, 6, 3, 3]);
    // full Health: nothing to restore, so nothing spent
    await gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).items.find((/** @type {any} */ i) => i.system.resourceId === "health" && i.system.linkToResource).update({ "system.pool": 10 }), HEALER);
    await heal("Bind Wounds");
    await expect(gm.locator("#notifications .notification", { hasText: "restore nothing" })).toHaveCount(1);
    expect(await read()).toEqual([10, 6, 3, 3]);
  } finally {
    await gm.evaluate(async ([name, rules]) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2 || app.options?.classes?.includes("sots-roll-dialog")) await app.close();
      for (const m of g.messages.filter((/** @type {any} */ x) => x.speaker?.alias === name)) await m.delete();
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
      await g.settings.set("sots-extras", "rules", rules);
    }, /** @type {const} */ ([HEALER, was]));
  }
});
