/**
 * What the antagonist found in the quick references and the Style window: a
 * reference that did not lead to its values, bleeding left out, a book's rows put back at one
 * click, words typed while the rows change places, an example track that
 * shades 0, and headings in the paper's own colour. Made-up values; the
 * world's own are put back.
 */
import { expect, test } from "./fixtures.mjs";
import { call, setting } from "./integration/page.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const put = (/** @type {Page} */ gm, /** @type {string} */ key, /** @type {unknown} */ value) => gm.evaluate(([k, v]) => /** @type {any} */ (game).settings.set("sots-extras", k, v), /** @type {const} */ ([key, value]));
const close = (/** @type {Page} */ page, /** @type {string[]} */ ids) => page.evaluate(async (all) => {
  for (const id of all) await /** @type {any} */ (foundry).applications.instances.get(id)?.close();
}, ids);
const nameOf = async (/** @type {Page} */ gm) => (await call(gm, "rules/table-store.mjs", "getTable", "difficulty")).map((/** @type {any} */ r) => r.name);

test("the Corruption reference leads the GM to its values, and the Health one tells of bleeding", { tag: ["@antagonist.look.2", "@antagonist.look.3", "@antagonist.look.7"] }, async ({ gm, player }) => {
  const rules = await setting(gm, "rules");
  const panel = (/** @type {Page} */ page) => page.locator("#sots-extras-reference-corruption");
  const open = (/** @type {Page} */ page) => page.evaluate(async () => {
    const { ReferenceApp } = await import(new URL("/modules/sots-extras/scripts/rules/reference-app.mjs", location.href).href);
    await new ReferenceApp("corruption").render({ force: true });
  });
  try {
    await put(gm, "rules", { externalBase: 4, externalStep: 1, externalLoss: 7, bleedLoss: 3, bleedEvery: 10, tables: { healthBands: [{ name: "Whole" }, { name: "Sore", edge: 2 }, { name: "Bad", edge: 5 }, { name: "Gone", edge: 9 }] } });
    await open(player);
    await expect(panel(player)).toContainText("Failing it costs 7 Morale.");
    await expect(panel(player).locator("[data-action=editValues]")).toHaveCount(0);
    await open(gm);
    await panel(gm).locator("[data-action=editValues]").click();
    const form = gm.locator("#sots-extras-rules");
    const loss = form.locator("[name=externalLoss]");
    await expect(loss).toBeVisible();
    await loss.fill("9");
    await form.locator("button[type=submit]").click();
    for (const page of [gm, player]) await expect(panel(page)).toContainText("Failing it costs 9 Morale.");
    await call(player, "rules/references.mjs", "openTable", "healthBands");
    const bands = player.locator("#sots-extras-reference-healthBands tbody td");
    await expect(bands.nth(2)).toContainText("loses 3 Health every 10 minutes until stabilized");
    await expect(bands.nth(1)).not.toContainText("10 minutes");
    // the second one opened leaves the first to be read
    const covered = () => player.evaluate(() => {
      const [a, b] = ["corruption", "healthBands"].map((id) => /** @type {Element} */ (document.querySelector(`#sots-extras-reference-${id}`)).getBoundingClientRect());
      return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    });
    await expect.poll(covered).toBe(false);
  } finally {
    for (const page of [gm, player]) await close(page, ["sots-extras-reference-corruption", "sots-extras-reference-healthBands", "sots-extras-rules"]);
    await put(gm, "rules", rules);
  }
});

test("a table's own rows outlive a click, and words typed keep to their row", { tag: ["@antagonist.look.8", "@antagonist.look.18"] }, async ({ gm }) => {
  const [rules, books] = await Promise.all([setting(gm, "rules"), setting(gm, "rulesBooks")]);
  const rows = [{ n: 2, name: "Breezy" }, { n: 4, name: "Fair" }, { n: 7, name: "Grim" }];
  const sheet = gm.locator("#sots-extras-reference-difficulty");
  try {
    await put(gm, "rulesBooks", { "made-up-book": { at: 1, values: {}, tables: { difficulty: rows }, pages: {} } });
    await call(gm, "rules/rules.mjs", "setTable", "difficulty", [...rows, { n: 9, name: "My own" }]);
    await call(gm, "rules/references.mjs", "openTable", "difficulty");
    await sheet.locator("[data-action=editTable]").click();

    // the book's rows go over the GM's own only when the GM says so
    const sure = gm.locator("dialog.sots-roll-dialog, .application.sots-roll-dialog");
    await sheet.locator("[data-action=useBook]").click();
    await sure.locator("button[data-action=no]").click();
    await expect(sure).toHaveCount(0);
    expect(await nameOf(gm)).toEqual(["Breezy", "Fair", "Grim", "My own"]);

    // the last row comes to the top while another is typed in: the words stay in the row they were typed in
    const field = sheet.locator("[name='tables.difficulty.1.example']");
    await field.click();
    await gm.keyboard.type("A made-up wall");
    await gm.evaluate(async () => {
      const at = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/rules/${file}`, location.href).href);
      const { changeRows, docOf } = await at("table-docs.mjs");
      const { TABLES } = await at("table-store.mjs");
      await changeRows(docOf("difficulty"), TABLES.difficulty, (/** @type {any[]} */ all) => [all[3], ...all.slice(0, 3)]);
    });
    const moved = sheet.locator("[name='tables.difficulty.2.example']");
    await expect(moved).toHaveValue("A made-up wall");
    await expect(moved).toBeFocused();
    await gm.keyboard.press("Tab");
    await expect.poll(async () => (await call(gm, "rules/table-store.mjs", "getTable", "difficulty")).map((/** @type {any} */ r) => [r.name, r.example ?? ""])).toEqual([["My own", ""], ["Breezy", ""], ["Fair", "A made-up wall"], ["Grim", ""]]);

    await sheet.locator("[data-action=useBook]").click();
    await sure.locator("button[data-action=yes]").click();
    await expect.poll(() => nameOf(gm)).toEqual(["Breezy", "Fair", "Grim"]);

    // two empty rows are alike until the first has its name: what is typed next in it stays in it (an empty row is no row of the table)
    const cell = (/** @type {number} */ row, /** @type {string} */ key) => sheet.locator(`[name='tables.difficulty.${row}.${key}']`);
    for (const row of [3, 4]) {
      await sheet.locator("button[data-action=addRow]").click();
      await expect(cell(row, "name")).toBeAttached();
    }
    await cell(3, "name").fill("Murky");
    await cell(3, "example").evaluate((/** @type {any} */ el) => {
      el.focus();
      el.value = "A made-up bog";
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await expect.poll(() => nameOf(gm)).toContain("Murky");
    await gm.keyboard.press("Tab");
    await expect.poll(async () => (await call(gm, "rules/table-store.mjs", "getTable", "difficulty")).slice(3).map((/** @type {any} */ r) => [r.name ?? "", r.example ?? ""])).toEqual([["Murky", "A made-up bog"]]);
  } finally {
    await close(gm, ["sots-extras-reference-difficulty"]);
    await put(gm, "rulesBooks", books);
    await put(gm, "rules", rules);
  }
});

test("the example track shades nothing at 0, and headings nobody can read are warned of", { tag: ["@antagonist.look.13", "@antagonist.look.15"] }, async ({ gm }) => {
  const app = gm.locator("#sots-extras-style");
  try {
    await gm.evaluate(async () => {
      const { type: Style } = /** @type {any} */ (game).settings.menus.get("sots-extras.style");
      await new Style().render({ force: true });
    });
    for (const track of ["health", "morale"]) {
      const pip = (/** @type {number} */ n) => app.locator(`.sots-style-preview [data-shades=${track}] .sots-tpip`).filter({ hasText: new RegExp(`^${n}$`, "u") });
      await expect(pip(0)).not.toHaveAttribute("data-band");
      await expect(pip(-1)).toHaveAttribute("data-band", "1");
      await expect(pip(-2)).toHaveAttribute("data-band", "2");
    }
    const code = app.locator("#sots-style-ink-code");
    const was = await code.inputValue();
    // what is no colour is not taken: the last good one comes back
    for (const wrong of ["", "#12", "red", "6c1f17"]) {
      await code.fill(wrong);
      await code.press("Tab");
      await expect(code).toHaveValue(was);
    }
    await code.fill("#ede6da");
    await code.press("Tab");
    await expect(app.locator(".sots-style-warns")).toContainText("Headings and buttons: hard to read");
    await expect(app.locator("[data-row=ink] .fa-triangle-exclamation")).toHaveCount(1);
  } finally {
    await close(gm, ["sots-extras-style"]);
  }
});
