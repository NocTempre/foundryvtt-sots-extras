/**
 * The rules values, from the store to those who read them, through Foundry's
 * own settings: kept, read back on both seats, and left to the GM. Made-up
 * values.
 */
import { call, expect, test } from "./page.mjs";

const RULES = "rules/rules.mjs";
const STORE = "rules/table-store.mjs";

test("a value set by the GM reaches a player, and a blank one turns its automation off", async ({ gm, player }) => {
  const asked = ["critMargin", "bestBonus"];
  await call(gm, RULES, "setRules", { critMargin: 9 });
  expect(await call(gm, RULES, "needs", asked)).toBeNull();
  await call(gm, RULES, "setRules", { bestBonus: 4 });
  expect(await call(gm, RULES, "needs", asked)).toMatchObject({ critMargin: 9, bestBonus: 4 });
  await expect.poll(() => call(player, RULES, "needs", asked)).toMatchObject({ critMargin: 9, bestBonus: 4 });
  await call(gm, RULES, "setRules", { critMargin: null });
  expect(await call(gm, RULES, "rulesValues")).toEqual({ bestBonus: 4 });
  await expect.poll(() => call(player, RULES, "needs", asked)).toBeNull();
});

test("a table keeps the GM's rows, and goes back to the module's own when they are dropped", async ({ gm }) => {
  const seed = await call(gm, STORE, "getTable", "palette");
  expect(seed.length).toBeGreaterThan(0);
  await call(gm, RULES, "setTable", "palette", [{ ...seed[0], color: "#123456" }]);
  expect(await call(gm, STORE, "getTable", "palette")).toEqual([{ ...seed[0], color: "#123456" }]);
  await call(gm, RULES, "setTable", "palette", null);
  expect(await call(gm, STORE, "getTable", "palette")).toEqual(seed);
  // a cell that does not fit its column is blank, and a row of blanks is no row
  await call(gm, RULES, "setTable", "lifestyle", [{ name: "One", cost: "two", stray: 1 }, {}]);
  expect(await call(gm, STORE, "getTable", "lifestyle")).toEqual([{ name: "One", cost: null, repute: null }]);
});

test("a second import leaves alone what the GM changed, and so does taking the book out", async ({ gm }) => {
  const said = (/** @type {number} */ crit, /** @type {number} */ best, /** @type {number} */ cost) => ({ values: { critMargin: crit, bestBonus: best }, tables: { lifestyle: [{ name: "One", cost, repute: 0 }] } });
  await call(gm, RULES, "setBookRules", "lf", said(9, 4, 1));
  expect(await call(gm, RULES, "rulesValues")).toEqual({ critMargin: 9, bestBonus: 4 });
  await call(gm, RULES, "setRules", { critMargin: 7 });
  await call(gm, RULES, "setTable", "lifestyle", [{ name: "Mine", cost: 3, repute: 1 }]);
  await call(gm, RULES, "setBookRules", "lf", said(8, 5, 2));
  expect(await call(gm, RULES, "rulesValues")).toEqual({ critMargin: 7, bestBonus: 5 });
  expect(await call(gm, STORE, "getTable", "lifestyle")).toEqual([{ name: "Mine", cost: 3, repute: 1 }]);
  // the book taken out: its own go, the GM's stay, and Take out counts them so
  const { goes, stay } = await call(gm, RULES, "rulesOf", "lf");
  expect([goes, stay.length]).toEqual([1, 2]);
  await call(gm, RULES, "setBookRules", "lf", null);
  expect(await call(gm, RULES, "rulesValues")).toEqual({ critMargin: 7 });
  expect(await call(gm, STORE, "getTable", "lifestyle")).toEqual([{ name: "Mine", cost: 3, repute: 1 }]);
});

test("a table taken out with its book and imported again answers the links to it", async ({ gm }) => {
  const uuid = () => gm.evaluate(async () => (await import(new URL("/modules/sots-extras/scripts/rules/table-docs.mjs", location.href).href)).docOf("lifestyle")?.uuid ?? null);
  const book = { values: {}, tables: { lifestyle: [{ name: "Made up", cost: 1, repute: 0 }] }, pages: {} };
  await call(gm, RULES, "setBookRules", "lf", book);
  const first = await uuid();
  expect(first).toBeTruthy();
  await call(gm, RULES, "setBookRules", "lf", null);
  expect(await uuid()).toBeNull();
  await call(gm, RULES, "setBookRules", "lf", book);
  expect(await uuid()).toBe(first);
  // rows typed again after the table was emptied, too
  await call(gm, RULES, "setTable", "lifestyle", null);
  await call(gm, RULES, "setTable", "lifestyle", [{ name: "Typed", cost: 2, repute: 0 }]);
  expect(await uuid()).toBe(first);
});

test("every value and table cell of the rules has a field the GM can type in", async ({ gm }) => {
  // one row in each list table, one entry in each list cell, so every column shows
  const wanted = await gm.evaluate(async () => {
    const at = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/rules/${file}`, location.href).href);
    const [{ RULES, setRules }, { RulesApp }, { TABLES, getTable }, { columnsOf }, { docOf, isDoc }] = await Promise.all([at("rules.mjs"), at("rules-app.mjs"), at("table-store.mjs"), at("table-schema.mjs"), at("table-docs.mjs")]);
    /** @type {string[]} */
    const names = RULES.map((/** @type {any} */ r) => r.key);
    const value = (/** @type {any} */ c) => {
      if (c.type === "list") return [Object.fromEntries(c.items.map((/** @type {any} */ i) => [i.key, value(i)]))];
      if (c.type === "choice") return c.choices[0];
      if (c.type === "color") return "#123456";
      if (c.type === "boolean") return true;
      if (c.type === "image") return "icons/svg/mystery-man.svg";
      return c.type === "integer" || c.type === "number" ? 1 : "x";
    };
    /** @type {Record<string, any[]>} */
    const tables = {};
    for (const spec of /** @type {any[]} */ (Object.values(TABLES))) {
      const columns = columnsOf(spec);
      tables[spec.id] = Array.from({ length: spec.fixed ?? 1 }, () => Object.fromEntries(columns.map((/** @type {any} */ c) => [c.key, value(c)])));
    }
    await setRules({}, tables);
    for (const spec of /** @type {any[]} */ (Object.values(TABLES))) {
      for (const [r] of getTable(spec.id).entries()) {
        for (const c of columnsOf(spec)) {
          // the Style window has the field for a styled column
          if (spec.none?.[c.key]?.includes(r) || spec.styled?.includes(c.key)) continue;
          const cell = `tables.${spec.id}.${r}.${c.key}`;
          names.push(...(c.type === "list" ? c.items.map((/** @type {any} */ i) => `${cell}.0.${i.key}`) : [cell]));
        }
      }
    }
    await new RulesApp().render({ force: true });
    // a table a quick reference shows is typed on its own sheet
    for (const { id } of Object.values(TABLES).filter((x) => isDoc(x))) {
      await docOf(id).sheet.show(true);
    }
    return names;
  });
  try {
    expect(wanted.length).toBeGreaterThan(100);
    const locked = () => gm.evaluate((names) => names.filter((n) => {
      const field = /** @type {any} */ (document.querySelector(`:is(#sots-extras-rules, .sots-table-sheet) [name="${n}"]`));
      return !field || field.disabled || field.readOnly || field.type === "hidden";
    }), wanted);
    await expect.poll(locked).toEqual([]);
  } finally {
    await gm.evaluate(async () => {
      for (const app of [.../** @type {any} */ (foundry).applications.instances.values()]) if (app.id === "sots-extras-rules" || app.element?.matches(".sots-table-sheet")) await app.close();
    });
  }
});
