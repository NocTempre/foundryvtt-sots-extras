/**
 * The hero sheet's reading tools: an ability group folds under its title and
 * stays folded for this user, the page tabs switch pages under a fixed top
 * that keeps Health and Morale, the page scrolls, and a
 * selected hero token shows the mini sheet above the hotbar, whose buttons
 * mark Health. A shot of the sheet and the mini sheet goes to
 * aia-tmp/shots/session. What it made is deleted after.
 */
import { expect, test } from "./fixtures.mjs";

const NAME = "sots-extras tools check";
const SHOTS = "aia-tmp/shots/session";

test("an unimported sheet points to the import; groups fold and stay folded, page tabs switch and scroll, and a selected hero shows the mini sheet", async ({ gm }) => {
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "folded"));
  try {
    const ids = await gm.evaluate(async (name) => {
      const g = /** @type {any} */ (game);
      for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DocumentSheetV2) await app.close();
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name.startsWith(name))) await a.delete();
      await g.settings.set("sots-extras", "folded", []);
      const pc = await /** @type {any} */ (foundry.documents.Actor).create({ name, type: "pc" });
      for (let i = 0; i < 100 && pc.items.size < 35; i++) await new Promise((r) => setTimeout(r, 100));
      await pc.sheet.render({ force: true, position: { left: 120, top: 10, width: 900, height: 700 } });
      return { actor: pc.id };
    }, NAME);
    const sheet = gm.locator(".sots-hero:not(.sots-foe)");
    await expect(sheet).toBeVisible({ timeout: 20_000 });

    // with nothing imported, the sheet says where its reminders come from, and the GM can go there
    await expect(sheet.locator(".is-abilities > .sots-empty-note")).toBeVisible();
    await expect(sheet.locator(".sots-name").first()).toHaveAttribute("data-tooltip-html", /No reminder until imported/);
    await sheet.locator(".is-abilities > .sots-empty-note [data-action=openImporter]").click();
    await expect(gm.locator("#sots-extras-importer .sots-importer-shelf")).toBeVisible();
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-importer")?.close());

    // every Talent's name stands once, under its circle: locked, hovering it says the rating it needs; unlocked, it is the button that uses it
    const talents = sheet.locator(".sots-talent");
    await expect(talents).toHaveCount(8);
    await expect(sheet.locator(".sots-talent.is-open, button.sots-talent")).toHaveCount(0);
    await expect(talents.first()).toHaveAttribute("aria-label", /Unlocks at .+ \d/);
    await gm.evaluate(async (id) => {
      const pc = /** @type {any} */ (game).actors.get(id);
      await pc.items.find((/** @type {any} */ i) => i.name === "Stealth").update({ "system.rating": 8, "system.pool": 8 });
    }, ids.actor);
    const open = sheet.locator(".sots-talent.is-open");
    await expect(open).toHaveCount(1);
    await open.and(sheet.locator("button[data-action=talent]")).click();
    await expect(gm.locator("#chat .chat-message, #chat-notifications .chat-message").last()).toContainText("uses");
    // M or F, beside True Name, words the printed Talent; a name the GM typed stays
    const stealth = sheet.locator(".sots-grow-row", { hasText: "Stealth" }).locator(".sots-talent");
    await expect(stealth).toHaveText("Where’d She Go?");
    await sheet.getByRole("radio", { name: "Male", exact: true }).check();
    await expect(stealth).toHaveText("Where’d He Go?");
    await sheet.locator(".sots-ident").screenshot({ path: `${SHOTS}/gender.png` });
    await expect(sheet.locator(".sots-gender input")).toHaveCount(2);
    const rename = (/** @type {string} */ to) => gm.evaluate(async ([id, name]) => {
      const item = /** @type {any} */ (game).actors.get(id).items.find((/** @type {any} */ i) => i.name === "Stealth");
      const unlocks = item.toObject().system.unlocks;
      unlocks[0].description = name;
      await item.update({ "system.unlocks": unlocks });
    }, /** @type {const} */ ([ids.actor, to]));
    await rename("Where’d She Go, Then?");
    await expect(stealth).toHaveText("Where’d She Go, Then?");
    await rename("Where’d She Go?");
    await sheet.getByRole("radio", { name: "Female", exact: true }).check();
    await expect(stealth).toHaveText("Where’d She Go?");

    // Dodge, unlocked, is used from a hit's card: it is marked open and has nothing to press
    await gm.evaluate(async (id) => {
      const pc = /** @type {any} */ (game).actors.get(id);
      const set = /** @type {Record<string, number>} */ ({ Athletics: 8, Sway: 8, Warfare: 9, Burglary: 3, Preparedness: 5 });
      await pc.updateEmbeddedDocuments("Item", pc.items.filter((/** @type {any} */ i) => set[i.name]).map((/** @type {any} */ i) => ({ _id: i.id, "system.rating": set[i.name], "system.pool": set[i.name] })));
    }, ids.actor);
    await expect(sheet.locator("button.sots-talent")).toHaveCount(3);
    await expect(sheet.locator("span.sots-talent.is-open")).toHaveText("Dodge");
    // no name runs into the row under it
    const clash = await sheet.locator(".sots-grow-row").evaluateAll((rows) => rows.slice(0, -1).filter((r, i) => (r.querySelector(".sots-talent")?.getBoundingClientRect().bottom ?? 0) > (rows[i + 1]?.querySelector(".sots-pip")?.getBoundingClientRect().top ?? Infinity)).length);
    expect(clash, "Talent names over the next row's circles").toBe(0);
    await sheet.locator(".sots-general").screenshot({ path: `${SHOTS}/talents.png` });

    // a group folds under its title, and stays folded when the sheet is drawn again
    const social = sheet.locator(".sots-group").first();
    await social.locator("[data-action=fold]").click();
    await expect(social).toHaveClass(/is-folded/);
    await expect(social.locator(".sots-rows")).toBeHidden();
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render(), ids.actor);
    await expect(sheet.locator(".sots-group").first()).toHaveClass(/is-folded/);
    expect(await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "folded").length)).toBe(1);

    // a short window: the Abilities page scrolls under the fixed top, which keeps the tracks
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.setPosition({ height: 600 }), ids.actor);
    const scroller = sheet.locator(".sots-tabs-body");
    await expect.poll(() => scroller.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeGreaterThan(0);
    await scroller.evaluate((e) => e.scrollTo(0, e.scrollHeight));
    await expect.poll(() => scroller.evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
    await expect(sheet.locator(".sots-tracks")).toBeInViewport();
    // the Inventory page shows Gear, Spheres and the found clues; Abilities hides
    await sheet.locator(".sots-tabs [data-tab=inventory]").click();
    await expect(sheet.locator(".sots-clues")).toBeVisible();
    await expect(sheet.locator(".sots-investigative").first()).toBeHidden();
    await sheet.locator(".sots-tabs [data-tab=abilities]").click();

    // a hero's token, selected, shows the mini sheet; its + raises Health's current value
    await gm.evaluate(async (id) => {
      const g = /** @type {any} */ (game);
      const actor = g.actors.get(id);
      const health = actor.items.find((/** @type {any} */ i) => i.getFlag("sots-extras", "key") === "health");
      await health.update({ system: { rating: 10, pool: 6 } });
      const morale = actor.items.find((/** @type {any} */ i) => i.getFlag("sots-extras", "key") === "morale");
      await morale.update({ system: { rating: 8, pool: 8 } });
      const doc = await actor.getTokenDocument({ x: 400, y: 400 });
      // a world with no scene gets one of the spec's own, deleted after
      let scene = g.scenes.viewed;
      if (!scene) {
        scene = await /** @type {any} */ (foundry).documents.Scene.create({ name: "sots-extras sheet-tools scene", width: 1000, height: 800, tokenVision: false });
        for (let i = 0; i < 100 && /** @type {any} */ (globalThis).canvas?.loading; i++) await new Promise((r) => setTimeout(r, 100));
        await scene.view();
        for (let i = 0; i < 100 && /** @type {any} */ (globalThis).canvas?.loading; i++) await new Promise((r) => setTimeout(r, 100));
      }
      const [token] = await scene.createEmbeddedDocuments("Token", [doc.toObject()]);
      for (let i = 0; i < 50 && !token.object; i++) await new Promise((r) => setTimeout(r, 100));
      token.object.control({ releaseOthers: true });
    }, ids.actor);
    const mini = gm.locator("#sots-extras-mini");
    await expect(mini).toBeVisible();
    await expect(mini.locator(".sots-mini-track.is-health .sots-bubble.is-last")).toContainText("6");
    const bubbles = (/** @type {string} */ track) => mini.locator(`.sots-mini-track.is-${track} .sots-bubble`);
    await mini.locator(".sots-mini-track.is-health [data-step='1']").click();
    await expect(mini.locator(".sots-mini-track.is-health .sots-bubble.is-last")).toContainText("7");
    // it stops at the maximum
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.find((/** @type {any} */ i) => i.getFlag("sots-extras", "key") === "health").update({ system: { pool: 10 } }), ids.actor);
    await expect(mini.locator(".sots-mini-track.is-health .sots-bubble.is-last")).toContainText("10");
    await mini.locator(".sots-mini-track.is-health [data-step='1']").click();
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.find((/** @type {any} */ i) => i.getFlag("sots-extras", "key") === "health").system.pool, ids.actor)).toBe(10);
    // each track shows a bubble for each point it stands at, the last one larger with the number
    await expect(bubbles("morale")).toHaveCount(8);
    await expect(bubbles("morale").last()).toHaveText("8");
    // an ability's dots take the General group's colour, as on the sheet
    const dot = (/** @type {import("@playwright/test").Locator} */ pip) => pip.evaluate((el) => getComputedStyle(el).borderTopColor);
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.find((/** @type {any} */ i) => i.getFlag("sots-extras", "key") === "warfare").update({ system: { rating: 4, pool: 4 } }), ids.actor);
    expect(await dot(mini.locator(".sots-mini-general .sots-pip").first())).toBe(await dot(sheet.locator(".sots-general .sots-pip").first()));
    // nothing runs past the mini sheet's edge
    expect(await mini.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.find((/** @type {any} */ i) => i.getFlag("sots-extras", "key") === "health").update({ system: { pool: -3 } }), ids.actor);
    await expect(bubbles("health").last()).toHaveText("-3");
    // below 0 they stack again, in a darker shade
    await expect(bubbles("health")).toHaveCount(3);
    await expect(bubbles("health").first()).not.toHaveAttribute("data-band", "0");
    // it sits above the hotbar
    const box = await mini.boundingBox();
    const hotbar = await gm.locator("#hotbar").boundingBox();
    if (box && hotbar) expect(box.y + box.height).toBeLessThanOrEqual(hotbar.y);
    await gm.evaluate(() => /** @type {any} */ (globalThis).ui.notifications?.clear());
    await gm.screenshot({ path: `${SHOTS}/sheet-tools.png` });
    // let go of the token and it goes
    await gm.evaluate(() => /** @type {any} */ (globalThis).canvas.tokens.releaseAll());
    await expect(mini).toHaveCount(0);
  } finally {
    await gm.evaluate(async ({ name, folded }) => {
      const g = /** @type {any} */ (game);
      for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DocumentSheetV2) await app.close();
      const ids = new Set(g.actors.filter((/** @type {any} */ x) => x.name.startsWith(name)).map((/** @type {any} */ a) => a.id));
      for (const scene of g.scenes) {
        const tokens = scene.tokens.filter((/** @type {any} */ t) => ids.has(t.actorId)).map((/** @type {any} */ t) => t.id);
        if (tokens.length) await scene.deleteEmbeddedDocuments("Token", tokens);
      }
      for (const id of ids) await g.actors.get(id).delete();
      for (const s of g.scenes.filter((/** @type {any} */ x) => x.name === "sots-extras sheet-tools scene")) await s.delete();
      await g.settings.set("sots-extras", "folded", folded);
    }, { name: NAME, folded: was });
  }
});
