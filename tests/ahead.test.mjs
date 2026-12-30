/** Work begun ahead of its turn (scripts/importer/ahead.mjs). */
import assert from "node:assert/strict";
import { test } from "node:test";
import { ahead, byPage } from "../scripts/importer/ahead.mjs";

/** Work that ends when told to. */
function held() {
  /** @type {Record<string, () => void>} */
  const end = {};
  /** @type {string[]} */
  const begun = [];
  const begin = (/** @type {string} */ key) => {
    begun.push(key);
    return new Promise((/** @type {(key: string) => void} */ resolve) => {
      end[key] = () => {
        resolve(key);
      };
    });
  };
  return { begin, begun, end };
}

void test("so many are under way at once, each begun once, and each comes when it is asked for", async () => {
  const { begin, begun, end } = held();
  const list = ahead(["a", "b", "c", "d"], 2, begin);
  const a = list.get("a");
  assert.deepEqual(begun, ["a", "b"]);
  // the second is done first, and still waits its turn
  end.b();
  end.a();
  assert.equal(await a, "a");
  assert.equal(await list.get("b"), "b");
  assert.deepEqual(begun, ["a", "b", "c"]);
  end.c();
  await list.rest();
});

void test("one passed over is not begun, and one not on the list is begun as it is asked for", () => {
  const { begin, begun } = held();
  const list = ahead(["a", "b", "c", "d"], 1, begin);
  void list.get("c");
  void list.get("other");
  assert.deepEqual(begun, ["c", "other"]);
});

void test("a fault is told when its own is asked for, and the rest is waited for", async () => {
  const list = ahead(["a", "b", "c"], 3, (key) => (key === "b" ? Promise.reject(new Error("broke")) : Promise.resolve(key)));
  assert.equal(await list.get("a"), "a");
  await assert.rejects(list.get("b"), /broke/u);
  assert.equal((await list.rest()).length, 1);
});

void test("work on one page waits for the work before it there, and goes on after a fault", async () => {
  const { begin, begun, end } = held();
  const run = byPage();
  const first = run([1, 2], () => begin("first"));
  const second = run([2], () => begin("second"));
  const other = run([3], () => begin("other"));
  await new Promise((go) => {
    setTimeout(go);
  });
  assert.deepEqual(begun, ["first", "other"]);
  end.first();
  await first;
  await new Promise((go) => {
    setTimeout(go);
  });
  assert.deepEqual(begun, ["first", "other", "second"]);
  end.second();
  end.other();
  await Promise.all([second, other]);
  await assert.rejects(run([4], () => Promise.reject(new Error("broke"))), /broke/u);
  assert.equal(await run([4], () => Promise.resolve("on")), "on");
});
