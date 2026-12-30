/**
 * What an Investigative point buys, outside a fight: a ready-made effect for
 * another player's hero or one of the buyer's own making, one card for the
 * point and the effect, and one Undo that takes back both and puts back what
 * the effect stood in for. Two dice for one General ability both show on its
 * card, the better kept. Invented names and numbers.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { asParty } from "./made.mjs";
import { undoLine } from "./undo-line.mjs";

const SHOTS = "aia-tmp/shots/buy";
const RULES = { spendSoak: 4, spendSoakScene: 2, spendThreshold: 1, spendAlert: 3, spendTwice: 2 };
const [MIRA, DORRAN] = ["Mira", "Dorran"];

test("a point buys an effect for another hero, and one Undo takes both back", { tag: ["@core.2.8", "@core.23.12", "@core.25.3", "@core.28.9", "@core.205.6"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const user = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  /** @type {string[]} */
  let ids = [];
  let leave = () => Promise.resolve();
  try {
    ids = await gm.evaluate(async ([rules, user, names]) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", rules);
      const made = [];
      for (const [i, name] of names.entries()) {
        const a = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 0, ...(i ? {} : { [String(user)]: 3 }) } });
        for (let k = 0; k < 100 && a.items.size < 35; k++) {
          await new Promise((r) => {
            setTimeout(r, 100);
          });
        }
        await a.updateEmbeddedDocuments("Item", ["Trustworthy", "Spirit Sight", "Vigilance", "Prophecy", "Athletics", "Stealth"].map((n) => ({ "_id": a.items.getName(n).id, "system.rating": 3, "system.pool": 3 })));
        made.push(a.id);
      }
      return made;
    }, /** @type {const} */ ([RULES, user, [MIRA, DORRAN]]));
    leave = await asParty(gm, ids);
    const [mira, dorran] = ids;
    await player.waitForFunction((all) => all.every((id) => /** @type {any} */ (game).actors.get(id)?.items.getName("Trustworthy")?.system.pool === 3), ids);
    const spend = (/** @type {string} */ name) => player.evaluate(async ([id, n]) => {
      const { spendInvestigative } = await import(new URL("/modules/sots-extras/scripts/sheet/spend-board.mjs", location.href).href);
      void spendInvestigative(/** @type {any} */ (game).actors.get(id).items.getName(n), { board: true });
    }, /** @type {const} */ ([mira, name]));
    const stands = (/** @type {string} */ id, key = "grit", attack = {}) => gm.evaluate(async ([a, k, by]) => (await import(new URL("/modules/sots-extras/scripts/rules/round-boost.mjs", location.href).href)).statNow(/** @type {any} */ (game).actors.get(a), k, by), /** @type {const} */ ([id, key, attack]));
    const pool = (/** @type {string} */ name) => gm.evaluate(([a, n]) => /** @type {any} */ (game).actors.get(a).items.getName(n).system.pool, [mira, name]);
    const on = (/** @type {string} */ id) => gm.evaluate((a) => /** @type {any} */ (game).actors.get(a).effects.map((/** @type {any} */ e) => e.name).sort(), id);
    const dialog = player.locator(".sots-roll-dialog");
    const last = player.locator("#sidebar .chat-message").last();
    const go = async () => {
      await dialog.locator("button[data-action=ok]").click();
      await expect(dialog).toHaveCount(0);
    };
    await player.evaluate(() => {
      const ui = /** @type {any} */ (globalThis).ui;
      ui.sidebar.expand?.();
      ui.sidebar.changeTab("chat", "primary");
    });
    const plain = await stands(dorran);

    // the window: nothing picked, so none of its fields; then a number, a time and a hero to change
    await spend("Trustworthy");
    await expect(dialog.locator(".sots-buys-name")).toHaveText(["Off", "Armor", "Grit", "Health Threshold", "Morale Threshold", "Made-up calm", "Custom"]);
    for (const name of ["n", "lasts", "for", "label"]) await expect(dialog.locator(`[name=${name}]`)).toBeHidden();
    await dialog.locator("[name=boost][value=gritHeld]").check();
    await expect(dialog.locator("[name=n]")).toHaveValue("2");
    await expect(dialog.locator("[name=lasts]")).toHaveValue("scene");
    await expect(dialog.locator("[name=label]")).toBeHidden();
    await dialog.locator("[name=for]").selectOption({ label: DORRAN });
    await dialog.screenshot({ path: `${SHOTS}/window.png` });
    await go();
    await expect.poll(() => stands(dorran)).toBe(Math.max(plain, 2));
    expect(await on(dorran)).toEqual(["Made-up calm 2"]);
    expect(await on(mira)).toEqual([]);
    expect(await pool("Trustworthy")).toBe(2);
    await expect(last.locator(".sots-bought")).toContainText(`on ${DORRAN}`);
    await expect(last).toContainText(`${MIRA} spends 1 point of Trustworthy.`);
    await last.screenshot({ path: `${SHOTS}/card.png` });

    // bought again with the number typed over: the Undo brings the first back, and the point
    await spend("Trustworthy");
    await dialog.locator("[name=boost][value=gritHeld]").check();
    await dialog.locator("[name=n]").fill("5");
    await dialog.locator("[name=for]").selectOption({ label: DORRAN });
    await go();
    await expect.poll(() => on(dorran)).toEqual(["Made-up calm 5"]);
    expect(await pool("Trustworthy")).toBe(1);
    await undoLine(gm, last);
    await expect.poll(() => on(dorran)).toEqual(["Made-up calm 2"]);
    await expect.poll(() => pool("Trustworthy")).toBe(2);
    await expect(last).toContainText("Undone.");

    // one of the buyer's own, on themselves
    await spend("Trustworthy");
    await dialog.locator("[name=boost][value=custom]").check();
    await expect(dialog.locator("[name=label]")).toBeVisible();
    await dialog.locator("[name=label]").fill("Made-up calm");
    await dialog.locator("[name=stat]").selectOption("grit");
    await dialog.locator("[name=how]").selectOption("least");
    await dialog.locator("[name=n]").fill("6");
    await dialog.screenshot({ path: `${SHOTS}/custom.png` });
    await go();
    await expect.poll(() => stands(mira)).toBe(6);
    await undoLine(gm, last);
    await expect.poll(() => on(mira)).toEqual([]);
    await expect.poll(() => pool("Trustworthy")).toBe(2);

    // a ward stands against sorcery alone, by the ability's rank
    const bare = [await stands(mira, "armor"), await stands(mira, "grit")];
    await spend("Spirit Sight");
    await dialog.locator("[name=boost][value=ward]").check();
    await expect(dialog.locator("[name=n]")).toHaveValue("3");
    await go();
    await expect.poll(() => stands(mira, "armor", { ability: "sorcery" })).toBe(Math.max(3, bare[0]));
    expect(await stands(mira, "grit", { ability: "sorcery" })).toBe(Math.max(3, bare[1]));
    expect([await stands(mira, "armor"), await stands(mira, "grit")]).toEqual(bare);

    // two dice for one General ability: what it costs is set, and the ability is asked for
    await spend("Prophecy");
    await expect(dialog.locator("[name=of]")).toBeHidden();
    await dialog.locator("[name=boost][value=twice]").check();
    await expect(dialog.locator("[name=spend]")).toHaveValue("2");
    await expect(dialog.locator("[name=n]")).toBeHidden();
    await dialog.locator("[name=of]").selectOption({ label: "Athletics" });
    await dialog.screenshot({ path: `${SHOTS}/twice.png` });
    await go();
    await expect.poll(() => on(mira)).toContain("Made-up second chance: Athletics");
    expect(await pool("Prophecy")).toBe(1);
    const bought = await last.getAttribute("data-message-id");
    const test = (/** @type {string} */ name) => player.evaluate(async ([id, n]) => {
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
      void rollTest(/** @type {any} */ (game).actors.get(id).items.getName(n), { board: true });
    }, /** @type {const} */ ([mira, name]));
    const rolled = () => player.evaluate((id) => {
      const m = /** @type {any} */ (game).messages.contents.filter((/** @type {any} */ x) => x.type === "abilityTest" && x.speaker.actor === id);
      const roll = m.at(-1)?.rolls[0];
      return { count: m.length, total: roll?.total, dice: roll?.dice[0].results.map((/** @type {any} */ r) => [r.result, r.active]) };
    }, mira);
    await test("Stealth");
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("[name=twice]")).toHaveCount(0);
    await dialog.locator("[data-action=close]").click();
    await expect(dialog).toHaveCount(0);
    for (let i = 1; i <= 4; i++) {
      await test("Athletics");
      await expect(dialog.locator("[name=twice]")).toBeChecked();
      await dialog.locator("[name=difficulty]").fill("4");
      await dialog.locator("[name=spend]").evaluate((el) => {
        /** @type {HTMLInputElement} */ (el).value = "0";
      });
      if (i === 1) await dialog.screenshot({ path: `${SHOTS}/twice-board.png` });
      // unticked, the last is rolled with one die
      if (i === 4) await dialog.locator("[name=twice]").uncheck();
      await go();
      await expect.poll(async () => (await rolled()).count).toBe(i);
      const { total, dice } = await rolled();
      const faces = dice.map((/** @type {any[]} */ r) => r[0]);
      expect(faces).toHaveLength(i === 4 ? 1 : 2);
      expect(dice.filter((/** @type {any[]} */ r) => r[1]).map((/** @type {any[]} */ r) => r[0])).toEqual([Math.max(...faces)]);
      expect(total).toBe(Math.max(...faces));
      if (i === 1) await last.screenshot({ path: `${SHOTS}/twice-card.png` });
    }
    await gm.locator(`#sidebar .chat-message[data-message-id="${bought}"] button`, { hasText: "Undo" }).click();
    await expect.poll(() => on(mira)).not.toContain("Made-up second chance: Athletics");
    await expect.poll(() => pool("Prophecy")).toBe(3);

    // nothing bought is a plain spend, with its own Undo
    await spend("Vigilance");
    await go();
    await expect.poll(() => pool("Vigilance")).toBe(2);
    await expect(last.locator(".sots-bought")).toHaveCount(0);
  } finally {
    await leave();
    await gm.evaluate(async ([rules, all]) => {
      const g = /** @type {any} */ (game);
      await new Promise((r) => {
        setTimeout(r, 600);
      });
      for (const m of g.messages.filter((/** @type {any} */ x) => all.includes(x.speaker?.actor))) await m.delete();
      for (const id of all) await g.actors.get(id)?.delete();
      await g.settings.set("sots-extras", "rules", rules);
    }, /** @type {const} */ ([was, ids]));
  }
});
