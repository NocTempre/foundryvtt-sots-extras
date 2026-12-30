/**
 * The ways to a clue that are no Profession's: Spirit Sight, which sees what
 * is dead or hidden within; a General ability, for one good enough at it; and
 * an Ally's or an Enemy's people. Whoever finds one rolls nothing. Everything the spec made
 * is deleted after.
 */
import { expect, test } from "./fixtures.mjs";
import { drawer } from "./lf.mjs";
import { asParty, clearMade, makeAdventure } from "./made.mjs";

const NAME = "sots-extras ways adventure";
const HEROES = ["sots-extras ways Ada", "sots-extras ways Bo"];
const FACTION = "sots-extras ways faction";
const RIVALS = "sots-extras ways rivals";

test("Spirit Sight, a General ability of 4, an Ally and an Enemy each find a clue, with no roll", { tag: ["@core.2.7", "@core.24.15", "@core.52.9", "@core.54.2", "@core.103.5", "@lf.3.1"] }, async ({ gm }) => {
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { stage: g.settings.get("sots-extras", "stage"), dashboard: g.settings.get("sots-extras", "dashboard"), rules: g.settings.get("sots-extras", "rules"), active: g.scenes.active?.id };
  });
  const clean = async () => {
    for (const h of HEROES) await clearMade(gm, NAME, h);
    await gm.evaluate(async (names) => {
      for (const j of /** @type {any} */ (game).journal.filter((/** @type {any} */ x) => names.includes(x.name))) await j.delete();
    }, [FACTION, RIVALS]);
  };
  let unparty = () => Promise.resolve();
  try {
    await clean();
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "rules", { clueGeneral: 4 }));
    const [faction, rivals] = await gm.evaluate(async (names) => (await /** @type {any} */ (foundry).documents.JournalEntry.createDocuments(names.map((name) => ({ name })))).toSorted((/** @type {any} */ x, /** @type {any} */ y) => names.indexOf(x.name) - names.indexOf(y.name)).map((/** @type {any} */ j) => String(j.uuid)), [FACTION, RIVALS]);
    const made = await makeAdventure(gm, NAME, [{ n: 1, title: "Made-up crypt", clues: [
      { key: "ghost", text: "A made-up ghost weeps here.", abilities: ["spirit-sight"] },
      { key: "within", text: "Something made-up looks out of his eyes.", abilities: ["spirit-sight"] },
      { key: "creep", text: "A made-up back way in.", abilities: ["stealth"] },
      { key: "friend", text: "A made-up friend talks.", allegiances: [faction] },
      { key: "rival", text: "A made-up rival boasts.", allegiances: [rivals] },
    ] }]);
    // Ada sees spirits, creeps well and has the faction's rank; Bo does all of it a little less, and has its Favor alone; the rivals are Ada's Enemy
    const ids = await gm.evaluate(async ([names, uuid, against]) => {
      const out = [];
      for (const [i, name] of /** @type {string[]} */ (names).entries()) {
        const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc" });
        for (let n = 0; n < 100 && pc.items.size < 35; n++) {
          await new Promise((r) => {
            setTimeout(r, 100);
          });
        }
        await pc.items.getName("Spirit Sight").update({ "system.rating": i ? 0 : 1, "system.pool": 0 });
        await pc.items.getName("Stealth").update({ "system.rating": i ? 3 : 4, "system.pool": 0 });
        await pc.setFlag("sots-extras", "sheet", { allegiances: [{ id: "a", name: "faction", uuid, side: "for", rating: i ? 0 : 1, pool: 0, unranked: i ? 1 : 0 }, ...(i ? [] : [{ id: "b", name: "rivals", uuid: against, side: "against", rating: 1, pool: 0, unranked: 0 }])] });
        out.push(pc.id);
      }
      return out;
    }, /** @type {const} */ ([HEROES, faction, rivals]));
    unparty = await asParty(gm, ids);
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), made.scenes[0]);
    await drawer(gm, "clues");
    const pane = gm.locator("#sots-extras-dashboard [data-pane=clues]");
    const row = (/** @type {string} */ key) => pane.locator(`li[data-clue=${key}]`);
    for (const key of ["ghost", "within", "friend", "rival", "creep"]) {
      await expect.soft(row(key).locator(".sots-clue-sub"), `${key}: Ada finds it, her pools empty`).toContainText(HEROES[0]);
      await expect.soft(row(key).locator(".sots-clue-sub"), `${key}: Bo does not`).not.toContainText(HEROES[1]);
    }
    // found: said so, and no die was thrown for it
    const rolls = () => gm.evaluate(() => /** @type {any} */ (game).messages.contents.filter((/** @type {any} */ m) => m.rolls.length).length);
    const before = await rolls();
    await pane.locator(`[data-action=look][data-hero="${ids[0]}"]`).click();
    for (const key of ["ghost", "within", "friend", "rival", "creep"]) {
      await row(key).locator("[data-state=clue]").click();
      await expect(row(key).locator(".sots-clue-sub")).toContainText(`Found by ${HEROES[0]}`);
    }
    expect(await rolls()).toBe(before);
  } finally {
    await unparty();
    await clean();
    await gm.evaluate(async (w) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "stage", w.stage);
      await g.settings.set("sots-extras", "dashboard", w.dashboard);
      await g.settings.set("sots-extras", "rules", w.rules);
      if (w.active) await g.scenes.get(w.active)?.activate();
    }, was);
  }
});
