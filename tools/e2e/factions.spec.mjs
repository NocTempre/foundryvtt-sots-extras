/**
 * The factions the GM offers (core p. 220): every imported Allegiance until the
 * GM's list says otherwise; the sheet suggests them, a name picked brings its
 * page, and any other name may still be typed. Invented names.
 */
import { test, expect, toPageOf, toTab } from "./fixtures.mjs";

const NAME = "Made-up Ana";

test("the GM's list says which factions the sheet suggests", { tag: ["@core.220.6"] }, async ({ gm, player }) => {
  const user = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const [id, page, pack, was] = await gm.evaluate(async ([name, owner]) => {
    const { CompendiumCollection } = /** @type {any} */ (foundry).documents.collections;
    const made = await CompendiumCollection.createCompendium({ type: "JournalEntry", label: "Made-up Allegiances", name: "sots-check-allegiances" });
    const entry = await /** @type {any} */ (foundry).documents.JournalEntry.create({ name: "Lamp Guild" }, { pack: made.collection });
    const actor = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 0, [String(owner)]: 3 } });
    return [actor.id, entry.uuid, made.collection, /** @type {any} */ (game).settings.get("sots-extras", "rules")];
  }, /** @type {const} */ ([NAME, user]));
  const sides = () => gm.evaluate((a) => (/** @type {any} */ (game).actors.get(a).getFlag("sots-extras", "sheet")?.allegiances ?? []).map((/** @type {any} */ x) => [x.name, x.uuid]), id);
  try {
    // with no list of the GM's own, the imported ones are on offer
    await player.waitForFunction((p) => /** @type {any} */ (game).packs.get(p)?.index.size === 1, pack);
    await player.evaluate((a) => /** @type {any} */ (game).actors.get(a).sheet.render({ force: true }), id);
    const sheet = player.locator(".sots-hero").first();
    const offers = () => sheet.locator("datalist[id$=-factions] option").evaluateAll((all) => all.map((o) => /** @type {HTMLOptionElement} */ (o).value));
    await expect.poll(offers).toContain("Lamp Guild");

    // the GM's own list: one renamed that keeps its page, and one of another land
    await gm.evaluate(async (uuid) => {
      const { setTable } = await import(new URL("/modules/sots-extras/scripts/rules/rules.mjs", location.href).href);
      await setTable("factions", [{ name: "Lamplighters", uuid }, { name: "Reef folk", land: "Far shore" }]);
    }, page);
    await expect.poll(offers).toEqual(["Lamplighters"]);
    await gm.evaluate(async () => {
      const { RulesApp } = await import(new URL("/modules/sots-extras/scripts/rules/rules-app.mjs", location.href).href);
      await new RulesApp().render(true);
    });
    const table = gm.locator("fieldset[data-table=factions]");
    await toPageOf(table);
    await expect(table.locator("select").first().locator("option:checked")).toHaveText("Lamp Guild");
    await table.screenshot({ path: "aia-tmp/shots/between/factions.png" });
    // saving the form as it stands changes nothing
    await gm.locator(".sots-rules-body button[type=submit]").click();
    await expect(table).toHaveCount(0);
    await expect.poll(offers).toEqual(["Lamplighters"]);

    await toTab(sheet, "abilities");
    const box = sheet.locator(".sots-allegiances");
    await box.locator("[data-action=addEntry]").click();
    const field = box.locator("[data-field=name]");
    await field.first().fill("lamplighters");
    await field.first().blur();
    await expect.poll(sides).toEqual([["lamplighters", page]]);
    await expect(box.locator("[data-action=openLink]")).toHaveCount(1);
    await box.locator("[data-action=addEntry]").click();
    await expect(field).toHaveCount(2);
    await field.last().fill("Night cooks");
    await field.last().blur();
    await expect.poll(sides).toEqual([["lamplighters", page], ["Night cooks", ""]]);

    // in another land its own are on offer
    await gm.evaluate((a) => /** @type {any} */ (game).actors.get(a).update({ "flags.sots-extras.sheet.land": "Far shore" }), id);
    await expect.poll(offers).toEqual(["Reef folk"]);
  } finally {
    await gm.evaluate(async ([a, p, rules]) => {
      await /** @type {any} */ (game).actors.get(a)?.delete();
      await /** @type {any} */ (game).settings.set("sots-extras", "rules", rules);
      await /** @type {any} */ (game).packs.get(p)?.deleteCompendium();
    }, /** @type {const} */ ([id, pack, was]));
  }
});
