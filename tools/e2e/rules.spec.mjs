/**
 * The rules values form: the GM types a value, blanks another, saves, and
 * the table keeps the one and drops the other; a kept band name shows in the
 * labels. A fixed table's rows are named and stay put; a list table's are added, typed and removed in the same form.
 * Made-up values; the world's
 * own values are put back after.
 */
import fs from "node:fs";
import { closeDetached, detached, expect, test, toPageOf } from "./fixtures.mjs";

test("the GM sets and clears rules values from the form", async ({ gm }) => {
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  try {
    await gm.evaluate(async () => {
      await /** @type {any} */ (game).settings.set("sots-extras", "rules", { critMargin: 9, cleaveRank: 9, tables: { effects: [], healthBands: [{}, {}, { name: "Bruised" }, {}], ranges: [{}, {}, { name: "Room" }, {}, {}] } });
      const { RulesApp } = await import(new URL("/modules/sots-extras/scripts/rules/rules-app.mjs", location.href).href);
      await new RulesApp().render({ force: true });
    });
    const app = gm.locator("#sots-extras-rules");
    await expect(app.locator("input[name=critMargin]")).toHaveValue("9");
    // a box for each group of values, for each table no quick reference shows, and one for those that have a sheet of their own
    const boxes = await gm.evaluate(async () => {
      const { RULES } = await import(new URL("/modules/sots-extras/scripts/rules/schema.mjs", location.href).href);
      const { TABLES } = await import(new URL("/modules/sots-extras/scripts/rules/table-store.mjs", location.href).href);
      const { isDoc } = await import(new URL("/modules/sots-extras/scripts/rules/table-docs.mjs", location.href).href);
      return new Set(RULES.map((/** @type {any} */ r) => r.group)).size + Object.values(TABLES).filter((/** @type {any} */ x) => !isDoc(x) && x.columns.length > (x.styled?.length ?? 0)).length + 1;
    });
    await expect(app.locator("fieldset")).toHaveCount(boxes);
    await expect(app.locator(".sots-rules-page").first()).toHaveText(/p\. \d+/u);
    // a band's name, once kept, stands in its labels; a band with none is named plainly
    await expect(app.locator(".form-group label[for=sots-rules-healthLasting]")).toContainText("Bruised");
    await expect(app.locator(".form-group label[for=sots-rules-moraleLasting]")).toContainText("the second band");
    // a fixed table names its rows and neither adds nor removes one; a cell a row has none of is empty
    const ranges = app.locator(".sots-table[data-table=ranges]");
    await expect(ranges.locator("tbody th")).toHaveCount(5);
    await expect(ranges.locator("[data-action=addRow], [data-action=removeRow]")).toHaveCount(0);
    await expect(ranges.locator("[name='tables.ranges.2.name']")).toHaveValue("Room");
    await toPageOf(ranges);
    await ranges.locator("[name='tables.ranges.3.distance']").fill("8");
    // colours have their one home in the Style window
    await expect(app.locator("color-picker")).toHaveCount(0);
    fs.mkdirSync("aia-tmp/shots", { recursive: true });
    await toPageOf(app.locator("input[name=critMargin]"));
    await app.screenshot({ path: "aia-tmp/shots/rules.png" });
    await app.locator("input[name=critMargin]").fill("7");
    await app.locator("input[name=cleaveRank]").fill("");
    await expect(app.locator(".form-footer [role=status]")).toHaveText("3 changes not saved.");
    await expect(app.locator(".sots-tabs .is-dirty")).toHaveText(["Fights", "Attacks", "Distances"]);
    // a table grows a row at a time, and what is typed survives the redraw
    const fees = app.locator(".sots-table[data-table=fees]");
    await toPageOf(fees);
    await fees.locator("[data-action=addRow]").click();
    await fees.locator("input[name='tables.fees.0.name']").fill("Level one");
    await fees.locator("input[name='tables.fees.0.cost']").fill("2");
    await fees.locator("[data-action=addRow]").click();
    await expect(fees.locator("input[name='tables.fees.0.name']")).toHaveValue("Level one");
    await expect(app.locator("input[name=critMargin]")).toHaveValue("7");
    await fees.locator("input[name='tables.fees.1.name']").fill("Level two");
    await fees.locator("[data-action=addRow]").click();
    await fees.locator("input[name='tables.fees.2.name']").fill("Gone");
    await fees.locator("[data-action=removeRow][data-row='2']").click();
    await expect(fees.locator("tbody tr")).toHaveCount(2);
    await app.screenshot({ path: "aia-tmp/shots/rules-table.png" });
    // a blank value's line opens its page and enters its field
    await app.locator(".sots-tabs [data-tab=off]").click();
    await app.locator(".sots-rules-off label[for=sots-rules-healthTest]").click();
    await expect(app.locator("input[name=healthTest]")).toBeFocused();
    await app.locator("button[type=submit]").click();
    await expect(app).toHaveCount(0);
    expect(await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"))).toEqual({
      critMargin: 7,
      tables: {
        effects: [],
        // a table with a sheet of its own: the form leaves it, and it reads whole
        healthBands: [
          { name: null, edge: null, penalty: null, does: null },
          { name: null, edge: null, penalty: null, does: null },
          { name: "Bruised", edge: null, penalty: null, does: null },
          { name: null, edge: null, penalty: null, does: null },
        ],
        ranges: [
          { name: null, distance: null },
          { name: null, distance: null },
          { name: "Room", distance: null },
          { name: null, distance: 8 },
          { name: null, distance: null },
        ],
        fees: [{ name: "Level one", cost: 2 }, { name: "Level two", cost: null }],
      },
    });
  } finally {
    await gm.evaluate(async (rules) => {
      /** @type {any} */ (foundry).applications.instances.get("sots-extras-rules")?.close();
      await /** @type {any} */ (game).settings.set("sots-extras", "rules", rules);
    }, was);
  }
});

test("values typed in a detached browser window are asked about when it is closed", async ({ gm }) => {
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  const app = gm.locator("#sots-extras-rules");
  const field = app.locator("input[name=critMargin]");
  await gm.evaluate(async () => {
    const { RulesApp } = await import(new URL("/modules/sots-extras/scripts/rules/rules-app.mjs", location.href).href);
    await RulesApp.openOn("critMargin");
  });
  await field.fill("23");
  const other = await detached(gm, (id) => /** @type {any} */ (foundry.applications.instances.get(id)).detachWindow(), "sots-extras-rules");
  await closeDetached(other);
  await expect(field, "it comes back into the game with what was typed").toHaveValue("23");
  const asked = gm.locator("dialog.sots-roll-dialog");
  await asked.locator("button[data-action=no]").click();
  await expect(asked).toHaveCount(0);
  await expect(field).toHaveValue("23");
  await app.locator(".window-header [data-action=close]").click();
  await asked.locator("button[data-action=yes]").click();
  await expect(app).toHaveCount(0);
  expect(await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"))).toEqual(was);
});
