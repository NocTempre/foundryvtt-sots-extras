/**
 * The rules values form: the GM types a value, blanks another, saves, and
 * the table keeps the one and drops the other; a kept band name shows in the
 * labels. A table's rows are added, typed and removed in the same form.
 * Made-up values; the world's
 * own values are put back after.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";

test("the GM sets and clears rules values from the form", async ({ gm }) => {
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  try {
    await gm.evaluate(async () => {
      await /** @type {any} */ (game).settings.set("sots-extras", "rules", { critMargin: 9, cleaveRank: 9, healthBand1: "Bruised" });
      const { RulesApp } = await import(new URL("/modules/sots-extras/scripts/rules/rules.mjs", location.href).href);
      await new RulesApp().render({ force: true });
    });
    const app = gm.locator("#sots-extras-rules");
    await expect(app.locator("input[name=critMargin]")).toHaveValue("9");
    await expect(app.locator("fieldset")).toHaveCount(10);
    await expect(app.locator(".sots-rules-page").first()).toHaveText(/p\. \d+/);
    // a band's name, once kept, stands in its labels; a band with none is named plainly
    await expect(app.locator("label[for=sots-rules-healthHurt]")).toContainText("Bruised");
    await expect(app.locator("label[for=sots-rules-moraleHurt]")).toContainText("the first band");
    fs.mkdirSync("aia-tmp/shots", { recursive: true });
    await app.screenshot({ path: "aia-tmp/shots/rules.png" });
    await app.locator("input[name=critMargin]").fill("7");
    await app.locator("input[name=cleaveRank]").fill("");
    // a table grows a row at a time, and what is typed survives the redraw
    const lifestyle = app.locator(".sots-table[data-table=lifestyle]");
    await lifestyle.locator("[data-action=addRow]").click();
    await lifestyle.locator("input[name='tables.lifestyle.0.name']").fill("Level one");
    await lifestyle.locator("input[name='tables.lifestyle.0.cost']").fill("2");
    await lifestyle.locator("[data-action=addRow]").click();
    await expect(lifestyle.locator("input[name='tables.lifestyle.0.name']")).toHaveValue("Level one");
    await expect(app.locator("input[name=critMargin]")).toHaveValue("7");
    await lifestyle.locator("input[name='tables.lifestyle.1.name']").fill("Level two");
    await lifestyle.locator("[data-action=addRow]").click();
    await lifestyle.locator("input[name='tables.lifestyle.2.name']").fill("Gone");
    await lifestyle.locator("[data-action=removeRow][data-row='2']").click();
    await expect(lifestyle.locator("tbody tr")).toHaveCount(2);
    await lifestyle.screenshot({ path: "aia-tmp/shots/rules-table.png" });
    await app.locator("button[type=submit]").click();
    await expect(app).toHaveCount(0);
    expect(await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"))).toEqual({
      critMargin: 7,
      healthBand1: "Bruised",
      tables: { lifestyle: [{ name: "Level one", cost: 2, repute: null }, { name: "Level two", cost: null, repute: null }] },
    });
  } finally {
    await gm.evaluate(async (rules) => {
      /** @type {any} */ (foundry).applications.instances.get("sots-extras-rules")?.close();
      await /** @type {any} */ (game).settings.set("sots-extras", "rules", rules);
    }, was);
  }
});
