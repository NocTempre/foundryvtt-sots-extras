/**
 * What ails a hero, on the Inventory tab: a disease with its stage and the
 * test that resists it, a poison once it is taken, and a Sphere dropped on the
 * sheet. The box is not there while nothing ails the hero. Invented names.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";

const NAME = "sots-extras afflictions check";

test("diseases and poisons stand in their own box, and a dropped Sphere joins the list with its marks", async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/afflictions", { recursive: true });
  fs.mkdirSync("test-results/phase2-small", { recursive: true });
  const playerId = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const made = await gm.evaluate(async ([name, user]) => {
    const { Actor, Item } = /** @type {any} */ (foundry).documents;
    const hero = await Actor.create({ name, type: "pc", ownership: { default: 0, [String(user)]: 3 } });
    const sphere = await Item.create({ name: `${name} sphere`, type: "equipment", ownership: { default: 2 }, system: { categoryId: "sphere", fields: { health: false, morale: true } } });
    return { hero: hero.id, sphere: sphere.uuid, categories: Object.keys(/** @type {any} */ (game).settings.get("investigator", "equipmentCategories")) };
  }, /** @type {const} */ ([NAME, playerId]));
  try {
    expect(made.categories).toEqual(expect.arrayContaining(["general", "protective", "sorcerous", "poison", "disease", "curse", "sphere"]));
    await player.evaluate(async (id) => { const s = /** @type {any} */ (game).actors.get(id).sheet; await s.render(true); s.changeTab("inventory", "primary"); }, made.hero);
    const sheet = player.locator(".sots-hero:not(.sots-foe)");
    const box = sheet.locator("[data-application-part=afflictions]");
    const gear = sheet.locator("[data-application-part=gear] [data-gear]");
    await expect(sheet.locator("[data-application-part=gear]")).toBeVisible();
    await expect(box).toBeHidden();
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).createEmbeddedDocuments("Item", [
      { name: "The wheezes", type: "equipment", system: { categoryId: "disease", fields: { difficulty: 5, resist: "Health", stage1: "You squeak.", stage2: "You whistle.", special: "Worse in the rain." } } },
      { name: "Bad jam", type: "equipment", system: { categoryId: "poison", fields: { test: "Difficulty 4 Morale", minor: "Hiccups.", severe: "Louder hiccups." } } },
    ]), made.hero);
    await expect(box.locator(".sots-ail")).toHaveCount(1);
    await expect(gear).toHaveCount(1);
    // a stage worse twice, and no further than the stages it has
    const worse = box.locator("[data-action=stage][data-step='1']");
    await worse.click();
    await expect(box).toContainText("You squeak.");
    await worse.click();
    await expect(box).toContainText("Stage 2 of 2");
    // the carried poison is taken
    await gear.locator("[data-action=takePoison]").click();
    await expect(box.locator(".sots-ail")).toHaveCount(2);
    await expect(gear).toHaveCount(0);
    await player.mouse.move(5, 5);
    await sheet.screenshot({ path: "aia-tmp/shots/afflictions/tab.png" });
    // the test to resist opens with its Difficulty, which a low Health does not raise
    await gm.evaluate(async (id) => {
      const track = /** @type {any} */ (game).actors.get(id).items.find((/** @type {any} */ i) => i.system.linkToResource && i.system.resourceId === "health");
      await track.update({ "system.pool": -3 });
    }, made.hero);
    await box.locator(".sots-ail", { hasText: "The wheezes" }).locator("[data-action=resist]").click();
    const dialog = player.locator(".sots-roll-dialog");
    await expect(dialog.locator("[name=difficulty]")).toHaveValue("5");
    await expect(dialog.locator(".sots-roll-raise")).toHaveCount(0);
    // failed it would be a stage worse, but it has no worse one; passed it is a stage better
    const roll = async (/** @type {string} */ difficulty) => {
      await dialog.locator("[name=difficulty]").fill(difficulty);
      await dialog.locator("button[data-action=ok]").click();
      await expect(dialog).toHaveCount(0);
    };
    const said = player.locator("#sidebar .chat-message .sots-band-card");
    await player.evaluate(() => { const ui = /** @type {any} */ (globalThis).ui; ui.sidebar.expand?.(); ui.sidebar.changeTab("chat", "primary"); });
    const wheezes = box.locator(".sots-ail", { hasText: "The wheezes" });
    await roll("1");
    await expect(wheezes).toContainText("Stage 1 of 2");
    await expect(said.last()).toContainText("You squeak.");
    await wheezes.locator("[data-action=resist]").click();
    await roll("40");
    await expect(wheezes).toContainText("Stage 2 of 2");
    await expect(said.last()).toContainText("does not resist The wheezes");
    await said.last().screenshot({ path: "test-results/phase2-small/affliction-card.png" });
    // a poison settles: only the effect it has is shown, until it is taken back
    const jam = box.locator(".sots-ail", { hasText: "Bad jam" });
    await jam.locator("[data-action=resist]").click();
    await expect(dialog.locator("[name=difficulty]")).toHaveValue("4");
    await roll("40");
    await expect(jam).toContainText("Severe: Louder hiccups.");
    await expect(jam).not.toContainText("Minor");
    await expect(jam.locator("[data-action=resist]")).toHaveCount(0);
    await player.mouse.move(5, 5);
    await box.screenshot({ path: "test-results/phase2-small/affliction-stage.png" });
    await jam.locator("[data-action=unsettle]").click();
    await jam.locator("[data-action=resist]").click();
    await roll("1");
    await expect(jam).toContainText("Minor: Hiccups.");
    await expect(jam).not.toContainText("Severe");
    // a Sphere dropped away from its list
    await player.evaluate(([id, uuid]) => {
      const el = /** @type {HTMLElement} */ (/** @type {any} */ (game).actors.get(id).sheet.element.querySelector("[data-application-part=gear]"));
      const dataTransfer = new DataTransfer();
      dataTransfer.setData("text/plain", JSON.stringify({ type: "Item", uuid }));
      el.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }));
    }, /** @type {const} */ ([made.hero, made.sphere]));
    const sphere = sheet.locator("[data-list-name=spheres] [data-entry]");
    await expect(sphere).toHaveCount(1);
    await expect(sphere.locator("[data-kind=morale]")).toHaveAttribute("aria-pressed", "true");
    await expect(sphere.locator("[data-kind=health]")).toHaveAttribute("aria-pressed", "false");
    await expect(gear).toHaveCount(0);
  } finally {
    await gm.evaluate(async (name) => {
      for (const list of [/** @type {any} */ (game).actors, /** @type {any} */ (game).items]) for (const d of list.filter((/** @type {any} */ x) => x.name.startsWith(name))) await d.delete();
    }, NAME);
  }
});
