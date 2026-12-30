/**
 * The Threshold, Armor or Grit a foe has only at times: typed on its sheet
 * with the words that say when, held by the GM's tick or by an attack the
 * words name, met by attacks and taken off damage. Made-up values; all it
 * made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";

const SHOTS = "test-results/phase2-small";

test("a foe's other Threshold and Armor hold when the GM says so, or against the attack they name", { tag: ["@core.162.1", "@core.197.22", "@lf.24.1"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras foe alt check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 8, Sorcery: 8, Health: 10, Morale: 8 } },
    { key: "foe", name: "foe", type: "npc", system: { stats: { hitThreshold: 3, armor: 6 }, resources: { health: { min: -12, value: 20, max: 20 } } } },
  ]);
  const foe = (/** @type {string} */ expr) => gm.evaluate(([uuid, path]) => /** @type {any} */ (foundry).utils.getProperty(/** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor, path), /** @type {const} */ ([ids.tokens.foe, expr]));
  const sheet = gm.locator(".sots-foe");
  const row = (/** @type {string} */ key) => sheet.locator(`.sots-foe-alt[data-entry=${key}]`);
  const pick = sheet.locator("[data-add-alt]");
  const dialog = player.locator(".sots-roll-dialog");
  const open = (/** @type {string} */ name) => player.evaluate(async ([id, ability]) => {
    const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
    void rollTest(/** @type {any} */ (game).actors.get(id).items.getName(ability), { board: true });
  }, /** @type {const} */ ([ids.actors.hero, name]));
  const close = async () => {
    await dialog.locator("[data-action=close]").first().click();
    await expect(dialog).toHaveCount(0);
  };
  try {
    await gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 680 } }), ids.tokens.foe);
    await expect(sheet.locator(".sots-foe-alt")).toHaveCount(0);
    await pick.selectOption("hitThreshold");
    await row("hitThreshold").locator("[data-alt-field=n]").fill("5");
    await row("hitThreshold").locator("[data-alt-field=when]").fill("lid up");
    await row("hitThreshold").locator("[data-alt-field=when]").press("Tab");
    await expect.poll(() => foe("flags.sots-extras.foe.alt")).toEqual({ hitThreshold: { on: false, n: 5, when: "lid up" } });
    await expect(pick.locator("option[value=hitThreshold]")).toHaveCount(0);
    await pick.selectOption("armor");
    await row("armor").locator("[data-alt-field=n]").fill("0");
    await row("armor").locator("[data-alt-field=when]").fill("Sorcery");
    await row("armor").locator("[data-alt-field=when]").press("Tab");
    await expect.poll(() => foe("flags.sots-extras.foe.alt.armor")).toEqual({ on: false, n: 0, when: "Sorcery" });

    // not held: an attack meets the foe's own
    await aimAt(player, ids.tokens.foe);
    await open("Warfare");
    await expect(dialog.locator("[name=difficulty]")).toHaveValue("3");
    await close();
    await row("hitThreshold").locator("[data-alt-field=on]").check();
    await expect.poll(() => player.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.getFlag("sots-extras", "foe").alt.hitThreshold.on, ids.tokens.foe)).toBe(true);
    // behind it the foe strikes worse, and its window says why
    await row("hitThreshold").locator("[data-alt-field=hits]").fill("-3");
    await row("hitThreshold").locator("[data-alt-field=hits]").press("Tab");
    await expect.poll(() => foe("flags.sots-extras.foe.alt.hitThreshold.hits")).toBe(-3);
    const on = () => gm.evaluate(async (uuid) => {
      const { fieldPenalty } = await import(new URL("/modules/sots-extras/scripts/rules/field.mjs", location.href).href);
      return fieldPenalty(/** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor, ["health"], "warfare");
    }, ids.tokens.foe);
    expect(await on()).toEqual([{ key: "guard", n: -3, text: "On guard, lid up −3" }]);
    await gm.mouse.move(5, 5);
    await sheet.screenshot({ path: `${SHOTS}/foe-sheet.png` });
    // at the size it opens, nothing runs past the paper
    expect(await sheet.evaluate((el) => [el, ...el.querySelectorAll(".window-content, .window-content *")].filter((x) => getComputedStyle(x).overflowX === "auto" && x.scrollWidth > x.clientWidth + 1).map((x) => x.getAttribute("class")))).toEqual([]);
    await open("Warfare");
    await expect(dialog.locator("[name=difficulty]")).toHaveValue("5");
    await expect(dialog.locator(".sots-roll-met")).toContainText("lid up");
    await dialog.screenshot({ path: `${SHOTS}/foe-threshold-dialog.png` });
    await dialog.locator("[name=spend]").fill("4");
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
    const hit = gm.locator("#sidebar .chat-message", { hasText: "lid up" }).last();
    await expect(hit.locator(".is-hit")).toContainText("Threshold 5");
    // a blow meets the Armor, Sorcery does not
    await expect(hit.locator("[data-sots-apply=health]").first()).toBeVisible();
    await expect(hit).toContainText("− Armor 6)");
    await open("Sorcery");
    await dialog.locator("[name=difficulty]").fill("5");
    await dialog.locator("[name=spend]").fill("4");
    await dialog.locator("button[data-action=ok]").click();
    const spell = gm.locator("#sidebar .chat-message", { hasText: "(Armor 0: Sorcery)" }).last();
    await expect(spell.locator("[data-sots-apply=health]").first()).toBeVisible();
    await expect(spell).not.toContainText("− Armor");
    await gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.sheet.close(), ids.tokens.foe);
    await expect(sheet).toHaveCount(0);
    await spell.screenshot({ path: `${SHOTS}/foe-armor-card.png` });
    await gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.sheet.render({ force: true }), ids.tokens.foe);
    // taken off, the foe's own stands alone
    await row("hitThreshold").hover();
    await row("hitThreshold").locator("[data-action=removeAlt]").click();
    await expect(row("hitThreshold")).toHaveCount(0);
    expect(await foe("flags.sots-extras.foe.alt.hitThreshold")).toBeUndefined();
  } finally {
    await gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid)?.actor?.sheet?.close(), ids.tokens.foe);
    await strikeFight(gm, player, ids);
  }
});
