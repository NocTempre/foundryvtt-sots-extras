import assert from "node:assert/strict";
import test from "node:test";
import { hostRank, movedRanks } from "../scripts/rules/fate-math.mjs";

const HAS = [{ id: "a", kind: "general", name: "Rope work", rating: 5 }, { id: "b", kind: "general", name: "Lamp care", rating: 0 }, { id: "c", kind: "investigative", name: "Gossip", rating: 2 }];

void test("ranks move between abilities of one kind", () => {
  assert.deepEqual(movedRanks(HAS, [{ from: "a", to: "b", points: "3" }, { from: "b", to: "a", points: 1 }]), { changed: [{ id: "a", by: -2 }, { id: "b", by: 2 }], short: "" });
  assert.deepEqual(movedRanks(HAS, [{ from: "a", to: "c", points: 1 }, { from: "a", to: "a", points: 1 }, { from: "", to: "b", points: 1 }, { from: "a", to: "b", points: "" }]), { changed: [], short: "" });
  assert.equal(movedRanks(HAS, [{ from: "a", to: "b", points: 6 }]).short, "Rope work");
});

void test("a ghost keeps its own ranks from body to body", () => {
  assert.deepEqual(hostRank({ life: 8, given: 5, body: 2, pool: 6 }), { rating: 5, pool: 5 });
  // the next body: the points of the last one do not come along
  assert.deepEqual(hostRank({ life: 8, given: 5, body: "", pool: 5 }), { rating: 3, pool: 3 });
  assert.deepEqual(hostRank({ life: 2, given: 4, body: 1, pool: 0 }), { rating: 1, pool: 1 });
});
