/**
 * What the antagonist found in the hovers of Making a hero: the choices that
 * said nothing, a player sent where only the GM can go, and words typed while
 * the window is open. Made-up numbers and names; all it made is deleted.
 */
import { expect, test } from "./fixtures.mjs";
import { openWalk, stepRows } from "./walk.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const NAME = "sots-extras antagonist hovers";
const STEPS = ["investigative", "allegiances", "sorcery"];
const RULES = { buildAllies: 2, buildEnemies: 1, buildSpheres: 1, languageBorn: 1, languageRanks: 2, tables: { heroSteps: stepRows(...STEPS), languages: [{ name: "Old hymns", text: "Sung, never spoken." }] } };

/** @type {any} the rules before, the hero and the journal made */
let made = null;

test.beforeEach(async ({ gm }) => {
  made = await gm.evaluate(async ([name, rules]) => {
    const g = /** @type {any} */ (game);
    for (const app of [...foundry.applications.instances.values()]) if (app.hasFrame) await app.close({ animate: false });
    const was = g.settings.get("sots-extras", "rules");
    await g.settings.set("sots-extras", "rules", rules);
    const { Actor, JournalEntry } = /** @type {any} */ (foundry).documents;
    const pc = await Actor.create({ name, type: "pc", ownership: { default: 3 } });
    for (let i = 0; i < 100 && pc.items.size < 35; i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
    const journal = await JournalEntry.create({ name, ownership: { default: 2 }, pages: [{ name: "Charm", type: "text", text: { content: "<p>Winning smiles.</p>" } }] });
    await pc.updateEmbeddedDocuments("Item", [
      { "_id": pc.items.getName("Charm").id, "flags.sots-extras.ref": journal.pages.contents[0].uuid },
      { "_id": pc.items.getName("Command").id, "flags.sots-extras.ref": "" },
      { "_id": pc.items.getName("Corruption").id, "system.rating": 1, "system.pool": 1 },
    ]);
    return { was, hero: String(pc.id), journal: String(journal.id) };
  }, /** @type {const} */ ([NAME, RULES]));
});

test.afterEach(async ({ gm, player }) => {
  for (const page of [gm, player]) {
    await page.evaluate(async () => {
      for (const app of [...foundry.applications.instances.values()]) if (app.hasFrame) await app.close({ animate: false });
    });
  }
  await gm.evaluate(async ({ was, hero, journal }) => {
    const g = /** @type {any} */ (game);
    await g.actors.get(hero)?.delete();
    await g.journal.get(journal)?.delete();
    await g.settings.set("sots-extras", "rules", was);
  }, made);
});

/** The window on the hero, and the way to a step. */
async function making(/** @type {Page} */ page) {
  await page.waitForFunction((a) => /** @type {any} */ (game).actors.get(a)?.items.size >= 35, made.hero);
  const { walk } = await openWalk(page);
  await expect(walk).toBeVisible();
  if (await walk.locator("[name=who]").count()) {
    await walk.locator("[name=who]").selectOption(made.hero);
    await walk.locator("[data-action=pickWho]").click();
  }
  const here = walk.locator("tr.is-here");
  return {
    here,
    to: async (/** @type {number} */ n) => {
      if (await here.getAttribute("data-step") !== String(n)) await walk.locator(`tr[data-step="${n}"] .sots-walk-line`).click();
      await expect(here).toHaveAttribute("data-step", String(n));
    },
    ability: (/** @type {string} */ name) => here.locator("label", { has: page.locator("span", { hasText: new RegExp(`^${name}$`, "u") }) }),
  };
}

test("every choice in a list says what it is, nothing and a name of one's own too", { tag: ["@antagonist.herohints.1", "@antagonist.herohints.18"] }, async ({ gm }) => {
  const { here, to } = await making(gm);
  const silent = () => here.locator("option").evaluateAll((all) => all.filter((o) => !o.getAttribute("data-tooltip-html")).map((o) => `${o.closest("select")?.name}: ${o.textContent}`));
  for (const n of [0, 1, 2, 3]) {
    await to(n);
    await expect(here.locator("option").first(), `step ${n} has a list`).toBeAttached();
    expect(await silent(), `step ${n}`).toEqual([]);
  }
  await to(1);
  const own = here.locator('[name="language.new"] option', { hasText: "Custom" });
  await expect(own).toHaveAttribute("data-tooltip-html", /type its name/u);
  await expect(here.locator('[name="language.new"] option', { hasText: "Old hymns" })).toHaveAttribute("data-tooltip-html", /never spoken/u);
});

test("where nothing is said yet a player is told to ask the GM, and the GM where to type it", { tag: ["@antagonist.herohints.7"] }, async ({ gm, player }) => {
  const [mine, theirs] = [await making(gm), await making(player)];
  await mine.to(1);
  await theirs.to(1);
  for (const at of ["[data-line=languages]", "[name='language.new']"]) {
    await expect(mine.here.locator(at)).toHaveAttribute("data-tooltip-html", /Rules values/u);
    await expect(theirs.here.locator(at)).toHaveAttribute("data-tooltip-html", /The GM can import it/u);
    await expect(theirs.here.locator(at)).not.toHaveAttribute("data-tooltip-html", /Rules values/u);
  }
  await expect(theirs.ability("Command")).toHaveAttribute("data-tooltip-html", /The GM can import it/u);
});

test("what the GM types while a player's window is open shows there at once", { tag: ["@antagonist.herohints.8"] }, async ({ gm, player }) => {
  const { here, to, ability } = await making(player);
  await to(1);
  await expect(ability("Charm")).toHaveAttribute("data-tooltip-html", /Winning smiles/u);
  await gm.evaluate(async ([journal, rules]) => {
    const g = /** @type {any} */ (game);
    await g.journal.get(journal).pages.contents[0].update({ "text.content": "<p>Kind words.</p>" });
    await g.settings.set("sots-extras", "rules", { ...rules, tables: { ...rules.tables, languages: [{ name: "Old hymns", text: "Hummed." }] } });
  }, /** @type {const} */ ([made.journal, RULES]));
  await expect(ability("Charm")).toHaveAttribute("data-tooltip-html", /Kind words/u);
  await expect(here.locator('[name="language.new"] option', { hasText: "Old hymns" })).toHaveAttribute("data-tooltip-html", /Hummed/u);
});
