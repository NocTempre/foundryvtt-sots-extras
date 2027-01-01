/**
 * A hero's own gear that does something, made on a player's seat in the gear
 * step: a signature weapon whose size sets its Damage Modifier, armor of one
 * of the books' kinds, and an example that costs nothing. What only the GM may
 * set is locked, the armor counts at once, the weapon is attacked with, and the
 * Grit of iconic gear follows the hero's own numbers. Made-up things; all it
 * made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";

const NAME = "sots-extras signature check";
const SCENE = "sots-extras signature scene";
const SHOTS = "aia-tmp/shots/signature";
const RULES = { weaponSmall: -1, weaponMedium: 2, weaponLarge: 4, buildGear: 5, buildGrit: 1, tables: { heroSteps: [{ step: "1.", text: "Made-up words for gear.", check: "gear" }] } };

test("a signature weapon, signature armor and an example go into the hero's gear and count in play", { tag: ["@core.11.16", "@core.132.8", "@core.136.2"] }, async ({ gm, player }) => {
  test.setTimeout(180_000);
  fs.mkdirSync(SHOTS, { recursive: true });
  const user = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const made = await gm.evaluate(async ([name, owner, rules, scene]) => {
    const g = /** @type {any} */ (game);
    const was = g.settings.get("sots-extras", "rules");
    const guns = g.settings.get("sots-extras", "firearms");
    await g.settings.set("sots-extras", "firearms", false);
    await g.settings.set("sots-extras", "rules", rules);
    const { Actor, Item, Scene } = /** @type {any} */ (foundry).documents;
    const before = g.scenes.active?.id ?? "";
    // the reference buttons, like all of Foundry's, open with a scene alone
    await (await Scene.create({ name: scene, width: 1000, height: 800, tokenVision: false })).activate();
    const hero = await Actor.create({ name, type: "pc", ownership: { default: 0, [String(owner)]: 3 } });
    const ownership = { default: 2 };
    const items = await Item.createDocuments([
      { name: `${name} bark coat`, type: "equipment", ownership, system: { categoryId: "protective", fields: { cost: "Wealth 1", location: "Body", armor: 3, swim: 5 } } },
      { name: `${name} lantern`, type: "equipment", ownership, system: { categoryId: "general", fields: {} } },
      { name: `${name} dear lantern`, type: "equipment", ownership, system: { categoryId: "general", fields: { cost: "Wealth 2" } } },
      { name: `${name} hand cannon`, type: "sots-extras.ability", ownership, flags: { "sots-extras": { import: { book: "core", id: "core.firearm.madeup" } } }, system: { kind: "attack", ability: "warfare", damage: { modifier: 0, fixed: 0 }, tracks: ["health"], dodgeable: true } },
      { name: `${name} club`, type: "sots-extras.ability", ownership, system: { kind: "attack", ability: "warfare", damage: { modifier: 1, fixed: 0 }, tracks: ["health"], dodgeable: true } },
    ]);
    return { was, guns, before, hero: hero.id, items: items.map((/** @type {any} */ i) => i.id) };
  }, /** @type {const} */ ([NAME, user, RULES, SCENE]));
  const gear = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.filter((/** @type {any} */ i) => i.type === "equipment" || i.type === "sots-extras.ability").map((/** @type {any} */ i) => ({ name: i.name, iconic: i.getFlag("sots-extras", "iconic") === true, modifier: i.system.damage?.modifier, armor: i.system.fields?.armor, swim: i.system.fields?.swim })), made.hero);
  const walk = player.locator("#sots-extras-reference-heroSteps");
  const here = walk.locator("tr.is-here");
  const board = player.locator(".sots-signature");
  try {
    await expect.poll(() => player.evaluate((name) => {
      const c = /** @type {any} */ (globalThis).canvas;
      return Boolean(c.ready && !c.loading && c.scene?.name === name);
    }, SCENE), { timeout: 30_000 }).toBe(true);
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules").weaponLarge)).toBe(4);
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true, position: { left: 130, top: 80, width: 900, height: 800 } }), made.hero);
    const sheet = player.locator(".sots-hero").first();
    const group = player.locator('#scene-controls [data-control="sotsReferences"]');
    if (await group.getAttribute("aria-pressed") !== "true") await group.click();
    await player.locator('#scene-controls-tools [data-tool="topic-making-a-hero"]').click();
    await walk.locator('tr[data-step="1"] .sots-walk-line').click();
    await expect(here).toHaveAttribute("data-step", "1");

    // a weapon: its size says the number, which a player can't type over
    await here.locator('[data-action=signature][data-kind="weapon"]').click();
    await expect(board).toBeVisible();
    await board.locator("[name=name]").fill("Grandmother's hook");
    await expect(board.locator("[name=modifier]")).toHaveValue("-1");
    // the whole name shows
    const [says, size] = [await board.locator("[name=name]").boundingBox(), await board.locator("[name=size]").boundingBox()];
    expect(Math.abs(Number(says?.width) - Number(size?.width))).toBeLessThan(2);
    await board.locator("[name=size]").selectOption("large");
    await expect(board.locator("[name=modifier]")).toHaveValue("4");
    await expect(board.locator("[name=modifier]")).toBeDisabled();
    await expect(board.locator("[name=tags]")).toBeDisabled();
    await player.screenshot({ path: `${SHOTS}/weapon.png` });
    await board.locator("button[data-action=ok]").click();
    await expect(board).toHaveCount(0);
    await expect.poll(gear).toEqual([expect.objectContaining({ name: "Grandmother's hook", iconic: true, modifier: 4 })]);
    await expect(here.locator(".sots-does")).toHaveText(["Damage +4"]);

    // armor: a kind says its numbers, and it counts at once
    await here.locator('[data-action=signature][data-kind="armor"]').click();
    await board.locator("[name=name]").fill("Moth-eaten coat");
    await board.locator("[name=kind]").selectOption({ label: `${NAME} bark coat` });
    await expect(board.locator("[name=armor]")).toHaveValue("3");
    await expect(board.locator("[name=armor]")).toBeDisabled();
    await player.screenshot({ path: `${SHOTS}/armor.png` });
    await board.locator("button[data-action=ok]").click();
    await expect.poll(async () => (await gear()).find((i) => i.name === "Moth-eaten coat")).toMatchObject({ iconic: true, armor: 3, swim: 5 });

    // the list has what is free, and not what costs Wealth
    const examples = here.locator("[name=example]");
    await expect(examples.locator("option", { hasText: `${NAME} lantern` })).toHaveCount(1);
    await expect(examples.locator("option", { hasText: "dear lantern" })).toHaveCount(0);
    await expect(examples.locator("option", { hasText: "bark coat" })).toHaveCount(0);
    // a gun, only while the book's optional rule is on
    await expect(examples.locator("option", { hasText: "hand cannon" })).toHaveCount(0);
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "firearms", true));
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "firearms"))).toBe(true);
    await player.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-reference-heroSteps").render());
    await expect(examples.locator("option", { hasText: "hand cannon" })).toHaveCount(1);
    await examples.selectOption({ label: `${NAME} club · Damage +1` });
    await expect.poll(async () => (await gear()).length).toBe(3);
    await expect(examples).toHaveValue("");
    await examples.selectOption({ label: `${NAME} lantern` });
    await expect.poll(async () => (await gear()).filter((i) => i.iconic).length).toBe(4);
    await player.screenshot({ path: `${SHOTS}/step.png` });

    // the star is the one mark: off in the step, off on the sheet
    await here.locator(".sots-walk-row", { has: player.locator('input[type=text][value$="lantern"]') }).locator("input[type=checkbox]").uncheck();
    await expect.poll(async () => (await gear()).filter((i) => i.iconic).length).toBe(3);
    await sheet.locator("[data-action=tab][data-tab=inventory]").first().click();
    const row = (/** @type {string} */ name) => sheet.locator("[data-gear]", { has: player.locator(`input[value="${name}"]`) });
    await expect(row(`${NAME} lantern`).locator("[data-action=iconic]")).toHaveAttribute("aria-pressed", "false");
    await expect(row("Moth-eaten coat").locator("[data-action=iconic]")).toHaveAttribute("aria-pressed", "true");
    await expect(row("Moth-eaten coat").locator(".sots-does")).toHaveText("Armor 3");
    const [star, box] = [await row("Moth-eaten coat").locator(".sots-star").boundingBox(), await row("Moth-eaten coat").locator("input[type=text]").boundingBox()];
    expect(Number(star?.x)).toBeLessThan(Number(box?.x));
    await sheet.screenshot({ path: `${SHOTS}/sheet.png` });

    // in play: the armor counts, and the weapon is there to attack with
    expect(await player.evaluate(async (id) => {
      const { withWorn } = await import(new URL("/modules/sots-extras/scripts/rules/worn.mjs", location.href).href);
      return withWorn(/** @type {any} */ (game).actors.get(id), "armor");
    }, made.hero)).toBe(3);
    expect(await player.evaluate(async (id) => {
      const { weaponsOf } = await import(new URL("/modules/sots-extras/scripts/sheet/ability-item.mjs", location.href).href);
      return weaponsOf(/** @type {any} */ (game).actors.get(id), "warfare").map((/** @type {any} */ w) => w.name);
    }, made.hero)).toEqual(expect.arrayContaining(["Grandmother's hook", `${NAME} club`]));

    // the hero's own numbers for the Grit of iconic gear, in Edit the sheet
    await gm.evaluate(async (id) => {
      const app = /** @type {any} */ (game).actors.get(id).sheet;
      await app.render({ force: true, position: { left: 130, top: 80, width: 900, height: 800 } });
      app.changeTab("inventory", "primary");
      app.edit("sheet");
    }, made.hero);
    const theirs = gm.locator(".sots-hero").first();
    const need = theirs.locator("[name='flags.sots-extras.sheet.iconicNeed']");
    await expect(need).toHaveAttribute("placeholder", "5");
    await theirs.screenshot({ path: `${SHOTS}/grit.png` });
    await need.fill("3");
    await need.press("Tab");
    await theirs.locator("[name='flags.sots-extras.sheet.iconicGrit']").fill("2");
    await theirs.locator("[name='flags.sots-extras.sheet.iconicGrit']").press("Tab");
    await expect(sheet.locator(".sots-iconic-count")).toHaveText("3 marked as iconic gear: Grit 2");
  } finally {
    await player.evaluate(() => Promise.all([...(/** @type {any} */ (foundry)).applications.instances.values()].filter((/** @type {any} */ a) => a.id === "sots-extras-reference-heroSteps" || a.document?.documentName === "Actor").map((/** @type {any} */ a) => a.close({ animate: false }))));
    await gm.evaluate(async (m) => {
      const g = /** @type {any} */ (game);
      await g.actors.get(m.hero)?.sheet.close({ animate: false });
      await g.actors.get(m.hero)?.delete();
      await /** @type {any} */ (foundry).documents.Item.deleteDocuments(m.items.filter((/** @type {string} */ i) => g.items.has(i)));
      await g.settings.set("sots-extras", "rules", m.was);
      await g.settings.set("sots-extras", "firearms", m.guns);
      if (m.before) await g.scenes.get(m.before)?.activate();
      for (const s of g.scenes.filter((/** @type {any} */ x) => x.name === m.scene)) await s.delete();
    }, { ...made, scene: SCENE });
  }
});
