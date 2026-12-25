/**
 * The kinds of montage, all by hand: typed in Rules values as an import writes
 * them, their parts put in order, then picked on a scene and on a beat, told in
 * rounds and changed for one scene alone. Made-up words; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test, toPageOf } from "./fixtures.mjs";
import { drawer } from "./lf.mjs";
import { clearMade, KINDS, makeAdventure, withKinds } from "./made.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const NAME = "sots-extras montage";
const HEROES = ["sots-extras montage Ash", "sots-extras montage Birch"];
const WHO = /** @type {Record<string, string>} */ ({ nextPlayer: "Next player", samePlayer: "Same player", playerOrGm: "Next player, or the GM" });

const tableNow = (/** @type {Page} */ gm) => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules").tables?.montage ?? []);

/** Opens Rules values on the montage table. */
async function openTable(/** @type {Page} */ gm) {
  await gm.evaluate(async () => {
    const { RulesApp } = await import(new URL("/modules/sots-extras/scripts/rules/rules.mjs", location.href).href);
    await new RulesApp().render({ force: true });
  });
  const table = gm.locator("#sots-extras-rules .sots-table[data-table=montage]");
  await toPageOf(table);
  return table;
}

/** Types these kinds as rows of the empty table, and saves. */
async function typeKinds(/** @type {Page} */ gm, /** @type {typeof KINDS} */ kinds) {
  const table = await openTable(gm);
  for (const [r, kind] of kinds.entries()) {
    await table.locator("[data-action=addRow]").click();
    for (const key of /** @type {const} */ (["key", "name", "page"])) await table.locator(`[name="tables.montage.${r}.${key}"]`).fill(kind[key]);
    for (const [n, part] of kind.parts.entries()) {
      await table.locator(`[data-action=addEntry][data-row="${r}"]`).click();
      const cell = (/** @type {string} */ key) => table.locator(`[name="tables.montage.${r}.parts.${n}.${key}"]`);
      await cell("label").fill(part.label);
      await cell("asks").fill(part.asks);
      await cell("who").selectOption({ label: WHO[part.who] });
    }
  }
  fs.mkdirSync("aia-tmp/shots", { recursive: true });
  await gm.locator("#sots-extras-rules").screenshot({ path: "aia-tmp/shots/montage-table.png" });
  await gm.locator("#sots-extras-rules button[type=submit]").click();
  await expect(gm.locator("#sots-extras-rules")).toHaveCount(0);
}

const bare = (/** @type {any[]} */ rows) => rows.map((r) => ({ key: r.key, name: r.name, page: r.page ?? "", parts: r.parts.map((/** @type {any} */ p) => ({ label: p.label, asks: p.asks, who: p.who })) }));

test("a kind of montage typed by hand is what an import writes, and its parts are put in order", { tag: ["@core.215.6"] }, async ({ gm }) => {
  const theirs = await tableNow(gm);
  // the books' own kinds where the world has them, made-up ones where it has none
  const kinds = theirs.length ? bare(theirs) : KINDS;
  const putBack = await withKinds(gm, []);
  try {
    await typeKinds(gm, kinds);
    expect(bare(await tableNow(gm))).toEqual(kinds);
    // the first part, moved down by its button; and a kind typed with no key gets one
    const table = await openTable(gm);
    await table.locator('[data-of="montage.0.parts"][data-table-row="0"] .sots-moves button').last().click();
    await expect(table.locator('[name="tables.montage.0.parts.0.label"]')).toHaveValue(kinds[0].parts[1].label);
    await table.locator('[name="tables.montage.0.key"]').fill("");
    await gm.locator("#sots-extras-rules button[type=submit]").click();
    await expect.poll(async () => (await tableNow(gm))[0].parts.map((/** @type {any} */ p) => p.label).slice(0, 2)).toEqual([kinds[0].parts[1].label, kinds[0].parts[0].label]);
    expect((await tableNow(gm))[0].key).not.toBe("");
  } finally {
    await putBack();
  }
});

test("a scene and a beat pick a kind, the same player solves, and Custom starts from the kind before", { tag: ["@core.215.6"] }, async ({ gm }) => {
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { set: ["stage", "dashboard"].map((key) => [key, g.settings.get("sots-extras", key)]), active: g.scenes.active?.id ?? "" };
  });
  const clean = async () => {
    for (const h of HEROES) await clearMade(gm, NAME, h);
  };
  await clean();
  const putBack = await withKinds(gm, KINDS);
  const shot = (/** @type {string} */ name) => gm.screenshot({ path: `aia-tmp/shots/montage-${name}.png` });
  try {
    fs.mkdirSync("aia-tmp/shots", { recursive: true });
    const { scenes: [scene] } = await makeAdventure(gm, NAME, [{ n: 1, title: "Example road", clues: [] }]);
    await gm.evaluate(async ([id, names]) => {
      for (const name of names) await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc" });
      await /** @type {any} */ (game).scenes.get(id).activate();
    }, /** @type {const} */ ([scene, HEROES]));
    const dash = gm.locator("#sots-extras-dashboard");
    await expect(dash.locator(".sots-screen")).toHaveAttribute("data-n", "1");
    await drawer(gm, "notes");
    const montage = dash.locator(".sots-montage");
    const pick = dash.locator("[data-beat-field=montage]");
    const flag = () => gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).getFlag("sots-extras", "adventure"), scene);
    await expect(montage).toHaveCount(0);
    await shot("off");

    await test.step("each player's own challenge: the same player solves it, and the next round is the next player's", async () => {
      await pick.selectOption({ label: "Made-up pair" });
      await montage.locator("[data-action=montageAdd]").click();
      await montage.locator("[data-action=montageAdd]").click();
      await expect(montage.locator("fieldset")).toHaveCount(2);
      const who = montage.locator("[data-montage=who]");
      await expect(who).toHaveCount(2);
      // no GM on a part only players tell
      await expect(who.first().locator("option", { hasText: "The GM" })).toHaveCount(0);
      const names = await who.locator("option:checked").allTextContents();
      expect(new Set(names).size).toBe(2);
      await expect(montage.locator(".sots-montage-same")).toHaveText(names);
      await who.first().selectOption({ label: names[1] });
      await expect(montage.locator(".sots-montage-same").first()).toHaveText(names[1]);
      await shot("pair");
    });

    await test.step("Custom has the kind's parts to begin with; a round told keeps its own", async () => {
      await pick.selectOption({ label: "Custom" });
      const parts = montage.locator(".sots-montage-parts > li");
      await expect(parts).toHaveCount(2);
      await parts.first().locator("[data-montage-part=label]").fill("Bigger bother");
      await parts.first().locator("[data-montage-part=label]").press("Tab");
      await expect.poll(async () => (await flag()).sections[0].montageParts[0].label).toBe("Bigger bother");
      await montage.locator("[data-action=montagePart]").click();
      await expect(parts).toHaveCount(3);
      await parts.nth(1).locator(".sots-moves button").first().click();
      await expect(parts.first().locator("[data-montage-part=label]")).toHaveValue("Answer");
      await shot("custom");
      await parts.last().locator("[data-action=montagePartRemove]").click();
      await expect(parts).toHaveCount(2);
      await expect(montage.locator("fieldset").first().locator(".sots-montage-turn b")).toHaveText(["Bother", "Answer"]);
      // nothing of it runs out of the drawer
      expect(await montage.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    });

    await test.step("a kind no longer in the table says so, and leads to the importer", async () => {
      await pick.selectOption({ label: "Made-up round" });
      await putBack();
      await withKinds(gm, []);
      await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard").render({ force: true }));
      await expect(pick.locator("option:checked")).toHaveText("Not imported yet");
      await expect(montage.locator("[data-action=montageAdd]")).toHaveCount(0);
      await expect(montage.locator("[data-action=importer]")).toBeVisible();
      await shot("lost");
    });
  } finally {
    await putBack();
    await clean();
    await gm.evaluate(async (w) => {
      const g = /** @type {any} */ (game);
      for (const [key, value] of w.set) await g.settings.set("sots-extras", key, value);
      await g.scenes.get(w.active)?.activate();
    }, was);
  }
});
