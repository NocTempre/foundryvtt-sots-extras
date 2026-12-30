/**
 * What a hero is built from, and what an adventure adds to it: Investigative
 * points by the number of players, a template topped up for fewer of them, the
 * point for keeping to one Profession, Ally ranks bought past the usual, the
 * highest General rank held to the next, five things that give Grit; then
 * ranks paid with Advancement points, ranks the GM gives, and a Grudge that is
 * gone once used. Invented numbers; all it made is deleted.
 */
import { expect, test, toTab, toPageOf } from "./fixtures.mjs";
import { openWalk, stepRows } from "./walk.mjs";

const NAME = "sots-extras build check";
const TEMPLATE = { name: "Made-up lamplighter", told: "Trims made-up wicks.", tracks: "Health 8, Morale 10", allies: "", abilities: "Social Abilities: Charm 6\nThief Abilities: Skulduggery 7\nGeneral Abilities: Athletics 4" };
const RULES = {
  buildPlayers: 5, buildBonus: 2, buildAllies: 2, buildSolo: 1, buildEnemies: 1, buildGeneral: 24, buildTopTimes: 3, buildGear: 3, buildGrit: 1,
  tables: { heroSteps: stepRows("investigative", "allegiances", "general", "gear", "grit"), buildPoints: [{ players: "1", points: 20 }, { players: "3", points: 15 }, { players: "5", points: 11 }], heroTemplates: [TEMPLATE], heroTiers: [{ name: "Made-up elder", more: 3, enemies: 1, newEnemies: 1 }] },
};

test("a hero is built from what the players and the picks allow", { tag: ["@core.7.5", "@core.11.4", "@core.11.10", "@core.11.11", "@core.11.16", "@core.11.18", "@core.19.7", "@core.35.13", "@core.45.3", "@core.223.19", "@core.224.13", "@core.225.12"] }, async ({ gm }) => {
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  const id = await gm.evaluate(async ([name, rules]) => {
    await /** @type {any} */ (game).settings.set("sots-extras", "rules", rules);
    const actor = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc" });
    for (let i = 0; i < 100 && actor.items.size < 35; i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
    return actor.id;
  }, /** @type {const} */ ([NAME, RULES]));
  const rank = (/** @type {Record<string, number>} */ to) => gm.evaluate(async ([a, list]) => {
    const pc = /** @type {any} */ (game).actors.get(a);
    await pc.updateEmbeddedDocuments("Item", Object.entries(list).map(([k, n]) => ({ "_id": pc.items.getName(k).id, "system.rating": n, "system.pool": n })));
  }, /** @type {const} */ ([id, to]));
  const STEP = { investigative: 1, allies: 2, enemies: 2, general: 3, gear: 4 };
  try {
    await gm.evaluate((a) => /** @type {any} */ (game).actors.get(a).sheet.render({ force: true, position: { left: 20, top: 10, width: 900, height: 900 } }), id);
    await expect(gm.locator(".sots-hero")).toBeVisible();
    const made = await openWalk(gm);
    const line = (/** @type {keyof typeof STEP} */ key) => made.line(STEP[key], key);
    const players = async (/** @type {number} */ n) => {
      await made.close();
      await expect(made.walk).toHaveCount(0);
      await gm.evaluate(async (to) => {
        const g = /** @type {any} */ (game);
        await g.settings.set("sots-extras", "rules", { ...g.settings.get("sots-extras", "rules"), buildPlayers: to });
      }, n);
      await openWalk(gm);
    };

    // a new hero has no Wealth and no Repute
    expect(await gm.evaluate((a) => {
      const s = /** @type {any} */ (game).actors.get(a).getFlag("sots-extras", "sheet");
      return [Number(s?.wealth ?? 0), Number(s?.repute?.most ?? 0)];
    }, id)).toEqual([0, 0]);

    // a template is made for five: with fewer at the table, more is left to place. A blank hero's window opens on the ways to start
    await rank({ Athletics: 1 });
    await made.walk.locator("[name=way][value=template]").check();
    await made.walk.locator("[name=start]").selectOption(TEMPLATE.name);
    await made.walk.locator("[data-action=startWay]").click();
    await gm.locator(".sots-roll-dialog button[data-action=ok]").click();
    // on to the first step still open: the Allegiances, which this template leaves blank
    await expect(made.walk.locator("tr.is-here")).toHaveAttribute("data-step", "2");
    await expect(await line("investigative")).toContainText("13 / 13");
    await players(3);
    await expect(await line("investigative")).toContainText("13 / 17");
    await players(1);
    await expect(await line("investigative")).toContainText("13 / 22");
    await expect(await line("allies")).toContainText("0 / 3");
    await players(5);

    // two Professions: the point for keeping to one is gone
    await rank({ Skulduggery: 1, Charm: 2, Vigilance: 1 });
    await expect(await line("investigative")).toContainText("4 / 11");
    await rank({ Vigilance: 0 });
    await expect(await line("investigative")).toContainText("3 / 13");

    // the usual Ally ranks are free, one more is an Investigative point
    const allies = (/** @type {number} */ n) => gm.evaluate(([a, to]) => /** @type {any} */ (game).actors.get(a).setFlag("sots-extras", "sheet", { allegiances: [{ id: "a", name: "Made-up lamps", side: "for", rating: to, pool: to }, { id: "e", name: "Made-up moths", side: "against", rating: 1, pool: 1 }] }), /** @type {const} */ ([id, n]));
    await allies(2);
    await expect(await line("allies")).toContainText("2 / 2");
    await expect(await line("enemies")).toContainText("1 / 1");
    await expect(await line("investigative")).toContainText("3 / 13");
    await allies(3);
    await expect(await line("allies")).toContainText("3 / 3");
    await expect(await line("investigative")).toContainText("3 / 12");

    // the highest General rank, beside the next
    await rank({ Athletics: 9, Burglary: 2 });
    await expect(await line("general")).toContainText("11 / 24");
    await expect(await line("general")).toContainText("(highest at most 6)");
    await rank({ Burglary: 3 });
    await expect(await line("general")).toContainText("12 / 24");
    await expect(await line("general")).not.toContainText("highest at most");

    // the things that say who the hero is, and the Grit they give
    await gm.evaluate(async (a) => {
      const pc = /** @type {any} */ (game).actors.get(a);
      await pc.createEmbeddedDocuments("Item", ["lamp", "wick", "ladder"].map((n) => ({ name: `Made-up ${n}`, type: "weapon", flags: { "sots-extras": { iconic: true } } })));
    }, id);
    await expect(await line("gear")).toContainText("3 / 3");
    const grit = made.walk.locator("tr[data-step=\"5\"]");
    await grit.locator(".sots-walk-line").click();
    await grit.locator("[data-action=fillIn]").click();
    await expect(grit.locator("[data-state=done]")).toHaveCount(1);
    expect(await gm.evaluate((a) => Number(/** @type {any} */ (game).actors.get(a).system.stats.grit), id)).toBe(1);

    // so many abilities the GM adds to the game bring points for all of their kind
    await gm.evaluate(async () => {
      const { getTable } = await import(new URL("/modules/sots-extras/scripts/rules/table-store.mjs", location.href).href);
      const g = /** @type {any} */ (game);
      const now = g.settings.get("sots-extras", "rules");
      const own = (/** @type {string} */ name) => ({ key: name.toLowerCase().replaceAll(" ", "-"), name });
      const abilityGroups = getTable("abilityGroups").map((/** @type {any} */ x) => {
        const whichAbilities = () => {
          if (x.name === "Social") return [own("Lamp Lore"), own("Wick Lore")];
          return x.name === "General" ? [own("Lamp Tossing"), own("Wick Dipping")] : [];
        };
        return ({ ...x, abilities: [...x.abilities, ...whichAbilities()] });
      });
      await g.settings.set("sots-extras", "rules", { ...now, addedEvery: 2, addedInvestigative: 4, addedGeneral: 7, tables: { ...now.tables, abilityGroups } });
    });
    await players(5);
    await expect(await line("investigative")).toContainText("3 / 16");
    await expect(await line("general")).toContainText("12 / 31");
    await gm.evaluate(async () => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", { ...g.settings.get("sots-extras", "rules"), addedEvery: null });
    });
    await players(5);
    await expect(await line("investigative")).toContainText("3 / 12");

    // a hero of more years: more to place, and more Enemies
    await line("investigative");
    await made.walk.locator("[name=tier]").selectOption("Made-up elder");
    await expect(await line("investigative")).toContainText("3 / 15");
    await expect(await line("enemies")).toContainText("1 / 3");
  } finally {
    await gm.evaluate(async ([a, rules]) => {
      await /** @type {any} */ (foundry).applications.instances.get("sots-extras-reference-heroSteps")?.close();
      await /** @type {any} */ (game).actors.get(a)?.sheet.close();
      await /** @type {any} */ (game).actors.get(a)?.delete();
      await /** @type {any} */ (game).settings.set("sots-extras", "rules", rules);
    }, /** @type {const} */ ([id, was]));
  }
});

const LATER = { advancePoints: 5, advanceInvestigative: 3, advanceAlly: 2, advanceEnemy: 3, advanceGeneral: 90, advanceTrack: 90 };

test("ranks are paid with Advancement points or given by the GM, and a Grudge used is gone", { tag: ["@core.54.5", "@core.55.2", "@core.55.4", "@core.99.1", "@core.99.3", "@core.99.4"] }, async ({ gm }) => {
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  const id = await gm.evaluate(async ([name, rules]) => {
    await /** @type {any} */ (game).settings.set("sots-extras", "rules", rules);
    const actor = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc" });
    for (let i = 0; i < 100 && actor.items.size < 35; i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
    await actor.items.getName("Charm").update({ "system.rating": 1, "system.pool": 0 });
    await actor.setFlag("sots-extras", "sheet", { advanceEarned: 13, allegiances: [{ id: "a", name: "Made-up lamps", side: "for", rating: 1, pool: 0 }, { id: "e", name: "Made-up gnats", side: "against", rating: 1, pool: 0 }] });
    return actor.id;
  }, /** @type {const} */ ([NAME, LATER]));
  const sides = () => gm.evaluate((a) => /** @type {any} */ (game).actors.get(a).getFlag("sots-extras", "sheet").allegiances.map((/** @type {any} */ x) => [x.name, x.side, x.rating, x.unranked ?? 0]), id);
  try {
    await gm.evaluate((a) => /** @type {any} */ (game).actors.get(a).sheet.render({ force: true, position: { left: 20, top: 10, width: 900, height: 900 } }), id);
    const sheet = gm.locator(".sots-hero");
    const board = gm.locator(".sots-roll-dialog");
    await toPageOf(sheet.locator(".sots-advance summary"));
    await sheet.locator(".sots-advance summary").click();
    // an Investigative rank for 3, one more with an Ally for 2, and an Ally who is new for 2; an ability the hero lacks at the same 3, and 3 for an Enemy's rank gone
    await sheet.locator("[data-action=spendAdvance]").click();
    for (const name of ["Charm", "Made-up lamps", "A new Ally", "Vigilance", "Made-up gnats"]) await board.locator(".sots-rise", { hasText: name }).locator("[data-stack='1']").click();
    await board.locator("button[data-action=ok]").click();
    await expect(board).toHaveCount(0);
    await expect(sheet.locator(".sots-advance-left")).toHaveText("0");
    expect(await gm.evaluate((a) => {
      const i = /** @type {any} */ (game).actors.get(a).items.getName("Charm").system;
      return [i.rating, i.pool];
    }, id)).toEqual([2, 1]);
    expect(await gm.evaluate((a) => /** @type {any} */ (game).actors.get(a).items.getName("Vigilance").system.rating, id)).toBe(1);
    expect(await sides()).toEqual([["Made-up lamps", "for", 2, 0], ["Made-up gnats", "against", 0, 0], ["New Ally", "for", 1, 0]]);

    // as an adventure ends the GM gives an Enemy's rank, which stays, and a Grudge, which does not
    await gm.evaluate(async (a) => {
      const { openGrants } = await import(new URL("/modules/sots-extras/scripts/rules/grants.mjs", location.href).href);
      void openGrants({ who: [/** @type {any} */ (game).actors.get(a)] });
    }, id);
    const dialog = gm.locator(".sots-grants");
    await dialog.locator("[name=reason]").selectOption("end");
    for (const [kind, name] of [["enemy", "Made-up moths"], ["grudge", "Made-up wardens"]]) {
      const n = await dialog.locator(".sots-grant").count();
      await dialog.locator("[data-grant-more]").click();
      const row = dialog.locator(".sots-grant").nth(n);
      await row.locator("[data-g=kind]").selectOption(kind);
      await row.locator("[data-g=name]").fill(name);
      await row.locator("[data-g=n]").fill("1");
    }
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(sides).toEqual([["Made-up lamps", "for", 2, 0], ["Made-up gnats", "against", 0, 0], ["New Ally", "for", 1, 0], ["Made-up moths", "against", 1, 0], ["Made-up wardens", "against", 0, 1]]);
    await toTab(sheet, "abilities");
    const entry = sheet.locator(".sots-allegiances [data-entry]").last();
    await expect(entry.locator("[data-field=name]")).toHaveValue("Made-up wardens");
    await entry.locator("[data-action=owed]").click();
    await expect.poll(async () => (await sides())[4]).toEqual(["Made-up wardens", "against", 0, 0]);
  } finally {
    await gm.evaluate(async ([a, rules]) => {
      await /** @type {any} */ (game).actors.get(a)?.sheet.close();
      await /** @type {any} */ (game).actors.get(a)?.delete();
      await /** @type {any} */ (game).settings.set("sots-extras", "rules", rules);
    }, /** @type {const} */ ([id, was]));
  }
});
