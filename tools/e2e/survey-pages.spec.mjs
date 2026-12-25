/** Measures every page of every window at its opening size and at its smallest: what scrolls, how tall the page is by itself, what stands above the tabs. Judges nothing; writes aia-tmp/pages. Not kept. */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

const OUT = "aia-tmp/pages";
const NAME = "sots-extras pages check";

const OPEN = /** @type {Record<string, string>} */ ({
  "hero-made": "at(ids.actors.hero).sheet.render({force: true})",
  "hero-made-edit": "edit(at(ids.actors.hero))",
  "hero-real": "big('pc').sheet.render({force: true})",
  "hero-real-edit": "edit(big('pc'))",
  "foe-made": "at(ids.actors.brute).sheet.render({force: true})",
  "foe-real": "big('npc').sheet.render({force: true})",
  "foe-real-edit": "edit(big('npc'))",
  "foe-real-notes": "big('npc').sheet.open('notes')",
  "party": "(await mod('sheet/party-sheet.mjs')).openParty()",
  "attack-item": "at(ids.actors.hero).items.find((i) => i.name === 'Long fork').sheet.render({force: true})",
  "general-item": "at(ids.actors.hero).items.getName('Athletics').sheet.render({force: true})",
  "ancestry": "made.origin.sheet.render({force: true})",
  "clue": "made.clue.sheet.render({force: true})",
  "clue-manager": "(await mod('dashboard/clue-manager.mjs')).openClueManager(1)",
  "style": "menu('style')",
  "fonts": "menu('fonts')",
  "rules": "menu('rules')",
  "options": "(await mod('rules/options-app.mjs')).openOptions()",
  "importer": "new (await mod('importer/importer.mjs')).ImporterApp().render({force: true})",
  "official-save": "new (await mod('sheet/official-save.mjs')).OfficialSave(big('pc')).render({force: true})",
  "official-read": "new (await mod('sheet/official-read.mjs')).OfficialRead(at(ids.actors.hero)).render({force: true})",
  "picture-picker": "void (await mod('sheet/art-picker.mjs')).pickPortrait(at(ids.actors.hero))",
  "icon-picker": "void (await mod('style/icon-picker.mjs')).pickIcon({ key: 'health', name: 'Health', color: '#8f1d1d', style: (await mod('style/style.mjs')).styleOf(), current: 'hearts', twin: () => '', use: String })",
  "hero-walk": "new (await mod('sheet/hero-walk.mjs')).HeroWalk().render({force: true})",
  "table-difficulty": "(await mod('rules/references.mjs')).openTable('difficulty')",
  "table-effects": "(await mod('rules/references.mjs')).openTable('effects')",
  "table-groups": "(await mod('rules/references.mjs')).openTable('abilityGroups')",
  "test": "void (await mod('sheet/rolls.mjs')).rollTest(at(ids.actors.hero).items.getName('Athletics'), {board: true})",
  "attack": "void (await mod('sheet/rolls.mjs')).rollTest(at(ids.actors.hero).items.getName('Warfare'), {board: true})",
  "attack-real": "void (await mod('sheet/rolls.mjs')).rollTest(big('pc').items.getName('Warfare'), {board: true})",
  "grants": "void (await mod('rules/grants.mjs')).openGrants({who: [at(ids.actors.hero)]})",
  "shares": "void (await mod('rules/grants.mjs')).openShares()",
  "hazards": "void (await mod('rules/hazards.mjs')).openHazards()",
  "ask": "void (await mod('rules/ask-test.mjs')).openAskTest(4)",
  "charge": "void (await mod('rules/spending.mjs')).openCharge()",
  "advance": "void (await mod('sheet/advance.mjs')).spendAdvance(big('pc'))",
  "heal": "void (await mod('rules/healing.mjs')).healWith(at(ids.actors.hero).items.getName('Bind Wounds'))",
  "take-out": "void (await mod('importer/take-out.mjs')).takeOut('sots', 'the core book')",
  "contest": "void (await mod('rules/contest.mjs')).openContest()",
});

/** @param {any} page */
const measure = (page, /** @type {string} */ id) => page.evaluate((/** @type {string} */ of) => {
  const el = /** @type {HTMLElement} */ (document.getElementById(of));
  if (!el) return null;
  const name = (/** @type {Element} */ e) => `${e.tagName.toLowerCase()}${e.getAttribute("data-application-part") ? `#${e.getAttribute("data-application-part")}` : ""}${typeof e.className === "string" ? `.${e.className.trim().split(/\s+/u).slice(0, 3).join(".")}` : ""}`;
  const content = /** @type {HTMLElement} */ (el.querySelector(":scope > .window-content"));
  const all = [content, ...content.querySelectorAll("*")].filter((e) => e.checkVisibility());
  const scrolls = () => all.flatMap((e) => {
    const s = getComputedStyle(e);
    const down = /auto|scroll/u.test(s.overflowY) ? e.scrollHeight - e.clientHeight : 0;
    const across = /auto|scroll/u.test(s.overflowX) ? e.scrollWidth - e.clientWidth : 0;
    const lost = /hidden|clip/u.test(s.overflowY) && !e.matches("img, svg, button, input, select, span, b, i, h1, h2, h3, small, label") ? e.scrollHeight - e.clientHeight : 0;
    return down > 1 || across > 1 || lost > 3 ? [`${name(e)} down ${down} across ${across} lost ${lost} of ${e.clientWidth}x${e.clientHeight}`] : [];
  });
  const box = () => { const b = el.getBoundingClientRect(); return `${Math.round(b.width)}x${Math.round(b.height)}`; };
  const tabs = [...content.querySelectorAll("nav.tabs, .sots-tabs")].filter((e) => e.checkVisibility())[0];
  const above = tabs ? all.filter((e) => e !== content && !e.contains(tabs) && e.getBoundingClientRect().bottom <= tabs.getBoundingClientRect().top + 4 && (e.matches("input, select, button, output, img") || [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()))).map((e) => `${name(e)} "${(e.getAttribute("aria-label") ?? e.textContent ?? "").trim().slice(0, 24)}"`) : [];
  const now = { box: box(), scrolls: scrolls() };
  const was = el.style.cssText;
  el.style.height = "auto";
  el.style.maxHeight = "none";
  const whole = { box: box(), scrolls: scrolls() };
  el.style.cssText = was;
  const least = getComputedStyle(el);
  return { ...now, whole, least: `${least.minWidth} ${least.minHeight}`, above: [...new Set(above)].slice(0, 40), last: Math.max(0, ...all.filter((e) => e.matches("button, input, select, textarea, p, li, td, img")).map((e) => Math.round(e.getBoundingClientRect().bottom - el.getBoundingClientRect().top))) };
}, id);

test("survey of pages", async ({ gm, player }) => {
  test.setTimeout(1_500_000);
  fs.mkdirSync(OUT, { recursive: true });
  await gm.setViewportSize({ width: 1366, height: 768 });
  // the actors and rules the world has, before the stage empties the rules
  const rules = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  const ids = await stageFight(gm, player, NAME, [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 6, Athletics: 5, Charm: 2, "Bind Wounds": 3 }, flags: { "sots-extras": { sheet: { adjectives: "Brave, curious, quick to laugh, slow to trust", best: Array.from({ length: 4 }, (_, i) => ({ id: `b${i}`, text: `A made-up best thing in life, the number ${i + 1} of them` })), advanceEarned: 9, advances: [1, 2, 3].map((i) => ({ id: `v${i}`, text: `Example ${i}`, cost: i })), buckets: [{ id: "t1", name: "Example tokens", value: 2, max: 5 }, { id: "t2", name: "Another pile", value: 1, max: 0 }], allegiances: Array.from({ length: 9 }, (_, i) => ({ id: `a${i}`, name: `Example guild ${i + 1}`, side: i % 3 ? "for" : "against", rating: 1 + (i % 3), pool: 1 })) } } }, items: [...Array.from({ length: 14 }, (_, i) => ({ name: `Example gear ${i + 1}`, type: "equipment" })), { name: "Long fork", type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", tracks: ["health"], damage: { modifier: 1, fixed: 0 }, ranges: [1] } }] },
    { key: "brute", name: "brute", type: "npc", system: { stats: { hitThreshold: 4, armor: 2 }, resources: { health: { min: -12, value: 30, max: 30 } } }, items: [{ name: "Claw", type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", tracks: ["health"], bonus: 2, damage: { modifier: 0, fixed: 5 }, ranges: [1] } }] },
  ]);
  // Foundry's own styles and ours in their order, and what stands on the page's root
  const root = await gm.evaluate(async () => {
    const sheets = [];
    for (const el of document.querySelectorAll("link[rel=stylesheet], style")) sheets.push(el instanceof HTMLLinkElement ? { href: el.href, text: el.href.includes("/modules/") ? "" : await (await fetch(el.href)).text() } : { href: "", text: el.textContent });
    const attributes = (/** @type {Element} */ el) => Object.fromEntries([...el.attributes].map((a) => [a.name, a.value]));
    return { sheets, html: attributes(document.documentElement), body: attributes(document.body), layers: document.querySelector("style")?.textContent };
  });
  fs.writeFileSync(`${OUT}/root.json`, JSON.stringify(root));
  /** @type {any[]} */
  const found = [];
  try {
    await gm.evaluate(async ([name, book, values]) => {
      await /** @type {any} */ (game).settings.set("sots-extras", "rules", values);
      await /** @type {any} */ (foundry).documents.Item.createDocuments([...Array.from({ length: 14 }, (_, i) => ({ name: `${name} clue ${i}`, type: "sots-extras.clue", system: { book, scene: 1, key: `c${i}` } })), { name: `${name} owlfolk`, type: "sots-extras.origin", system: { kind: "ancestry", abilities: ["vigilance", "skulduggery"], stands: ["Ears that turn", ""], forbidden: ["servility"] } }]);
    }, /** @type {const} */ ([NAME, ids.book, rules]));
    for (const [name, how] of Object.entries(OPEN)) {
      const before = await gm.evaluate(() => [.../** @type {any} */ (foundry).applications.instances.keys()]);
      try {
        await gm.evaluate(async ([code, ids, name]) => {
          const g = /** @type {any} */ (game);
          const mod = (/** @type {string} */ f) => import(new URL(`/modules/sots-extras/scripts/${f}`, location.href).href);
          const at = (/** @type {string} */ id) => g.actors.get(id);
          const big = (/** @type {string} */ type) => g.actors.filter((/** @type {any} */ a) => a.type === type && !a.name.startsWith(name)).toSorted((/** @type {any} */ a, /** @type {any} */ b) => JSON.stringify(b).length - JSON.stringify(a).length)[0] ?? at(type === "pc" ? ids.actors.hero : ids.actors.brute);
          const edit = async (/** @type {any} */ actor) => { const s = actor.sheet; await s.render({ force: true }); s.element.querySelector(".window-header [data-action=editCharacter], .window-header [data-action=toggleLock]")?.click(); };
          const menu = (/** @type {string} */ key) => new (g.settings.menus.get(`sots-extras.${key}`).type)().render({ force: true });
          const made = { clue: g.items.getName(`${name} clue 0`), origin: g.items.getName(`${name} owlfolk`) };
          await new Function("ids", "mod", "at", "big", "edit", "menu", "made", `return (async () => { ${code.startsWith("void") ? code : `await (${code})`} })()`)(ids, mod, at, big, edit, menu, made);
        }, /** @type {const} */ ([how, ids, NAME]));
        await gm.waitForFunction((had) => [.../** @type {any} */ (foundry).applications.instances.keys()].some((k) => !had.includes(k) && document.getElementById(k)?.classList.contains("application")), before, { timeout: 12_000 });
        await gm.waitForTimeout(900);
        const id = String(await gm.evaluate((had) => [.../** @type {any} */ (foundry).applications.instances.keys()].find((k) => !had.includes(k) && document.getElementById(k)?.classList.contains("application")), before));
        const win = gm.locator(`[id="${id}"]`);
        /** @type {any} */
        const row = { name, classes: await win.getAttribute("class"), pages: [] };
        found.push(row);
        const shot = async (/** @type {string} */ page) => {
          const n = row.pages.length;
          row.pages.push({ page, ...(await measure(gm, id)) });
          await win.screenshot({ path: `${OUT}/${name}-${n}.png`, timeout: 8000 }).catch(() => undefined);
          fs.writeFileSync(`${OUT}/${name}-${n}.html`, await win.evaluate((el) => {
            for (const f of el.querySelectorAll("input")) {
              f.setAttribute("value", f.value);
              f.toggleAttribute("checked", f.checked);
            }
            for (const o of el.querySelectorAll("option")) o.toggleAttribute("selected", o.selected);
            for (const t of el.querySelectorAll("textarea")) t.textContent = t.value;
            return el.outerHTML;
          }));
        };
        const groups = await win.evaluate((el) => [...el.querySelectorAll(".sots-tabs")].filter((n) => n.checkVisibility()).map((n) => [...n.querySelectorAll("a[data-tab]")].map((a) => [a.getAttribute("data-group"), a.getAttribute("data-tab")])));
        if (groups.length === 0) await shot("");
        const press = (/** @type {(string|null)[]} */ [group, tab]) => win.locator(`.sots-tabs a[data-group="${group}"][data-tab="${tab}"]`).first().evaluate((a) => /** @type {HTMLElement} */ (a).click());
        for (const one of groups[0] ?? []) {
          await press(one);
          await gm.waitForTimeout(500);
          const inner = await win.evaluate((el) => [...el.querySelectorAll(".sots-tabs")].filter((n) => n.checkVisibility()).slice(1).flatMap((n) => [...n.querySelectorAll("a[data-tab]")].map((a) => [a.getAttribute("data-group"), a.getAttribute("data-tab")])));
          if (inner.length === 0) await shot(String(one[1]));
          for (const two of inner) {
            await press(two);
            await gm.waitForTimeout(250);
            await shot(`${one[1]}/${two[1]}`);
          }
        }
      } catch (error) {
        found.push({ name, failed: String(error).slice(0, 400) });
      } finally {
        await gm.evaluate(async (had) => {
          for (const [k, a] of [.../** @type {any} */ (foundry).applications.instances.entries()]) if (!had.includes(k)) await a.close({ animate: false }).catch(() => undefined);
        }, before);
      }
    }
  } finally {
    fs.writeFileSync(`${OUT}/pages.json`, JSON.stringify(found, null, 1));
    await gm.evaluate(async (name) => {
      for (const i of /** @type {any} */ (game).items.filter((/** @type {any} */ x) => x.name.startsWith(name))) await i.delete();
    }, NAME);
    await strikeFight(gm, player, ids);
  }
  expect(found.length).toBeGreaterThan(0);
});
