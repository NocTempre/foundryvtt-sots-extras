/**
 * What the table says rather than the rules: the blank for what a point does,
 * shown on its card with the page; the points the book lets the GM refuse
 * (core p. 23, 25 and 27), which come back when the GM does; and a Difficulty a
 * player sends to the GM's screen to be filled in. Invented names and numbers;
 * all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { asParty } from "./made.mjs";
import { madeEffects } from "./made-effects.mjs";

const SHOTS = "aia-tmp/shots/told";
const HERO = "Mira";
const FOE = "Dock Guard";
const TABLE = "investigativeList";

test("the table's own words, a point the GM may refuse, and a number the GM fills in", { tag: ["@core.21.7", "@core.23.13", "@core.27.3", "@core.31.4", "@core.32.7", "@core.32.14", "@core.51.22", "@core.80.11", "@core.95.18", "@lf.4.15", "@lf.5.5"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const user = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const was = await gm.evaluate(async (id) => {
    const { getTable } = await import(new URL("/modules/sots-extras/scripts/rules/table-store.mjs", location.href).href);
    return { list: getTable(id), effects: getTable("effects") };
  }, TABLE);
  const setTable = (/** @type {any} */ rows, id = TABLE) => gm.evaluate(async ([id, r]) => {
    const { setTable } = await import(new URL("/modules/sots-extras/scripts/rules/rules.mjs", location.href).href);
    await setTable(id, r);
  }, /** @type {const} */ ([id, rows]));
  /** @type {{hero: string, foe: string, scene: string, back: string}|null} */
  let made = null;
  let leave = () => Promise.resolve();
  try {
    await setTable(madeEffects(), "effects");
    await setTable([{ name: "Trustworthy", type: "Social", text: "", page: 23 }, { name: "Charm", type: "Social", text: "", page: 20 }]);
    made = await gm.evaluate(async ([user, hero, foe]) => {
      const [g, docs] = [/** @type {any} */ (game), /** @type {any} */ (foundry).documents];
      const a = await docs.Actor.create({ name: hero, type: "pc", ownership: { default: 0, [String(user)]: 3 } });
      for (let k = 0; k < 100 && a.items.size < 35; k++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      await a.updateEmbeddedDocuments("Item", ["Charm", "Trustworthy", "Forgotten Lore", "Athletics"].map((n) => ({ "_id": a.items.getName(n).id, "system.rating": 3, "system.pool": 3 })));
      const f = await docs.Actor.create({ name: foe, type: "npc" });
      const back = g.scenes.active?.id ?? "";
      const scene = await docs.Scene.create({ name: "Dockside", width: 1000, height: 1000, tokenVision: false });
      await scene.createEmbeddedDocuments("Token", [{ ...(await f.getTokenDocument()).toObject(), name: foe, x: 400, y: 400 }]);
      await scene.activate();
      return { hero: a.id, foe: f.id, scene: scene.id, back };
    }, /** @type {const} */ ([user, HERO, FOE]));
    leave = await asParty(gm, [made.hero]);
    const { hero, scene } = made;
    for (const page of [gm, player]) {
      await page.waitForFunction((id) => {
        const c = /** @type {any} */ (globalThis).canvas;
        return c?.scene?.id === id && !c.loading && c.tokens.placeables.length === 1;
      }, scene);
      await page.evaluate(() => {
        const ui = /** @type {any} */ (globalThis).ui;
        ui.sidebar.expand?.();
        ui.sidebar.changeTab("chat", "primary");
      });
    }
    const dialog = player.locator(".sots-roll-dialog");
    const last = player.locator("#sidebar .chat-message").last();
    const gmLast = gm.locator("#sidebar .chat-message").last();
    const pool = (/** @type {string} */ name) => gm.evaluate(([a, n]) => /** @type {any} */ (game).actors.get(a).items.getName(n).system.pool, [hero, name]);
    const talks = () => gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).tokens.contents[0].actor.effects.size, scene);
    const open = (/** @type {string} */ fn, /** @type {string} */ name) => player.evaluate(async ([f, id, n]) => {
      const rolls = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      void rolls[f](/** @type {any} */ (game).actors.get(id).items.getName(n), { board: true });
    }, [fn, hero, name]);
    const go = async () => {
      await dialog.locator("button[data-action=ok]").click();
      await expect(dialog).toHaveCount(0);
    };

    // an ordinary spend goes through at once: the words and the page are on its card, and nobody is asked
    await open("spendInvestigative", "Charm");
    await dialog.locator("[name=told]").fill("The harbour master lets us look at her ledger");
    await dialog.screenshot({ path: `${SHOTS}/board.png` });
    await go();
    await expect(last.locator(".sots-told")).toContainText("lets us look at her ledger");
    await expect(last.locator(".sots-told")).toContainText("SotS p. 20");
    await expect(gmLast.locator("button")).toHaveText(["Undo"]);
    await last.screenshot({ path: `${SHOTS}/card.png` });

    // left empty, the card says no more than before
    await open("spendInvestigative", "Charm");
    await go();
    await expect.poll(() => pool("Charm")).toBe(1);
    await expect(last.locator(".sots-told")).toHaveCount(0);

    // the GM refuses: the foe goes on, and the point comes back
    const parley = async () => {
      await open("spendInvestigative", "Trustworthy");
      await dialog.locator("[name=boost][value=parley]").check();
      await expect(dialog.locator("[name=foe]")).toBeVisible();
      await dialog.locator("[name=told]").fill("We only want to talk");
    };
    await parley();
    await dialog.screenshot({ path: `${SHOTS}/parley.png` });
    await go();
    await expect.poll(() => pool("Trustworthy")).toBe(2);
    await expect.poll(talks).toBe(1);
    await expect(last).toContainText("may accept or refuse");
    await expect(last.locator("button", { hasText: "Accept" })).toHaveCount(0);
    await gmLast.screenshot({ path: `${SHOTS}/asked.png` });
    await gmLast.locator("button", { hasText: "Refuse" }).click();
    await expect.poll(() => pool("Trustworthy")).toBe(3);
    await expect.poll(talks).toBe(0);
    await expect(last).toContainText("The GM refuses");
    await gmLast.screenshot({ path: `${SHOTS}/refused.png` });

    // the GM accepts: the card says so, and the talk ends when someone attacks
    await parley();
    await go();
    await expect(gmLast.locator("button", { hasText: "Accept" })).toBeVisible();
    await gmLast.locator("button", { hasText: "Accept" }).click();
    await expect(last).toContainText("The GM accepts");
    expect([await pool("Trustworthy"), await talks()]).toEqual([2, 1]);
    await gm.evaluate(async ([a, s]) => {
      const g = /** @type {any} */ (game);
      const token = g.scenes.get(s).tokens.contents[0];
      await /** @type {any} */ (foundry).documents.ChatMessage.create({ speaker: { actor: a }, content: "", flags: { "sots-extras": { card: { kind: "attack", ability: "warfare", name: "Warfare", tracks: ["health"], targets: [{ uuid: token.uuid, name: token.name }] } } } });
    }, [hero, scene]);
    await expect.poll(talks).toBe(0);

    // a new fact is only told; the GM may refuse that too
    await open("spendInvestigative", "Forgotten Lore");
    await dialog.locator("[name=boost][value=fact]").check();
    await expect(dialog.locator("[name=lasts]")).toBeHidden();
    await dialog.locator("[name=told]").fill("The family changed its name and moved");
    await go();
    await gmLast.locator("button", { hasText: "Refuse" }).click();
    await expect.poll(() => pool("Forgotten Lore")).toBe(3);

    // a Difficulty sent to the GM, who corrects what the player typed; either may still change it
    await open("rollTest", "Athletics");
    await dialog.locator("[name=difficulty]").fill("3");
    await dialog.locator("[data-sots-ask-gm=difficulty]").click();
    const asked = gm.locator(".sots-gm-asked");
    await expect(asked.locator("[name=n]")).toHaveValue("3");
    await asked.screenshot({ path: `${SHOTS}/gm-asked.png` });
    await dialog.screenshot({ path: `${SHOTS}/blank.png` });
    await asked.locator("[name=n]").fill("5");
    await asked.locator("button[data-action=ok]").click();
    await expect(asked).toHaveCount(0);
    await expect(dialog.locator("[name=difficulty]")).toHaveValue("5");
    await expect(dialog.locator("[name=final]")).toHaveValue("5");

    // the GM closes the question: the number stays the player's
    await dialog.locator("[data-sots-ask-gm=difficulty]").click();
    await asked.locator("[data-action=close]").click();
    await expect(dialog.locator("[data-sots-ask-gm=difficulty]")).toHaveText("Ask the GM");
    await expect(dialog.locator("[name=difficulty]")).toHaveValue("5");
    await dialog.locator("[data-action=close]").click();
  } finally {
    await leave();
    await gm.evaluate(async (m) => {
      const g = /** @type {any} */ (game);
      if (!m) return;
      if (m.back) await g.scenes.get(m.back)?.activate();
      await g.scenes.get(m.scene)?.delete();
      for (const id of [m.hero, m.foe]) await g.actors.get(id)?.delete();
    }, made);
    await setTable(was.list);
    await setTable(was.effects, "effects");
  }
});
