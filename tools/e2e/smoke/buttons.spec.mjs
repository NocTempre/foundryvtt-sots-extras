/**
 * The smoke, a standard every build passes: every button of every window is
 * pressed, as the GM and as a player, and neither console says a warning or an
 * error.
 *
 * It presses what deletes and resets too, so it empties the world it runs in:
 * SMOKE_WORLD names it, by its id, and in any other it stops. One window is
 * `npm run smoke -- -g "hero, as the player"`. aia-tmp/smoke holds a picture of
 * each window, report.md, which lists every press and what was said, and a log
 * that grows with each press: a run that is cut off leaves all three.
 */
import fs from "node:fs";
import path from "node:path";
import { expect, test } from "../fixtures.mjs";
import { stageFight } from "../fight-stage.mjs";
import { makeAdventure } from "../made.mjs";
import { makeSheet } from "../made-sheet.mjs";
import { blocked, ownOf, unnamed } from "../seat.mjs";
import { NAME, makeWindowDocs } from "../windows.mjs";
import { keepIn } from "./keep-in.mjs";
import { named, pressAll } from "./press.mjs";
import { makeOccasions, startPursuit } from "./occasions.mjs";
import { makeRich } from "./rich.mjs";
import { EVERY, LITERAL, keepRun, kept, report } from "./report.mjs";
import { OUT } from "./start.mjs";
import { keepWorld, noteBreaks, stopImport, watchWrites } from "./world.mjs";

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {{gm: import("../fixtures.mjs").Seat, player: import("../fixtures.mjs").Seat}} Seats */
/** @typedef {import("./report.mjs").Staged} Staged */
/** @typedef {{ids: import("../windows.mjs").Ids, back: () => Promise<string[]>}} World back: puts it all as it was made, and says what would not */

/** How long one window may take, and what is kept of that to end in good order. */
const LONGEST = 1_800_000;
const ENDING = 120_000;
/** What is known is written down this often, in thousandths of a second, and at once when a console spoke. */
const OFTEN = 5000;
/** The buttons to press, by what the report calls them: any part of `window: button, left`, several with a bar between. None: all. */
const NAMED = (process.env.SMOKE_BUTTONS ?? "").split("|").map((x) => x.trim().toLowerCase()).filter(Boolean);
const HERO = { min: 0, value: 6, max: 8 };

/** Puts a seat's own view back, which no document keeps: the stage, the drawer it opens with, the pen put away, and the module's first group of tools. */
const lookAnew = async (/** @type {Page} */ page) => {
  // resting on a fighter's row as the fight goes, the pointer breaks Foundry's tracker
  await page.mouse.move(0, 0);
  await page.evaluate(async () => {
    const g = /** @type {any} */ (game);
    const screen = /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard");
    await screen?.setView("stage");
    const pane = g.user.isGM && !g.combat?.started ? "clues" : "";
    if (screen && screen.pane !== pane) await screen.togglePane(pane);
    // with it on, the screen shows other buttons
    const pen = () => screen?.element?.querySelector(".sots-stage-pen[aria-pressed=true]");
    pen()?.click();
    for (let i = 0; i < 100 && pen(); i++) {
      await new Promise((r) => {
        setTimeout(r, 20);
      });
    }
    const w = /** @type {any} */ (globalThis);
    if (w.canvas.ready && w.ui.controls.controls.sotsScreen) await w.ui.controls.activate({ control: "sotsScreen", tool: "stage" });
  });
};

/**
 * The chat cards a seat still shows long after their messages went, taken off
 * once told. Foundry folds a card away before it goes, which a window nobody
 * sees does not draw: this one comes to the front, and what folds is done.
 */
const strays = async (/** @type {Page} */ page) => {
  await page.bringToFront();
  return page.evaluate(async () => {
    const { messages } = /** @type {any} */ (game);
    const left = () => [.../** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll("#chat [data-message-id]"))].filter((el) => {
      const id = el.dataset.messageId;
      return !messages.has(id);
    });
    for (let i = 0; i < 100 && left().length; i++) {
      for (const el of left()) for (const fold of el.getAnimations()) fold.finish();
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
    return left().map((el) => {
      el.remove();
      return el.textContent.trim().replaceAll(/\s+/gu, " ").slice(0, 60);
    });
  });
};

/** Ends an import, closes every window of both seats, and puts their views back. */
async function clear(/** @type {Seats} */ { gm, player }) {
  await stopImport(gm.page);
  for (const { page } of [player, gm]) {
    // the last window may have turned the screen to the map, or put it away
    await lookAnew(page);
    await page.evaluate(async () => {
      const open = [.../** @type {any} */ (foundry).applications.instances.values()].filter((app) => app.hasFrame);
      // one that asks before it closes goes unanswered
      await Promise.race([Promise.allSettled(open.map((app) => app.close({ animate: false }))), new Promise((r) => {
        setTimeout(r, 500);
      })]);
      for (const t of /** @type {any} */ (game).user.targets) t.setTarget(false, { releaseOthers: false });
    });
  }
}

/** Loads the player's page anew. */
async function rejoin(/** @type {Page} */ player) {
  await player.reload();
  await player.waitForFunction(() => {
    const w = /** @type {any} */ (globalThis);
    return w.game?.ready && (w.canvas?.ready || !w.game.scenes.viewed);
  }, null, { timeout: 120_000 });
}

/** The player's pages that were loaded with an empty chat. */
const fresh = /** @type {WeakSet<Page>} */ (new WeakSet());

/** Empties the world and puts the module's settings at their start. */
async function wipe(/** @type {Seats} */ seats) {
  const { gm, player } = seats;
  const world = await gm.page.evaluate(() => /** @type {any} */ (game).world.id);
  if (!ownOf("SMOKE_WORLD") || ownOf("SMOKE_WORLD") !== world) blocked("the smoke empties the world it runs in: set SMOKE_WORLD to the id of a throwaway world, and run that one");
  await clear(seats);
  await gm.page.evaluate(async () => {
    const g = /** @type {any} */ (game);
    for (const c of g.combats.contents) await c.delete();
    // each seat draws its tokens again without their turn marks: core breaks if the scene goes first
    await new Promise((r) => {
      setTimeout(r, 1000);
    });
    await g.scenes.active?.update({ active: false });
  });
  for (const { page } of [gm, player]) {
    await page.waitForFunction(() => {
      const c = /** @type {any} */ (globalThis).canvas;
      return !c.loading && (!c.scene || c.ready);
    });
  }
  await gm.page.evaluate(async () => {
    const g = /** @type {any} */ (game);
    for (const all of [g.messages, g.scenes, g.items, g.actors, g.journal, g.tables, g.macros, g.playlists, g.cards, g.folders]) await all.documentClass.deleteDocuments([], { deleteAll: true });
    for (const pack of g.packs.filter((/** @type {any} */ p) => p.metadata.packageType === "world")) await pack.deleteCompendium();
    for (const s of [...g.settings.settings.values()].filter((x) => x.namespace === "sots-extras" && x.default !== undefined && x.key !== "gumshoePresetVersion")) await g.settings.set(s.namespace, s.key, s.default);
  });
  expect.soft(await strays(gm.page), "cards the GM's seat still shows of messages that are gone").toEqual([]);
  // Foundry 14.371's own: where the oldest message a joining player's chat loads is hidden from them, the log keeps its id once it is
  // deleted, and draws the cards after it twice; loaded anew it does not
  // once it was, no older message is hidden from it any more
  if (!fresh.has(player.page) || (await strays(player.page)).length) await rejoin(player.page);
  fresh.add(player.page);
  await gm.page.bringToFront();
}

/** What a world put back must hold besides what `keepWorld` keeps: what an import or a drop leaves. */
const besides = (/** @type {Page} */ gm) => gm.evaluate(() => {
  const g = /** @type {any} */ (game);
  const packs = g.packs.filter((/** @type {any} */ p) => p.metadata.packageType === "world").map((/** @type {any} */ p) => `${p.collection} ${p.index.size}`);
  return JSON.stringify([packs.sort(), ...["macros", "playlists", "cards"].map((k) => g[k].map((/** @type {any} */ d) => d.id).sort())]);
});

/** @type {WeakMap<Page, {key: string, besides: string, world: World}>} the world a GM's page made last */
const standing = new WeakMap();

/**
 * A world for a window: the last one, where it was made alike and is truly as it was made, or a new one.
 * @param {Seats} seats
 * @param {Staged} on
 * @param {(line: string) => void} log
 * @returns {Promise<World>}
 */
async function worldFor(seats, on, log) {
  const from = Date.now();
  const { at, ...rest } = on;
  const key = JSON.stringify(rest);
  const gm = seats.gm.page;
  const last = standing.get(gm);
  standing.delete(gm);
  if (last?.key === key) {
    await clear(seats);
    const left = await last.world.back().catch((/** @type {unknown} */ error) => [String(error).split("\n")[0] ?? ""]);
    if (await besides(gm) !== last.besides) left.push("a compendium, macro, playlist or card more or less");
    if (!left.length) {
      await gm.evaluate(() => /** @type {any} */ (game).messages.documentClass.deleteDocuments([], { deleteAll: true }));
      for (const page of [seats.player.page, gm]) if ((await strays(page)).length) left.push("cards of messages that are gone");
    }
    if (!left.length) {
      standing.set(gm, last);
      log(`the last window's world, put back in ${Date.now() - from} ms`);
      return { ...last.world, ids: { ...last.world.ids, at } };
    }
    log(`a new world, since the last one did not go back: ${left.join(", ")}`);
  }
  const world = await stage(seats, on);
  standing.set(gm, { key, besides: await besides(gm), world });
  log(`world made in ${Date.now() - from} ms`);
  return world;
}

/** Keeps a made-up blank sheet on the server, for every seat to fill in copies of. */
async function keepBlank(/** @type {Page} */ gm) {
  const file = path.join(OUT, "blank.pdf");
  await makeSheet(file);
  await gm.evaluate(async (bytes) => {
    const [{ blankIn }, { saveSheet, shareSheets }] = await Promise.all(["sheet-read", "sheet-keep"].map((name) => import(new URL(`/modules/sots-extras/scripts/importer/${name}.mjs`, location.href).href)));
    const page = await blankIn(new File([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))], "Example sheet.pdf", { type: "application/pdf" }));
    if (!page) throw new Error("the made-up sheet was not known for one");
    await saveSheet("Example sheet", page);
    await shareSheets(true);
  }, fs.readFileSync(file, "base64"));
}

/**
 * A world with something for every button: two heroes, one the player's with
 * one of everything (rich.mjs), a ghost, two foes, a party, an adventure of
 * two scenes with clues, and rules of our own.
 * @param {Seats} seats
 * @param {Staged} on
 * @returns {Promise<World>}
 */
async function stage(seats, { fight = false, pursuit, option, bare = false, blank = false, at }) {
  const [gm, player] = [seats.gm.page, seats.player.page];
  await wipe(seats);
  const { actors } = await stageFight(gm, player, NAME, [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { "Warfare": 8, "Athletics": 8, "Sorcery": 6, "Sway": 8, "Preparedness": 8, "Charm": 2, "Vigilance": 1, "Forgotten Lore": 2, "Corruption": 2 }, system: { resources: { health: HERO, morale: HERO } }, flags: { "sots-extras": { sheet: {
      wealth: 3,
      best: [{ id: "b0", text: "A made-up best thing" }, { id: "b1", text: "Another made-up one" }],
      buckets: [{ id: "t0", name: "Example pile", value: 1, max: 3 }],
      allegiances: [{ id: "a0", name: "Example guild", side: "for", rating: 2, pool: 1 }, { id: "a1", name: "Example rivals", side: "against", rating: 1, pool: 1 }],
    } } }, items: [{ name: "Example blade", type: "weapon" }, { name: "Example lamp", type: "equipment" }] },
    { key: "other", name: "Other", type: "pc", abilities: { Warfare: 4, Charm: 1 } },
    { key: "foe", name: "foe", type: "npc", system: { stats: { hitThreshold: 4, armor: 2 }, resources: { health: { min: -12, value: 30, max: 30 }, morale: { min: -12, value: 12, max: 12 } } }, flags: { "sots-extras": { foe: { pools: [{ id: "p", name: "Example pool", value: 4, max: 4 }] } } }, items: [
      ...["warfare", "sorcery", "sway"].map((ability) => ({ name: `Example ${ability}`, type: "sots-extras.ability", system: { kind: "attack", ability } })),
      { name: "Example power", type: "sots-extras.ability", system: { kind: "special", cost: 1 } },
    ] },
    { key: "second", name: "second foe", type: "npc" },
  ]);
  await makeWindowDocs(gm);
  await gm.evaluate(async ([hero, other]) => {
    const g = /** @type {any} */ (game);
    const { makeParty } = await import(new URL("/modules/sots-extras/scripts/party.mjs", location.href).href);
    const party = await makeParty([hero, other]);
    await g.settings.set("sots-extras", "party", party.id);
    await party.setFlag("sots-extras", "pools", [{ id: "refresh", value: 3, max: 6 }]);
  }, /** @type {const} */ ([actors.hero, actors.other]));
  /** @type {string[]} */
  let scenes = [];
  if (!fight) {
    ({ scenes } = await makeAdventure(gm, `${NAME} adventure`, bare ? [] : [
      { n: 1, title: "Example quay", clues: [{ key: "one", ability: "vigilance" }, { key: "two" }] },
      { n: 2, title: "Example market", clues: [{ key: "three" }] },
    ]));
    await gm.evaluate(async (id) => {
      const g = /** @type {any} */ (game);
      for (const c of g.combats.contents) await c.delete();
      await new Promise((r) => {
        setTimeout(r, 1000);
      });
      // the fight's own scene is one of an adventure too
      if (!id) await g.scenes.documentClass.deleteDocuments([], { deleteAll: true });
      await g.scenes.get(id)?.activate();
    }, scenes[0] ?? "");
    if (scenes[0]) for (const page of [gm, player]) await page.waitForFunction((id) => /** @type {any} */ (globalThis).canvas.ready && /** @type {any} */ (globalThis).canvas.scene?.id === id, scenes[0]);
  }
  await makeRich(gm, { hero: actors.hero, other: actors.other });
  await makeOccasions(gm, { hero: actors.hero, other: actors.other, foe: actors.foe, second: actors.second }, scenes);
  if (pursuit) await startPursuit(gm, pursuit);
  if (blank) await keepBlank(gm);
  if (option) await gm.evaluate((key) => /** @type {any} */ (game).settings.set("sots-extras", key, true), option);
  await gm.waitForTimeout(500);
  return { ids: { hero: actors.hero, foe: actors.foe, at }, back: await keepWorld(gm, player) };
}

for (const [window, { open, is = [], player, ...rest }] of Object.entries(EVERY)) {
  const { fight, pursuit, option, bare, blank, at } = rest;
  const on = { fight, pursuit, option, bare, blank, at };
  for (const who of /** @type {("gm"|"player")[]} */ (player ? ["gm", "player"] : ["gm"])) {
    test(`every button: ${window}, as the ${who === "gm" ? "GM" : "player"}`, async ({ seats }) => {
      test.setTimeout(LONGEST);
      const until = Date.now() + LONGEST - ENDING;
      const seat = seats[who];
      const from = Object.values(seats).map((s) => s.problems.length);
      const file = path.join(OUT, `${window}-${who}`);
      const earlier = kept().find((run) => run.window === window && run.seat === who);
      const only = NAMED.length ? named(earlier?.ways, (says) => NAMED.some((x) => says.toLowerCase().includes(x))) : undefined;
      test.skip(only?.length === 0, "no earlier run in aia-tmp/smoke came to such a button here: press the whole window for it");
      fs.rmSync(`${file}.log`, { force: true });
      const log = (/** @type {string} */ line) => {
        fs.appendFileSync(`${file}.log`, `${unnamed(line)}\n`);
      };
      const free = Object.values(seats).map((s) => keepIn(s, log));
      const quiet = Object.values(seats).map((s) => noteBreaks(s.page, log));
      const elsewhere = new Set(Object.values(EVERY).flatMap((w) => w.is ?? []).filter((cls) => !is.includes(cls)));
      // a window that came up in an earlier turn of this run was pressed there, but for the one this turn is for
      const before = new Set(Object.values(EVERY).slice(0, Object.keys(EVERY).indexOf(window)).flatMap((w) => w.is ?? []));
      const own = is.filter((cls) => !before.has(cls));
      const pressed = kept().filter((r) => r.seat === who && r.from === process.env.SMOKE_FROM).flatMap((r) => r.done).filter((id) => !own.includes(id.split(/[ |]/u)[1] ?? ""));
      try {
        const world = { now: await worldFor(seats, on, log) };
        let shots = 0;
        const keep = (/** @type {Awaited<ReturnType<typeof pressAll>>} */ sofar) => {
          keepRun(`${file}.json`, { window, seat: who, from: process.env.SMOKE_FROM, ...sofar }, only && earlier);
        };
        let keptAt = Date.now();
        const got = await pressAll({
          seat, seats: Object.values(seats), literal: LITERAL, until, only, pressed: only ? [] : pressed,
          note: (sofar, p) => {
            log(`${new Date().toISOString()} ${p.ms} ms, ${p.how}${p.byMouse ? "" : ", covered"}${p.restless ? `, still moving: ${p.restless}` : ""} | ${p.on} | ${p.button}${p.said.map((x) => `\n    ${x}`).join("")}`);
            if (Date.now() - keptAt < OFTEN && !p.said.length) return;
            keep(sofar());
            keptAt = Date.now();
          },
          mine: (cls) => !elsewhere.has(cls),
          mark: async () => ({ of: world.now, back: await keepWorld(seats.gm.page, seats.player.page) }),
          open: async (at) => {
            // kept of a world that was made anew since
            if (at && at.of !== world.now) return false;
            const start = Date.now();
            // putting the world back ends its fight: a pointer left on a fighter's row then breaks Foundry's tracker
            for (const s of Object.values(seats)) await s.page.mouse.move(0, 0);
            for (const s of Object.values(seats)) await s.page.evaluate(watchWrites);
            const left = await (at ?? world.now).back().catch((/** @type {unknown} */ error) => [String(error).split("\n")[0] ?? ""]);
            if (left.length && at) {
              log(`what was kept on the way did not come back: ${left.join(", ")}`);
              return false;
            }
            if (left.length) {
              log(`made anew, since this did not go back: ${left.join(", ")}`);
              standing.delete(seats.gm.page);
              Object.assign(world, { now: await worldFor(seats, on, log) });
            }
            await seat.page.bringToFront();
            await lookAnew(seat.page);
            await seat.page.evaluate(open, world.now.ids);
            log(`put back${at ? " as kept on the way" : ""} and opened in ${Date.now() - start} ms`);
            return true;
          },
          seen: async () => {
            await seat.page.screenshot({ path: path.join(OUT, `${window}-${who}-${++shots}.png`) });
          },
        });
        keep(got);
        // all of it may have been pressed in an earlier window's turn
        if (!pressed.length) expect.soft(got.presses.length, "buttons were pressed").toBeGreaterThan(0);
        expect.soft(Object.keys(got.windows), "windows that came up").not.toEqual([]);
        expect.soft(got.presses.filter((p) => p.said.length).map((p) => `${p.on}: ${p.button}, ${p.how}: ${p.said.join("; ")}`), "what the console said after a press").toEqual([]);
        expect.soft(Object.values(seats).flatMap((s, i) => s.problems.slice(from[i]).map((p) => `${s.name}: ${p}`)), "all the console said, making the world ready too").toEqual([]);
        expect.soft(got.waiting, "buttons still to press when the time was up").toEqual([]);
        // in a whole run a later window may still bring them: the last test asks
        if (!process.env.SMOKE_WHOLE) expect.soft(got.left.map(({ says }) => says), "buttons that were gone before they could be pressed").toEqual([]);
      } finally {
        report(kept());
        for (const stop of quiet) stop();
        for (const done of free) await done();
      }
    });
  }
}
