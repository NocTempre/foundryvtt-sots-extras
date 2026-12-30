/**
 * Text half typed when a window redraws stays in the row it was typed in, and
 * nothing typed at speed is lost. A made-up special, attack and Morale bands,
 * no book; the world's own rules are put back.
 */
import { expect, test } from "./page.mjs";

const NAME = "sots-extras typed special";

/**
 * Opens the special and leaves the number of its second row emptied or typed over, while a change from elsewhere redraws the window.
 * @param {import("@playwright/test").Page} gm
 * @param {string} typed
 */
async function redrawnWhileTyping(gm, typed) {
  await gm.evaluate(async (name) => {
    const does = [{ stat: "thresholds", n: 1, lasts: "round" }, { stat: "chase", n: 2 }];
    const item = await /** @type {any} */ (foundry).documents.Item.create({ name, type: "sots-extras.ability", system: { kind: "special", does } });
    await item.sheet.render({ force: true });
  }, NAME);
  const field = gm.locator(".application", { has: gm.locator(".sots-does-row") }).locator("[data-does-field=n]");
  await expect(field).toHaveCount(2);
  await field.nth(1).focus();
  await gm.keyboard.press("Control+a");
  await gm.keyboard.press("Delete");
  if (typed) await gm.keyboard.type(typed);
  // someone else's change redraws the window with the number not yet saved
  await gm.evaluate(async (name) => {
    const item = /** @type {any} */ (game).items.getName(name);
    await item.update({ "system.note": "redrawn" });
    await item.sheet.render();
  }, NAME);
  await expect(gm.locator("[name='system.note']")).toHaveValue("redrawn");
  // the field the redraw took away saves nothing on its way out
  expect(await numbers(gm)).toEqual([1, 2]);
  await expect(field.nth(0)).toHaveValue("1");
  await expect(field.nth(1)).toHaveValue(typed);
  return field;
}

const numbers = (/** @type {import("@playwright/test").Page} */ gm) => gm.evaluate((name) => /** @type {any} */ (game).items.getName(name).system.does.map((/** @type {any} */ d) => d.n), NAME);

test.afterEach(async ({ gm }) => {
  await gm.evaluate(async (name) => {
    for (const i of /** @type {any} */ (game).items.filter((/** @type {any} */ x) => x.name === name)) await i.delete();
  }, NAME);
});

test("a number half typed in the second row stays there when the window redraws", async ({ gm }) => {
  const field = await redrawnWhileTyping(gm, "7");
  await field.nth(1).blur();
  await expect.poll(() => numbers(gm)).toEqual([1, 7]);
});

test("a number box emptied when the window redraws is not saved as 0", async ({ gm }) => {
  await redrawnWhileTyping(gm, "");
});

test("a value saved since the sheet was drawn is not written over by the next field left", async ({ gm }) => {
  await gm.evaluate(async (name) => {
    const item = await /** @type {any} */ (foundry).documents.Item.create({ name, type: "sots-extras.ability", system: { kind: "attack" } });
    await item.sheet.render({ force: true });
  }, NAME);
  await expect(gm.locator("[name='system.note']")).toHaveValue("");
  const drawn = await gm.evaluate(async (name) => {
    const item = /** @type {any} */ (game).items.getName(name);
    const field = (/** @type {string} */ key) => /** @type {HTMLInputElement} */ (item.sheet.element.querySelector(`[name="system.${key}"]`));
    let note = "not told";
    // as the note is saved, and before the sheet shows it, the next field is left
    /** @type {any} */ (globalThis).Hooks.once("updateItem", () => {
      note = field("note").value;
      field("size").value = "typed";
      field("size").dispatchEvent(new Event("change", { bubbles: true }));
    });
    await item.update({ "system.note": "newer" });
    return note;
  }, NAME);
  expect(drawn).toBe("");
  await expect.poll(() => gm.evaluate((name) => {
    const { note, size } = /** @type {any} */ (game).items.getName(name).system;
    return [note, size];
  }, NAME)).toEqual(["newer", "typed"]);
});

test.describe("the Morale table's own sheet", () => {
  const BANDS = [{ name: "a" }, { name: "b", edge: 2, penalty: 1 }, { name: "c", edge: 4, penalty: 2 }, { name: "d", edge: 9 }];
  const KEYS = ["rules", "rulesBooks"];
  /** @type {Record<string, unknown>} */
  let was = {};
  const put = (/** @type {import("@playwright/test").Page} */ gm, /** @type {Record<string, unknown>} */ values) => gm.evaluate(async (all) => {
    for (const [key, value] of Object.entries(all)) await /** @type {any} */ (game).settings.set("sots-extras", key, value);
  }, values);
  /** Its rows as the world keeps them. */
  const rows = (/** @type {import("@playwright/test").Page} */ gm) => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules").tables.moraleBands.map((/** @type {any} */ r) => [r.name ?? "", r.edge ?? null]));
  const cell = (/** @type {import("@playwright/test").Page} */ gm, /** @type {number} */ r, /** @type {string} */ key) => gm.locator(`.sots-table-sheet [name="tables.moraleBands.${r}.${key}"]`);
  /** Opens its grid. */
  const open = (/** @type {import("@playwright/test").Page} */ gm) => gm.evaluate(async () => {
    const doc = /** @type {any} */ (game).tables.find((/** @type {any} */ x) => x.flags["sots-extras"]?.table === "moraleBands");
    await doc.sheet.show(true);
  });

  test.beforeEach(async ({ gm }) => {
    was = await gm.evaluate((keys) => Object.fromEntries(keys.map((k) => [k, /** @type {any} */ (game).settings.get("sots-extras", k)])), KEYS);
  });

  test.afterEach(async ({ gm }) => {
    await gm.evaluate(async () => {
      for (const app of /** @type {any} */ (foundry).applications.instances.values()) if (app.element?.matches(".sots-table-sheet")) await app.close();
    });
    await put(gm, was);
  });

  test("a number typed as the name before it is saved stays in its row, with an empty row below", async ({ gm }) => {
    await put(gm, { rulesBooks: {}, rules: { tables: { moraleBands: [{ name: "a" }, { name: "b", edge: 2 }, {}, {}] } } });
    await open(gm);
    await cell(gm, 2, "name").fill("c");
    // the name is on its way as the grid is drawn once more without it, and the number is typed there
    await gm.evaluate(async () => {
      const F = /** @type {any} */ (foundry);
      const app = [...F.applications.instances.values()].find((x) => x.element?.matches(".sots-table-sheet"));
      const { socket } = /** @type {any} */ (game);
      const { emit } = socket;
      /** @type {any[][]} */
      const waiting = [];
      socket.emit = (/** @type {any[]} */ ...args) => {
        waiting.push(args);
        return socket;
      };
      const field = () => /** @type {HTMLInputElement} */ (app.element.querySelector('[name="tables.moraleBands.2.edge"]'));
      try {
        field().focus();
        await app.render();
        field().value = "4";
        field().dispatchEvent(new Event("input", { bubbles: true }));
      } finally {
        delete socket.emit;
        if (socket.emit !== emit) socket.emit = emit;
        for (const args of waiting) emit.apply(socket, args);
      }
    });
    await expect.poll(async () => (await rows(gm))[2][0]).toBe("c");
    await expect(cell(gm, 2, "name")).toHaveValue("c");
    await expect(cell(gm, 2, "edge")).toHaveValue("4");
    await expect(cell(gm, 2, "edge")).toBeFocused();
    await gm.keyboard.press("Tab");
    await expect.poll(() => rows(gm)).toEqual([["a", null], ["b", 2], ["c", 4], ["", null]]);
  });

  test("the keys stay in the next field as the first change brings up the book's line", async ({ gm }) => {
    await put(gm, { rulesBooks: { lf: { values: {}, tables: { moraleBands: BANDS } } }, rules: { tables: { moraleBands: BANDS } } });
    await open(gm);
    const line = gm.locator(".sots-table-sheet [data-action=useBook]");
    await expect(line).toHaveCount(0);
    await cell(gm, 1, "name").fill("mine");
    await gm.keyboard.press("Tab");
    await gm.keyboard.type("-");
    await expect(line).toBeVisible();
    await gm.keyboard.type("5");
    await expect(cell(gm, 1, "edge")).toBeFocused();
    await gm.keyboard.press("Tab");
    await expect.poll(async () => (await rows(gm))[1]).toEqual(["mine", -5]);
  });
});
