/**
 * A whole adventure of an import played by the GM and one player, for the
 * spec of each book: the heroes set up, every scene played (play.mjs), the end
 * checked, and the world put back as it was.
 */
import fs from "node:fs";
import { expect } from "./fixtures.mjs";
import { cleanup, placesTwice } from "./lf.mjs";
import { asParty } from "./made.mjs";
import { SURE, answer, playScenes, stillCanvas } from "./play.mjs";
import { tokensNow } from "./pools.mjs";

/** @typedef {import("@playwright/test").Page} Page */
/**
 * @typedef {object} Adventure
 * @property {string} adventure what its scenes and clues go by: its book's id, and its own key where the book has several
 * @property {number} scenes how many it has, its title scene among them
 * @property {string[]} [heroes] the ready-made heroes who play it, by import id, the player's first; without any, one is made
 */
/** @typedef {{bands?: boolean, opening?: (gm: Page, player: Page, questions: number) => Promise<void>, bring?: () => Promise<void>}} How bands: the world has the Health bands; opening: what the title scene shows; bring: imports the book, once the world is noted */

const LONG = 1_800_000;
const HERO = "sots-extras adventure hero";
/** What an adventure and its book change that a world keeps. */
const KEPT = ["dashboard", "stage", "art", "themeArt", "rules"];

const drawn = (/** @type {Page} */ page) => page.waitForFunction(() => !(/** @type {any} */ (globalThis).canvas?.loading));

/**
 * The title scene: every question the book asks is there, and an answer reaches the player.
 * @param {string} shots
 * @returns {(gm: Page, player: Page, questions: number) => Promise<void>}
 */
const asked = (shots) => async (gm, player, questions) => {
  const card = (/** @type {Page} */ page) => page.locator("#sots-extras-dashboard .sots-screen-opening");
  await expect(card(gm)).toBeVisible();
  if (questions) await answer(card(gm), card(player), questions);
  for (const [page, who] of /** @type {const} */ ([[gm, "gm"], [player, "player"]])) await page.screenshot({ path: `${shots}/scene-0-${who}.png` });
};

/** What a playthrough may change, to put back after. */
const noted = (/** @type {Page} */ gm, /** @type {string} */ user) => gm.evaluate(([id, keys]) => {
  const g = /** @type {any} */ (game);
  const ids = (/** @type {any} */ c) => c.map((/** @type {any} */ x) => x.id);
  return {
    kept: Object.fromEntries(keys.map((k) => [k, g.settings.get("sots-extras", k)])),
    scene: g.scenes.active?.id ?? null,
    character: g.users.get(id).character?.id ?? null,
    combats: ids(g.combats),
    left: ids(g.combats.filter((/** @type {any} */ c) => c.started || !c.getFlag("sots-extras", "import"))),
    messages: ids(g.messages),
    tokens: g.scenes.contents.flatMap((/** @type {any} */ x) => ids(x.tokens)),
    foes: g.actors.filter((/** @type {any} */ a) => a.type === "npc").map((/** @type {any} */ a) => ({ _id: a.id, resources: a.toObject().system.resources, effects: ids(a.effects), refreshed: a.getFlag("sots-extras", "foe")?.refreshed ?? false, given: a.getFlag("sots-extras", "foe")?.given ?? null })),
  };
}, /** @type {const} */ ([user, KEPT]));

/**
 * @param {Page} gm
 * @param {Page} player
 * @param {Awaited<ReturnType<typeof noted>>} was
 * @param {string} user the player's
 */
async function putBack(gm, player, was, user) {
  await player.evaluate(async () => {
    const F = /** @type {any} */ (foundry);
    for (const t of [.../** @type {any} */ (game).user.targets]) t.setTarget(false, { releaseOthers: false });
    for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DialogV2) await app.close();
  });
  await gm.evaluate(async ([before, id]) => {
    const g = /** @type {any} */ (game);
    const F = /** @type {any} */ (foundry);
    const ids = (/** @type {any} */ c) => c.map((/** @type {any} */ x) => x.id);
    for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DialogV2) await app.close();
    await g.users.get(id).update({ character: before.character });
    for (const c of [...g.combats]) if (!before.combats.includes(c.id)) await c.delete();
    // a book the world had keeps its foes as they were: their tokens are the actors themselves
    for (const { _id, resources, effects, refreshed, given } of before.foes) {
      const foe = g.actors.get(_id);
      if (!foe) continue;
      const made = ids(foe.effects).filter((/** @type {string} */ e) => !effects.includes(e));
      if (made.length) await foe.deleteEmbeddedDocuments("ActiveEffect", made);
      await foe.update({ "system.resources": resources });
      // its tokens go to the party once, so it has them to give again
      if ((foe.getFlag("sots-extras", "foe")?.refreshed ?? false) !== refreshed) await foe.setFlag("sots-extras", "foe", { refreshed, given });
    }
    // the foes and the hero the fights put on the scenes the world had
    for (const x of g.scenes) {
      const made = x.tokens.map((/** @type {any} */ t) => t.id).filter((/** @type {string} */ t) => !before.tokens.includes(t));
      if (made.length) await x.deleteEmbeddedDocuments("Token", made);
    }
  }, /** @type {const} */ ([was, user]));
  // what that took off the foes floats off their tokens on both seats, once each has heard of it
  await player.waitForFunction((foes) => foes.every((f) => /** @type {any} */ (game).actors.get(f._id)?.effects.every((/** @type {any} */ e) => f.effects.includes(e.id)) ?? true), was.foes);
  for (const page of [gm, player]) await stillCanvas(page);
  await gm.evaluate(async (before) => {
    const g = /** @type {any} */ (game);
    if (before.scene) await g.scenes.get(before.scene)?.activate();
    // a card deleted while another seat still slides it in breaks core's notification
    await new Promise((r) => {
      setTimeout(r, 600);
    });
    for (const m of g.messages.filter((/** @type {any} */ x) => !before.messages.includes(x.id))) await m.delete();
    for (const [k, v] of Object.entries(before.kept)) await g.settings.set("sots-extras", k, v);
  }, was);
  await gm.evaluate(async (name) => {
    for (const a of /** @type {any} */ (game).actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
  }, HERO);
}

/**
 * The adventure on the scene screen, its scenes, and who plays it: the first
 * hero is the player's, with the points its fights and the beats' asks take.
 * @param {Page} gm
 * @param {string} user the player's
 * @param {Adventure} what
 */
const setUp = (gm, user, { adventure, heroes = [] }) => gm.evaluate(async ([id, key, wanted, sure, name]) => {
  const g = /** @type {any} */ (game);
  const load = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/${file}`, location.href).href);
  const { idOf } = await load("rules/ask-test.mjs");
  const { tableAsks } = await load("adventure/question.mjs");
  const book = g.journal.find((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure") === key);
  const list = g.modules.get("sots-extras").api.scenesOf(book);
  const pcs = wanted.map((x) => g.actors.find((/** @type {any} */ a) => a.type === "pc" && a.getFlag("sots-extras", "import")?.id === x));
  if (!pcs.length) {
    // the book has no heroes of its own: one of the table's, whose abilities the system fills in after it is made
    const made = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc" });
    for (let i = 0; i < 100 && made.items.size < 35; i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
    pcs.push(made);
  }
  const [pc] = pcs;
  await pc.update({ [`ownership.${id}`]: 3 });
  await g.users.get(id).update({ character: pc.id });
  const scenes = list.map((/** @type {any} */ s) => {
    const scene = g.scenes.get(s.scene);
    const saved = g.combats.filter((/** @type {any} */ c) => c.scene?.id === s.scene && c.combatants.some((/** @type {any} */ x) => x.actor?.type === "npc")).length;
    return {
      n: s.n,
      beats: s.sections.map((/** @type {any} */ x) => ({ id: x.id, place: x.place, either: x.either, out: x.out, asks: x.asks.map((/** @type {any} */ a) => ({ id: a.id, kind: a.kind, ready: Boolean(a.keys.length && (a.kind === "points" || a.kind === "buy" || a.difficulty)) })) })),
      clues: s.sections.flatMap((/** @type {any} */ x) => x.clues.map((/** @type {any} */ c) => ({ id: c.id, fact: c.fact ?? "", meant: c.meant ?? [] }))),
      questions: tableAsks(scene).length,
      rooms: scene.getFlag("sots-extras", "picture")?.src ? s.sections.filter((/** @type {any} */ x) => x.spot).length : 0,
      // the import saves each of a scene's fights; foes who stand there with none make one
      fights: saved || Number(s.foes.length > 0),
    };
  });
  const asked = new Set(list.flatMap((/** @type {any} */ s) => s.sections.flatMap((/** @type {any} */ x) => x.asks.flatMap((/** @type {any} */ a) => a.keys))));
  // Health and Morale are the hero's own tracks, and stay as they are
  for (const item of pc.items.filter((/** @type {any} */ i) => String(i.type).endsWith("Ability") && !i.system.linkToResource && asked.has(idOf(i)))) await item.update({ "system.max": 15, "system.rating": 15, "system.pool": 15 });
  const pool = sure * scenes.reduce((/** @type {number} */ sum, /** @type {any} */ s) => sum + Number(s.fights), 0);
  await pc.items.find((/** @type {any} */ i) => i.name === "Warfare").update({ "system.rating": pool, "system.pool": pool });
  const { DashboardApp } = await load("dashboard/dashboard.mjs");
  // another book's adventure may be in the world too
  const dashboard = new DashboardApp();
  await dashboard.runAdventure(book.id);
  await dashboard.render({ force: true });
  return { heroes: pcs.map((/** @type {any} */ a) => ({ id: String(a.id), name: String(a.name) })), scenes: /** @type {import("./play.mjs").Played[]} */ (scenes) };
}, /** @type {const} */ ([user, adventure, heroes, SURE, HERO]));

/**
 * Plays an adventure from its first scene to its last on both seats, and
 * checks its end: every scene visited, every clue its finder's but for those
 * anyone sees, every foe's tokens the party's.
 * @param {{gm: Page, player: Page, steps: import("./steps.mjs").Steps}} table
 * @param {Adventure} what
 * @param {How} [how]
 * @returns {Promise<{free: number, shown: number}>} free: how many of its clues anyone sees; shown: the handouts and lines it showed
 */
export async function playThrough({ gm, player, steps }, what, { bands = false, opening, bring } = {}) {
  // each scene on both seats, for review beside the design (local only)
  const shots = `aia-tmp/shots/play-${what.adventure}`;
  fs.mkdirSync(shots, { recursive: true });
  const user = await player.evaluate(() => String(/** @type {any} */ (game).user.id));
  const was = await noted(gm, user);
  /** @type {(() => Promise<void>)|undefined} */
  let back;
  try {
    expect(was.left, "no fight left over from another session, but those an import saved").toEqual([]);
    // Foundry opens a player with no character on their own settings
    await player.evaluate(() => Promise.all([.../** @type {any} */ (foundry).applications.instances.values()].filter((app) => app.document?.documentName === "User").map((app) => app.close())));
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "dashboard", {}));
    await bring?.();
    const { heroes, scenes } = await setUp(gm, user, what);
    back = await asParty(gm, heroes.map((h) => h.id));
    expect(scenes.map((s) => s.n), "the title scene first, then the book's").toEqual([...Array(what.scenes).keys()]);
    expect(await placesTwice(gm), "no scene has a place twice").toEqual([]);
    const blank = await gm.evaluate((key) => (/** @type {any} */ (game).journal.find((/** @type {any} */ j) => j.getFlag("sots-extras", "adventure") === key)?.getFlag("sots-extras", "rewards")?.rows ?? []).filter((/** @type {any} */ r) => !r.n).length, what.adventure);
    expect(blank, "every reward at its end has its number").toBe(0);
    const played = playScenes({ gm, player, steps }, heroes[0], scenes, { opening: opening ?? asked(shots), shots, bands });

    let free = 0;
    steps.step("the end: every scene visited, every clue its finder's, every token the party's", async () => {
      const end = await gm.evaluate(([ids, key]) => {
        const g = /** @type {any} */ (game);
        const progress = /** @type {any} */ (Object.values(g.settings.get("sots-extras", "dashboard")).find((/** @type {any} */ x) => x?.visited));
        const isClue = (/** @type {any} */ x) => x.type === "sots-extras.clue";
        return {
          visited: [...progress.visited].sort((x, y) => Number(x) - Number(y)),
          clues: Object.keys(progress.found).length,
          free: g.items.filter((/** @type {any} */ x) => isClue(x) && x.system.book === key && x.system.general && !x.system.meant.length && (x.system.key || x.id) in progress.found).length,
          own: ids.reduce((sum, id) => sum + Number(g.actors.get(id).items.filter(isClue).length), 0),
        };
      }, /** @type {const} */ ([heroes.map((h) => h.id), what.adventure]));
      expect(end).toEqual({ visited: scenes.map((s) => s.n), clues: played.clues, free: end.free, own: played.clues - end.free });
      expect(played.fights).toBe(scenes.reduce((sum, s) => sum + s.fights, 0));
      expect(await tokensNow(gm)).toBe(played.refresh);
      free = end.free;
    }, { whole: true });
    await steps.play();
    return { free, shown: played.shown };
  } finally {
    await back?.();
    await putBack(gm, player, was, user);
  }
}

/**
 * The tests of a book, or a site, with several adventures: it comes in once,
 * each adventure is played on its own, and it leaves. A world that holds it
 * already is left alone, and plays nothing.
 * @param {typeof import("./fixtures.mjs").test} it the fixtures' own
 * @param {{id: string, name: string, bring: (gm: Page) => Promise<void>, clear?: (gm: Page) => Promise<void>}} book bring: imports it; clear: deletes what the books' cleanup leaves of it
 * @param {Adventure[]} adventures
 */
export function playEach(it, { id, name, bring, clear }, adventures) {
  /** @type {Record<string, unknown>|null} */
  let was = null;
  it.beforeAll(async ({ seats }) => {
    it.setTimeout(LONG);
    const gm = seats.gm.page;
    const has = await gm.evaluate((book) => /** @type {any} */ (game).journal.some((/** @type {any} */ j) => j.getFlag("sots-extras", "import")?.book === book), id);
    it.skip(has, "the world holds it: this takes it out");
    was = await gm.evaluate((keys) => Object.fromEntries(keys.map((k) => [k, /** @type {any} */ (game).settings.get("sots-extras", k)])), KEPT);
    await bring(gm);
  });
  it.afterAll(async ({ seats }) => {
    if (!was) return;
    it.setTimeout(LONG);
    // Foundry deletes no scene cleanly while it still draws one
    for (const seat of [seats.gm, seats.player]) await drawn(seat.page);
    await cleanup(seats.gm.page, id);
    await clear?.(seats.gm.page);
    await seats.gm.page.evaluate(async (kept) => {
      for (const [k, v] of Object.entries(kept)) await /** @type {any} */ (game).settings.set("sots-extras", k, v);
    }, was);
  });
  for (const [i, what] of adventures.entries()) {
    it(`${name}, adventure ${i + 1}, plays from its first scene to its last`, async ({ gm, player, steps }) => {
      it.setTimeout(LONG);
      await playThrough({ gm, player, steps }, what);
    });
  }
}
