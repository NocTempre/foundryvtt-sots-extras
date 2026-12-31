/**
 * The Stage Manager's pen: off, a scene is only run; on, everything of it is
 * changed where it is read. The scene's settings lead to it. On a small
 * adventure made up here, deleted after.
 */
import { expect, stagePen, test, toPageOf } from "./fixtures.mjs";
import { drawer } from "./lf.mjs";
import { clearMade, makeAdventure, makeQuestion, PARTS } from "./made.mjs";

const NAME = "sots-extras stage pen check";
const OTHER = "sots-extras stage pen other";
const SHOTS = "aia-tmp/shots/stage-pen";

test("the stage changes a scene with its pen on alone, and the settings lead to it", async ({ gm, player, steps }) => {
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { set: ["stage", "dashboard"].map((key) => [key, g.settings.get("sots-extras", key)]), active: g.scenes.active?.id };
  });
  const dash = gm.locator("#sots-extras-dashboard");
  const pen = dash.locator("[data-action=editStage]");
  const title = dash.locator("[data-beat-field=title]");
  const changes = dash.locator("[data-beat-field], [data-montage-part], [data-ask-text], [data-path-set], [data-action=holdDrop], [data-action=beatMove], [data-action=beatPin], [data-action=beatAdd], [data-action=beatRemove], [data-action=questionAdd], [data-action=questionRemove], [data-action=montagePart], .sots-scene-linkedit, .sots-dashboard-kind, [data-sots-remove], [data-sots-drop]");
  try {
    await clearMade(gm, NAME);
    await clearMade(gm, OTHER);
    const { journal, scenes } = await makeAdventure(gm, NAME, [{ n: 1, title: "Made-up quay", clues: [{ key: "penrope", text: "Made-up rope", abilities: [] }] }, { n: 2, title: "Made-up loft", clues: [] }]);
    const flag = (/** @type {number} */ i) => gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).getFlag("sots-extras", "adventure"), scenes[i]);
    await gm.evaluate(async ([ids, montageParts]) => {
      const g = /** @type {any} */ (game);
      const at = "flags.sots-extras.adventure";
      await g.scenes.get(ids[0]).update({ [`${at}.montage`]: "custom", [`${at}.montageParts`]: montageParts, [`${at}.kind`]: "Example type" });
      await g.scenes.get(ids[1]).setFlag("sots-extras", "adventure.sections", []);
      await g.scenes.get(ids[0]).activate();
    }, /** @type {const} */ ([scenes, PARTS]));
    const asked = await makeQuestion(gm, journal, "Who has the rope?", { who: "table", asked: `Scene.${scenes[0]}` });
    await expect(dash.locator(".sots-screen")).toHaveAttribute("data-n", "1");

    steps.step("pen off: the scene is read and run, and nothing of it can be changed", async () => {
      await expect(pen).toHaveAttribute("aria-pressed", "false");
      await expect(changes).toHaveCount(0);
      await drawer(gm, "cast");
      await expect(dash.locator("[data-pane=cast]")).toContainText("Example type");
      await expect(dash.locator("[data-pane=cast]")).toContainText("penrope");
      await drawer(gm, "clues");
      const answer = dash.locator("[data-pane=clues] .sots-screen-asks textarea[data-answer]");
      await toPageOf(answer);
      await expect(dash.locator("[data-pane=clues]")).toContainText("Who has the rope?");
      await answer.fill("The made-up mate.");
      await answer.press("Tab");
      await expect.poll(() => gm.evaluate((uuid) => /** @type {any} */ (globalThis).fromUuidSync(uuid).system.answer, asked)).toBe("The made-up mate.");
      await drawer(gm, "notes");
      await gm.screenshot({ path: `${SHOTS}/off.png` });
    });

    steps.step("pen on: each is changed where it stands, and the players' seat is not drawn anew", async () => {
      await player.evaluate(() => {
        /** @type {any} */ (globalThis).sotsDrawn = 0;
        /** @type {any} */ (globalThis).sotsWatch = new MutationObserver(() => {
          /** @type {any} */ (globalThis).sotsDrawn++;
        });
        /** @type {any} */ (globalThis).sotsWatch.observe(document.querySelector("#sots-extras-dashboard"), { childList: true, subtree: true });
      });
      const mine = dash.locator("textarea[name=notes]");
      await mine.fill("Half typed");
      await stagePen(gm);
      await expect(mine).toHaveValue("Half typed");
      expect(await player.evaluate(() => /** @type {any} */ (globalThis).sotsDrawn)).toBe(0);
      await gm.screenshot({ path: `${SHOTS}/on.png` });
      await title.fill("Made-up tide");
      await title.press("Tab");
      await expect.poll(async () => (await flag(0)).sections[0].title).toBe("Made-up tide");
      await dash.locator("textarea[data-beat-field=note]").fill("It turns at noon.");
      await dash.locator("textarea[data-beat-field=note]").press("Tab");
      await expect.poll(async () => (await flag(0)).sections[0].note).toBe("It turns at noon.");
      await dash.locator("[data-action=beatAdd]").click();
      await expect.poll(async () => (await flag(0)).sections.length).toBe(2);
      await dash.locator("[data-action=beatRemove]").click();
      await expect.poll(async () => (await flag(0)).sections.length).toBe(1);
      await stagePen(gm, false);
      await expect(changes).toHaveCount(0);
      await expect(dash.locator(".sots-screen-beat b")).toHaveText("Made-up tide");
      await expect(dash.locator(".sots-screen-beat-text")).toHaveText("It turns at noon.");
    });

    steps.step("the settings lead to another scene's beats, pen on, with the table where it was", async () => {
      await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).sheet.render({ force: true }), scenes[1]);
      const link = gm.locator(".sots-scene-beats button");
      await expect(gm.locator(".sots-scene-beats input, .sots-scene-beats textarea")).toHaveCount(0);
      await link.scrollIntoViewIfNeeded();
      await gm.screenshot({ path: `${SHOTS}/settings.png` });
      await link.click();
      await expect(dash.locator(".sots-screen")).toHaveAttribute("data-n", "2");
      await expect(pen).toHaveAttribute("aria-pressed", "true");
      await expect(dash.locator(".sots-scene-prep")).toBeVisible();
      await expect(dash.locator("[data-pane=notes]")).toBeVisible();
      expect(await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "stage").n)).toBe(1);
      await gm.waitForFunction((id) => /** @type {any} */ (globalThis).canvas.ready && /** @type {any} */ (globalThis).canvas.scene?.id === id, scenes[1]);
      await dash.locator("[data-action=beatAdd]").click();
      await expect.poll(async () => (await flag(1)).sections.length).toBe(1);
      await gm.screenshot({ path: `${SHOTS}/prepared.png` });
      await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).sheet.close(), scenes[1]);
      // another scene opens with the pen off
      await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).view(), scenes[0]);
      await expect(dash.locator(".sots-screen")).toHaveAttribute("data-n", "1");
      await expect(pen).toHaveAttribute("aria-pressed", "false");
    });

    steps.step("a scene of another adventure is prepared the same way: the table's adventure still runs, and no player sees a change", async () => {
      const made = await makeAdventure(gm, OTHER, [{ n: 1, title: "Made-up attic", clues: [] }]);
      const stage = () => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "stage"));
      const before = await stage();
      await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).sheet.render({ force: true }), made.scenes[0]);
      await gm.locator(".sots-scene-beats button").click();
      await expect(dash.locator(".sots-scene-prep")).toContainText("Made-up quay");
      await expect(pen).toHaveAttribute("aria-pressed", "true");
      await gm.waitForFunction((id) => /** @type {any} */ (globalThis).canvas.ready && /** @type {any} */ (globalThis).canvas.scene?.id === id, made.scenes[0]);
      const count = () => gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).getFlag("sots-extras", "adventure").sections.length, made.scenes[0]);
      const had = await count();
      await dash.locator("[data-action=beatAdd]").click();
      await expect.poll(count).toBe(had + 1);
      await gm.screenshot({ path: `${SHOTS}/other.png` });
      expect(await stage()).toEqual(before);
      await expect(player.locator("#sots-extras-dashboard")).not.toContainText("Made-up attic");
      await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).sheet.close(), made.scenes[0]);
      // Foundry's own Activate takes the table there
      await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), made.scenes[0]);
      await expect(dash.locator(".sots-scene-prep")).toHaveCount(0);
      expect((await stage()).adventure).not.toBe(before.adventure);
    });

    steps.step("a player has no pen", async () => {
      await expect(player.locator("#sots-extras-dashboard [data-action=editStage]")).toHaveCount(0);
    });
    await steps.play();
  } finally {
    await gm.evaluate(async (w) => {
      const g = /** @type {any} */ (game);
      for (const [key, value] of w.set) await g.settings.set("sots-extras", key, value);
      await g.scenes.get(w.active)?.activate();
    }, was);
    await clearMade(gm, NAME);
    await clearMade(gm, OTHER);
  }
});
