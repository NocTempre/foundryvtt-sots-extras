/** The survey of every window's frame: writes what it measures to aia-tmp/windows, and judges nothing yet. */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";
import { frameOf } from "./windows.mjs";

const OUT = "aia-tmp/windows";
const NAME = "sots-extras windows check";

/** @typedef {{n: string, tabs?: string}} Way */

/** What opens each window: run in the GM's page, given the staged fight's ids. */
const OPEN = /** @type {Record<string, string>} */ ({
  "hero sheet": "at(ids.actors.hero).sheet.render({force: true})",
  "foe sheet": "at(ids.actors.brute).sheet.render({force: true})",
  "party sheet": "(await mod('party.mjs')).partyActor()?.sheet.render({force: true})",
  "ability item sheet": "at(ids.actors.hero).items.find((i) => i.name === 'Long fork').sheet.render({force: true})",
  "general ability sheet": "at(ids.actors.hero).items.getName('Athletics').sheet.render({force: true})",
  "clue sheet": "made.clue.sheet.render({force: true})",
  "clue manager": "(await mod('dashboard/clue-manager.mjs')).openClueManager(1)",
  "style": "new (game.settings.menus.get('sots-extras.style').type)().render({force: true})",
  "fonts": "new (game.settings.menus.get('sots-extras.fonts')?.type ?? [...game.settings.menus.values()].find((m) => /font/i.test(m.key)).type)().render({force: true})",
  "rules": "new (await mod('rules/rules.mjs')).RulesApp().render({force: true})",
  "importer": "new (await mod('importer/importer.mjs')).ImporterApp().render({force: true})",
  "save official sheet": "new (await mod('sheet/official-save.mjs')).OfficialSave(at(ids.actors.hero)).render({force: true})",
  "read official sheet": "new (await mod('sheet/official-read.mjs')).OfficialRead(at(ids.actors.hero)).render({force: true})",
  "picture picker": "(await mod('sheet/art-picker.mjs')).pickPortrait(at(ids.actors.hero))",
  "hero walk": "document.createElement('i') && ui.controls.controls[Object.keys(ui.controls.controls).find((k) => ui.controls.controls[k].tools?.heroSteps)].tools.heroSteps.onChange(new Event('x'), true)",
  "difficulty table": "(await mod('rules/references.mjs')).openTable('difficulty')",
  "effects table": "(await mod('rules/references.mjs')).openTable('effects')",
  "ability groups table": "(await mod('rules/references.mjs')).openTable('abilityGroups')",
  "refresh tokens": "document.querySelector('#sots-extras-refresh [data-action], #sots-extras-refresh button, #sots-extras-refresh')?.click()",
  "chase": "(await mod('rules/chase-app.mjs')).openPursuit('chase')",
  "race": "(await mod('rules/chase-app.mjs')).openPursuit('race')",
  "test board": "void (await mod('sheet/rolls.mjs')).rollTest(at(ids.actors.hero).items.getName('Athletics'), {board: true})",
  "attack board": "void (await mod('sheet/rolls.mjs')).rollTest(at(ids.actors.hero).items.getName('Warfare'), {board: true})",
  "grants": "void (await mod('rules/grants.mjs')).openGrants({who: [at(ids.actors.hero)]})",
  "shares": "void (await mod('rules/grants.mjs')).openShares()",
  "hazards": "void (await mod('rules/hazards.mjs')).openHazards()",
  "ask for a test": "void (await mod('rules/ask-test.mjs')).openAskTest(4)",
  "contest": "void (await mod('rules/contest.mjs')).openContest()",
  // Foundry's own, to compare
  "Foundry: settings": "game.settings.sheet.render({force: true})",
  "journal": "game.journal.get(ids.book).sheet.render({force: true})",
  "Foundry: scene config": "new foundry.applications.sheets.SceneConfig({document: game.scenes.get(ids.scene)}).render({force: true})",
  "Foundry: dialog": "void foundry.applications.api.DialogV2.confirm({window: {title: 'A question'}, content: '<p>Yes or no?</p>'})",
});

test("survey: every window at Foundry's smallest screen, in both fonts", async ({ gm, player }) => {
  test.setTimeout(1_200_000);
  fs.mkdirSync(OUT, { recursive: true });
  const fonts = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "fonts"));
  await gm.setViewportSize({ width: 1366, height: 768 });
  const ids = await stageFight(gm, player, NAME, [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 6, Athletics: 5, Charm: 2 }, items: [
      { name: "Long fork", type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", tracks: ["health"], damage: { modifier: 1, fixed: 0 }, ranges: [1] } },
    ] },
    { key: "brute", name: "brute", type: "npc", system: { stats: { hitThreshold: 4, armor: 2 }, resources: { health: { min: -12, value: 30, max: 30 } } }, items: [
      { name: "Claw", type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", tracks: ["health"], bonus: 2, damage: { modifier: 0, fixed: 5 }, ranges: [1] } },
    ] },
  ]);
  /** @type {any[]} */
  const found = [];
  try {
    await gm.evaluate(async ([name, book]) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", { chaseTest: 4, airTest: 4, airHeld: 3, airDazed: 2, tables: {
        difficulty: [{ n: 3, name: "Mild" }, { n: 4, name: "Fair" }, { n: 6, name: "Grim" }],
        ranges: ["Nose", "Room", "Street", "Field", "Horizon"].map((n) => ({ name: n, distance: null })),
      } });
      await /** @type {any} */ (foundry).documents.Item.createDocuments(Array.from({ length: 14 }, (_, i) => ({ name: `${name} clue ${i}`, type: "sots-extras.clue", system: { book, scene: 1, key: `c${i}` } })));
      const journal = g.journal.get(book);
      const kinds = await journal.createEmbeddedDocuments("JournalEntryCategory", ["Places", "People"].map((n, i) => ({ name: `Example ${n.toLowerCase()}`, sort: i * 1000 })));
      const text = `<p>${"Words of an example page, enough of them to fill a line and run on to the next. ".repeat(6)}</p><h2>Example heading</h2><table><thead><tr><th>Who</th><th>Rank</th></tr></thead><tbody><tr><td>Example porter</td><td>2</td></tr><tr><td>Example clerk</td><td>3</td></tr></tbody></table><h2>Another heading</h2><p>SotS p. 12</p>`;
      await journal.createEmbeddedDocuments("JournalEntryPage", Array.from({ length: 9 }, (_, i) => ({ name: `Example page ${i + 1}`, type: "text", category: kinds[i % 2].id, sort: i * 1000, ownership: { default: i % 3 ? -1 : 0 }, text: { content: text } })));
    }, /** @type {const} */ ([NAME, ids.book]));
    for (const face of ["book", "foundry"]) {
      await gm.evaluate((f) => /** @type {any} */ (game).settings.set("sots-extras", "fonts", { all: f }), face);
      for (const [name, how] of Object.entries(OPEN)) {
        const before = await gm.evaluate(() => [.../** @type {any} */ (foundry).applications.instances.keys()]);
        const file = `${OUT}/${name.replaceAll(/\W+/gu, "-")}-${face}`;
        try {
          await gm.evaluate(async ([code, ids, clue]) => {
            const mod = (/** @type {string} */ f) => import(new URL(`/modules/sots-extras/scripts/${f}`, location.href).href);
            const at = (/** @type {string} */ id) => /** @type {any} */ (game).actors.get(id);
            const made = { clue: /** @type {any} */ (game).items.getName(clue) };
            // eslint-disable-next-line no-new-func
            await new Function("ids", "mod", "at", "made", `return (async () => { ${code.startsWith("void") ? code : `await (${code})`} })()`)(ids, mod, at, made);
          }, /** @type {const} */ ([how, ids, `${NAME} clue 0`]));
          await gm.waitForFunction((had) => [.../** @type {any} */ (foundry).applications.instances.keys()].some((k) => !had.includes(k) && document.getElementById(k)), before, { timeout: 8000 });
          await gm.waitForTimeout(700);
          const fresh = await gm.evaluate((had) => [.../** @type {any} */ (foundry).applications.instances.keys()].filter((k) => !had.includes(k) && document.getElementById(k)?.classList.contains("application")), before);
          for (const id of fresh) {
            /** @type {any} */
            const row = { name, face, id, opened: await frameOf(gm, id), panes: {} };
            await gm.screenshot({ path: `${file}.png` });
            // each of its tabs
            const tabs = gm.locator(`[id="${id}"]`).locator("nav.tabs [data-tab], .sots-tabs [data-tab], [role=tab]");
            const many = row.opened?.head?.high ? await tabs.count() : 0;
            for (let i = 1; i < many && i < 12; i++) {
              if (!(await tabs.nth(i).isVisible())) continue;
              const label = ((await tabs.nth(i).textContent()) ?? String(i)).trim();
              await tabs.nth(i).click({ timeout: 3000 }).catch(() => {});
              await gm.waitForTimeout(250);
              const f = await frameOf(gm, id);
              if (f) row.panes[label] = { box: f.box, down: f.down, across: f.across, cut: f.cut, long: f.long };
              await gm.screenshot({ path: `${file}-tab${i}.png` });
            }
            // made narrow, then short, as a user would drag it
            for (const [way, size] of /** @type {[string, any][]} */ ([["narrow", { width: Math.round((row.opened?.box.w ?? 600) * 0.6) }], ["short", { height: 360 }]])) {
              row[way] = await gm.evaluate(([k, to]) => { const a = /** @type {any} */ (foundry).applications.instances.get(k); a?.setPosition(to); }, /** @type {const} */ ([id, size])).then(() => gm.waitForTimeout(250)).then(() => frameOf(gm, id)).then((f) => f && { box: f.box, down: f.down, across: f.across, cut: f.cut, tabs: f.tabs, foot: f.foot });
              if (face === "book") await gm.screenshot({ path: `${file}-${way}.png` });
            }
            found.push(row);
          }
        } catch (error) {
          found.push({ name, face, failed: String(error).slice(0, 300) });
        } finally {
          await gm.evaluate(async (had) => {
            for (const [k, a] of [.../** @type {any} */ (foundry).applications.instances.entries()]) if (!had.includes(k)) await a.close({ animate: false }).catch(() => {});
          }, before);
        }
      }
    }
  } finally {
    fs.writeFileSync(`${OUT}/survey.json`, JSON.stringify(found, null, 1));
    // the title bar as Foundry makes it, and what its own style gives it
    const facts = await gm.evaluate(async (book) => {
      const app = /** @type {any} */ (game).settings.sheet;
      await app.render({ force: true });
      await new Promise((r) => setTimeout(r, 500));
      const head = app.element.querySelector(".window-header");
      const out = { version: /** @type {any} */ (game).version, head: head.outerHTML, grip: app.element.querySelector(".window-resize-handle")?.outerHTML ?? "", root: getComputedStyle(document.documentElement).fontSize };
      await app.close({ animate: false });
      // the journal's own parts, to dress without copying it
      const sheet = /** @type {any} */ (game).journal.get(book)?.sheet;
      if (!sheet) return out;
      await sheet.render({ force: true });
      await new Promise((r) => setTimeout(r, 800));
      const journal = sheet.element.outerHTML;
      await sheet.close({ animate: false });
      return { ...out, journal };
    }, ids.book);
    fs.writeFileSync(`${OUT}/foundry.json`, JSON.stringify(facts, null, 1));
    await gm.evaluate(async ([name, was]) => {
      await /** @type {any} */ (game).settings.set("sots-extras", "fonts", was);
      for (const i of /** @type {any} */ (game).items.filter((/** @type {any} */ x) => x.name.startsWith(name))) await i.delete();
    }, /** @type {const} */ ([NAME, fonts]));
    await strikeFight(gm, player, ids);
  }
  expect(found.length).toBeGreaterThan(0);
});
