/**
 * A hero's weapon: an attack item dropped on a combat ability becomes the
 * hero's weapon for it, shown under the row; its damage modifier is offered
 * on the ability's damage roll, and opening it edits it. Everything the spec
 * made is deleted after.
 */
import { expect, penOn, test, toPageOf, toTab } from "./fixtures.mjs";

const HERO = "sots-extras weapons hero";
const WEAPON = "sots-extras rapier";
const PICTURE = "icons/svg/sword.svg";

test("an attack item dropped on Warfare is the hero's weapon, and its modifier is offered", { tag: ["@core.68.8", "@core.132.8", "@antagonist.book-art.20"] }, async ({ gm }) => {
  try {
    const uuid = await gm.evaluate(async ([hero, weapon, img]) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === hero)) await a.delete();
      for (const i of g.items.filter((/** @type {any} */ x) => x.name === weapon)) await i.delete();
      const pc = await F.documents.Actor.create({ name: hero, type: "pc" });
      for (let i = 0; i < 100 && pc.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      // ranked, so the core book's loss for an ability with no ranks does not count against the weapon
      await pc.items.getName("Warfare").update({ "system.rating": 1, "system.pool": 1 });
      const item = await F.documents.Item.create({ name: weapon, img, type: "sots-extras.ability", system: { kind: "attack", ability: "", damage: { modifier: 2, fixed: 0 }, tracks: ["health"] } });
      await pc.sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 980 } });
      return item.uuid;
    }, /** @type {const} */ ([HERO, WEAPON, PICTURE]));
    const hero = gm.locator(".sots-hero:not(.sots-foe)");
    await toTab(hero, "general");
    const row = hero.locator(".sots-grow-row", { hasText: "Warfare" });
    const drop = await gm.evaluateHandle((u) => {
      const dt = new DataTransfer();
      dt.setData("text/plain", JSON.stringify({ type: "Item", uuid: u }));
      return dt;
    }, uuid);
    await row.locator(".sots-name").dispatchEvent("drop", { dataTransfer: drop });
    await expect(row.locator(".sots-weapon")).toHaveText(`${WEAPON} +2`);
    expect(await gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).items.filter((/** @type {any} */ i) => i.type === "sots-extras.ability").map((/** @type {any} */ i) => i.system.ability), HERO)).toEqual(["warfare"]);

    // the damage roll offers the weapon's modifier
    await row.locator("[data-action=damage]").click({ button: "right" });
    const dialog = gm.locator(".sots-roll-dialog");
    await expect(dialog.locator("[name=modifier]")).toHaveValue("2");
    await dialog.locator("[data-action=close], button[data-action=cancel]").first().click().catch(() => gm.keyboard.press("Escape"));
    await expect(dialog).toHaveCount(0);

    // the weapon's sheet edits its modifier, and the row follows
    await row.locator(".sots-weapon").click();
    const sheet = gm.locator(".sots-ability-sheet");
    await penOn(sheet);
    // its picture stands on its sheet
    await expect(sheet.locator("[data-action=picture] img")).toHaveAttribute("src", PICTURE);
    // which says what a click on it does
    await sheet.locator("[data-action=picture]").hover();
    await expect(gm.locator("#tooltip")).toHaveText("Picture: click to change");
    await toPageOf(sheet.locator("[name='system.damage.modifier']"));
    await sheet.locator("[name='system.damage.modifier']").fill("3");
    await sheet.locator("[name='system.damage.modifier']").press("Tab");
    await expect(row.locator(".sots-weapon")).toHaveText(`${WEAPON} +3`);

    // one that is hard to hide offers the Stealth test for it, its Difficulty left to the GM
    await hero.locator("[data-action=tab][data-tab=inventory]").first().click();
    const gear = hero.locator("[data-gear]", { has: gm.locator(`input[value="${WEAPON}"]`) });
    await expect(gear).toHaveCount(1);
    await expect(gear.locator("[data-action=hide]")).toHaveCount(0);
    await gm.evaluate(([n, w]) => /** @type {any} */ (game).actors.getName(n).items.getName(w).update({ "system.tags": ["Obvious"] }), /** @type {const} */ ([HERO, WEAPON]));
    await gear.locator("[data-action=hide]").click();
    await expect(dialog.locator("[name=difficulty]")).toHaveValue("");
    await expect(dialog).toContainText("An Obvious weapon is hard to hide.");
    await dialog.locator("[name=difficulty]").fill("6");
    await dialog.screenshot({ path: "aia-tmp/shots/hide-weapon.png" });
    await dialog.locator("button[data-action=ok]").click();
    const card = gm.locator("#sidebar .chat-message").last();
    await expect(card).toContainText("Stealth");
    await expect(card.locator(".sots-card-how")).toContainText(`Hide ${WEAPON}`);
  } finally {
    await gm.evaluate(async ([hero, weapon]) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2 || app instanceof F.applications.api.DialogV2) await app.close();
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === hero)) await a.delete();
      for (const i of g.items.filter((/** @type {any} */ x) => x.name === weapon)) await i.delete();
    }, /** @type {const} */ ([HERO, WEAPON]));
  }
});
