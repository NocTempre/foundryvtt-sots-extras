/**
 * What the antagonist tried on the tools on the web and on what is brought in
 * from them (tests/antagonist/web-tools.json): a test for each flaw it found
 * on screen, and for what held. Made-up names; all it made is deleted.
 */
import { expect, test } from "./fixtures.mjs";
import { MADE_FOE } from "./made-foe.mjs";
import { keeperTab, keeperText } from "./made-keeper.mjs";
import { paste } from "./paste.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const NAME = "sots-extras web case";
const HERO = `${NAME} hero`;
const PANEL = "#sots-extras-reference-webTools";
const FOE = MADE_FOE.replace("Jam Golem", NAME);
/** Foundry's smallest screen, and the one the other tests have. */
const SMALL = { width: 1366, height: 768 };

/** A hero of the character keeper who can do one thing, with some of it spent. */
const KEEPER = keeperText(keeperTab({ B1: HERO, B3: "Loud, kind", J2: "9", K2: "9", J3: "10", K3: "10", J7: "3", K7: "2" }));

const shot = async (/** @type {import("@playwright/test").Locator} */ where, /** @type {string} */ name) => {
  if (process.env.SOTS_SHOTS) await where.screenshot({ path: `aia-tmp/shots/web-case-${name}.png` });
};

const shut = (/** @type {Page} */ page) => page.evaluate(async () => {
  // Foundry breaks on a journal closed before its list of pages has settled
  if (document.querySelector(".journal-sheet, .journal-entry")) {
    await new Promise((r) => {
      setTimeout(r, 300);
    });
  }
  for (const app of [...foundry.applications.instances.values()]) if (app.hasFrame) await app.close({ animate: false });
  /** @type {any} */ (ui).notifications.clear();
});

const clear = (/** @type {Page} */ gm) => gm.evaluate(async ([prefix, specials]) => {
  const g = /** @type {any} */ (game);
  const ours = (/** @type {any} */ d) => (d.getFlag("sots-extras", "table") === "webTools" ? true : d.name.startsWith(prefix));
  for (const x of [...g.tables.filter(ours), ...g.journal.filter(ours), ...g.actors.filter(ours), ...g.items.filter((/** @type {any} */ i) => specials.includes(i.name))]) await x.delete();
}, /** @type {const} */ ([NAME, ["Spill", "Set", "Boil Over", "Stick"]]));

test.beforeEach(async ({ gm, player }) => {
  await Promise.all([shut(gm), shut(player)]);
  await clear(gm);
});

test.afterEach(async ({ gm, player }) => {
  await Promise.all([shut(gm), shut(player)]);
  await clear(gm);
});

/** Opens one of the windows as the button on a tool's row does. */
async function bring(/** @type {Page} */ page, /** @type {"hero"|"foe"|"lines"} */ what) {
  await page.evaluate(async ([gives, called]) => {
    const { bringIn } = await import(/** @type {any} */ ("/modules/sots-extras/scripts/importer/bring-in.mjs"));
    const button = document.createElement("button");
    Object.assign(button.dataset, { brings: gives, name: called });
    bringIn(null, button);
  }, [what, NAME]);
  const app = page.locator({ hero: ".sots-official:not(.sots-foe-text, .sots-lines)", foe: ".sots-foe-text", lines: ".sots-lines" }[what]);
  await expect(app).toBeVisible();
  return app;
}

/** The tools' list, open. */
async function tools(/** @type {Page} */ page) {
  await page.evaluate(() => {
    /** @type {any} */ (ui).controls.controls.sotsReferences.tools.webTools.onChange(null, true);
  });
  await expect(page.locator(PANEL)).toBeVisible();
  return page.locator(PANEL);
}

/** A hero with its abilities, anyone's to change. */
const hero = (/** @type {Page} */ gm) => gm.evaluate(async (name) => {
  const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 3 } });
  for (let i = 0; i < 100 && pc.items.size < 35; i++) {
    await new Promise((r) => {
      setTimeout(r, 100);
    });
  }
}, HERO);

/** The window with the made-up keeper read onto the hero. */
async function readOnto(/** @type {Page} */ page) {
  const app = await bring(page, "hero");
  await app.locator("[name=hero]").selectOption({ label: HERO });
  await paste(app.locator("[name=code]"), KEEPER);
  await expect(app.locator("[data-key='ranks.charm']")).toBeVisible();
  return app;
}

const adjectives = (/** @type {Page} */ gm) => gm.evaluate((name) => String(/** @type {any} */ (game).actors.getName(name)?.flags["sots-extras"]?.sheet?.adjectives ?? ""), HERO);
const said = (/** @type {Page} */ page) => page.locator("#notifications");

test("a hero is not read onto one already there unless that one is picked", async ({ gm }) => {
  await hero(gm);
  const app = await bring(gm, "hero");
  const own = await gm.evaluate(() => String(/** @type {any} */ (game).user.character?.id ?? "new"));
  await expect(app.locator("[name=hero]")).toHaveValue(own);
});

test("a stat block pasted twice makes one foe", async ({ gm }) => {
  await bring(gm, "foe");
  await gm.evaluate((text) => {
    const field = /** @type {HTMLTextAreaElement} */ (document.querySelector(".sots-foe-text [name=pasted]"));
    field.value = text;
    for (let i = 0; i < 2; i++) field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }));
  }, FOE);
  await expect(gm.locator(".sots-foe-text")).toHaveCount(0);
  await expect(gm.locator(".sots-foe")).toBeVisible();
  expect(await gm.evaluate((name) => /** @type {any} */ (game).actors.filter((/** @type {any} */ a) => a.name === name).length, NAME)).toBe(1);
});

test("a text typed by hand is read when its button is pressed, not half way", { tag: ["@antagonist.web-tools.6"] }, async ({ gm }) => {
  const app = await bring(gm, "lines");
  await app.locator("[name=pasted]").pressSequentially("An inn");
  await expect(app.locator("[name=pasted]")).toHaveValue("An inn");
  await app.locator("[data-action=take]").click();
  await expect(app.locator(".sots-lines-list textarea")).toHaveValue("An inn");
});

test("why no foe was made is said in the window, and the next paste goes over the text", { tag: ["@antagonist.web-tools.20"] }, async ({ gm }) => {
  const app = await bring(gm, "foe");
  await paste(app.locator("[name=pasted]"), "A shopping list");
  await expect(app.locator("[role=status]")).toContainText("No foe was made");
  await expect(app.locator("[data-action=close]").last()).toBeInViewport({ ratio: 1 });
  await shot(app, "refused");
  expect(await gm.evaluate(() => getSelection()?.toString() || /** @type {HTMLTextAreaElement} */ (document.activeElement).value)).toBe("A shopping list");
});

test("lines go on at the end of a plain table, with what was drawn left drawn, and no other kind is offered", async ({ gm }) => {
  await gm.evaluate(async (name) => {
    const row = (/** @type {number} */ from, to = from, drawn = false) => ({ type: "text", description: `Row ${from}`, range: [from, to], drawn });
    const { RollTable } = /** @type {any} */ (foundry).documents;
    await RollTable.create({ name: `${name} plain`, formula: "1d2", replacement: false, results: [row(1, 1, true), row(2)] });
    await RollTable.create({ name: `${name} curve`, formula: "2d6", results: [row(2, 7), row(8, 12)] });
  }, NAME);
  const app = await bring(gm, "lines");
  await paste(app.locator("[name=pasted]"), "Row 3\nRow 4");
  await expect(app.locator("[name=table] option", { hasText: `${NAME} curve` })).toHaveCount(0);
  await app.locator("[name=table]").selectOption({ label: `${NAME} plain` });
  await app.locator("[data-action=add]").click();
  await expect(app).toHaveCount(0);
  expect(await gm.evaluate((name) => {
    const x = /** @type {any} */ (game).tables.getName(name);
    return [x.formula, x.replacement, ...x.results.contents.toSorted((/** @type {any} */ a, /** @type {any} */ b) => a.range[0] - b.range[0]).map((/** @type {any} */ r) => [r.description, ...r.range, r.drawn])];
  }, `${NAME} plain`)).toEqual(["1d4", false, ["Row 1", 1, 1, true], ["Row 2", 2, 2, false], ["Row 3", 3, 3, false], ["Row 4", 4, 4, false]]);
});

test("a journal made of lines takes more at its end", { tag: ["@antagonist.web-tools.8"] }, async ({ gm }) => {
  const add = async (/** @type {string} */ text, /** @type {string|{label: string}} */ into) => {
    const app = await bring(gm, "lines");
    await paste(app.locator("[name=pasted]"), text);
    await app.locator("[name=table]").selectOption(into, { timeout: 5000 });
    await shot(app, "into");
    await app.locator("[data-action=add]").click();
    await expect(app).toHaveCount(0);
    // it opens the journal last: closed before that, the journal would cover what comes next
    await expect(gm.locator(".journal-sheet, .journal-entry")).toBeVisible();
    await shut(gm);
  };
  await add("A card\nIt rules a spoon.\nCooks\t41 f", "journal");
  await add("A line after it", { label: NAME });
  expect(await gm.evaluate((name) => /** @type {any} */ (game).journal.getName(name).pages.contents.map((/** @type {any} */ p) => p.text.content), NAME)).toEqual(["<p><strong>A card</strong><br>It rules a spoon.<br>Cooks: 41 f</p><p>A line after it</p>"]);
});

test("the way to add a tool is in sight on the smallest screen", { tag: ["@antagonist.web-tools.9"] }, async ({ gm }) => {
  await gm.setViewportSize(SMALL);
  const list = await tools(gm);
  await list.locator("[data-action=editTable]").click();
  await expect(list.locator("input[type=url]").first()).toBeVisible();
  await shot(gm.locator("body"), "small");
  await expect(list.locator("[data-action=addRow]")).toBeInViewport({ ratio: 1 });
});

test("a tool with no address is only a name, and an address that is no web page is refused", async ({ gm }) => {
  const list = await tools(gm);
  await list.locator("[data-action=editTable]").click();
  const address = list.locator("input[type=url]").first();
  for (const bad of ["example.com/tool", "data:text/html,x"]) {
    await address.fill(bad);
    await address.press("Tab");
    await expect(said(gm)).toContainText("Type a whole address");
  }
  await address.fill("");
  await address.press("Tab");
  await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).tables.find((/** @type {any} */ x) => x.getFlag("sots-extras", "table") === "webTools")?.results.size)).toBe(7);
  await list.locator("[data-action=editTable]").click();
  await expect(list.locator("tbody tr")).toHaveCount(7);
  await expect(list.locator("a.sots-reference-web")).toHaveCount(6);
});

test("a tool taken off by mistake is brought back, and what the GM changed stays", { tag: ["@antagonist.web-tools.11"] }, async ({ gm }) => {
  const list = await tools(gm);
  await list.locator("[data-action=editTable]").click();
  const names = list.locator("tbody tr td:nth-child(2) input[type=text]");
  await names.nth(1).fill("My own words");
  await names.nth(1).press("Tab");
  await expect(list.locator("[data-action=bringBack]")).toHaveCount(0);
  const gone = await names.first().inputValue();
  await list.locator("[data-action=removeRow]").first().click();
  await expect(list.locator("tbody tr")).toHaveCount(6);
  await expect(list.locator("[data-action=bringBack]")).toHaveText(`Bring back ${gone}`, { timeout: 5000 });
  await shot(list, "bring-back");
  await list.locator("[data-action=bringBack]").click();
  await expect(list.locator("tbody tr")).toHaveCount(7);
  await expect(names.first()).toHaveValue("My own words");
  await expect(names.last()).toHaveValue(gone);
  await expect(list.locator("[data-action=bringBack]")).toHaveCount(0);
});

test("a player whose hero is taken from them meanwhile is told so, and nothing is changed", { tag: ["@antagonist.web-tools.12"] }, async ({ gm, player }) => {
  await hero(gm);
  const app = await readOnto(player);
  await gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).update({ "ownership.default": 0 }), HERO);
  await expect.poll(() => player.evaluate((name) => Boolean(/** @type {any} */ (game).actors.find((/** @type {any} */ a) => a.name === name)?.isOwner), HERO)).toBe(false);
  await app.locator("[data-action=change]").click();
  await expect(said(player)).toContainText("not yours to change any more");
  expect(await adjectives(gm)).toBe("");
});

test("an Undo leaves what was changed after it", async ({ gm }) => {
  await hero(gm);
  const app = await readOnto(gm);
  await app.locator("[data-action=change]").click();
  await expect(app).toHaveCount(0);
  await gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).update({ "flags.sots-extras.sheet.adjectives": "Quiet" }), HERO);
  await gm.locator("#sidebar-tabs [data-tab=chat]").click();
  await gm.locator("#sidebar .chat-message").last().getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).items.find((/** @type {any} */ i) => i.name === "Charm").system.rating, HERO)).toBe(0);
  expect(await adjectives(gm)).toBe("Quiet");
  await gm.evaluate(() => /** @type {any} */ (globalThis).ui.sidebar.toggleExpanded(false));
});

test("a hero changed or deleted while the list is open is looked at again first", { tag: ["@antagonist.web-tools.14"] }, async ({ gm }) => {
  await hero(gm);
  const app = await readOnto(gm);
  await app.locator("[data-key='ranks.charm'] input[type=number]").fill("4");
  await gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).update({ "flags.sots-extras.sheet.adjectives": "Quiet" }), HERO);
  await app.locator("[data-action=change]").click();
  await expect(said(gm)).toContainText("was changed since this list was made");
  expect(await adjectives(gm)).toBe("Quiet");
  await expect(app.locator("[data-key='said.adjectives'] .sots-official-was")).toHaveText("Quiet");
  await expect(app.locator("[data-key='ranks.charm'] input[type=number]")).toHaveValue("4");
  await gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).delete(), HERO);
  await app.locator("[data-action=change]").click();
  await expect(said(gm)).toContainText("not yours to change any more");
});

test("the points left of an ability go with its rank", { tag: ["@antagonist.web-tools.16"] }, async ({ gm }) => {
  await hero(gm);
  const app = await readOnto(gm);
  const [rank, left] = ["ranks", "pools"].map((what) => app.locator(`[data-key='${what}.charm']`));
  await expect(left.locator("input[type=number]")).toHaveValue("2");
  await rank.locator("input[type=number]").fill("1");
  await rank.locator("input[type=number]").press("Tab");
  await expect(left.locator("input[type=number]")).toHaveValue("1");
  await rank.locator("input[type=checkbox]").uncheck();
  await expect(left.locator("input[type=checkbox]")).not.toBeChecked();
});

test("with nothing ticked nothing can be added, and a name left empty is not", async ({ gm }) => {
  const app = await bring(gm, "lines");
  await paste(app.locator("[name=pasted]"), "One\nTwo");
  await app.locator("[name='on.0']").uncheck();
  await app.locator("[name='on.1']").uncheck();
  await expect(app.locator("[data-action=add]")).toBeDisabled();
  await app.locator("[name='on.0']").check();
  await app.locator("input[name=name]").fill("   ");
  const before = await gm.evaluate(() => /** @type {any} */ (game).tables.map((/** @type {any} */ x) => x.id));
  await app.locator("[data-action=add]").click();
  await expect(app).toHaveCount(0);
  const made = await gm.evaluate(async (had) => {
    const x = /** @type {any} */ (game).tables.find((/** @type {any} */ y) => !had.includes(y.id));
    const { name } = x;
    await x.delete();
    return name;
  }, before);
  expect(made).not.toBe("");
});

test("a second table from the same tool has a name of its own", { tag: ["@antagonist.web-tools.18"] }, async ({ gm }) => {
  await gm.evaluate((name) => /** @type {any} */ (foundry).documents.RollTable.create({ name }), NAME);
  const app = await bring(gm, "lines");
  await paste(app.locator("[name=pasted]"), "One");
  await expect(app.locator("input[name=name]")).toHaveValue(`${NAME} (2)`);
});
