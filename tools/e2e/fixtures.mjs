/**
 * The `gm` and `player` seats every spec takes, joined once per worker. A test
 * fails on any page error, console error or console warning it caused: a clean
 * console is part of every pass.
 */
import { test as base, expect } from "@playwright/test";
import { machine, openSeat } from "./seat.mjs";

/** @typedef {Awaited<ReturnType<typeof openSeat>>} Seat */
/** @typedef {{gm: import("@playwright/test").Page, player: import("@playwright/test").Page}} TestSeats */
/** @typedef {{seats: {gm: Seat, player: Seat}}} WorkerSeats */

/**
 * Core draws a scene's tokens on after the scene is gone, and breaks: no test
 * starts or ends while either seat's canvas is still drawing.
 * @param {{gm: Seat, player: Seat}} seats
 */
const drawn = (seats) => Promise.all([seats.gm, seats.player].map((s) => s.page.waitForFunction(() => !(/** @type {any} */ (globalThis).canvas?.loading))));

/** @type {import("@playwright/test").Fixtures<TestSeats, WorkerSeats, import("@playwright/test").PlaywrightTestArgs & import("@playwright/test").PlaywrightTestOptions, import("@playwright/test").PlaywrightWorkerArgs & import("@playwright/test").PlaywrightWorkerOptions>} */
const fixtures = {
  seats: [async ({ browser }, use) => {
    const m = machine();
    const gm = await openSeat(browser, { name: "gm", user: m.gm });
    const player = await openSeat(browser, { name: "player", user: m.player }).catch(async (e) => { await gm.close(); throw e; });
    await use({ gm, player });
    await player.close();
    await gm.close();
  }, { scope: "worker" }],
  gm: async ({ seats }, use) => {
    await drawn(seats);
    const from = seats.gm.problems.length;
    const chat = await seats.gm.page.evaluate(() => /** @type {any} */ (game).messages.map((/** @type {any} */ m) => m.id));
    await use(seats.gm.page);
    // the system reports a card whose actor is gone on every later load: a test leaves none behind
    await seats.gm.page.evaluate(async (had) => {
      const left = /** @type {any} */ (game).messages.filter((/** @type {any} */ m) => !had.includes(m.id)).map((/** @type {any} */ m) => m.id);
      if (left.length) await /** @type {any} */ (foundry).documents.ChatMessage.deleteDocuments(left);
    }, chat);
    await drawn(seats);
    expect(seats.gm.problems.slice(from), "what the gm seat logged").toEqual([]);
  },
  player: async ({ seats }, use) => {
    await drawn(seats);
    const from = seats.player.problems.length;
    await use(seats.player.page);
    await drawn(seats);
    expect(seats.player.problems.slice(from), "what the player seat logged").toEqual([]);
  },
};

export const test = base.extend(fixtures);
export { expect };
