/**
 * The promo pictures: the module at work on a made-up adventure, with none of
 * a book's words or art, on Foundry's own pictures. Taken on a release's final
 * build and never as part of another run:
 *
 *   PROMO=1 E2E_SHOTS=1 npx playwright test -c tools/e2e/guides/playwright.config.mjs guides/promo
 *
 * Every picture goes to aia-tmp/promo at twice the pixels; the ones the
 * website's home page shows (tools/site.mjs) also go to docs/promo. The
 * importer's needs a world with nothing imported and the books' PDFs, named by
 * PROMO_PDFS with a | between: it shows their titles and how much came in.
 */
import fs from "node:fs";
import path from "node:path";
import { begin, names, openBoard, put, rule } from "../chase-board.mjs";
import { aimAt } from "../fight-stage.mjs";
import { cardsIn, toTab } from "../fixtures.mjs";
import { drawer, openImporter, rail, shutImporter } from "../lf.mjs";
import { holdsNoBook } from "../guide.mjs";
import { asParty, makeAdventure } from "../made.mjs";
import { openWalk, stepRows } from "../walk.mjs";
import { expect, test as base, tidy } from "./page.mjs";

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {import("@playwright/test").Locator} Locator */
/** @typedef {{heroes: Record<string, string>, foes: Record<string, string>, scenes: string[], journal: string, user: string}} Demo ids by name */

const ALL = path.resolve("aia-tmp/promo");
const SITE = path.resolve("docs/promo");
/** The pictures of the home page, by the names it shows them under. */
const SHOWN = new Set(["importer", "scene", "fight", "hero", "map"]);
const PDFS = (process.env.PROMO_PDFS ?? "").split("|").filter(Boolean);

const PEOPLE = "icons/environment/people";
const HEROES = [
  { name: "The Duelist", img: `${PEOPLE}/spearfighter.webp`, adjectives: "Quick, proud, loyal", ranks: { "Warfare": 8, "Athletics": 6, "Taunt": 3, "Charm": 2, "Vigilance": 1, "Spot Frailty": 2, "Tactics of Death": 2, "Health": 10, "Morale": 8 }, health: 8 },
  { name: "The Scholar", img: `${PEOPLE}/cleric-orange.webp`, adjectives: "Patient, curious", ranks: { "Sorcery": 6, "Forgotten Lore": 3, "Liar’s Tell": 2, "Corruption": 2, "Spirit Sight": 1, "Health": 8, "Morale": 10 }, health: 6 },
  { name: "The Smuggler", img: `${PEOPLE}/commoner.webp`, adjectives: "Wry, light-fingered", ranks: { "Burglary": 7, "Stealth": 5, "Skulduggery": 2, "City’s Secrets": 3, "Scurrilous Rumors": 1, "Health": 8, "Morale": 8 }, health: 7 },
];
const FOES = [
  { name: "Stone Guardian", img: "icons/creatures/magical/construct-golem-stone-blue.webp", health: 12, morale: 8, stats: { hitThreshold: 4, armor: 2, moraleThreshold: 5, grit: 1, alertness: 0, stealth: -1 }, attacks: ["Slam"], specials: [["Block the way", 3], ["Shake the floor", 6]] },
  { name: "Hired Blade", img: `${PEOPLE}/archer.webp`, health: 6, morale: 5, stats: { hitThreshold: 3, armor: 1, moraleThreshold: 3, grit: 0, alertness: 1, stealth: 1 }, attacks: ["Longbow"], specials: [["Vanish", 3]] },
];
const SPEAKER = { name: "Dock Warden", img: `${PEOPLE}/infantry.webp` };
const PAINTING = "ui/backgrounds/setup.webp";
const PICTURE = "icons/environment/settlement/watchtower-cliff.webp";
const SCENES = [
  { n: 1, title: "The Old Pier", kind: "Opening", outs: [2, 3], ins: [], clues: [
    { key: "core", text: "Example core clue: the one that leads the heroes on.", abilities: ["liars-tell", "charm"], core: true },
    { key: "right", text: "Example clue: what a hero with the right ability learns.", abilities: ["skulduggery", "vigilance"] },
    { key: "any", text: "Example clue anyone can find.", abilities: [] },
  ] },
  { n: 2, title: "The Warden’s House", kind: "Lead", outs: [4], ins: [1], clues: [] },
  { n: 3, title: "The Lantern Stalls", kind: "Lead", outs: [4], ins: [1], clues: [] },
  { n: 4, title: "The Vault", kind: "Finale", outs: [], ins: [2, 3], clues: [] },
];
/** What each clue is called, by its key. */
const CLUES = /** @type {Record<string, string>} */ ({ core: "The way onward", right: "A telling detail", any: "Plain to see" });
/** Made up, as few as the pictures need. */
const RULES = { rangeRaise: 2, handRange: 2, swayRange: 2, moveRanges: 1, moveFar: 2, chaseTest: 4, chaseAction: 3, tables: { heroSteps: stepRows("profession", "character", "general", "tracks", "thresholds"), ranges: [["Near", 2], ["Room", 10], ["Street", 40], ["Far", null]].map(([name, distance]) => ({ name, distance })) } };

const dash = (/** @type {Page} */ page) => page.locator("#sots-extras-dashboard");

/**
 * Takes one picture, once nothing of a book is in it: of the whole screen, or of one window alone.
 * @param {Page} page
 * @param {string} name
 * @param {Locator} [of]
 */
async function take(page, name, of) {
  const where = of ?? page.locator("body");
  await page.mouse.move(700, 4);
  await cardsIn(page);
  await page.evaluate(async () => {
    /** @type {any} */ (globalThis).ui.notifications.clear();
    /** @type {any} */ (game).tooltip.deactivate();
    await document.fonts.ready;
  });
  // the shelf and the report name the books, as the importer may (docs/IP.md); nothing else does
  if (name !== "importer") await holdsNoBook(where);
  const broken = await where.evaluate((root) => [...root.querySelectorAll("img")].filter((i) => i.checkVisibility() && i.complete && !i.naturalWidth).map((i) => i.getAttribute("src")));
  expect.soft(broken, "pictures that are not there").toEqual([]);
  fs.mkdirSync(ALL, { recursive: true });
  const file = path.join(ALL, `${name}.png`);
  await (of ?? page).screenshot({ path: file, animations: "disabled" });
  if (!SHOWN.has(name)) return;
  fs.mkdirSync(SITE, { recursive: true });
  // a whole screen is wide enough at its own size
  if (of) fs.copyFileSync(file, path.join(SITE, `${name}.png`));
  else await page.screenshot({ path: path.join(SITE, `${name}.png`), animations: "disabled", scale: "css" });
}

/** A document's sheet, open and drawn, at a size its page fills: it opens at one of its own. */
async function sheetOf(/** @type {Page} */ page, /** @type {string} */ id, /** @type {{width: number, height: number|"auto"}} */ size) {
  await page.evaluate(async ([actor, at]) => {
    const { sheet } = /** @type {any} */ (game).actors.get(actor);
    await sheet.render({ force: true });
    sheet.setPosition(at);
    const { width, height } = sheet.element.getBoundingClientRect();
    sheet.setPosition({ left: Math.round((innerWidth - width) / 2), top: Math.max(4, Math.round((innerHeight - height) / 2)) });
  }, /** @type {const} */ ([id, size]));
  const sheet = page.locator(`.application[id$="${id}"]`).first();
  await expect(sheet).toBeVisible();
  return sheet;
}

const KINDS = ["combats", "messages", "tables", "items", "actors", "journal", "scenes", "folders"];
const idsNow = (/** @type {Page} */ page) => page.evaluate((kinds) => Object.fromEntries(kinds.map((k) => [k, /** @type {any} */ (game)[k].map((/** @type {any} */ d) => d.id)])), KINDS);

/** The heroes, the foes and the adventure, with the table on its first scene. */
const made = (/** @type {Page} */ gm, /** @type {string} */ user, /** @type {{journal: string, scenes: string[]}} */ adventure) => gm.evaluate(async ({ heroes, foes, speaker, painting, picture, scenes, rules, names, id, owner, journal }) => {
  const g = /** @type {any} */ (game);
  const { Actor } = /** @type {any} */ (foundry).documents;
  await g.settings.set("sots-extras", "rules", rules);
  /** @type {Record<string, string>} */
  const pcs = {};
  for (const [i, h] of heroes.entries()) {
    const pc = await Actor.create({ name: h.name, type: "pc", img: h.img, prototypeToken: { texture: { src: h.img } }, ownership: { default: 0, ...(i ? {} : { [owner]: 3 }) } });
    // the system fills a new hero from its packs after the create returns
    for (let n = 0; n < 100 && pc.items.size < 35; n++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
    await pc.updateEmbeddedDocuments("Item", Object.entries(h.ranks).map(([name, rating]) => ({ "_id": pc.items.getName(name).id, "system.rating": rating, "system.pool": name === "Health" ? h.health : rating })));
    await pc.update({ "system.stats": { hitThreshold: 3 + (i ? 0 : 1), armor: i ? 0 : 1, moraleThreshold: 3 + (i === 1 ? 1 : 0), grit: i === 1 ? 1 : 0 } });
    await pc.setFlag("sots-extras", "sheet", { adjectives: h.adjectives, wealth: 3, best: ["Good company", "A fair fight"].map((text, n) => ({ id: `best${n}`, text, mark: !n })), allegiances: [{ id: "a", name: "An ally", side: "for", rating: 2, pool: 2, unranked: 0 }, { id: "b", name: "An enemy", side: "against", rating: 1, pool: 1, unranked: 0 }] });
    pcs[h.name] = pc.id;
  }
  /** @type {Record<string, string>} */
  const npcs = {};
  for (const f of [...foes, { ...speaker, health: 5, morale: 5, stats: {}, attacks: [], specials: [] }]) {
    const track = (/** @type {number} */ n) => ({ min: -12, value: n, max: n });
    npcs[f.name] = (await Actor.create({ name: f.name, type: "npc", img: f.img, prototypeToken: { texture: { src: f.img }, disposition: f.name === speaker.name ? 0 : -1 }, system: { resources: { health: track(f.health), morale: track(f.morale) }, stats: f.stats }, items: [
      ...f.attacks.map((name) => ({ name, type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", tracks: ["health"], damage: { modifier: 1, fixed: 0 } } })),
      ...f.specials.map(([name, cost]) => ({ name, type: "sots-extras.ability", system: { kind: "special", cost, note: "What it does, in your own words." } })),
    ], flags: { "sots-extras": { foe: { locked: true } } } })).id;
  }
  await g.users.get(owner).update({ character: pcs[heroes[0].name] });
  const [text] = await g.journal.get(journal).createEmbeddedDocuments("JournalEntryPage", [{ name: scenes[0].title, type: "text", text: { content: "<p>Your own notes go here.</p>" } }]);
  const [handout] = await g.journal.get(journal).createEmbeddedDocuments("JournalEntryPage", [{ name: "A handout", type: "image", src: picture, image: { caption: "Any picture, with a caption of your own." }, flags: { "sots-extras": { handout: true, follows: text.id } } }]);
  for (const clue of g.items.filter((/** @type {any} */ x) => x.type === "sots-extras.clue" && x.system.book === journal)) await clue.update({ name: names[clue.system.key] });
  const at = "flags.sots-extras.adventure";
  for (const [i, s] of scenes.entries()) {
    const scene = g.scenes.get(id[i]);
    await scene.update({ [`${at}.outs`]: s.outs, [`${at}.ins`]: s.ins, [`${at}.leads`]: true, [`${at}.kind`]: s.kind });
    for (const level of scene.levels) await level.update({ "background.src": painting });
  }
  const first = g.scenes.get(id[0]);
  const warden = g.actors.get(npcs[speaker.name]);
  await first.update({ [`${at}.page`]: text.id, [`${at}.revelation`]: "What this scene reveals, for the GM alone.", [`${at}.readaloud`]: [{ speaker: warden.uuid, text: "A line to read aloud goes here, with whoever says it." }] });
  await first.createEmbeddedDocuments("Token", [(await warden.getTokenDocument({ hidden: false, x: 200, y: 200 })).toObject()]);
  await g.settings.set("sots-extras", "stage", { adventure: journal });
  await first.activate();
  return { heroes: pcs, foes: npcs, handout: handout.uuid };
}, { heroes: HEROES, foes: FOES, speaker: SPEAKER, painting: PAINTING, picture: PICTURE, scenes: SCENES, rules: RULES, names: CLUES, id: adventure.scenes, owner: user, journal: adventure.journal });

const test = base.extend(/** @type {import("@playwright/test").Fixtures<{demo: Demo & {handout: string}}, Record<never, never>, {gm: Page, player: Page, blank: void}>} */ ({
  demo: async ({ gm, player, blank: _blank }, use) => {
    const sizes = [gm.viewportSize(), player.viewportSize()];
    const before = await idsNow(gm);
    /** @type {null | (() => Promise<void>)} */
    let party = null;
    try {
      for (const page of [gm, player]) {
        await page.setViewportSize({ width: 1920, height: 1080 });
        // the world's own chat, Foundry's welcome in it, stays out of the pictures and stays in the world
        await page.evaluate((ids) => {
          const style = Object.assign(document.createElement("style"), { id: "promo-chat", textContent: ids.map((id) => `[data-message-id="${id}"] { display: none !important; }`).join(" ") });
          document.head.append(style);
        }, before.messages);
      }
      const user = await player.evaluate(() => String(/** @type {any} */ (game).user.id));
      const adventure = await makeAdventure(gm, "Example adventure", SCENES.map(({ n, title, clues }) => ({ n, title, clues })));
      const all = await made(gm, user, adventure);
      party = await asParty(gm, Object.values(all.heroes));
      await tidy(player);
      for (const page of [gm, player]) {
        await expect(dash(page).locator(".sots-screen-tile.is-hero")).toHaveCount(HEROES.length);
        await page.waitForFunction((id) => {
          const c = /** @type {any} */ (globalThis).canvas;
          return c.ready && !c.loading && c.scene?.id === id;
        }, adventure.scenes[0]);
      }
      await use({ ...all, ...adventure, user });
    } finally {
      for (const page of [gm, player]) await page.evaluate(() => document.querySelector("#promo-chat")?.remove());
      await tidy(player);
      await party?.();
      await gm.evaluate(async (had) => {
        const g = /** @type {any} */ (game);
        for (const [kind, ids] of Object.entries(had)) {
          // a seat draws its tokens again without their turn marks before their scene goes
          if (kind === "messages") {
            await new Promise((r) => {
              setTimeout(r, 1000);
            });
          }
          if (kind === "scenes") await g.scenes.getName("Example scene")?.activate();
          for (const d of g[kind].filter((/** @type {any} */ x) => !ids.includes(x.id))) await d.delete();
        }
      }, before);
      for (const [i, page] of [gm, player].entries()) if (sizes[i]) await page.setViewportSize(sizes[i]);
    }
  },
}));

test.skip(!process.env.PROMO, "PROMO takes the promo pictures, on a release's final build");

/** Puts the handout and the line in front of the table, and gives it the first clue. */
async function present(/** @type {Page} */ gm, /** @type {Page} */ player) {
  await drawer(gm, "handouts");
  const pane = dash(gm).locator("[data-pane=handouts]");
  for (const button of [pane.locator("[data-action=show]").first(), pane.locator("[data-action=say]").first()]) await button.click();
  await expect(dash(player).locator(".sots-screen-presented img")).toBeVisible();
  await expect(dash(player).locator(".sots-screen-speaker")).toContainText(SPEAKER.name);
  await drawer(gm, "clues");
  await dash(gm).locator("[data-pane=clues] li[data-clue] [data-state=clue]").first().click();
}

test("promo: a scene, for the players and for the GM", async ({ gm, player, demo }) => {
  expect(demo.scenes).toHaveLength(SCENES.length);
  await present(gm, player);
  await drawer(player, "clues");
  await take(player, "scene");
  await take(gm, "scene-gm");
});

test("promo: the map of an adventure’s scenes", async ({ gm, demo }) => {
  expect(demo.scenes).toHaveLength(SCENES.length);
  await drawer(gm, "clues");
  await rail(gm, "map");
  await take(gm, "map");
});

test("promo: the hero sheet, a roll and the way to a new hero", async ({ gm, player, demo }) => {
  const id = demo.heroes["The Duelist"];
  await player.setViewportSize({ width: 1440, height: 810 });
  // the drawer an earlier picture opened stands behind the sheet
  const leads = player.locator('#sots-extras-dashboard [data-pane="clues"]');
  if (await leads.isVisible()) await rail(player, "clues");
  await expect(leads).toBeHidden();
  const sheet = await sheetOf(player, id, { width: 900, height: 530 });
  await toTab(sheet, "abilities");
  await take(player, "hero");
  await sheetOf(player, id, { width: 900, height: 600 });
  await toTab(sheet, "general");
  await sheet.locator(".sots-grow-row", { hasText: "Athletics" }).locator(".sots-name").click({ button: "right" });
  const board = player.locator(".sots-roll-dialog").last();
  await expect(board).toBeVisible();
  await take(player, "roll");
  await tidy(player);
  // the walk follows the hero whose sheet is open
  await sheetOf(gm, id, { width: 900, height: 700 });
  const { walk } = await openWalk(gm);
  await expect(walk.locator("tr.is-here")).toBeVisible();
  await take(gm, "making-a-hero", walk);
});

test("promo: the foe sheet, the Party and the Style window", async ({ gm, demo }) => {
  await take(gm, "foe", await sheetOf(gm, demo.foes["Stone Guardian"], { width: 760, height: "auto" }));
  await tidy(gm);
  const party = await gm.evaluate(() => String(/** @type {any} */ (game).settings.get("sots-extras", "party")));
  // tall enough for every ability, and closed for editing
  await gm.setViewportSize({ width: 1440, height: 1500 });
  const sheet = await sheetOf(gm, party, { width: 900, height: 1020 });
  await sheet.locator(".window-header .header-control[aria-pressed=true]").click();
  await expect(sheet.locator(".window-header .header-control[aria-pressed=true]")).toHaveCount(0);
  await take(gm, "party", sheet);
  await tidy(gm);
  await gm.setViewportSize({ width: 1920, height: 1080 });
  await gm.evaluate(async () => {
    const { type: Style } = /** @type {any} */ (game).settings.menus.get("sots-extras.style");
    await new Style().render({ force: true });
  });
  await take(gm, "style", gm.locator(".application.sots-style"));
});

test("promo: a fight, and its range maps", async ({ gm, player, demo }) => {
  const fight = await gm.evaluate(async ({ heroes, foes, scene }) => {
    const g = /** @type {any} */ (game);
    const at = g.scenes.get(scene);
    const tokens = await at.createEmbeddedDocuments("Token", await Promise.all([...heroes, ...foes].map(async (id, i) => (await g.actors.get(id).getTokenDocument({ x: 200 + 150 * i, y: 400, actorLink: heroes.includes(id) })).toObject())));
    const combat = await /** @type {any} */ (globalThis).CONFIG.Combat.documentClass.create({ scene, active: true });
    await combat.createEmbeddedDocuments("Combatant", tokens.map((/** @type {any} */ x) => ({ tokenId: x.id, sceneId: scene, actorId: x.actorId })));
    await combat.startCombat();
    const { giveTurn } = await import(new URL("/modules/sots-extras/scripts/rules/initiative.mjs", location.href).href);
    const turn = (/** @type {string} */ id) => combat.combatants.find((/** @type {any} */ c) => c.actorId === id).id;
    await giveTurn(combat, turn(heroes[0]));
    const { setRange } = await import(new URL("/modules/sots-extras/scripts/rules/field.mjs", location.href).href);
    const [duelist, scholar, smuggler] = heroes.map(turn);
    const [guardian, blade] = foes.map(turn);
    for (const [a, b, n] of [[duelist, scholar, 3], [duelist, smuggler, 2], [scholar, smuggler, 3], [duelist, guardian, 1], [duelist, blade, 2], [scholar, guardian, 3], [scholar, blade, 3], [smuggler, guardian, 2], [smuggler, blade, 1]]) await setRange({ a, b, n });
    return { combat: combat.id, foe: turn(foes[0]), target: tokens.find((/** @type {any} */ x) => x.actorId === foes[1]).uuid };
  }, { heroes: Object.values(demo.heroes), foes: FOES.map((f) => demo.foes[f.name]), scene: demo.scenes[0] });
  await expect(player.locator("#sots-extras-carousel .sots-range-map.is-big")).toBeVisible();
  await take(player, "range-maps");
  await aimAt(player, fight.target);
  const sheet = await sheetOf(player, demo.heroes["The Duelist"], { width: 900, height: 700 });
  await toTab(sheet, "general");
  // the dice fall high, so that the attack hits and the picture is the same each time
  await player.evaluate(() => {
    const D = /** @type {any} */ (globalThis).CONFIG.Dice;
    D.sotsWas = D.randomUniform;
    D.randomUniform = () => 0.3;
  });
  try {
    await sheet.locator(".sots-grow-row", { hasText: "Warfare" }).locator(".sots-name").click();
    await expect(gm.locator("#sidebar .chat-message [data-sots-apply]").first()).toBeAttached();
  } finally {
    await player.evaluate(() => {
      const D = /** @type {any} */ (globalThis).CONFIG.Dice;
      D.randomUniform = D.sotsWas;
      delete D.sotsWas;
    });
  }
  await tidy(player);
  await gm.evaluate(async ({ combat, foe }) => {
    const { giveTurn } = await import(new URL("/modules/sots-extras/scripts/rules/initiative.mjs", location.href).href);
    await giveTurn(/** @type {any} */ (game).combats.get(combat), foe);
  }, fight);
  await expect(gm.locator("#sots-extras-carousel")).toContainText("Stone Guardian");
  await take(gm, "fight");
});

test("promo: a chase", async ({ gm, demo }) => {
  await gm.evaluate(async ({ foe, scene }) => {
    const g = /** @type {any} */ (game);
    // whoever speaks in the scene is no part of the chase
    await g.scenes.get(scene).deleteEmbeddedDocuments("Token", g.scenes.get(scene).tokens.map((/** @type {any} */ x) => x.id));
    await g.scenes.get(scene).createEmbeddedDocuments("Token", [(await g.actors.get(foe).getTokenDocument({ x: 400, y: 400 })).toObject()]);
  }, { foe: demo.foes["Hired Blade"], scene: demo.scenes[0] });
  await openBoard(gm);
  const window = gm.locator("#sots-extras-chase");
  await expect(names(window, "")).toHaveCount(HEROES.length + 1);
  for (const name of await names(window, "").allInnerTexts()) await put(window, name.trim(), name.trim() === "Hired Blade" ? "a" : "b");
  await rule(window, "key", "all", { key: "athletics" });
  await rule(window, "fail", "all");
  await begin(window);
  await take(gm, "chase", window);
});

test("promo: the spirit world", async ({ gm, player, demo }) => {
  expect(Object.keys(demo.heroes)).toHaveLength(HEROES.length);
  await present(gm, player);
  await dash(gm).locator(".sots-screen-tile.is-hero", { hasText: "The Duelist" }).getByRole("button", { name: "Take The Duelist into the spirit world" }).click();
  await expect(dash(player)).toHaveClass(/is-across/u);
  await take(player, "spirit-world");
});

/** Every document of the world, by the collection it is in. */
const documents = (/** @type {Page} */ page) => page.evaluate(() => Object.fromEntries([.../** @type {any} */ (game).collections.entries()].map(([kind, all]) => [kind, all.map((/** @type {any} */ d) => d.id)])));

test("promo: the importer, with every book in", async ({ gm }) => {
  test.skip(!PDFS.length, "PROMO_PDFS names the books’ PDFs");
  // the whole of every book and every article, in a world to throw away
  test.setTimeout(2_400_000);
  const held = await gm.evaluate(() => Object.keys(/** @type {any} */ (game).settings.get("sots-extras", "books")).length);
  expect(held, "books in this world: take the picture in a new one").toBe(0);
  const had = await documents(gm);
  try {
    const app = await openImporter(gm);
    await app.locator("[name=keep]").uncheck();
    await app.locator("input[type=file]").setInputFiles(PDFS);
    await app.locator("[data-action=importAll]").click({ timeout: 300_000 });
    await expect(app.locator(".sots-importer-progress [role=status]")).toHaveText(/^Import finished: /u, { timeout: 2_000_000 });
    await expect(app.locator(".sots-importer-source[data-state=failed]"), "a site that did not answer").toHaveCount(0);
    // what was left out is listed by name, which would be the book's: the picture is of the books alone
    await app.locator("[data-application-part=kept], [data-application-part=left]").evaluateAll((parts) => {
      for (const part of parts) /** @type {HTMLElement} */ (part).style.display = "none";
    });
    await take(gm, "importer", app);
    await shutImporter(gm);
  } finally {
    // the books go again: while an adventure is in the world, the stage and the board are kept for it, and the world's own can't be put back
    await gm.evaluate(async (was) => {
      for (const [kind, all] of /** @type {any} */ (game).collections.entries()) {
        const made = all.map((/** @type {any} */ d) => d.id).filter((/** @type {string} */ id) => !was[kind].includes(id));
        if (made.length) await all.documentClass.deleteDocuments(made);
      }
    }, had);
  }
});
