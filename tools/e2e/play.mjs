/**
 * An imported adventure played scene by scene on both seats, for the specs of
 * each book: what each scene shows is shown, its people speak, its beats are
 * stepped through, its clues found and its foes fought.
 */
import { expect, test } from "./fixtures.mjs";
import { giveFirst } from "./fight-stage.mjs";
import { drawer, moveTo, navTo } from "./lf.mjs";

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {{n: number, outs: number[], beats: number, places?: boolean[], clues: number, foes: number}} Played a scene as the module's own list has it */
/** Points on the hero's Warfare each fight, so that no die can miss. */
export const SURE = 8;

/**
 * @param {Page} page
 * @param {string} tab
 */
export const sidebar = (page, tab) => page.evaluate((name) => { const bar = /** @type {any} */ (globalThis).ui.sidebar; bar.changeTab(name, "primary"); bar.expand(); }, tab);
/** @param {Page} page */
export const collapse = (page) => page.evaluate(() => /** @type {any} */ (globalThis).ui.sidebar.collapse());
/**
 * The fight the scene the GM is on brings, not begun: the one the import saved
 * there, or, in a world imported before fights were, its foes' tokens added
 * the way Foundry's own right click adds them.
 * @param {Page} gm
 */
export async function savedFight(gm) {
  await gm.evaluate(async () => {
    const g = /** @type {any} */ (game);
    const scene = /** @type {any} */ (globalThis).canvas.scene;
    if (g.combat?.combatants.size) return;
    const foes = (scene.getFlag("sots-extras", "adventure")?.foes ?? []).map((/** @type {string} */ uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid)).filter(Boolean);
    const missing = foes.filter((/** @type {any} */ a) => !scene.tokens.some((/** @type {any} */ x) => x.actorId === a.id));
    if (missing.length) await scene.createEmbeddedDocuments("Token", await Promise.all(missing.map(async (/** @type {any} */ a, /** @type {number} */ i) => (await a.getTokenDocument({ x: 200 + 100 * i, y: 200 })).toObject())));
    await /** @type {any} */ (globalThis).CONFIG.Token.documentClass.createCombatants(scene.tokens.filter((/** @type {any} */ x) => foes.some((/** @type {any} */ a) => a.id === x.actorId)));
  });
  await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).combat?.combatants.size ?? 0)).toBeGreaterThanOrEqual(1);
}
/** @param {Page} gm */
export const party = (gm) => gm.evaluate(() => Number(/** @type {any} */ (game).settings.get("sots-extras", "partyPools")[0].value));

/**
 * Shows every handout and line of the scene, and has each of its people speak.
 * @param {Page} gm
 * @param {Page} player
 */
export async function present(gm, player) {
  const dash = gm.locator("#sots-extras-dashboard");
  const shown = player.locator("#sots-extras-dashboard .sots-screen-presented");
  await drawer(gm, "handouts");
  const pane = dash.locator('[data-pane="handouts"]');
  const pages = await pane.locator("[data-action=show]").evaluateAll((all) => all.map((b) => String(b.getAttribute("data-page"))));
  for (const page of pages) {
    await pane.locator(`[data-action=show][data-page="${page}"]`).click();
    await expect(shown.locator("img")).toBeVisible();
    await expect.poll(() => shown.locator("img").evaluate((i) => /** @type {HTMLImageElement} */ (i).naturalWidth)).toBeGreaterThan(0);
    // the journal's page itself, not a copy: a change to it shows on the player's stage, and back again
    const rename = (/** @type {string} */ add) => gm.evaluate(([id, more]) => { const p = /** @type {any} */ (game).journal.find((/** @type {any} */ j) => j.pages.has(id)).pages.get(id); return p.update({ name: more ? `${p.name}${more}` : p.name.slice(0, -1) }); }, /** @type {const} */ ([page, add]));
    await rename("*");
    await expect(shown.locator("h3")).toHaveText(/\*$/);
    await rename("");
    await expect(shown.locator("h3")).not.toHaveText(/\*$/);
  }
  const lines = await pane.locator("[data-action=say]").evaluateAll((all) => all.map((b) => String(b.getAttribute("data-line"))));
  for (const line of lines) {
    await pane.locator(`[data-action=say][data-line="${line}"]`).click();
    await expect(shown.locator("p")).not.toBeEmpty();
  }
  for (const uuid of await dash.locator(".sots-screen-tile[data-actor]").evaluateAll((all) => all.map((e) => String(e.getAttribute("data-actor"))))) {
    const tile = dash.locator(`.sots-screen-tile[data-actor="${uuid}"]`);
    // a line read aloud already put its speaker on the stage; a second click would
    // take them off; the line can reach the tile just after it was looked at, so a click that took them off is put right
    await expect(async () => {
      if (!(await tile.evaluate((e) => e.classList.contains("is-speaking")))) await tile.locator("[data-action=speak]").click();
      await expect(tile).toHaveClass(/is-speaking/, { timeout: 2000 });
    }).toPass({ timeout: 15_000 });
    await expect(player.locator("#sots-extras-dashboard .sots-screen-speaker b")).not.toBeEmpty();
  }
  return pages.length + lines.length;
}

/**
 * Finds every clue of the scene, each by the hero, whichever beat it is in.
 * @param {Page} gm
 * @param {string} hero
 */
export async function investigate(gm, hero) {
  const dash = gm.locator("#sots-extras-dashboard");
  await drawer(gm, "clues");
  const keys = await dash.locator(".sots-dashboard-section li[data-clue]").evaluateAll((all) => all.map((e) => String(e.getAttribute("data-clue"))));
  const face = dash.locator(`button.sots-screen-face[data-action="look"][data-hero="${hero}"]`);
  if (keys.length) {
    await face.click();
    await expect(face).toHaveAttribute("aria-pressed", "true");
    const isFound = (/** @type {string} */ key) => gm.evaluate((k) => Object.values(/** @type {Record<string, any>} */ (/** @type {any} */ (game).settings.get("sots-extras", "dashboard"))).some((x) => k in (x.found ?? {})), key);
    for (const key of keys) {
      if (await isFound(key)) continue;
      // one that is all lead has no answer to find
      const row = dash.locator(`.sots-dashboard-section li[data-clue="${key}"]`);
      await row.locator((await row.locator("[data-state=clue]").isEnabled()) ? "[data-state=clue]" : "[data-state=lead]").click();
      await expect.poll(() => isFound(key)).toBe(true);
    }
    await face.click();
    await expect(face).toHaveAttribute("aria-pressed", "false");
  }
  await expect(dash.locator(".sots-dashboard-owed")).toHaveCount(0);
  return keys.length;
}

/**
 * Plays the scene's fight, from the Cast drawer to the tracker's End Combat.
 * @param {Page} gm
 * @param {Page} player
 * @param {string} heroName
 * @param {number} n
 * @param {string} shots the folder its pictures go to
 */
export async function fight(gm, player, heroName, n, shots) {
  await savedFight(gm);
  const foe = await gm.evaluate(() => {
    // the last foe of the row, which goes by name: the quick reference opened below covers the row's first ones
    const c = /** @type {any} */ (game).combat.combatants.filter((/** @type {any} */ x) => x.actor?.type !== "pc").sort((/** @type {any} */ a, /** @type {any} */ b) => b.name.localeCompare(a.name))[0];
    return { fight: c.parent.id, combatant: c.id, token: c.tokenId, name: c.name, health: c.actor.system.resources.health.value, least: Number(c.actor.system.resources.health.min ?? 0), refresh: Number(c.actor.getFlag("sots-extras", "foe")?.refresh ?? 0) };
  });
  const health = () => gm.evaluate((id) => /** @type {any} */ (game).combat.combatants.get(id).actor.system.resources.health.value, foe.combatant);
  const pool = await party(gm);
  // the Refresh tokens window that a new scene opens is put away, as a GM would
  const tokens = gm.locator("#sots-extras-refresh-panel");
  if (await tokens.isVisible()) await tokens.locator("header [data-action=close]").click();
  await expect(tokens).toHaveCount(0);
  await sidebar(gm, "combat");
  const tracker = gm.locator("#sidebar #combat");
  const offers = gm.locator("#sidebar #chat .chat-message .sots-pass-card", { hasText: "Who goes first?" });
  const had = await offers.count();
  await tracker.getByRole("button", { name: "Start Combat" }).click();
  // the heroes join as it begins
  await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).combat?.combatants.some((/** @type {any} */ c) => c.actor?.type === "pc") ?? false)).toBe(true);
  for (const page of [gm, player]) await expect(page.locator("#sots-extras-carousel.is-large")).toBeVisible();
  // the first turn is given in one place: the screen's own steps, or the chat's card where no book has named the ranges
  const opening = gm.locator("#sots-extras-carousel .sots-opening");
  await expect.poll(async () => (await offers.count()) - had + (await opening.count())).toBeGreaterThan(0);
  await gm.waitForTimeout(500);
  expect(await offers.count()).toBe(had + ((await gm.locator("#sots-extras-carousel .sots-opening").count()) ? 0 : 1));

  // the GM gives the hero the first turn, and the player aims and attacks from the hero's card
  const pass = async (/** @type {Page} */ page, /** @type {string} */ to) => {
    await sidebar(page, "chat");
    await page.locator("#sidebar #chat .chat-message .sots-pass-card [data-sots-pass]:enabled", { hasText: to }).last().click();
  };
  await sidebar(gm, "chat");
  await giveFirst(gm, heroName);
  await collapse(gm);
  const ours = player.locator("#sots-extras-carousel");
  const card = ours.locator(".is-card.is-now");
  await expect(card).toContainText(heroName);
  // drawn, not only listed: the canvas may still be drawing the token just placed
  await expect.poll(() => player.evaluate((id) => Boolean(/** @type {any} */ (globalThis).canvas?.tokens?.get(id)?.targetArrows), foe.token)).toBe(true);
  // a quick reference read, its tools still picked: the row still aims
  await player.locator('#scene-controls [data-control="sotsReferences"]').click();
  await player.locator('#scene-controls-tools [data-tool="healthBands"]').click();
  const reference = player.locator("#sots-extras-reference-healthBands");
  await expect(reference.locator(".sots-reference-names th")).toHaveCount(4);
  await reference.locator("[data-action=close]").click();
  await expect(reference).toHaveCount(0);
  await ours.locator(`[data-combatant-id="${foe.combatant}"]:not(.is-card) .sots-carousel-face`).click();
  await expect(card.locator(".sots-carousel-aim")).toContainText("Health Threshold");
  await player.screenshot({ path: `${shots}/scene-${n}-fight-player.png` });
  await gm.screenshot({ path: `${shots}/scene-${n}-fight-gm.png` });
  await card.locator("[data-action=act]", { hasText: "Warfare" }).click({ button: "right" });
  const dialog = player.locator(".sots-roll-dialog");
  await dialog.locator("[name=spend]").fill(String(SURE));
  await dialog.locator("button[data-action=ok]").click();
  await expect(dialog).toHaveCount(0);
  await sidebar(player, "chat");
  const attack = player.locator("#sidebar .chat-message").filter({ has: player.locator(".sots-card-target") }).last();
  await expect(attack.locator(".is-hit")).toHaveCount(1);
  await attack.locator("[data-sots-apply=health]:not([data-plain])").click();
  await expect(attack.locator(".sots-card-done")).toBeVisible();
  // what its Armor left of the damage, which can be nothing
  const took = await gm.evaluate((id) => Number(/** @type {any} */ (game).messages.get(id).getFlag("sots-extras", "card").applied["0-health"]), String(await attack.getAttribute("data-message-id")));
  await expect.poll(health).toBe(Math.max(foe.least, foe.health - took));

  // the turn passes to the foe, which attacks from its card, and the last to act opens the next round
  await pass(player, foe.name);
  const theirs = gm.locator("#sots-extras-carousel .is-card.is-now.is-foe");
  await expect(theirs).toHaveCount(1);
  const posted = () => gm.evaluate(() => /** @type {any} */ (game).messages.size);
  const was = await posted();
  await theirs.locator("[data-action=attack]").first().click({ button: "right" });
  await gm.locator(".sots-roll-dialog button[data-action=ok]").click();
  await expect.poll(posted).toBeGreaterThan(was);
  // the foes after it pass on in turn, and the last to act opens the next round with the hero
  const round = () => gm.evaluate(() => /** @type {any} */ (game).combat.round);
  const turn = () => gm.evaluate(() => /** @type {any} */ (game).combat.combatant?.id ?? "");
  await sidebar(gm, "chat");
  while ((await round()) === 1) {
    const now = await turn();
    const offered = gm.locator("#sidebar #chat .chat-message").filter({ has: gm.locator(".sots-pass-card [data-sots-pass]:enabled") }).last().locator("[data-sots-pass]:enabled");
    const names = await offered.allInnerTexts();
    await offered.nth(Math.max(0, names.findIndex((x) => x.includes(heroName)))).click();
    await expect.poll(async () => `${await round()} ${await turn()}`).not.toBe(`1 ${now}`);
  }
  expect(await round()).toBe(2);

  // the GM marks the foe defeated in the tracker, its tokens reach the party, and the tracker ends the fight
  await sidebar(gm, "combat");
  const entry = tracker.locator(`.combatant[data-combatant-id="${foe.combatant}"]`);
  await entry.hover();
  await entry.locator("[data-action=toggleDefeated]").click();
  await expect.poll(() => party(gm)).toBe(pool + foe.refresh);
  await tracker.locator('button[title="End Combat"]').click();
  await gm.locator("dialog.application button[data-action=yes]").click();
  // the scene's other fights stay, not begun
  await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).combats.has(id) || Boolean(/** @type {any} */ (game).combat?.started), foe.fight)).toBe(false);
  for (const page of [gm, player]) {
    await collapse(page);
    await expect(page.locator("#sots-extras-carousel")).toBeHidden();
    await expect(page.locator("#sots-extras-dashboard .sots-screen-heroes")).toBeVisible();
    // core breaks when the scene goes while a lost status still floats off its token
    await page.waitForFunction(() => !Reflect.ownKeys(/** @type {any} */ (foundry).canvas.animation.CanvasAnimation.animations).length);
  }
  return foe.refresh;
}

/**
 * Plays the scenes in order, the table moving along the book's own leads.
 * @param {Page} gm
 * @param {Page} player
 * @param {{id: string, name: string}} hero
 * @param {Played[]} scenes
 * @param {{opening: (gm: Page, player: Page) => Promise<void>, shots: string}} how what the book's title scene asks, and the folder for pictures
 */
export async function playScenes(gm, player, hero, scenes, { opening, shots }) {
  const played = { clues: 0, shown: 0, fights: 0, refresh: 0 };
  const dash = gm.locator("#sots-extras-dashboard");

  for (const [i, scene] of scenes.entries()) {
    await test.step(`scene ${scene.n}`, async () => {
      // viewed first, as a GM prepares it, then activated: both in Foundry's navigation
      if (i) await navTo(gm, scene.n);
      await moveTo(gm, scene.n);
      await expect(dash.locator(".sots-screen")).toHaveAttribute("data-n", String(scene.n));
      await expect(dash.locator(".sots-scene-prep")).toHaveCount(0);
      // both seats' canvas follow the table to its scene
      for (const page of [gm, player]) if (i) await expect.poll(() => page.evaluate(() => { const c = /** @type {any} */ (globalThis).canvas; return c?.ready && !c.loading ? Number(c.scene?.getFlag("sots-extras", "adventure")?.n) : 0; }), { timeout: 30_000 }).toBe(scene.n);
      await expect(player.locator("#sots-extras-dashboard .sots-screen")).toBeVisible();
      if (scene.n === 0) {
        await opening(gm, player);
        return;
      }

      played.shown += await present(gm, player);
      // the screen opens on the first beat with a clue to find; the run goes through them all
      const back = dash.locator("[data-action=beatBack]");
      const at = () => dash.locator("[data-pane=clues]").getAttribute("data-beat");
      // a scene with rooms steps over them, so its first beat is opened by its own button
      if (scene.places?.some(Boolean)) {
        await dash.locator(".sots-screen-beats button").first().click();
        await expect.poll(at).toBe("0");
      }
      while (scene.beats && !scene.places?.some(Boolean) && (await at()) !== "0") {
        const from = Number(await at());
        await back.click();
        await expect.poll(at).toBe(String(from - 1));
      }
      for (let beat = 1; beat < scene.beats; beat++) {
        // rooms are gone to by name; everything else is the next step
        if (scene.places?.[beat]) await dash.locator(".sots-screen-beats button").nth(beat).click();
        else await dash.locator("[data-action=beatNext]").click();
        await expect.poll(at).toBe(String(beat));
      }
      const found = await investigate(gm, hero.id);
      expect(found, "every clue the book gives the scene is on the screen").toBe(scene.clues);
      played.clues += found;
      await drawer(player, "clues");
      if (found) await expect.poll(() => player.locator("#sots-extras-dashboard .sots-screen-leads li:not(.sots-dashboard-sub)").count()).toBeGreaterThanOrEqual(found);
      for (const [page, who] of /** @type {const} */ ([[gm, "gm"], [player, "player"]])) {
        await page.evaluate(() => /** @type {any} */ (globalThis).ui.notifications?.clear());
        await page.screenshot({ path: `${shots}/scene-${scene.n}-${who}.png` });
      }
      if (scene.foes) {
        played.refresh += await fight(gm, player, hero.name, scene.n, shots);
        played.fights++;
      }
    });
  }
  return played;
}
