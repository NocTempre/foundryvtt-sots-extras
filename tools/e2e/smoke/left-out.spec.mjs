/** Asked once every window had its turn: was anything left out? Of a run of one window, or of some buttons, it is not asked. */
import { expect, test } from "../fixtures.mjs";
import { gone, kept, never, report } from "./report.mjs";

test("no window and no button was left out", () => {
  const runs = kept();
  report(runs);
  test.skip(!process.env.SMOKE_WHOLE, "only a whole smoke comes to every button");
  expect.soft(never(runs), "never pressed by either seat").toEqual([]);
  expect.soft(runs.flatMap((r) => gone(r, runs).map((s) => `${r.window}, ${r.seat}: ${s}`)), "gone before they could be pressed").toEqual([]);
});
