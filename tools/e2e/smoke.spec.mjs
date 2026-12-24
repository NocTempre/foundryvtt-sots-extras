/**
 * The smoke: both seats load a GUMSHOE world with sots-extras active, and
 * neither logged an error or a warning while loading.
 */
import { expect, test } from "./fixtures.mjs";

test("both seats load the world with the module active and a clean console", async ({ seats, gm, player }) => {
  for (const page of [gm, player]) {
    const state = await page.evaluate(() => ({ system: game.system?.id, active: Boolean([...(game.modules ?? [])].find((m) => m.id === "sots-extras")?.active) }));
    expect(state).toEqual({ system: "investigator", active: true });
  }
  expect(seats.gm.problems, "what the gm seat logged while loading").toEqual([]);
  expect(seats.player.problems, "what the player seat logged while loading").toEqual([]);
});
