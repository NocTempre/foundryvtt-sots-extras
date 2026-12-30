/**
 * A point that heals by itself (core p. 23 and 27): Leechcraft restores Health
 * and Trustworthy Morale, more to an ally than to oneself, and no more than
 * that to anyone from a healer with no rank in the General ability that heals.
 * The total can be typed over, and one Undo gives back both. Invented names
 * and numbers; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { asParty } from "./made.mjs";

const SHOTS = "aia-tmp/shots/point-heals";
const RULES = { spendHeal: 7, spendHealLow: 4 };
const [MIRA, DORRAN] = ["Mira", "Dorran"];

test("a point of Leechcraft or Trustworthy heals", { tag: ["@core.23.11", "@core.27.10", "@lf.5.34"] }, async ({ gm, player }) => {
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
        const track = (/** @type {string} */ id) => a.items.find((/** @type {any} */ x) => x.system.linkToResource && x.system.resourceId === id).id;
        await a.updateEmbeddedDocuments("Item", [
          ...["Leechcraft", "Trustworthy"].map((n) => ({ "_id": a.items.getName(n).id, "system.rating": 4, "system.pool": 4 })),
          ...["Bind Wounds", "Sway"].map((n) => ({ "_id": a.items.getName(n).id, "system.rating": n === "Sway" ? 0 : 2, "system.pool": n === "Sway" ? 0 : 2 })),
          ...["health", "morale"].map((id) => ({ "_id": track(id), "system.rating": 20, "system.pool": 2 })),
        ]);
        made.push(a.id);
      }
      return made;
    }, /** @type {const} */ ([RULES, user, [MIRA, DORRAN]]));
    leave = await asParty(gm, ids);
    const [mira, dorran] = ids;
    await player.waitForFunction((all) => all.every((id) => /** @type {any} */ (game).actors.get(id)?.items.getName("Trustworthy")?.system.pool === 4), ids);
    for (const page of [gm, player]) {
      await page.evaluate(() => {
        const ui = /** @type {any} */ (globalThis).ui;
        ui.sidebar.expand?.();
        ui.sidebar.changeTab("chat", "primary");
      });
    }
    const dialog = player.locator(".sots-roll-dialog");
    const last = player.locator("#sidebar .chat-message").last();
    const track = (/** @type {string} */ id, /** @type {string} */ key) => gm.evaluate(([a, k]) => /** @type {any} */ (game).actors.get(a).items.find((/** @type {any} */ x) => x.system.linkToResource && x.system.resourceId === k).system.pool, [id, key]);
    const pool = (/** @type {string} */ name) => gm.evaluate(([a, n]) => /** @type {any} */ (game).actors.get(a).items.getName(n).system.pool, [mira, name]);
    const open = async (/** @type {string} */ name, /** @type {string} */ restores) => {
      await player.evaluate(async ([id, n]) => {
        const { spendInvestigative } = await import(new URL("/modules/sots-extras/scripts/sheet/spend-board.mjs", location.href).href);
        void spendInvestigative(/** @type {any} */ (game).actors.get(id).items.getName(n), { board: true });
      }, /** @type {const} */ ([mira, name]));
      await dialog.locator("button[data-action=heal]", { hasText: restores }).click();
      await expect(dialog.locator("[name=patient]")).toBeVisible();
      await expect(dialog).toHaveCount(1);
    };
    const go = async () => {
      await dialog.locator("button[data-action=ok]").click();
      await expect(dialog).toHaveCount(0);
    };

    // an ally, with a rank of Bind Wounds: the higher rate, from a point of the Investigative ability alone
    await open("Leechcraft", "Restore Health instead");
    await dialog.locator("[name=patient]").selectOption({ label: DORRAN });
    await expect(dialog.locator("[name=amount]")).toHaveValue("7");
    await dialog.screenshot({ path: `${SHOTS}/ally.png` });
    await go();
    await expect.poll(() => track(dorran, "health")).toBe(9);
    expect([await pool("Leechcraft"), await pool("Bind Wounds")]).toEqual([3, 2]);
    await last.screenshot({ path: `${SHOTS}/card.png` });

    // one Undo gives back the point and takes back the Health
    await gm.locator("#sidebar .chat-message").last().locator("button", { hasText: "Undo" }).click();
    await expect.poll(() => track(dorran, "health")).toBe(2);
    await expect.poll(() => pool("Leechcraft")).toBe(4);

    // oneself, two points at the lower rate
    await open("Leechcraft", "Restore Health instead");
    await dialog.locator("[name=points]").fill("2");
    await expect(dialog.locator("[name=amount]")).toHaveValue("8");
    await go();
    await expect.poll(() => track(mira, "health")).toBe(10);
    await expect.poll(() => pool("Leechcraft")).toBe(2);

    // no rank of Sway: the lower rate for an ally too, until the GM or player types another
    await open("Trustworthy", "Restore Morale instead");
    await dialog.locator("[name=patient]").selectOption({ label: DORRAN });
    await expect(dialog.locator("[name=amount]")).toHaveValue("4");
    await dialog.locator("[name=amount]").fill("5");
    await dialog.screenshot({ path: `${SHOTS}/untrained.png` });
    await go();
    await expect.poll(() => track(dorran, "morale")).toBe(7);
    await expect(last).toContainText("Changed to 5");
    await expect.poll(() => pool("Trustworthy")).toBe(3);

    // with the values blank the window offers no healing
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "rules", {}));
    await player.waitForFunction(() => !(/** @type {any} */ (game).settings.get("sots-extras", "rules").spendHeal));
    await player.evaluate(async (id) => {
      const { spendInvestigative } = await import(new URL("/modules/sots-extras/scripts/sheet/spend-board.mjs", location.href).href);
      void spendInvestigative(/** @type {any} */ (game).actors.get(id).items.getName("Leechcraft"), { board: true });
    }, mira);
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("button[data-action=heal]")).toHaveCount(0);
    await dialog.locator("[data-action=close]").click();
  } finally {
    await leave();
    await gm.evaluate(async ([rules, all]) => {
      const g = /** @type {any} */ (game);
      for (const m of g.messages.filter((/** @type {any} */ x) => all.includes(x.speaker?.actor))) await m.delete();
      for (const id of all) await g.actors.get(id)?.delete();
      await g.settings.set("sots-extras", "rules", rules);
    }, /** @type {const} */ ([was, ids]));
  }
});
