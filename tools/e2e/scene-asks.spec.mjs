/**
 * What a scene asks of the table and of one hero, on a small adventure made up
 * here: any scene holds questions with the players' answers, above its clues;
 * a clue meant for one hero is found by nobody else and shown to nobody else;
 * and a clue that costs its finder posts the damage. Everything the spec made
 * is deleted after.
 */
import fs from "node:fs";
import { expect, penOn, stagePen, test, toPageOf } from "./fixtures.mjs";
import { drawer } from "./lf.mjs";
import { asParty, clearMade, makeAdventure } from "./made.mjs";

const SHOTS = "aia-tmp/shots/scene-asks";
const NAME = "sots-extras asking adventure";
const HEROES = ["sots-extras asked hero", "sots-extras other hero"];
const SCENES = [{ n: 1, title: "Made-up cellar", clues: [
  { key: "own", text: "SECRET memory.", abilities: ["charm"] },
  { key: "open", text: "Made-up plain sight.", abilities: ["charm"] },
] }];

test("any scene asks the table, and a clue can be one hero's and cost them", { tag: ["@btl.11.8", "@btl.41.7", "@btl.93.2"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const was = await gm.evaluate(() => ({ stage: /** @type {any} */ (game).settings.get("sots-extras", "stage"), active: /** @type {any} */ (game).scenes.active?.id }));
  const playerId = await player.evaluate(() => /** @type {any} */ (game).user.id);
  /** @type {(() => Promise<void>)|undefined} */
  let back;
  try {
    for (const h of HEROES) await clearMade(gm, NAME, h);
    const made = await makeAdventure(gm, NAME, SCENES);
    const [first, second] = await gm.evaluate(async ([names, user]) => {
      const ids = [];
      for (const [i, name] of names.entries()) {
        const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 0, ...(i ? { [user]: 3 } : {}) } });
        for (let n = 0; n < 100 && pc.items.size < 35; n++) {
          await new Promise((r) => {
            setTimeout(r, 100);
          });
        }
        await pc.items.find((/** @type {any} */ x) => x.name === "Charm").update({ "system.rating": 2, "system.pool": 2 });
        ids.push(pc.id);
      }
      await /** @type {any} */ (game).users.get(user).update({ character: ids[1] });
      return ids;
    }, /** @type {const} */ ([HEROES, playerId]));
    back = await asParty(gm, [first, second]);
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), made.scenes[0]);
    await drawer(gm, "clues");
    await drawer(player, "clues");
    const pane = gm.locator("#sots-extras-dashboard [data-pane=clues]");
    const mine = player.locator("#sots-extras-dashboard [data-pane=clues]");
    const row = (/** @type {string} */ key) => pane.locator(`li[data-clue=${key}]`);

    // the clue's sheet: whom it is meant for, and what finding it costs
    await gm.evaluate((name) => /** @type {any} */ (game).items.getName(`${name} own`).sheet.render({ force: true }), NAME);
    const sheet = gm.locator(".sots-clue");
    await penOn(sheet);
    const pick = sheet.locator("multi-select[name='system.meant']");
    await toPageOf(pick);
    await expect(pick.locator("select")).toHaveAccessibleName("Meant for");
    await pick.evaluate((el, id) => {
      /** @type {any} */ (el).value = [id];
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }, first);
    await expect(sheet.locator("multi-select[name='system.meant'] .tag")).toContainText(HEROES[0]);
    await sheet.locator("[name='system.costs.morale']").fill("1d6");
    await sheet.locator("[name='system.costs.morale']").press("Tab");
    await expect.poll(() => gm.evaluate((name) => {
      const s = /** @type {any} */ (game).items.getName(`${name} own`).system;
      return { meant: [...s.meant], costs: { ...s.costs } };
    }, NAME)).toEqual({ meant: [first], costs: { health: "", morale: "1d6" } });
    await sheet.screenshot({ path: `${SHOTS}/clue-sheet.png` });
    await gm.evaluate((name) => /** @type {any} */ (game).items.getName(`${name} own`).sheet.close(), NAME);
    await expect(row("own").locator(".sots-clue-finder")).toHaveCount(1);
    await expect(row("own").locator(".sots-clue-finder")).toContainText(HEROES[0]);
    await expect(row("open").locator(".sots-clue-finder")).toHaveCount(2);

    // questions: added, asked and answered on the scene, and read by the players
    await expect(mine.locator(".sots-screen-asks")).toHaveCount(0);
    await stagePen(gm);
    await toPageOf(pane.locator("[data-action=questionAdd]"));
    await pane.locator("[data-action=questionAdd]").click();
    await pane.locator("[data-ask-text]").fill("Who built the made-up cellar?");
    await pane.locator("[data-ask-text]").press("Tab");
    await expect(mine.locator(".sots-screen-asks")).toContainText("Who built the made-up cellar?");
    const said = mine.locator(".sots-screen-asks textarea[data-answer]");
    await expect(said).toHaveAttribute("placeholder", "Not decided");
    await pane.locator(".sots-screen-asks textarea[data-answer]").fill("The made-up baker.");
    // the drawer redraws as it is typed: the cursor and the words stay in the field
    expect(await gm.evaluate(async () => {
      const field = () => /** @type {HTMLTextAreaElement} */ (document.querySelector("#sots-extras-dashboard [data-pane=clues] textarea[data-answer]"));
      const was = field();
      const item = /** @type {any} */ (foundry.utils.fromUuidSync(String(was.closest("[data-asked]")?.getAttribute("data-asked"))));
      await item.update({ name: "Who dug the made-up cellar?" });
      while (field() === was) {
        await new Promise((done) => {
          requestAnimationFrame(done);
        });
      }
      return [document.activeElement === field(), field().value];
    })).toEqual([true, "The made-up baker."]);
    await pane.locator(".sots-screen-asks textarea[data-answer]").press("Tab");
    await expect(said).toHaveValue("The made-up baker.");
    await stagePen(gm, false);
    // a player answers what the table is asked, and the GM reads it
    await toPageOf(said);
    await said.fill("The made-up miller.");
    await said.press("Tab");
    await toPageOf(pane.locator(".sots-screen-asks"));
    await expect(pane.locator(".sots-screen-asks textarea[data-answer]")).toHaveValue("The made-up miller.");

    // looked for by the other hero, it stays unfound; found by its own, it costs them and no other seat reads it
    await player.locator("#sots-extras-dashboard select[name=look]").selectOption({ label: "Charm" });
    await player.locator("#sots-extras-dashboard .sots-screen-look [data-action=lookWith]").click();
    await expect(row("open")).toHaveClass(/is-clue/u);
    await expect(row("own")).toHaveClass(/is-none/u);
    await toPageOf(row("own"));
    await row("own").locator("[data-state=clue]").click();
    await expect(row("own").locator(".sots-clue-sub")).toContainText(`Found by ${HEROES[0]}`);
    const hurt = gm.locator("#sidebar #chat .chat-message", { hasText: "Finding" }).last();
    await expect(hurt.locator("[data-sots-apply=morale]")).toBeVisible();
    await expect(mine.locator("[data-leads=known]")).toContainText("Made-up plain sight.");
    const reads = await player.evaluate(() => {
      const g = /** @type {any} */ (game);
      return JSON.stringify([g.settings.get("sots-extras", "stage"), g.journal.contents.filter((/** @type {any} */ j) => j.visible), g.messages.contents.filter((/** @type {any} */ m) => m.visible), g.user.character]);
    });
    expect(reads).not.toContain("SECRET");
    await gm.screenshot({ path: `${SHOTS}/gm.png` });
    await player.screenshot({ path: `${SHOTS}/player.png` });
    await hurt.screenshot({ path: `${SHOTS}/cost.png` });

    await stagePen(gm);
    await toPageOf(pane.locator("[data-action=questionRemove]"));
    await pane.locator("[data-action=questionRemove]").click();
    await gm.locator("dialog[open] [data-action=yes]").click();
    await expect(mine.locator(".sots-screen-asks")).toHaveCount(0);
  } finally {
    await back?.();
    for (const h of HEROES) await clearMade(gm, NAME, h);
    await gm.evaluate(async ({ stage, active }) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "stage", stage);
      if (active) await g.scenes.get(active)?.activate();
    }, was);
  }
});
