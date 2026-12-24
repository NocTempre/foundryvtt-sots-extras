/**
 * The origin item: a GM makes an Ancestry, picks a printed ability it grants
 * and types its natural Armor on its own sheet; dropped on a hero, the hero
 * holds a linked copy, the system's occupation takes its name, and the sheet
 * shows it where the Profession is printed.
 */
import { expect, test, toPageOf } from "./fixtures.mjs";

const NAME = "sots-extras origin check";

test("an origin item keeps its links and stands on the hero sheet once dropped", async ({ gm }) => {
  const ids = await gm.evaluate(async (name) => {
    const g = /** @type {any} */ (game);
    for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DocumentSheetV2) await app.close();
    for (const a of g.actors.filter((/** @type {any} */ x) => x.name.startsWith(name))) await a.delete();
    for (const i of g.items.filter((/** @type {any} */ x) => x.name.startsWith(name))) await i.delete();
    for (const j of g.journal.filter((/** @type {any} */ x) => x.name.startsWith(name))) await j.delete();
    const origin = await /** @type {any} */ (foundry.documents.Item).create({ name: `${name} ancestry`, type: "sots-extras.origin" });
    await origin.sheet.render({ force: true, position: { left: 10, top: 10 } });
    return { origin: origin.id };
  }, NAME);
  const form = gm.locator(".sots-origin-sheet");
  await expect(form).toBeVisible({ timeout: 20_000 });
  const granted = form.locator("[data-drop=abilities]");
  const first = await granted.locator("select.sots-origin-key option").nth(1).getAttribute("value");
  await granted.locator("select.sots-origin-key").selectOption(String(first));
  await granted.locator("[data-action=addKey]").click();
  // the sheet redraws with the pick: type the Armor into the new one
  await expect(granted.locator(".sots-origin-link")).toHaveCount(1);
  await form.locator("[name='system.armor']").fill("2");
  await form.locator("[name='system.armor']").press("Tab");
  await expect.poll(() => gm.evaluate((id) => {
    const o = /** @type {any} */ (game).items.get(id);
    return [o.system.abilities.length, o.system.armor];
  }, ids.origin)).toEqual([1, 2]);

  // real drops: an attack item, a faction's journal entry and a description page land; a wrong kind is refused
  const dropped = await gm.evaluate(async ([name, id]) => {
    const g = /** @type {any} */ (game);
    const attack = await /** @type {any} */ (foundry.documents.Item).create({ name: `${name} claws`, type: "sots-extras.ability", system: { kind: "attack" } });
    const entry = await /** @type {any} */ (foundry.documents.JournalEntry).create({ name: `${name} faction`, pages: [{ name: "About", type: "text", text: { content: "" } }] });
    const page = entry.pages.contents[0];
    const sheet = g.items.get(id).sheet;
    const drop = async (/** @type {string} */ zone, /** @type {any} */ data) => {
      const transfer = new DataTransfer();
      transfer.setData("text/plain", JSON.stringify(data));
      sheet.element.querySelector(`[data-drop=${zone}]`).dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer }));
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => {
          setTimeout(r, 50);
        });
      }
    };
    await drop("attacks", { type: "JournalEntry", uuid: entry.uuid });
    await drop("attacks", { type: "Item", uuid: attack.uuid });
    await drop("factions", { type: "JournalEntry", uuid: entry.uuid });
    await drop("ref", { type: "JournalEntryPage", uuid: page.uuid });
    const o = g.items.get(id).system;
    return { attacks: [...o.attacks], factions: [...o.factions], ref: o.ref, want: { attack: attack.uuid, entry: entry.uuid, page: page.uuid } };
  }, /** @type {const} */ ([NAME, ids.origin]));
  expect(dropped.attacks).toEqual([dropped.want.attack]);
  expect(dropped.factions).toEqual([dropped.want.entry]);
  expect(dropped.ref).toBe(dropped.want.page);
  await expect(form.locator("[data-drop=attacks] .sots-origin-link")).toContainText(`${NAME} claws`);
  await form.screenshot({ path: "aia-tmp/shots/origin-sheet.png" });

  // the hero sheet's drop gives the hero a linked copy
  await gm.evaluate(async ([name, id]) => {
    const g = /** @type {any} */ (game);
    for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DocumentSheetV2) await app.close();
    const pc = await /** @type {any} */ (foundry.documents.Actor).create({ name, type: "pc" });
    for (let i = 0; i < 100 && pc.items.size < 35; i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
    await pc.sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 1000 } });
    await pc.sheet._onDropItem(new DragEvent("drop"), g.items.get(id));
  }, /** @type {const} */ ([NAME, ids.origin]));
  const sheet = gm.locator(".sots-hero:not(.sots-foe)");
  await expect(sheet.locator(".sots-origin-item")).toContainText(`${NAME} ancestry`);
  await expect(sheet.locator("select.sots-origin")).toHaveValue("ancestry");
  const held = await gm.evaluate(([name, id]) => {
    const pc = /** @type {any} */ (game).actors.getName(name);
    const copy = pc.items.find((/** @type {any} */ i) => i.type === "sots-extras.origin");
    const occupation = pc.items.find((/** @type {any} */ i) => i.type === "personalDetail" && i.system.slotIndex === -1);
    return { source: copy?.getFlag("sots-extras", "source"), def: /** @type {any} */ (game).items.get(id).uuid, armor: copy?.system.armor, occupation: occupation?.name };
  }, /** @type {const} */ ([NAME, ids.origin]));
  expect(held.source).toBe(held.def);
  expect(held.armor).toBe(2);
  expect(held.occupation).toBe(`${NAME} ancestry`);

  // the granted ability stays in its own group, its dots in the Ancestry's colour; an ability of the Ancestry's own has a small box under Social
  await gm.evaluate(async ([name, key]) => {
    const pc = /** @type {any} */ (game).actors.getName(name);
    const item = pc.items.find((/** @type {any} */ i) => i.getFlag("sots-extras", "key") === key) ?? pc.items.find((/** @type {any} */ i) => i.type === "investigativeAbility" && !i.system.linkToResource);
    await pc.items.find((/** @type {any} */ i) => i.type === "sots-extras.origin").update({ "system.abilities": [key] });
    await item.update({ "system.rating": 2, "system.pool": 2 });
    await pc.createEmbeddedDocuments("Item", [{ name: `${name} gift`, type: "investigativeAbility", system: { categoryId: "Ancestry", rating: 1, pool: 1 } }]);
  }, /** @type {const} */ ([NAME, String(first)]));
  const colour = (/** @type {import("@playwright/test").Locator} */ row) => row.evaluate((el) => getComputedStyle(el).getPropertyValue("--sots-extras-dot").trim());
  const ancestry = await gm.evaluate(() => getComputedStyle(/** @type {Element} */ (document.querySelector(".sots-hero:not(.sots-foe) .sots-tracks"))).getPropertyValue("--sots-extras-c-ancestry").trim());
  expect(ancestry).not.toBe("");
  const tinted = sheet.locator(".sots-row[style], .sots-grow-row[style]").filter({ hasNotText: "Corruption" });
  await expect(tinted).toHaveCount(1);
  expect(await colour(tinted)).toBe(ancestry);
  await expect(sheet.locator("[data-category=Social] + .sots-own .sots-row")).toHaveCount(1);
  expect(await colour(sheet.locator(".sots-own .sots-group"))).toBe(ancestry);
  await sheet.screenshot({ path: "aia-tmp/shots/hero-ancestry.png" });

  await toPageOf(sheet.locator(".sots-origin-item"));
  await sheet.locator(".sots-origin-item").hover();
  await sheet.locator("[data-action=removeOrigin]").click();
  await expect(sheet.locator(".sots-origin-item")).toHaveCount(0);
  await sheet.screenshot({ path: "aia-tmp/shots/hero-origin.png" });
  await gm.evaluate(async (name) => {
    const g = /** @type {any} */ (game);
    for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DocumentSheetV2) await app.close();
    await g.actors.getName(name)?.delete();
    for (const i of g.items.filter((/** @type {any} */ x) => x.name.startsWith(name))) await i.delete();
    for (const j of g.journal.filter((/** @type {any} */ x) => x.name.startsWith(name))) await j.delete();
  }, NAME);
});
