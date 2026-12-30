/**
 * Every list a drag reorders is reordered without one: by two buttons beside a
 * row's cross, and by the arrow keys on its grip. Checked on a hero's lists, a
 * foe's, and a table in Rules values, whose change is not saved. Made-up
 * names; all it made is deleted.
 */
import { expect, test, toPageOf } from "./fixtures.mjs";

const NAME = "sots-extras rows";

test("rows move by their buttons and by the arrow keys on their grip", { tag: ["@antagonist.look.20", "@antagonist.books.20"] }, async ({ gm }) => {
  const names = (/** @type {string} */ list) => gm.evaluate(([name, key]) => /** @type {any} */ (game).actors.getName(name).getFlag("sots-extras", "sheet")[key].map((/** @type {any} */ e) => e.name), /** @type {const} */ ([NAME, list]));
  const clean = () => gm.evaluate(async (name) => {
    for (const a of /** @type {any} */ (game).actors.filter((/** @type {any} */ x) => x.name.startsWith(name))) await a.delete();
  }, NAME);
  await clean();
  try {
    await gm.evaluate(async (name) => {
      const { Actor } = /** @type {any} */ (foundry).documents;
      const line = (/** @type {string} */ id) => ({ id, name: `Made-up ${id}`, uuid: "", side: "for", rating: 1, pool: 1, unranked: 0 });
      const pc = await Actor.create({ name, type: "pc", flags: { "sots-extras": { sheet: { allegiances: ["one", "two", "three"].map(line) } } } });
      await pc.sheet.render({ force: true });
      await pc.sheet.edit("character");
      const npc = await Actor.create({ name: `${name} foe`, type: "npc", flags: { "sots-extras": { foe: { pools: ["a", "b"].map((id) => ({ id, name: `Pool ${id}`, value: 1, max: 1 })) } } } });
      await npc.sheet.render({ force: true });
    }, NAME);
    const hero = gm.locator(".sots-hero:not(.sots-foe)").last();
    // the foe's window opened over it
    await gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).sheet.bringToFront(), NAME);
    const rows = hero.locator(".sots-line-row");
    await toPageOf(rows.first());
    const grip = (/** @type {number} */ i) => rows.nth(i).locator(".sots-handle");
    await grip(0).focus();
    await gm.keyboard.press("ArrowDown");
    await expect.poll(() => names("allegiances")).toEqual(["Made-up two", "Made-up one", "Made-up three"]);
    // the keys stay on the row, so the next press goes on with it
    await expect(grip(1)).toBeFocused();
    await gm.keyboard.press("ArrowDown");
    await expect.poll(() => names("allegiances")).toEqual(["Made-up two", "Made-up three", "Made-up one"]);
    await expect(grip(2)).toBeFocused();
    await rows.nth(2).hover();
    await expect(rows.nth(2).getByRole("button", { name: "Move down" })).toBeDisabled();
    // they lie over the end of the name, clear of what the row counts
    const over = await rows.nth(2).evaluate((row) => {
      const box = (/** @type {string} */ at) => /** @type {Element} */ (row.querySelector(at)).getBoundingClientRect();
      const moves = box(".sots-moves");
      return [".sots-xy", ".sots-pips"].filter((at) => box(at).left < moves.right - 1 && box(at).right > moves.left + 1);
    });
    expect(over).toEqual([]);
    await hero.screenshot({ path: "aia-tmp/shots/move-rows-hero.png" });
    await rows.nth(2).getByRole("button", { name: "Move up" }).click();
    await expect.poll(() => names("allegiances")).toEqual(["Made-up two", "Made-up one", "Made-up three"]);

    // a foe's pools, by the button and by the keys, both on the sheet and in what is kept
    await gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).sheet.bringToFront(), `${NAME} foe`);
    const pools = gm.locator(".sots-foe").last().locator(".sots-foe-pools .sots-foe-row");
    const kept = () => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).getFlag("sots-extras", "foe").pools.map((/** @type {any} */ p) => p.name), `${NAME} foe`);
    const shown = () => pools.locator("[data-pool-field=name]").evaluateAll((all) => all.map((x) => /** @type {any} */ (x).value));
    await expect.poll(shown).toEqual(["Pool a", "Pool b"]);
    await pools.first().hover();
    await pools.first().getByRole("button", { name: "Move down" }).click();
    await expect.poll(kept).toEqual(["Pool b", "Pool a"]);
    await expect.poll(shown).toEqual(["Pool b", "Pool a"]);
    await pools.first().locator(".sots-handle").focus();
    await gm.keyboard.press("ArrowDown");
    await expect.poll(kept).toEqual(["Pool a", "Pool b"]);
    await expect.poll(shown).toEqual(["Pool a", "Pool b"]);
    await expect(pools.nth(1).locator(".sots-handle")).toBeFocused();

    // a value in Rules values: the row's words go with it, and the window counts it as a change to save
    await gm.evaluate(async () => {
      const { RulesApp } = await import(new URL("/modules/sots-extras/scripts/rules/rules-app.mjs", location.href).href);
      await new RulesApp().render({ force: true });
    });
    const rules = gm.locator("#sots-extras-rules");
    const id = await rules.evaluate((el) => [...el.querySelectorAll("fieldset[data-table]")].find((f) => f.querySelectorAll(".sots-table-grip").length > 1)?.getAttribute("data-table"));
    const table = rules.locator(`fieldset[data-table="${id}"]`);
    if (await table.locator("[data-table-row]").count()) {
      await toPageOf(table.locator("[data-table-row]").first());
      const said = () => table.locator("tbody tr").evaluateAll((all) => all.map((tr) => [...tr.querySelectorAll("input, select, textarea")].map((x) => /** @type {any} */ (x).value).join("|")));
      const was = await said();
      await expect(table.getByRole("button", { name: "Move up" }).first()).toBeDisabled();
      await table.getByRole("button", { name: "Move down" }).first().click();
      await expect.poll(said).toEqual([was[1], was[0], ...was.slice(2)]);
      await expect(rules.locator(".form-footer [role=status]")).not.toBeEmpty();
      await rules.screenshot({ path: "aia-tmp/shots/move-rows-rules.png" });
      await table.locator(".sots-table-grip").nth(1).focus();
      await gm.keyboard.press("ArrowUp");
      await expect.poll(said).toEqual(was);
    }
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-rules")?.close({ force: true }));
  } finally {
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-rules")?.close({ force: true }));
    await clean();
  }
});
