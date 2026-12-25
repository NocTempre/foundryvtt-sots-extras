/**
 * What ails a hero, on the Inventory tab: a disease with its stage and the
 * test that resists it, a poison once it is taken, and a Sphere dropped on the
 * sheet. The box is not there while nothing ails the hero. Invented names.
 * A disease whose test only holds it, and a curse the GM alone moves by stages.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";

const NAME = "sots-extras afflictions check";

test("diseases and poisons stand in their own box, and a dropped Sphere joins the list with its marks", { tag: ["@core.77.18", "@core.85.6", "@core.85.9", "@core.138.3", "@antagonist.sanctums.11"] }, async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/afflictions", { recursive: true });
  fs.mkdirSync("test-results/phase2-small", { recursive: true });
  const playerId = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const made = await gm.evaluate(async ([name, user]) => {
    const { Actor, Item } = /** @type {any} */ (foundry).documents;
    const hero = await Actor.create({ name, type: "pc", ownership: { default: 0, [String(user)]: 3 } });
    const sphere = await Item.create({ name: `${name} sphere`, type: "equipment", ownership: { default: 2 }, system: { categoryId: "sphere", fields: { health: false, morale: true } } });
    return { hero: hero.id, sphere: sphere.uuid, categories: Object.keys(/** @type {any} */ (game).settings.get("investigator", "equipmentCategories")) };
  }, /** @type {const} */ ([NAME, playerId]));
  const rules = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  try {
    expect(made.categories).toEqual(expect.arrayContaining(["general", "protective", "sorcerous", "poison", "disease", "curse", "sphere"]));
    await player.evaluate(async (id) => {
      const s = /** @type {any} */ (game).actors.get(id).sheet;
      await s.render(true);
      s.changeTab("inventory", "primary");
    }, made.hero);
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
    await box.locator(".sots-ail", { hasText: "The wheezes" }).locator("[data-action=resist]").click({ button: "right" });
    const dialog = player.locator(".sots-roll-dialog");
    await expect(dialog.locator("[name=difficulty]")).toHaveValue("5");
    await expect(dialog.locator("[name^='on.']")).toHaveCount(0);
    // failed it would be a stage worse, but it has no worse one; passed it is a stage better
    const roll = async (/** @type {string} */ difficulty) => {
      await dialog.locator("[name=difficulty]").fill(difficulty);
      await dialog.locator("button[data-action=ok]").click();
      await expect(dialog).toHaveCount(0);
    };
    const said = player.locator("#sidebar .chat-message .sots-band-card");
    await player.evaluate(() => {
      const ui = /** @type {any} */ (globalThis).ui;
      ui.sidebar.expand?.();
      ui.sidebar.changeTab("chat", "primary");
    });
    const wheezes = box.locator(".sots-ail", { hasText: "The wheezes" });
    await roll("1");
    await expect(wheezes).toContainText("Stage 1 of 2");
    await expect(said.last()).toContainText("You squeak.");
    await wheezes.locator("[data-action=resist]").click({ button: "right" });
    await roll("40");
    await expect(wheezes).toContainText("Stage 2 of 2");
    await expect(said.last()).toContainText("does not resist The wheezes");
    await said.last().screenshot({ path: "test-results/phase2-small/affliction-card.png" });
    // a failure a best thing in life would mend does nothing yet: one use makes it a success, or it is let stand
    await gm.evaluate(async (id) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", { ...g.settings.get("sots-extras", "rules"), bestBonus: 1 });
      await g.actors.get(id).setFlag("sots-extras", "sheet", { best: [{ id: "b1", text: "Plum brandy", mark: false }, { id: "b2", text: "A quiet stair", mark: false }] });
    }, made.hero);
    await expect.poll(() => player.evaluate((id) => /** @type {any} */ (game).settings.get("sots-extras", "rules").bestBonus === 1 && /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet")?.best?.length, made.hero)).toBe(2);
    const cards = () => said.count();
    const last = player.locator("#sidebar .chat-message", { has: player.locator(".dice-total") }).last();
    /** One short of the Difficulty, whatever the die says. */
    const shortBy1 = async () => {
      await wheezes.locator("[data-action=resist]").click({ button: "right" });
      await player.evaluate(() => /** @type {any} */ (globalThis).Hooks.once("preCreateChatMessage", (/** @type {any} */ m) => {
        void m.updateSource({ "system.difficulty.base": m.rolls[0].total + 1 });
      }));
      await roll("6");
    };
    const before = await cards();
    await shortBy1();
    await expect(last.locator("[data-sots-stands]")).toHaveText("Let it stand");
    await expect(wheezes).toContainText("Stage 2 of 2");
    expect(await cards()).toBe(before);
    await player.mouse.move(5, 5);
    await last.screenshot({ path: "aia-tmp/shots/afflictions/best-before.png" });
    await last.locator("[data-sots-best]").click();
    await player.locator("#context-menu .context-item", { hasText: "Plum brandy" }).click();
    await expect(wheezes).toContainText("Stage 1 of 2");
    await expect(said).toHaveCount(before + 1);
    const mended = player.locator("#sidebar .chat-message", { has: player.locator(".sots-best-icon.is-used") }).last();
    await expect(mended.locator("[data-sots-stands]")).toHaveCount(0);
    await player.mouse.move(5, 5);
    await mended.screenshot({ path: "aia-tmp/shots/afflictions/best-after.png" });
    await shortBy1();
    await expect(wheezes).toContainText("Stage 1 of 2");
    // the card keeps what waits: the player reloads, and the GM lets it stand for them
    await player.reload();
    await player.waitForFunction(() => /** @type {any} */ (globalThis).game?.ready === true);
    await player.evaluate(async (id) => {
      const ui = /** @type {any} */ (globalThis).ui;
      ui.sidebar.expand?.();
      ui.sidebar.changeTab("chat", "primary");
      const s = /** @type {any} */ (game).actors.get(id).sheet;
      await s.render(true);
      s.changeTab("inventory", "primary");
    }, made.hero);
    await expect(last.locator("[data-sots-stands]")).toHaveCount(1);
    await expect(wheezes).toContainText("Stage 1 of 2");
    await gm.evaluate(() => {
      const ui = /** @type {any} */ (globalThis).ui;
      ui.sidebar.expand?.();
      ui.sidebar.changeTab("chat", "primary");
    });
    await gm.locator("#sidebar .chat-message [data-sots-stands]").click();
    await expect(wheezes).toContainText("Stage 2 of 2");
    await expect(player.locator("[data-sots-stands]")).toHaveCount(0);
    // a poison settles: only the effect it has is shown, until it is taken back
    const jam = box.locator(".sots-ail", { hasText: "Bad jam" });
    await jam.locator("[data-action=resist]").click({ button: "right" });
    await expect(dialog.locator("[name=difficulty]")).toHaveValue("4");
    await roll("40");
    await expect(jam).toContainText("Severe: Louder hiccups.");
    await expect(jam).not.toContainText("Minor");
    await expect(jam.locator("[data-action=resist]")).toHaveCount(0);
    await player.mouse.move(5, 5);
    await box.screenshot({ path: "test-results/phase2-small/affliction-stage.png" });
    await jam.locator("[data-action=unsettle]").click();
    await jam.locator("[data-action=resist]").click({ button: "right" });
    await roll("1");
    await expect(jam).toContainText("Minor: Hiccups.");
    await expect(jam).not.toContainText("Severe");
    // passing the test of a disease that says so only holds it where it is
    await gm.evaluate(async (id) => {
      const actor = /** @type {any} */ (game).actors.get(id);
      await actor.items.getName("The wheezes").update({ "system.fields.holds": true, "flags.sots-extras.stage": 1 });
      await actor.createEmbeddedDocuments("Item", [{ name: "The hops", type: "equipment", system: { categoryId: "curse", fields: { power: 2, effect: "You hop.", stage1: "You hop higher.", stage2: "You never land.", escape: "Apologize to a frog." } } }]);
    }, made.hero);
    await expect(wheezes).toContainText("Passing its test: holds it at this stage");
    await wheezes.locator("[data-action=resist]").click({ button: "right" });
    await roll("1");
    await expect(said.last()).toContainText("It gets no worse: still stage 1 of 2.");
    await expect(wheezes).toContainText("Stage 1 of 2");
    // a curse gets worse as the GM says, and its hero reads its stages and its way out once they are shown
    const hops = box.locator(".sots-ail", { hasText: "The hops" });
    await expect(hops).toContainText("You hop.");
    await expect(hops).not.toContainText("Stage");
    await expect(hops).not.toContainText("Apologize to a frog.");
    // nor does its own window say
    await hops.locator("[data-action=openLink]").click();
    const own = player.locator(".application.sheet", { hasText: "The hops", has: player.locator('label[title="Effect"]') });
    const field = (/** @type {string} */ name) => own.locator(`label[title="${name}"]`);
    await expect(field("Effect")).toBeVisible();
    for (const name of ["Stage 1", "Stage 2", "Escape clause", "Players see its escape clause"]) await expect(field(name)).toBeHidden();
    await own.screenshot({ path: "test-results/phase2-small/curse-window-hidden.png" });
    await expect(hops.locator("[data-action=stage]")).toHaveCount(0);
    await gm.evaluate(async (id) => {
      const s = /** @type {any} */ (game).actors.get(id).sheet;
      await s.render(true);
      s.changeTab("inventory", "primary");
    }, made.hero);
    const theirs = gm.locator(".sots-hero:not(.sots-foe) .sots-ail", { hasText: "The hops" });
    await gm.locator(".sots-hero:not(.sots-foe) [data-application-part=afflictions]").screenshot({ path: "test-results/phase2-small/curse-hidden.png" });
    await theirs.locator("[data-action=stage][data-step='1']").click();
    await expect(theirs).toContainText("You hop higher.");
    await expect(hops).not.toContainText("You hop higher.");
    await theirs.locator("[data-shows=stages]").click();
    await expect(hops).toContainText("You hop higher.");
    await expect(field("Stage 1")).toBeVisible();
    await expect(field("Stage 2"), "a stage to come stays the GM's").toBeHidden();
    await theirs.locator("[data-shows=escape]").click();
    await expect(hops).toContainText("Apologize to a frog.");
    await expect(field("Escape clause")).toBeVisible();
    await expect(hops.locator("[data-action=showCurse]")).toHaveCount(0);
    await theirs.locator("[data-action=stage][data-step='1']").click();
    await expect(hops).toContainText("You never land.");
    await theirs.locator("[data-action=stage][data-step='-1']").click();
    await expect(hops).toContainText("Stage 1 of 2");
    await gm.mouse.move(5, 5);
    await gm.locator(".sots-hero:not(.sots-foe) [data-application-part=afflictions]").screenshot({ path: "test-results/phase2-small/affliction-curse.png" });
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
    await gm.evaluate(async ([name, was]) => {
      await /** @type {any} */ (game).settings.set("sots-extras", "rules", was);
      for (const list of [/** @type {any} */ (game).actors, /** @type {any} */ (game).items]) for (const d of list.filter((/** @type {any} */ x) => x.name.startsWith(name))) await d.delete();
    }, /** @type {const} */ ([NAME, rules]));
  }
});
