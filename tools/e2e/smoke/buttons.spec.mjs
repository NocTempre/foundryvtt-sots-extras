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
import { blocked } from "../seat.mjs";
import { NAME, OTHERS, WINDOWS, makeWindowDocs } from "../windows.mjs";
import { pressAll } from "./press.mjs";
import { OUT } from "./start.mjs";

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {{gm: import("../fixtures.mjs").Seat, player: import("../fixtures.mjs").Seat}} Seats */
/** @typedef {Awaited<ReturnType<typeof pressAll>> & {window: string, seat: string}} Kept */

const EVERY = /** @type {Record<string, import("../windows.mjs").Opens & {fight?: boolean}>} */ ({ ...WINDOWS, ...OTHERS });
/** How long one window may take, and what is kept of that to end in good order. */
const LONGEST = 1_800_000;
const ENDING = 120_000;
/** The report is written anew after this many presses. */
const OFTEN = 10;
const HERO = { min: 0, value: 6, max: 8 };

/** The module's templates and scripts, as text. */
const SOURCE = ["scripts", "templates"].flatMap((dir) => fs.readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => /\.(?:mjs|hbs)$/u.test(f)).map((f) => fs.readFileSync(path.join(dir, f), "utf8"))).join("\n");
const LITERAL = [...new Set([...SOURCE.matchAll(/\b(?:data-)?(?<name>[a-z-]+)="(?<value>[^"{}$<>]+)"/gu)].map((m) => `${m[1]}=${m[2]}`))];
/** What marks a button that no window's list of actions names: on a card, in a menu, in a part drawn by hand. */
const MARKS = [...new Set([...SOURCE.matchAll(/<button\b[^>]*?\sdata-(?<name>[a-z-]+)/gu)].map((m) => m[1]).filter((n) => !/^(?:action|tooltip)/u.test(n)))];

/** Empties the world and puts the module's settings at their start. */
async function wipe(/** @type {Seats} */ { gm, player }) {
  const world = await gm.page.evaluate(() => /** @type {any} */ (game).world.id);
  if (!process.env.SMOKE_WORLD || process.env.SMOKE_WORLD !== world) blocked("the smoke empties the world it runs in: set SMOKE_WORLD to the id of a throwaway world, and run that one");
  for (const { page } of [player, gm]) {
    await page.evaluate(async () => {
      const open = [.../** @type {any} */ (foundry).applications.instances.values()].filter((app) => app.hasFrame);
      // one that asks before it closes goes unanswered
      await Promise.race([Promise.allSettled(open.map((app) => app.close({ animate: false }))), new Promise((r) => {
        setTimeout(r, 500);
      })]);
      for (const t of /** @type {any} */ (game).user.targets) t.setTarget(false, { releaseOthers: false });
    });
  }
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
}

/**
 * A world with something for every button: two heroes, one the player's, two
 * foes, a party, an adventure of two scenes with clues, and rules of our own.
 * @param {Seats} seats
 * @param {boolean} fight whether the fight goes on, or the adventure's first scene is up
 */
async function stage(seats, fight) {
  const [gm, player] = [seats.gm.page, seats.player.page];
  await wipe(seats);
  const { actors } = await stageFight(gm, player, NAME, [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 8, Athletics: 8, Sorcery: 6, Sway: 8, Preparedness: 8, Charm: 2, Vigilance: 1, Corruption: 2 }, system: { resources: { health: HERO, morale: HERO } }, flags: { "sots-extras": { sheet: {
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
  if (!fight) {
    const { scenes } = await makeAdventure(gm, `${NAME} adventure`, [
      { n: 1, title: "Example quay", clues: [{ key: "one", ability: "vigilance" }, { key: "two" }] },
      { n: 2, title: "Example market", clues: [{ key: "three" }] },
    ]);
    await gm.evaluate(async (id) => {
      const g = /** @type {any} */ (game);
      for (const c of g.combats.contents) await c.delete();
      await new Promise((r) => {
        setTimeout(r, 1000);
      });
      await g.scenes.get(id).activate();
    }, scenes[0]);
    for (const page of [gm, player]) await page.waitForFunction((id) => /** @type {any} */ (globalThis).canvas.ready && /** @type {any} */ (globalThis).canvas.scene?.id === id, scenes[0]);
  }
  return { hero: actors.hero, foe: actors.foe };
}

/** Whether what the windows open on is still in the world after what was pressed. */
const whole = (/** @type {Page} */ page, /** @type {string[]} */ ids) => page.evaluate(([name, all]) => {
  const g = /** @type {any} */ (game);
  return all.every((id) => g.actors.has(id)) && ["clue", "attack", "owlfolk"].every((x) => g.items.getName(`${name} ${x}`)) && g.journal.getName(`${name} journal`) && g.actors.some((/** @type {any} */ a) => a.type === "party") && Boolean(g.scenes.active);
}, /** @type {const} */ ([NAME, ids]));

/** Lets nothing a button does leave the game: a page of the web, a file asked for, a file saved. */
function keepIn(/** @type {Page} */ page) {
  const away = (/** @type {Page} */ other) => {
    void other.close();
  };
  const saved = (/** @type {import("@playwright/test").Download} */ file) => {
    void file.cancel();
  };
  // listened to, no window of the system's opens
  const asked = () => undefined;
  const stay = (/** @type {import("@playwright/test").Dialog} */ dialog) => {
    void dialog.dismiss();
  };
  page.context().on("page", away);
  page.on("download", saved);
  page.on("filechooser", asked);
  page.on("dialog", stay);
  return () => {
    page.context().off("page", away);
    page.off("download", saved);
    page.off("filechooser", asked);
    page.off("dialog", stay);
  };
}

const kept = () => fs.readdirSync(OUT).filter((f) => f.endsWith(".json")).map((f) => /** @type {Kept} */ (JSON.parse(fs.readFileSync(path.join(OUT, f), "utf8"))));

/** What no press came to, on either seat. */
function never(/** @type {Kept[]} */ runs) {
  const all = (/** @type {"windows"|"pressed"} */ of, /** @type {string} */ cls) => new Set(runs.flatMap((r) => r[of][cls] ?? []));
  const seen = new Set(runs.flatMap((r) => Object.keys(r.windows)));
  const marks = new Set(runs.flatMap((r) => r.marks.map((m) => m.split("=")[0])));
  return [
    ...[...new Set(Object.values(EVERY).flatMap((w) => w.is ?? []))].filter((cls) => !seen.has(cls)).map((cls) => `${cls}: never on the screen`),
    ...[...seen].flatMap((cls) => [...all("windows", cls)].filter((a) => !all("pressed", cls).has(a)).map((a) => `${cls}: ${a}`)),
    ...MARKS.filter((m) => !marks.has(m)).map((m) => `a button marked data-${m}`),
  ];
}

/** Writes all that was pressed as one table, what went wrong first. */
function report(/** @type {Kept[]} */ runs) {
  const cell = (/** @type {string} */ s) => s.replaceAll("|", "\\|").replaceAll(/\s+/gu, " ");
  const rows = runs.flatMap((r) => r.presses.map((p) => ({ ...p, from: `${r.window}, ${r.seat}` })));
  const bad = rows.filter((p) => p.said.length);
  const table = (/** @type {typeof rows} */ list) => ["| Window | On | Button | Mouse | Console |", "| --- | --- | --- | --- | --- |", ...list.map((p) => `| ${[p.from, p.on, p.button, p.byMouse ? p.how : `${p.how}, covered`, p.said.join("; ") || "clean"].map(cell).join(" | ")} |`)];
  const list = (/** @type {string} */ title, /** @type {string[]} */ lines) => [`## ${title}: ${lines.length}`, "", ...lines.map((l) => `- ${cell(l)}`), ""];
  fs.writeFileSync(path.join(OUT, "report.md"), [
    "# Every button pressed", "", `${rows.length} presses on ${new Set(rows.map((p) => p.on)).size} windows, cards and menus; ${bad.length} said something.`, "",
    "## What the console said", "", ...table(bad), "",
    ...list("Said while a window opened or closed", runs.flatMap((r) => r.said.map((s) => `${r.window}, ${r.seat}: ${s}`))),
    ...list("Never pressed", never(runs)),
    ...list("Gone before it could be pressed", runs.flatMap((r) => r.left.map((s) => `${r.window}, ${r.seat}: ${s}`))),
    ...list("Still to press when it was last written", runs.flatMap((r) => r.waiting.map((s) => `${r.window}, ${r.seat}: ${s}`))),
    ...list("Only ever greyed out", runs.flatMap((r) => r.greyed.map((s) => `${r.window}, ${r.seat}: ${s}`))),
    "## Every press", "", ...table(rows), "",
  ].join("\n"));
}

for (const [window, { open, is = [], player, fight = false }] of Object.entries(EVERY)) {
  for (const who of /** @type {("gm"|"player")[]} */ (player ? ["gm", "player"] : ["gm"])) {
    test(`every button: ${window}, as the ${who === "gm" ? "GM" : "player"}`, async ({ seats }) => {
      test.setTimeout(LONGEST);
      const until = Date.now() + LONGEST - ENDING;
      const seat = seats[who];
      const from = Object.values(seats).map((s) => s.problems.length);
      const free = Object.values(seats).map((s) => keepIn(s.page));
      const elsewhere = new Set(Object.values(EVERY).flatMap((w) => w.is ?? []).filter((cls) => !is.includes(cls)));
      try {
        const world = new Map(Object.entries(await stage(seats, fight)));
        const ids = () => ({ hero: world.get("hero") ?? "", foe: world.get("foe") ?? "" });
        let shots = 0;
        const file = path.join(OUT, `${window}-${who}`);
        fs.rmSync(`${file}.log`, { force: true });
        const keep = (/** @type {Awaited<ReturnType<typeof pressAll>>} */ sofar) => {
          fs.writeFileSync(`${file}.json`, JSON.stringify({ window, seat: who, ...sofar }));
          report(kept());
        };
        let n = 0;
        const got = await pressAll({
          seat, seats: Object.values(seats), literal: LITERAL, until,
          note: (sofar, p) => {
            n += 1;
            fs.appendFileSync(`${file}.log`, `${new Date().toISOString()} ${p.ms} ms, ${p.how}${p.byMouse ? "" : ", covered"}${p.restless ? `, still moving: ${p.restless}` : ""} | ${p.on} | ${p.button}${p.said.map((x) => `\n    ${x}`).join("")}\n`);
            if (n % OFTEN === 0 || p.said.length) keep(sofar());
          },
          mine: (cls) => !elsewhere.has(cls),
          open: async () => {
            const goesOn = fight ? await seat.page.evaluate(() => Boolean(/** @type {any} */ (game).combat?.started)) : true;
            if (!goesOn || !(await whole(seat.page, Object.values(ids())))) for (const [key, id] of Object.entries(await stage(seats, fight))) world.set(key, id);
            await seat.page.evaluate(open, ids());
          },
          seen: async () => {
            await seat.page.screenshot({ path: path.join(OUT, `${window}-${who}-${++shots}.png`) });
          },
        });
        keep(got);
        expect.soft(got.presses.length, "buttons were pressed").toBeGreaterThan(0);
        expect.soft(got.presses.filter((p) => p.said.length).map((p) => `${p.on}: ${p.button}, ${p.how}: ${p.said.join("; ")}`), "what the console said after a press").toEqual([]);
        expect.soft(Object.values(seats).flatMap((s, i) => s.problems.slice(from[i]).map((p) => `${s.name}: ${p}`)), "all the console said, making the world ready too").toEqual([]);
        expect.soft(got.waiting, "buttons still to press when the time was up").toEqual([]);
        expect.soft(got.left, "buttons that were gone before they could be pressed").toEqual([]);
      } finally {
        for (const done of free) done();
      }
    });
  }
}

test("no window and no button was left out", () => {
  const runs = kept();
  report(runs);
  expect(never(runs), "never pressed by either seat").toEqual([]);
});
