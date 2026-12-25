/**
 * The spirit world on the scene screen: the GM takes everyone in and brings
 * them back with one tool, or one by the mist on their card; each
 * seat's scene takes the look its own hero's side has; seeing it from outside
 * is an effect of its own; who is a spirit is another matter, which the GM can keep
 * to themself until a hero looks; a point of Spirit Sight does the same; and it ends with the scene. On a made-up adventure
 * with made-up heroes, deleted after. Shots go to aia-tmp/shots/spirit.
 */
import { expect, test } from "./fixtures.mjs";
import { onFaces } from "./layout.mjs";
import { asParty, clearMade, makeAdventure } from "./made.mjs";
import { closeParty, setPools } from "./pools.mjs";

const NAME = "sots-extras spirit";
const SHOTS = "aia-tmp/shots/spirit";
/** A painting Foundry ships, in place of a scene's own. */
const PAINTING = "ui/backgrounds/setup.webp";

/** @typedef {import("@playwright/test").Page} Page */

const root = (/** @type {Page} */ page) => page.locator("#sots-extras-dashboard");
const tile = (/** @type {Page} */ page, /** @type {string} */ name) => root(page).locator(".sots-screen-tile.is-hero", { hasText: name });
/** Which of the look's classes a seat's screen has: grey, and on the spirit world's side. */
const look = (/** @type {Page} */ page) => root(page).evaluate((el) => ["is-spirit", "is-across"].map((c) => el.classList.contains(c)));

test("heroes cross into the spirit world and back, and each seat sees its own hero's side", { tag: ["@core.24.15.2"] }, async ({ gm, player }) => {
  const seat = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const sizes = [gm.viewportSize(), player.viewportSize()];
  const was = await gm.evaluate((id) => ({ character: /** @type {any} */ (game).users.get(id).character?.id ?? null, active: /** @type {any} */ (game).scenes.active?.id ?? null, stage: /** @type {any} */ (game).settings.get("sots-extras", "stage"), rules: /** @type {any} */ (game).settings.get("sots-extras", "rules") }), seat);
  /** @type {null | (() => Promise<void>)} */
  let party = null;
  /** @type {string[]} */
  let heroes = [];
  try {
    for (const page of [gm, player]) await page.setViewportSize({ width: 1366, height: 768 });
    const { journal, scenes } = await makeAdventure(gm, NAME, [{ n: 1, title: "Example quay", clues: [] }, { n: 2, title: "Example attic", clues: [] }]);
    heroes = await gm.evaluate(async ([user, picture, ids]) => {
      const d = /** @type {any} */ (foundry).documents;
      const made = await d.Actor.createDocuments(["Example one", "Example two", "Example three"].map((name, i) => ({ name, type: "pc", img: `icons/environment/people/${["commoner", "cleric-orange", "archer"][i]}.webp`, ownership: { default: 0, ...(i === 0 ? { [user]: 3 } : {}) } })));
      // they come back in the order they were made ready, not the one asked for
      made.sort((/** @type {any} */ a, /** @type {any} */ b) => ["Example one", "Example two", "Example three"].indexOf(a.name) - ["Example one", "Example two", "Example three"].indexOf(b.name));
      await /** @type {any} */ (game).users.get(user).update({ character: made[0].id });
      for (const id of ids) for (const level of /** @type {any} */ (game).scenes.get(id).levels) await level.update({ "background.src": picture });
      return made.map((/** @type {any} */ a) => a.id);
    }, /** @type {const} */ ([seat, PAINTING, scenes]));
    party = await asParty(gm, heroes);
    await gm.evaluate(async ([id, scene]) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "stage", { ...g.settings.get("sots-extras", "stage"), adventure: id, mode: "stage" });
      await g.scenes.get(scene).activate();
    }, /** @type {const} */ ([journal, scenes[0]]));
    for (const page of [gm, player]) await expect(root(page).locator(".sots-screen-tile.is-hero")).toHaveCount(3);
    await setPools(gm, [{ id: "p1", value: 5 }]);
    const shoot = async (/** @type {string} */ name) => {
      for (const [who, page] of Object.entries({ gm, player })) {
        await page.mouse.move(700, 300);
        await page.evaluate(() => /** @type {any} */ (game).tooltip.deactivate());
        await page.screenshot({ path: `${SHOTS}/${name}-${who}.png`, animations: "disabled" });
      }
    };
    const all = (/** @type {string} */ label) => gm.locator(`#scene-controls-tools button[aria-label="${label}"]`);
    await gm.locator('#scene-controls-layers button[aria-label="Stage Manager"]').click();
    await expect(all("Take everyone into the spirit world")).toHaveAttribute("aria-pressed", "false");
    expect([await look(gm), await look(player)]).toEqual([[false, false], [false, false]]);
    for (const page of [gm, player]) await expect.poll(() => root(page).evaluate((el) => el.style.getPropertyValue("--sots-extras-backdrop"))).toContain(PAINTING);
    // Foundry asks a player with no hero to pick one, over the stage
    await player.evaluate(async () => {
      for (const app of [.../** @type {any} */ (foundry).applications.instances.values()]) if (app.hasFrame) await app.close({ animate: false });
    });
    // the ghost is drawn, on the card's top row between the others
    const drawn = await tile(gm, "Example one").locator(".sots-screen-spirit .sots-extras-icon").boundingBox();
    expect(drawn?.width).toBeGreaterThan(8);
    const boxes = await Promise.all(["unlist", "spirit", "eye"].map((k) => tile(gm, "Example one").locator(`.sots-screen-${k}`).boundingBox()));
    expect(new Set(boxes.map((b) => Math.round(b?.y ?? 0))).size).toBe(1);
    expect(boxes.slice(1).every((b, i) => (b?.x ?? 0) >= (boxes[i]?.x ?? 0) + (boxes[i]?.width ?? 0))).toBe(true);
    await shoot("before");

    // one hero, by their portrait: only that hero's player sees grey, and to the GM nothing but the tile changes
    await tile(gm, "Example one").getByRole("button", { name: "Take Example one into the spirit world" }).click();
    await expect(tile(player, "Example one")).toHaveClass(/is-over/u);
    await expect.poll(() => look(player)).toEqual([true, true]);
    expect(await look(gm)).toEqual([false, false]);
    await expect(tile(player, "Example two")).not.toHaveClass(/is-over/u);
    // the name band says it, so no effect stands beside it as well; a player has no button for it
    await expect(tile(gm, "Example one").locator(".sots-screen-effect")).toHaveCount(0);
    await expect(tile(player, "Example one").getByRole("button")).toHaveCount(0);
    await expect(tile(player, "Example one").locator(".sots-screen-face")).toHaveAttribute("aria-label", "In the spirit world. Lasts: the scene");
    await shoot("one-in");

    // a spirit is another matter: the ghost gives the frame and leaves the scene as it is
    const ghost = (/** @type {string} */ name) => root(gm).locator(".sots-screen-tile", { hasText: name }).locator(".sots-screen-spirit");
    const card = (/** @type {Page} */ page, /** @type {string} */ name) => root(page).locator(".sots-screen-tile", { hasText: name });
    await ghost("Example two").click();
    await expect(card(player, "Example two")).toHaveClass(/is-spirit/u);
    await expect(card(player, "Example two")).not.toHaveClass(/is-over/u);
    await expect(card(player, "Example two").locator(".sots-screen-face")).toHaveAttribute("aria-label", "A spirit.");
    await expect(card(player, "Example two").locator(".sots-screen-effect")).toHaveCount(0);
    await shoot("spirit");
    // both at once
    await ghost("Example one").click();
    await expect(card(player, "Example one")).toHaveClass(/is-spirit\s+is-over/u);
    await ghost("Example one").click();
    await expect(card(player, "Example one")).not.toHaveClass(/is-spirit/u);
    await ghost("Example two").click();

    // anyone else can be one, and secretly, while the player's hero is on this side: no frame and no words on the player's own screen
    await gm.evaluate(async (id) => {
      const clerk = await /** @type {any} */ (foundry).documents.Actor.create({ name: "Example clerk", type: "npc" });
      await /** @type {any} */ (game).scenes.get(id).createEmbeddedDocuments("Token", [(await clerk.getTokenDocument({ disposition: 0 })).toObject()]);
    }, scenes[0]);
    await expect(card(player, "Example clerk")).toBeVisible();
    await tile(gm, "Example one").getByRole("button", { name: "Bring Example one back" }).click();
    await expect(tile(player, "Example one")).not.toHaveClass(/is-over/u);
    await ghost("Example clerk").click({ button: "right" });
    await expect(card(gm, "Example clerk")).toHaveClass(/is-spirit is-secret/u);
    await expect(ghost("Example clerk")).toHaveAttribute("aria-label", /only you know/u);
    await expect(card(player, "Example clerk")).not.toHaveClass(/is-spirit/u);
    await expect(card(player, "Example clerk").locator(".sots-screen-face")).not.toHaveAttribute("aria-label");
    // a dead hero played on as a ghost, in someone's body: the GM's and its own player's to see
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).setFlag("sots-extras", "ghost", { body: true, ranks: {} }), heroes[1]);
    await expect(card(gm, "Example two").locator(".sots-screen-host")).toBeVisible();
    await expect(card(player, "Example two").locator(".sots-screen-host")).toHaveCount(0);
    await shoot("secret");
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).unsetFlag("sots-extras", "ghost"), heroes[1]);
    // a hero who looks into the spirit world is shown what the GM keeps (core p. 24), and no longer
    // put on as the module does, which a world without a book has too
    const sees = () => gm.evaluate(async (id) => {
      const { kindOf, onNow, putOn } = await import(new URL("/modules/sots-extras/scripts/rules/effects.mjs", location.href).href);
      const hero = /** @type {any} */ (game).actors.get(id);
      await (onNow(hero, "spiritSeen")?.delete() ?? putOn(hero, kindOf("spiritSeen")));
    }, heroes[0]);
    await sees();
    await expect(card(player, "Example clerk")).toHaveClass(/is-spirit is-secret/u);
    await shoot("sight");
    await sees();
    await expect(card(player, "Example clerk")).not.toHaveClass(/is-spirit/u);
    // nor is it kept from one who walks in
    await tile(gm, "Example one").getByRole("button", { name: "Take Example one into the spirit world" }).click();
    await expect(card(player, "Example clerk")).toHaveClass(/is-spirit is-secret/u);
    await shoot("walked-in");
    // whom the eye hides stays hidden, a spirit or not
    const eye = card(gm, "Example clerk").locator(".sots-screen-eye");
    await eye.click();
    await expect(card(player, "Example clerk")).toHaveCount(0);
    await expect(card(gm, "Example clerk")).toHaveClass(/is-hidden/u);
    await eye.click();
    await expect(card(player, "Example clerk")).toHaveClass(/is-spirit is-secret/u);
    // shown to all, and then none any more
    await ghost("Example clerk").click();
    await expect(card(gm, "Example clerk")).not.toHaveClass(/is-secret/u);
    await expect(card(player, "Example clerk")).toHaveClass(/is-spirit/u);
    await ghost("Example clerk").click();
    await expect(card(player, "Example clerk")).not.toHaveClass(/is-spirit/u);
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).actors.getName("Example clerk").effects.size)).toBe(0);
    await card(gm, "Example clerk").getByRole("button", { name: "into the spirit world" }).click();
    await expect(card(player, "Example clerk")).toHaveClass(/is-over/u);
    await card(gm, "Example clerk").getByRole("button", { name: "back from the spirit world" }).click();
    await expect(card(player, "Example clerk")).not.toHaveClass(/is-over/u);

    // everyone else follows by the tool, whose words then say the way back
    await all("Take everyone into the spirit world").click();
    await expect(all("Bring everyone back from the spirit world")).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => look(gm)).toEqual([true, true]);
    await expect(root(player).locator(".sots-screen-tile.is-over")).toHaveCount(3);
    await shoot("all-in");
    // a scene with no picture of its own has the Style window's behind it
    const behind = (/** @type {Page} */ page) => root(page).evaluate((el) => getComputedStyle(el, "::before").backgroundImage);
    const paint = (/** @type {string} */ src, /** @type {string} */ spirit) => gm.evaluate(async ([id, picture, own]) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "art", { ...g.settings.get("sots-extras", "art"), spirit: own });
      for (const level of g.scenes.get(id).levels) await level.update({ "background.src": picture });
    }, /** @type {const} */ ([scenes[0], src, spirit]));
    const own = await gm.evaluate(() => String(/** @type {any} */ (game).settings.get("sots-extras", "art").spirit ?? ""));
    try {
      await paint(PAINTING, "icons/svg/mystery-man.svg");
      for (const page of [gm, player]) await expect.poll(() => behind(page)).not.toContain("mystery-man");
      await paint("", "icons/svg/mystery-man.svg");
      for (const page of [gm, player]) await expect.poll(() => behind(page)).toContain("mystery-man");
      await shoot("no-picture");
    } finally {
      await paint(PAINTING, own);
    }
    await all("Bring everyone back from the spirit world").click();
    await expect(root(player).locator(".sots-screen-tile.is-over")).toHaveCount(0);
    await expect.poll(async () => [await look(gm), await look(player)]).toEqual([[false, false], [false, false]]);

    // seeing it from outside: the look and an effect to end, on this side still
    await sees();
    await expect.poll(() => look(player)).toEqual([true, false]);
    await expect(tile(player, "Example one")).not.toHaveClass(/is-over/u);
    await expect(tile(player, "Example one").locator(".sots-screen-effect")).toContainText("Sees the spirit world");
    await tile(gm, "Example two").getByRole("button", { name: "Take Example two into the spirit world" }).click();
    await expect(tile(player, "Example two")).toHaveClass(/is-over/u);
    // beside an effect too, nothing stands on a portrait
    for (const page of [gm, player]) expect(await onFaces(page)).toEqual([]);
    await shoot("sees");
    await sees();

    await tile(gm, "Example two").getByRole("button", { name: "Bring Example two back" }).click();
    await expect(root(player).locator(".sots-screen-tile.is-over")).toHaveCount(0);

    // a point of Spirit Sight takes its hero across, on that player's screen alone, for as long as the window says
    await gm.evaluate(async (id) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", { spendCrossParty: 2, gazeLow: 2, gazeHigh: 6 });
      const hero = g.actors.get(id);
      for (let i = 0; i < 100 && !hero.items.getName("Spirit Sight"); i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      await hero.items.getName("Spirit Sight").update({ "system.rating": 4, "system.pool": 4, "system.max": 8 });
    }, heroes[0]);
    const pool = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Spirit Sight").system.pool, heroes[0]);
    const dialog = player.locator(".sots-roll-dialog");
    const gmLast = gm.locator("#sidebar .chat-message").last();
    const pick = async (/** @type {string} */ key) => {
      await player.evaluate(async (id) => {
        const rolls = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
        void rolls.spendInvestigative(/** @type {any} */ (game).actors.get(id).items.getName("Spirit Sight"), { board: true });
      }, heroes[0]);
      await dialog.locator(`[name=boost][value=${key}]`).check();
    };
    const go = async () => {
      await dialog.locator("button[data-action=ok]").click();
      await expect(dialog).toHaveCount(0);
    };
    // the GM's answers are on the cards, which a folded sidebar keeps off the screen
    await gm.evaluate(() => {
      const bar = /** @type {any} */ (globalThis).ui.sidebar;
      bar.changeTab("chat", "primary");
      bar.expand();
    });
    await pick("crossing");
    await expect(dialog.locator("[name=stage]")).toBeChecked();
    await expect(dialog.locator("[name=lasts]")).toHaveValue("scene");
    await expect(dialog.locator("[name=for]")).toBeHidden();
    await dialog.screenshot({ path: `${SHOTS}/buy.png` });
    await go();
    await expect.poll(() => look(player)).toEqual([true, true]);
    await expect(root(player).locator(".sots-screen-tile.is-over")).toHaveCount(1);
    expect(await look(gm)).toEqual([false, false]);
    await expect.poll(pool).toBe(3);
    // the GM may refuse it: the point is back, and so is the scene
    await gmLast.locator("button", { hasText: "Refuse" }).click();
    await expect.poll(() => look(player)).toEqual([false, false]);
    await expect.poll(pool).toBe(4);

    // two bring everyone, heroes of other players too; once the GM accepts, the Undo brings them all back
    await pick("crossParty");
    await expect(dialog.locator("[name=spend]")).toHaveValue("2");
    await go();
    await expect(root(player).locator(".sots-screen-tile.is-over")).toHaveCount(3);
    await expect.poll(() => look(gm)).toEqual([true, true]);
    await expect.poll(pool).toBe(2);
    await gmLast.locator("button", { hasText: "Accept" }).click();
    await gmLast.locator("button", { hasText: "Undo" }).click();
    await expect(root(player).locator(".sots-screen-tile.is-over")).toHaveCount(0);
    await expect.poll(pool).toBe(4);

    // a look costs no point and leaves the hero on this side; the Undo closes it
    await pick("gaze");
    await expect(dialog.locator("[name=spend]")).toHaveValue("0");
    await dialog.locator("[name=gaze]").fill("3");
    await go();
    await expect.poll(() => look(player)).toEqual([true, false]);
    await expect.poll(pool).toBe(4);
    await gmLast.locator("button", { hasText: "Undo" }).click();
    await expect.poll(() => look(player)).toEqual([false, false]);

    // with the tick off the point is spent and the scene stays as it is
    await pick("crossing");
    await dialog.locator("[name=stage]").uncheck();
    await go();
    await expect.poll(pool).toBe(3);
    expect(await look(player)).toEqual([false, false]);
    // a sheet's + and Foundry's own icons have the one effect for each, never the purchase as well
    expect(await gm.evaluate(() => ["crossing", "crossParty", "gaze", "spirit", "spiritSeen"].filter((k) => /** @type {any} */ (globalThis).CONFIG.statusEffects.some((/** @type {any} */ e) => e.id === `sots-${k}`)))).toEqual(["spirit", "spiritSeen"]);

    await gm.evaluate(() => /** @type {any} */ (globalThis).ui.sidebar.collapse());

    // a fight has the look too, and a scene without a painting
    await all("Take everyone into the spirit world").click();
    await expect.poll(() => look(player)).toEqual([true, true]);
    await gm.evaluate(async (ids) => {
      const c = await /** @type {any} */ (globalThis).CONFIG.Combat.documentClass.create({ active: true });
      await c.createEmbeddedDocuments("Combatant", ids.map((/** @type {string} */ actorId) => ({ actorId })));
      await c.startCombat();
    }, heroes);
    await expect(player.locator("#sots-extras-carousel")).toBeVisible();
    await shoot("fight");
    await gm.evaluate(() => /** @type {any} */ (game).combat.delete());
    await gm.evaluate((id) => Promise.all(/** @type {any} */ (game).scenes.get(id).levels.map((/** @type {any} */ l) => l.update({ "background.src": null }))), scenes[0]);
    await expect(tile(player, "Example one")).toBeVisible();
    await shoot("no-painting");

    // the table moves on, and everyone is back
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), scenes[1]);
    await expect.poll(async () => [await look(gm), await look(player)]).toEqual([[false, false], [false, false]]);
    await expect.poll(() => gm.evaluate((ids) => ids.map((/** @type {string} */ id) => /** @type {any} */ (game).actors.get(id).effects.size), heroes)).toEqual([0, 0, 0]);
  } finally {
    await gm.evaluate(async ([ids, user, before]) => {
      const g = /** @type {any} */ (game);
      await g.combat?.delete();
      await g.users.get(user).update({ character: before.character });
      await g.scenes.get(before.active)?.activate();
      await g.settings.set("sots-extras", "stage", before.stage);
      await g.settings.set("sots-extras", "rules", before.rules);
      for (const id of ids) await g.actors.get(id)?.delete();
      for (const clerk of g.actors.filter((/** @type {any} */ a) => a.name === "Example clerk")) await clerk.delete();
    }, /** @type {const} */ ([heroes, seat, was]));
    // the new scene asked about the tokens left
    await closeParty(gm);
    await party?.();
    await clearMade(gm, NAME);
    for (const [i, page] of [gm, player].entries()) {
      const size = sizes[i];
      if (size) await page.setViewportSize(size);
    }
  }
});
