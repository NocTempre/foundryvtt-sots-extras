import { test } from "node:test";
import assert from "node:assert/strict";
import { ciede2000, difference } from "../scripts/style/color-math.mjs";

const BLACK = { r: 0, g: 0, b: 0 };
const WHITE = { r: 1, g: 1, b: 1 };

void test("the difference of two colours is CIEDE2000's", () => {
  // published test pairs (Sharma, Wu and Dalal, 2005)
  const pairs = /** @type {const} */ ([
    [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
    [[50, 2.5, 0], [73, 25, -18], 27.1492],
    [[50, 2.5, 0], [50, 0, -2.5], 4.3065],
    [[2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514], 0.9082],
    [[22.7233, 20.0904, -46.694], [23.0331, 14.973, -42.5619], 2.0373],
    [[90.8027, -2.0831, 1.441], [91.1528, -1.6435, 0.0447], 1.4441],
  ]);
  for (const [one, two, want] of pairs) assert.ok(Math.abs(ciede2000([...one], [...two]) - want) < 0.0001, String(want));
});

void test("a colour differs from itself by nothing, black from white by all, to every reader", () => {
  assert.deepEqual(difference(WHITE, WHITE), { all: 0, blind: 0 });
  assert.deepEqual(difference(BLACK, WHITE), { all: 100, blind: 100 });
});

void test("red and green of one depth look alike to some readers only", () => {
  const { all, blind } = difference({ r: 0.35, g: 0.12, b: 0.03 }, { r: 0.12, g: 0.21, b: 0.03 });
  assert.ok(all > 25 && blind < 10, `${all} ${blind}`);
});
