/**
 * Book rules the GM or a player plays by hand, each on the board or the sheet
 * where it is done: a trap written as a foe, a dodge from its Maneuver, a
 * search with the ability something was hidden with, and a weapon that helps a
 * Maneuver; then the traps a book's import made. Made-up names and numbers;
 * all it made is deleted.
 */
import { bring, expect, test, toPageOf } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";

const NAME = "sots-extras by hand";
const RULES = { talentRank: 5, maneuverLoss: 1 };

test("a trap written by hand strikes, is dodged and is looked for, and a weapon helps a Maneuver", { tag: ["@core.38.9", "@core.52.12", "@core.72.6", "@core.94.5", "@core.96.20", "@core.132.15"] }, async ({ gm, player, steps }) => {
  const ids = await stageFight(gm, player, NAME, [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 8, Athletics: 6, Burglary: 4, Health: 10 }, system: { stats: { hitThreshold: 1 } }, items: [
      { name: "Made-up cosh", type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", tracks: ["health"], tags: ["Stun 2"], damage: { modifier: 0, fixed: 0 } } },
    ] },
    { key: "trap", name: "Falling pail", type: "npc" },
    { key: "foe", name: "Haunt", type: "npc", system: { stats: { hitThreshold: 2 }, resources: { health: { min: -12, value: 20, max: 20 } } } },
  ]);
  const dialog = gm.locator(".sots-roll-dialog");
  const theirs = player.locator(".sots-roll-dialog");
  const trap = () => gm.evaluate((u) => {
    const a = /** @type {any} */ (globalThis).fromUuidSync(u).actor;
    return { none: a.getFlag("sots-extras", "foe")?.none, stealth: a.system.stats.stealth, notes: a.system.notes, attacks: a.items.map((/** @type {any} */ i) => i.system.ability).sort() };
  }, ids.tokens.trap);
  try {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules").talentRank)).toBe(5);

    steps.step("96.20 and 38.9: a trap is a foe with no tracks, its attacks, its Stealth and what stops it", async () => {
      await gm.evaluate((u) => {
        void /** @type {any} */ (globalThis).fromUuidSync(u).actor.sheet.render({ force: true, position: { left: 20, top: 10, width: 900, height: 680 } });
      }, ids.tokens.trap);
      const sheet = gm.locator(".sots-foe");
      for (const track of ["health", "morale"]) {
        await sheet.locator(`input[name='flags.sots-extras.foe.none.${track}']`).check();
        await expect(sheet.locator(`[name='system.resources.${track}.max']`)).toHaveCount(0);
      }
      await sheet.locator("[name='system.stats.stealth']").fill("-2");
      await sheet.locator("[name='system.stats.stealth']").press("Tab");
      for (const [i, ability] of ["warfare", "sorcery", "sway"].entries()) {
        await toPageOf(sheet.locator("[data-add-attack]"));
        await sheet.locator("[data-add-attack]").selectOption(ability);
        await expect(sheet.locator(".sots-foe-attack")).toHaveCount(i + 1);
      }
      const notes = sheet.locator("[name='system.notes']");
      if (!(await notes.count())) await sheet.locator("[data-action=notes]").click();
      await toPageOf(notes);
      await notes.fill("A rank of Skulduggery takes out its made-up pin.");
      await notes.press("Tab");
      await expect.poll(trap).toEqual({ none: { health: true, morale: true }, stealth: -2, notes: "A rank of Skulduggery takes out its made-up pin.", attacks: ["sorcery", "sway", "warfare"] });
    });

    steps.step("94.5 and 72.6: it uses a Maneuver against Health, which a hero may dodge", async () => {
      await aimAt(gm, ids.tokens.hero);
      await gm.locator(".sots-foe [data-action=toggleLock]").click();
      await gm.locator(".sots-foe [data-attack=warfare] [data-action=attack]").click({ button: "right" });
      await (await bring(dialog, "maneuver")).fill("Soaked");
      await dialog.locator("button[data-action=ok]").click();
      await expect(dialog).toHaveCount(0);
      const card = player.locator("#sidebar .chat-message", { has: player.locator("[data-sots-maneuver=accept]") }).last();
      const id = await card.getAttribute("data-message-id");
      const kept = player.locator(`#sidebar .chat-message[data-message-id="${id}"]`);
      await kept.locator("[data-sots-dodge]").click({ button: "right" });
      // six points make it sure: at least 7 against at most 7
      await theirs.locator("[name=spend]").fill("6");
      await theirs.locator("button[data-action=ok]").click();
      await expect(kept.locator(".sots-card-done")).toHaveText("dodged");
      await expect(kept.locator("[data-sots-maneuver]")).toHaveCount(0);
      await gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).actor.sheet.close(), ids.tokens.trap);
    }, { needs: ["96.20 and 38.9: a trap is a foe with no tracks, its attacks, its Stealth and what stops it"] });

    steps.step("52.12: the GM looks for it with the ability that hid it", async () => {
      await gm.evaluate(() => {
        for (const x of [.../** @type {any} */ (game).user.targets]) x.setTarget(false, { releaseOthers: false });
      });
      void gm.evaluate(async (id) => {
        const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
        void rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Burglary"), { board: true, difficulty: 4 });
      }, ids.actors.hero);
      const hidden = dialog.locator("[name=watch] option", { hasText: "Falling pail in hiding" });
      await dialog.locator("[name=watch]").selectOption(String(await hidden.getAttribute("value")));
      await dialog.locator("button[data-action=ok]").click();
      await expect(dialog).toHaveCount(0);
      await expect(gm.locator("#sidebar .chat-message", { hasText: "Falling pail in hiding" }).last()).toContainText("Burglary");
    }, { needs: ["96.20 and 38.9: a trap is a foe with no tracks, its attacks, its Stealth and what stops it"] });

    steps.step("132.15: a stunning weapon raises what a Maneuver sets", async () => {
      await aimAt(player, ids.tokens.foe);
      void player.evaluate(async (id) => {
        const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
        void rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Warfare"), { board: true });
      }, ids.actors.hero);
      await (await bring(theirs, "maneuver")).fill("Dazed");
      await (await bring(theirs, "aid")).selectOption({ label: "Made-up cosh (+2)" });
      await theirs.locator("button[data-action=ok]").click();
      await expect(theirs).toHaveCount(0);
      await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.getFlag("sots-extras", "card")?.maneuver === "Dazed")?.getFlag("sots-extras", "card").raised)).toBe(2);
    });
    await steps.play();
  } finally {
    await gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u)?.actor.sheet.close(), ids.tokens.trap);
    await strikeFight(gm, player, ids);
  }
});

test("the core book's two traps come in as foes that strike", { tag: ["@core.96.26"] }, async ({ gm }) => {
  const [foes, traps] = await gm.evaluate(async () => {
    const g = /** @type {any} */ (game);
    const packed = await Promise.all(g.packs.filter((/** @type {any} */ p) => p.metadata.packageType === "world" && p.documentName === "Actor").map((/** @type {any} */ p) => p.getDocuments()));
    const all = [...g.actors, ...packed.flat()].filter((a) => a.type === "npc" && a.getFlag("sots-extras", "import")?.book === "core");
    const none = all.filter((a) => {
      const n = a.getFlag("sots-extras", "foe")?.none;
      return n?.health && n?.morale;
    });
    return [all.length, none.map((a) => ({ attacks: a.items.filter((/** @type {any} */ i) => i.system.kind === "attack").length, notes: Boolean(a.system.notes) }))];
  });
  test.skip(!foes, "the core book is not in this world");
  expect(traps.filter((x) => x.attacks && x.notes).length).toBeGreaterThanOrEqual(2);
});
