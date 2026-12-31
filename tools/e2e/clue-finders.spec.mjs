/**
 * Who finds a clue is picked, never typed (against the user's own Losing
 * Face PDF, named by SOTS_PDF_LF; skipped without it): an import stores each
 * Allegiance as its journal entry's uuid, and the clue sheet picks abilities and Allegiances, takes a
 * dropped journal entry, and lets the GM dismiss a name it could not link.
 */
import { expect, penOn, test, toPageOf, toTab } from "./fixtures.mjs";
import { haveBook } from "./books.mjs";
import { cleanup, pdf } from "./lf.mjs";

const OLD = "sots-extras hand clue";
const FACTION = "sots-extras dropped faction";

test("clue finders are picks: Allegiances are uuids, the sheet picks and takes drops", async ({ gm }) => {
  test.skip(!pdf, "SOTS_PDF_LF names the user's own Losing Face PDF");
  await cleanup(gm);
  await haveBook(gm);

  // every Allegiance an imported clue names is the imported entry's uuid
  const imported = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    const clues = g.items.filter((/** @type {any} */ i) => i.type === "sots-extras.clue" && i.system.book === "lf");
    const named = clues.flatMap((/** @type {any} */ i) => i.system.allegiances);
    // the pregens' Allegiance lines carry the same uuids, so the scene screen matches them
    const held = new Set(g.actors.filter((/** @type {any} */ a) => a.type === "pc").flatMap((/** @type {any} */ a) => (a.getFlag("sots-extras", "sheet")?.allegiances ?? []).map((/** @type {any} */ e) => e.uuid)));
    return { named, shared: named.filter((/** @type {string} */ u) => held.has(u)).length, unknown: clues.flatMap((/** @type {any} */ i) => i.system.abilities).filter((/** @type {string} */ k) => !/^[a-z0-9-]+$/u.test(k)) };
  });
  expect(imported.named.length).toBeGreaterThan(0);
  expect(imported.named.every((/** @type {string} */ u) => u.startsWith("Compendium.world.sots-lf-allegiances."))).toBe(true);
  expect(imported.shared).toBeGreaterThan(0);
  expect(imported.unknown).toEqual([]);

  // a clue with one linked Allegiance and one name the import could not link
  const old = await gm.evaluate(async (name) => {
    const g = /** @type {any} */ (game);
    for (const i of g.items.filter((/** @type {any} */ x) => x.name === name)) await i.delete();
    const pack = g.packs.get("world.sots-lf-allegiances");
    const entry = [...(await pack.getIndex())][0];
    const item = await /** @type {any} */ (foundry.documents.Item).create({ name, type: "sots-extras.clue", system: { text: "x", abilities: ["charm"], allegiances: [pack.getUuid(entry._id)], unlinked: ["Nobody's Guild"] } });
    return { uuid: pack.getUuid(entry._id), allegiances: [...item.system.allegiances], unlinked: [...item.system.unlinked] };
  }, OLD);
  expect(old.allegiances).toEqual([old.uuid]);
  expect(old.unlinked).toEqual(["Nobody's Guild"]);

  // the clue's sheet: abilities and Allegiances are pickers; a dropped entry joins; a name is dismissed
  const factionUuid = await gm.evaluate(async ([name, clue]) => {
    const g = /** @type {any} */ (game);
    for (const j of g.journal.filter((/** @type {any} */ x) => x.name === name)) await j.delete();
    const j = await /** @type {any} */ (foundry.documents.JournalEntry).create({ name });
    await g.items.getName(clue).sheet.render({ force: true });
    return j.uuid;
  }, /** @type {const} */ ([FACTION, OLD]));
  const sheet = gm.locator(".sots-clue");
  await penOn(sheet);
  await expect(sheet.locator("textarea[name='system.abilities'], textarea[name='system.allies']")).toHaveCount(0);
  await toPageOf(sheet.locator("multi-select[name='system.abilities']"));
  for (const [list, caption] of [["abilities", "Found with these abilities"], ["allegiances", "Or by a hero for one of these Allegiances"]]) await expect(sheet.locator(`multi-select[name='system.${list}'] select`)).toHaveAccessibleName(caption);
  await sheet.locator("multi-select[name='system.abilities']").evaluate((el) => {
    /** @type {any} */ (el).value = ["charm", "vigilance"];
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
  const system = () => gm.evaluate((n) => {
    const s = /** @type {any} */ (game).items.getName(n).system;
    return { abilities: [...s.abilities], allegiances: [...s.allegiances], unlinked: [...s.unlinked] };
  }, OLD);
  await expect.poll(async () => (await system()).abilities).toEqual(["charm", "vigilance"]);
  const drop = await gm.evaluateHandle((uuid) => {
    const dt = new DataTransfer();
    dt.setData("text/plain", JSON.stringify({ type: "JournalEntry", uuid }));
    return dt;
  }, factionUuid);
  await sheet.locator(".sots-clue-allies").dispatchEvent("drop", { dataTransfer: drop });
  await expect.poll(async () => (await system()).allegiances).toEqual([old.uuid, factionUuid]);
  await expect(sheet.locator("multi-select[name='system.allegiances']")).toContainText(FACTION);
  await sheet.locator(".sots-clue-unlinked [data-action=unlink]").click();
  await expect.poll(async () => (await system()).unlinked).toEqual([]);

  // a hero's typed Allegiance line is linked by dropping the entry on it: side and rating stay
  const hero = await gm.evaluate(async (name) => {
    const g = /** @type {any} */ (game);
    await g.items.getName(name)?.sheet?.close();
    const pc = await /** @type {any} */ (foundry.documents.Actor).create({ name: "sots-extras allegiance line", type: "pc", flags: { "sots-extras": { sheet: { allegiances: [{ id: "line1", name: "typed by hand", side: "against", rating: 2, pool: 2 }] } } } });
    await pc.sheet.render({ force: true });
    return pc.id;
  }, OLD);
  await toTab(gm.locator(".sots-hero"), "abilities");
  const line = gm.locator(".sots-hero [data-entry=line1]");
  await expect(line).toBeVisible();
  const onLine = await gm.evaluateHandle((uuid) => {
    const dt = new DataTransfer();
    dt.setData("text/plain", JSON.stringify({ type: "JournalEntry", uuid }));
    return dt;
  }, factionUuid);
  await line.dispatchEvent("drop", { dataTransfer: onLine });
  await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet").allegiances.map((/** @type {any} */ e) => [e.id, e.name, e.uuid, e.side, e.rating]), hero)).toEqual([["line1", FACTION, factionUuid, "against", 2]]);
  await gm.evaluate(async (id) => {
    const a = /** @type {any} */ (game).actors.get(id);
    await a.sheet.close();
    await a.delete();
  }, hero);

  await gm.evaluate(async ([name, clue]) => {
    const g = /** @type {any} */ (game);
    await g.items.getName(clue)?.sheet?.close();
    await g.items.getName(clue)?.delete();
    await g.journal.getName(name)?.delete();
  }, /** @type {const} */ ([FACTION, OLD]));
  await cleanup(gm);
});
