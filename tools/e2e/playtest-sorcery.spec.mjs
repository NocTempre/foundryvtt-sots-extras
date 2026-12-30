/**
 * What Sorcery hurts: the hero's one pick on the sheet, a Sphere named at each
 * roll and what it can affect, a staff's Sphere that hurts its own, and a point of Corruption for the
 * free choice until the scene ends. One attack hurts one of the two. Invented
 * names and numbers; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";

const SHOTS = "aia-tmp/shots/sorcery";
const RULES = { internalBase: 1, internalStep: 1, externalBase: 1, externalStep: 1, externalLoss: 2, attackSpendBonus: 3, freeTrackCost: 1 };

test("Sorcery hurts Health or Morale, never both", { tag: ["@core.11.15.2", "@core.101.8", "@core.102.8", "@core.104.1", "@lf.7.16"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras sorcery check", [
    {
      key: "hero", name: "Hero", type: "pc", own: true, abilities: { Sorcery: 30, Corruption: 3 },
      items: [{ name: "Crooked branch", type: "equipment", system: { categoryId: "sorcerous", fields: { spheres: "Fog", hurts: "Morale", modifier: 2 } }, flags: { "sots-extras": { worn: true } } }],
    },
    { key: "foe", name: "Foe", type: "npc", system: { stats: { hitThreshold: 4, moraleThreshold: 6 }, resources: { health: { value: 30, max: 30 }, morale: { value: 30, max: 30 } } }, items: [
      { name: "Grey whisper", type: "sots-extras.ability", system: { kind: "attack", ability: "sorcery", tracks: ["health", "morale"], bonus: 20, damage: { modifier: 1, fixed: 0 } } },
    ] },
  ]);
  try {
    await gm.evaluate(async ([rules, id]) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", rules);
      await g.actors.get(id).update({ "flags.sots-extras.sheet.spheres": [{ id: "ash", name: "Ash", health: true }, { id: "tar", name: "Tar", health: true, morale: true }, { id: "gloom", name: "Gloom", morale: true }] });
    }, /** @type {const} */ ([RULES, ids.actors.hero]));
    const dialog = player.locator(".sots-roll-dialog").last();
    const ask = async () => {
      void player.evaluate(async (id) => {
        const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
        void rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Sorcery"), { board: true });
      }, ids.actors.hero);
      await expect(dialog.locator("[name=difficulty]")).toBeVisible();
    };
    const roll = async () => {
      await dialog.locator("[name=spend]").fill("6");
      await dialog.locator("button[data-action=ok]").click();
      await expect(player.locator(".sots-roll-dialog")).toHaveCount(0);
    };
    const close = async () => {
      await dialog.locator("[data-action=close]").first().click();
      await expect(player.locator(".sots-roll-dialog")).toHaveCount(0);
    };
    const pool = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Corruption").system.pool, ids.actors.hero);
    const card = () => player.locator("#sidebar .chat-message", { has: player.locator("[data-sots-apply]") }).last();
    const [track, sphere, difficulty, price] = ["track", "sphere", "difficulty", "freeTrack"].map((n) => dialog.locator(`[name=${n}]`));
    await aimAt(player, ids.tokens.foe);

    // no pick yet: each attack asks, and its card takes damage from one track alone
    await ask();
    await expect(sphere.locator("option")).toHaveText(["Ash", "Tar", "Gloom", "Fog, from Crooked branch (Morale)"]);
    const open = track.locator("option:not([disabled])");
    // each Sphere offers what it can affect
    await expect(open).toHaveText(["Health"]);
    await expect(difficulty).toHaveValue("4");
    await sphere.selectOption({ label: "Gloom" });
    await expect(open).toHaveText(["Morale"]);
    await expect(difficulty).toHaveValue("6");
    await sphere.selectOption({ label: "Tar" });
    await expect(open).toHaveText(["Health", "Morale"]);
    await expect(difficulty).toHaveValue("4");
    await expect(price).toHaveCount(0);
    await track.selectOption("morale");
    await roll();
    await expect(card()).toContainText("Sphere: Tar");
    await expect(card().locator("[data-sots-apply=morale]")).toHaveCount(1);
    await expect(card().locator("[data-sots-apply=health]")).toHaveCount(0);

    // the hero's pick, on their sheet
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render(true), ids.actors.hero);
    await player.locator(".sots-hero .sots-tabs [data-tab=inventory]").click();
    const box = player.locator(".sots-hero .sots-sorcery-hurts");
    await expect(box.locator("[data-track=health]")).toBeDisabled();
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.edit("character"), ids.actors.hero);
    await box.locator("[data-track=health]").click();
    await expect(box.locator("[data-track=health]")).toHaveAttribute("aria-pressed", "true");
    await expect(box.locator("[data-track=morale]")).toHaveAttribute("aria-pressed", "false");
    await player.locator(".sots-hero [data-list-name=spheres]").screenshot({ path: `${SHOTS}/sheet.png` });

    // Health is offered; a staff's Sphere hurts what it hurts, and costs nothing
    await ask();
    await expect(track).toHaveValue("health");
    await expect(price).toBeHidden();
    await sphere.selectOption({ label: "Fog, from Crooked branch (Morale)" });
    await expect(track).toHaveValue("morale");
    await expect(difficulty).toHaveValue("6");
    await expect(price).toBeHidden();
    // a Sphere that can only do the other shows the price at once
    await sphere.selectOption({ label: "Gloom" });
    await expect(track).toHaveValue("morale");
    await expect(price).toBeChecked();
    // back to one that does the hero's pick
    await sphere.selectOption({ label: "Tar" });
    await expect(price).toBeHidden();
    await expect(track).toHaveValue("health");
    await expect(difficulty).toHaveValue("4");
    // the other one shows what it costs, and that point is not there for the roll as well
    await track.selectOption("morale");
    await expect(price).toBeChecked();
    await expect(dialog.locator("[name=point] option[data-corruption][disabled]")).toHaveCount(1);
    await player.screenshot({ path: `${SHOTS}/price.png` });
    await roll();
    await expect.poll(pool).toBe(2);
    await expect(card()).toContainText("Sphere: Tar");
    await expect(card().locator("[data-sots-apply=morale]")).toHaveCount(1);
    await expect(card().locator("[data-sots-apply=health]")).toHaveCount(0);
    await card().screenshot({ path: `${SHOTS}/card.png` });

    // free for the rest of the scene, said on the sheet, and over when the table moves
    await expect(box.locator(".sots-sorcery-free")).toBeVisible();
    await ask();
    await sphere.selectOption({ label: "Gloom" });
    await expect(track).toHaveValue("morale");
    await expect(price).toHaveCount(0);
    await close();
    const free = () => player.evaluate(async (id) => {
      const { freeNow } = await import(new URL("/modules/sots-extras/scripts/rules/sorcery-track.mjs", location.href).href);
      return freeNow(/** @type {any} */ (game).actors.get(id));
    }, ids.actors.hero);
    expect(await free()).toBe(true);
    // a battle map for the same scene leaves it bought; the adventure's next scene ends it
    const extra = await gm.evaluate(async ([id, name]) => {
      const Scene = /** @type {any} */ (foundry).documents.Scene;
      const next = foundry.utils.mergeObject(/** @type {any} */ (game).scenes.get(id).toObject().flags, { "sots-extras": { adventure: { n: 2, title: name } } }, { inplace: false });
      const size = { width: 1000, height: 800, tokenVision: false, active: false };
      return [(await Scene.create({ name: `${name} map`, ...size })).id, (await Scene.create({ name: `${name} two`, ...size, flags: next })).id];
    }, /** @type {const} */ ([ids.scene, "sots-extras sorcery check"]));
    const goTo = async (/** @type {string} */ id) => {
      await gm.evaluate((x) => /** @type {any} */ (game).scenes.get(x).activate(), id);
      for (const page of [gm, player]) {
        await page.waitForFunction((x) => {
          const c = /** @type {any} */ (globalThis).canvas;
          return c.ready && !c.loading && c.scene?.id === x;
        }, id);
      }
    };
    try {
      await goTo(extra[0]);
      expect(await free()).toBe(true);
      await goTo(extra[1]);
      await expect.poll(free).toBe(false);
    } finally {
      await goTo(ids.scene);
      await gm.evaluate((x) => /** @type {any} */ (foundry).documents.Scene.deleteDocuments(x), extra);
    }
    expect(await pool()).toBe(2);

    // with no Corruption left the price is locked, with what is left beside it; the GM may take it anyway, and the pool stops at 0
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Corruption").update({ "system.pool": 0 }), ids.actors.hero);
    await aimAt(gm, ids.tokens.foe);
    void gm.evaluate(async (id) => {
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
      void rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Sorcery"), { board: true });
    }, ids.actors.hero);
    const board = gm.locator(".sots-roll-dialog");
    await board.locator("[name=sphere]").selectOption({ label: "Tar" });
    await board.locator("[name=track]").selectOption("morale");
    const lock = board.locator(".sots-lock", { has: gm.locator("[name=freeTrack]") });
    await expect(lock).toContainText("0 left");
    await expect(lock.locator("[name=freeTrack]")).toBeDisabled();
    await lock.click({ button: "right", force: true });
    await expect(lock).toContainText("by hand");
    await lock.locator("[name=freeTrack]").check();
    await gm.screenshot({ path: `${SHOTS}/price-by-hand.png` });
    await board.locator("button[data-action=ok]").click();
    await expect(board).toHaveCount(0);
    await expect(gm.locator("#sidebar .chat-message", { hasText: "By hand, though locked: the free choice" }).last()).toBeVisible();
    expect(await pool()).toBe(0);

    // a foe's attack that may hurt either asks which
    await aimAt(gm, ids.tokens.hero);
    void gm.evaluate((uuid) => {
      void /** @type {any} */ (globalThis).fromUuidSync(uuid).actor.sheet.render(true);
    }, ids.tokens.foe);
    await gm.locator(".sots-foe [data-action=toggleLock]").click();
    await gm.locator(".sots-foe [data-action=attack]").first().click({ button: "right" });
    const foes = gm.locator(".sots-roll-dialog").last();
    await foes.locator("[name=track]").selectOption("morale");
    await foes.locator("button[data-action=ok]").click();
    const struck = gm.locator("#sidebar .chat-message", { hasText: "Grey whisper" }).last();
    await expect(struck.locator("[data-sots-apply=morale]")).toHaveCount(1);
    await expect(struck.locator("[data-sots-apply=health]")).toHaveCount(0);
  } finally {
    await gm.evaluate(() => {
      for (const x of [.../** @type {any} */ (game).user.targets]) x.setTarget(false, { releaseOthers: false });
    });
    await strikeFight(gm, player, ids);
  }
});
