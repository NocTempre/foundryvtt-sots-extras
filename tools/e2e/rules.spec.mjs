/**
 * The rules values form: the GM types a value, blanks another, saves, and
 * the table keeps the one and drops the other; a kept band name shows in the
 * labels. A fixed table's rows are named and stay put; a list table's are added, typed and removed in the same form.
 * Made-up values; the world's
 * own values are put back after.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";

test("the GM sets and clears rules values from the form", async ({ gm }) => {
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  try {
    await gm.evaluate(async () => {
      await /** @type {any} */ (game).settings.set("sots-extras", "rules", { critMargin: 9, cleaveRank: 9, tables: { healthBands: [{}, {}, { name: "Bruised" }, {}] } });
      const { RulesApp } = await import(new URL("/modules/sots-extras/scripts/rules/rules.mjs", location.href).href);
      await new RulesApp().render({ force: true });
    });
    const app = gm.locator("#sots-extras-rules");
    await expect(app.locator("input[name=critMargin]")).toHaveValue("9");
    // a box for each group of values and for each table
    const boxes = await gm.evaluate(async () => {
      const { RULES } = await import(new URL("/modules/sots-extras/scripts/rules/schema.mjs", location.href).href);
      const { TABLES } = await import(new URL("/modules/sots-extras/scripts/rules/table-store.mjs", location.href).href);
      return new Set(RULES.map((/** @type {any} */ r) => r.group)).size + Object.values(TABLES).filter((/** @type {any} */ x) => x.columns.length > (x.styled?.length ?? 0)).length;
    });
    await expect(app.locator("fieldset")).toHaveCount(boxes);
    await expect(app.locator(".sots-rules-page").first()).toHaveText(/p\. \d+/);
    // a band's name, once kept, stands in its labels; a band with none is named plainly
    await expect(app.locator(".form-group label[for=sots-rules-healthLasting]")).toContainText("Bruised");
    await expect(app.locator(".form-group label[for=sots-rules-moraleLasting]")).toContainText("the second band");
    // a fixed table names its rows and neither adds nor removes one; a cell a row has none of is empty
    const health = app.locator(".sots-table[data-table=healthBands]");
    await expect(health.locator("tbody th")).toHaveCount(4);
    await expect(health.locator("[data-action=addRow], [data-action=removeRow]")).toHaveCount(0);
    await expect(health.locator("[name='tables.healthBands.0.edge']")).toHaveCount(0);
    await expect(health.locator("[name='tables.healthBands.2.name']")).toHaveValue("Bruised");
    await health.locator("[name='tables.healthBands.3.edge']").fill("8");
    // colours have their one home in the Style window
    await expect(app.locator("color-picker")).toHaveCount(0);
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
      tables: {
        healthBands: [
          { name: null, edge: null, penalty: null, does: null },
          { name: null, edge: null, penalty: null, does: null },
          { name: "Bruised", edge: null, penalty: null, does: null },
          { name: null, edge: 8, penalty: null, does: null },
        ],
        lifestyle: [{ name: "Level one", cost: 2, repute: null }, { name: "Level two", cost: null, repute: null }],
      },
    });
  } finally {
    await gm.evaluate(async (rules) => {
      /** @type {any} */ (foundry).applications.instances.get("sots-extras-rules")?.close();
      await /** @type {any} */ (game).settings.set("sots-extras", "rules", rules);
    }, was);
  }
});
