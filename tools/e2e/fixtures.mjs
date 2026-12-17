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
    const from = seats.gm.problems.length;
    await use(seats.gm.page);
    expect(seats.gm.problems.slice(from), "what the gm seat logged").toEqual([]);
  },
  player: async ({ seats }, use) => {
    const from = seats.player.problems.length;
    await use(seats.player.page);
    expect(seats.player.problems.slice(from), "what the player seat logged").toEqual([]);
  },
};

export const test = base.extend(fixtures);
export { expect };
