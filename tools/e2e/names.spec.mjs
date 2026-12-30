/**
 * What else Corruption and a true name do, from the player's seat: a curse
 * the GM lays on its victim, a glyph that fades with the adventure, the
 * hero's own name called on once, and a foe easier to hurt by one who knows
 * its name. Invented names and numbers; all it made is deleted.
 */
import fs from "node:fs";
import { each, expect, test } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";

const RULES = {
  internalBase: 1, internalStep: 1, externalBase: 1, externalStep: 1, externalLoss: 2, refreshRate: 1, advancePoints: 1,
  trueNameTokens: 3, trueNameEase: 2, glyphLevel: 1, glyphSpot: 3, glyphBypass: 5, glyphDisarm: 9,
  tables: { curse: [{ name: "In the dark", points: -1 }, { name: "Holds a tooth", points: 2 }] },
};

const GLYPH = "effect level 0 · to spot it: Burglary or Sorcery, Difficulty 3 · to get past it for a scene: Burglary, Difficulty 6 · to disarm it for good: Burglary, Difficulty 10";

test("a curse, a glyph, and a true name", { tag: ["@core.121.10", "@core.122.6", "@core.122.8", "@core.123.3", "@core.124.5", "@core.124.11"] }, async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/names", { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras names check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { "Sorcery": 8, "Athletics": 6, "Corruption": 4, "Forgotten Lore": 1 } },
    { key: "brute", name: "brute", type: "npc", system: { stats: { hitThreshold: 5, armor: 0 }, resources: { health: { min: -12, value: 30, max: 30 } } } },
  ]);
  try {
    await gm.evaluate(async ([rules, hero]) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", rules);
      const actor = g.actors.get(hero);
      const sorcery = actor.items.getName("Sorcery");
      await sorcery.setFlag("sots-extras", "role", { ...sorcery.getFlag("sots-extras", "role"), track: "health" });
      await actor.items.getName("Athletics").update({ "system.pool": 1 });
    }, /** @type {const} */ ([RULES, ids.actors.hero]));
    const dialog = player.locator(".sots-roll-dialog");
    const pool = (/** @type {string} */ name) => gm.evaluate(([id, n]) => /** @type {any} */ (game).actors.get(id).items.getName(n).system.pool, [ids.actors.hero, name]);
    const spend = async (/** @type {string} */ action) => {
      await expect(dialog).toHaveCount(0);
      void player.evaluate(async (id) => {
        const { spendInvestigative } = await import(new URL("/modules/sots-extras/scripts/sheet/spend-board.mjs", location.href).href);
        void spendInvestigative(/** @type {any} */ (game).actors.get(id).items.getName("Corruption"));
      }, ids.actors.hero);
      await dialog.locator(`button[data-action=${action}]`).click();
      await expect(dialog.locator(".sots-curse-power")).toHaveCount(1);
      // the first dialog has slid out
      await expect(dialog).toHaveCount(1);
    };

    // two points and a tooth, in the dark: power 3
    await aimAt(player, ids.tokens.brute);
    await spend("curse");
    await expect(dialog.locator("[name=victim]")).toHaveValue("brute");
    await expect(dialog.locator(".sots-curse-power")).toHaveValue("4");
    await dialog.locator("[name=points]").fill("2");
    for (const box of await each(dialog.locator("[name=when]"))) await box.check();
    await expect(dialog.locator(".sots-curse-power")).toHaveValue("3");
    // the strength is worked out, and the caster may type another
    await dialog.locator("[name=power]").fill("5");
    await dialog.locator("[name=points]").fill("1");
    await dialog.locator("[name=points]").fill("2");
    await expect(dialog.locator("[name=power]")).toHaveValue("5");
    await dialog.locator("[name=power]").fill("");
    await expect(dialog.locator("[name=power]")).toHaveValue("3");
    await dialog.locator("[name=effect]").fill("Every door sticks.");
    await dialog.locator("[name=escape]").fill("Mend a door.");
    await player.screenshot({ path: "aia-tmp/shots/names/curse.png" });
    await dialog.locator("button[data-action=ok]").click();
    await expect(player.locator("#sidebar .chat-message", { hasText: "Every door sticks." })).toHaveCount(1);
    await expect(player.locator("#sidebar [data-sots-curse]")).toHaveCount(0);
    expect(await pool("Corruption")).toBe(2);
    const lay = gm.locator("#sidebar [data-sots-curse]");
    await expect(lay).toHaveText("Lay it on brute");
    await lay.click();
    await expect(lay).toBeDisabled();
    await expect.poll(() => gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.items.filter((/** @type {any} */ i) => i.system.categoryId === "curse").map((/** @type {any} */ i) => ({ ...i.system.fields })), ids.tokens.brute)).toEqual([{ power: 3, effect: "Every door sticks.", duration: "", escape: "Mend a door.", ...Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`stage${n}`, ""])), showsStages: false, showsEscape: true }]);

    // a glyph of one point, held by nothing
    await spend("glyph");
    await expect(dialog.locator(".sots-curse-power")).toHaveText(GLYPH);
    await dialog.locator("[name=name]").fill("Hush");
    await dialog.locator("[name=trigger]").fill("A whistle");
    await dialog.locator("button[data-action=ok]").click();
    const open = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ tab) => page.evaluate(async ([id, t]) => {
      const s = /** @type {any} */ (game).actors.get(id).sheet;
      await s.render({ force: true });
      s.changeTab(t, "primary");
      s.setPosition({ left: 110, top: 20, width: 900, height: 900 });
    }, [ids.actors.hero, tab]);
    await open(player, "inventory");
    const sheet = player.locator(".sots-hero").filter({ hasText: /./u }).first();
    const glyphs = sheet.locator("[data-application-part=glyphs]");
    await expect(glyphs).toContainText(GLYPH);
    await expect(glyphs).toContainText("A whistle");
    await player.screenshot({ path: "aia-tmp/shots/names/glyph.png" });
    await expect.poll(() => pool("Corruption")).toBe(1);

    // the hero's own name, called on once
    await open(player, "journal");
    const names = sheet.locator("[data-application-part=names]");
    await expect(names.locator("[data-action=callName]")).toHaveCount(0);
    await names.locator("[name='flags.sots-extras.names.own']").fill("Ashlar");
    await names.locator("[name='flags.sots-extras.names.own']").press("Tab");
    await names.locator("[data-action=callName]").click();
    await dialog.locator("button[data-action=ok]").click();
    await expect(names.locator("[data-action=callName]")).toBeDisabled();
    await expect(dialog).toHaveCount(0);
    // the tokens it gave stand beside the party's stack, and go into an ability first
    const own = names.locator("[name='flags.sots-extras.names.tokens']");
    const had = Number(await own.inputValue());
    await open(player, "general");
    const take = sheet.locator(".sots-grow-row", { hasText: "Athletics" }).locator("[data-action=takeToken]");
    await take.click();
    await expect.poll(() => pool("Athletics")).toBe(2);
    await take.click();
    await expect.poll(() => pool("Athletics")).toBe(3);
    await open(player, "journal");
    await expect(own).toHaveValue(String(had - 2));
    await player.screenshot({ path: "aia-tmp/shots/names/name.png" });

    // a foe whose name the hero wrote down: its Threshold is 2 lower against Sorcery, and only that
    await gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.setFlag("sots-extras", "names", { own: "Grête Holm" }), ids.tokens.brute);
    const meets = (/** @type {string} */ ability) => player.evaluate(async ([a, b, k]) => {
      const { thresholdAgainst } = await import(new URL("/modules/sots-extras/scripts/rules/field.mjs", location.href).href);
      return thresholdAgainst(/** @type {any} */ (foundry).utils.fromUuidSync(b).actor, "health", /** @type {any} */ (game).actors.get(a), { ability: k, reach: [] });
    }, [ids.actors.hero, ids.tokens.brute, ability]);
    expect((await meets("sorcery")).total).toBe(5);
    await names.locator("textarea").fill("the brute: grete holm");
    await names.locator("textarea").press("Tab");
    await expect.poll(async () => (await meets("sorcery")).total).toBe(3);
    expect(await meets("sorcery")).toMatchObject({ parts: ["true name −2"] });
    expect((await meets("warfare")).total).toBe(5);
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.close(), ids.actors.hero);
    // the GM keeps the foe's on its sheet
    await gm.evaluate((uuid) => {
      void /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.sheet.render({ force: true });
    }, ids.tokens.brute);
    await gm.locator(".sots-foe nav [data-tab=notes]").click();
    await expect(gm.locator(".sots-foe [name='flags.sots-extras.names.own']")).toHaveValue("Grête Holm");
    await gm.locator(".sots-foe .sots-names").screenshot({ path: "aia-tmp/shots/names/foe.png" });
    await gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.sheet.close(), ids.tokens.brute);

    // the adventure ends: the glyph fades; the next begins: the name may be called on again; each Undo puts it back
    const held = () => gm.evaluate((id) => {
      const a = /** @type {any} */ (game).actors.get(id);
      return { glyphs: a.items.filter((/** @type {any} */ i) => i.system.categoryId === "glyph").length, used: Boolean(a.getFlag("sots-extras", "names")?.used) };
    }, ids.actors.hero);
    const pass = async (/** @type {string} */ what) => {
      void gm.evaluate(async () => {
        const { openGrants } = await import(new URL("/modules/sots-extras/scripts/rules/grants.mjs", location.href).href);
        void openGrants();
      });
      const asked = gm.locator(".sots-grants");
      await asked.locator("[name=reason]").selectOption(what);
      await asked.locator("button[data-action=ok]").click();
      await expect(asked).toHaveCount(0);
    };
    expect(await held()).toEqual({ glyphs: 1, used: true });
    await pass("end");
    await expect.poll(held).toEqual({ glyphs: 0, used: true });
    await gm.locator("#sidebar .sots-band-card").getByRole("button", { name: "Undo" }).last().click();
    await expect.poll(held).toEqual({ glyphs: 1, used: true });
    await pass("begin");
    await expect.poll(held).toEqual({ glyphs: 1, used: false });
    await gm.locator("#sidebar .sots-band-card").getByRole("button", { name: "Undo" }).last().click();
    await expect.poll(held).toEqual({ glyphs: 1, used: true });
  } finally {
    await strikeFight(gm, player, ids);
  }
});
