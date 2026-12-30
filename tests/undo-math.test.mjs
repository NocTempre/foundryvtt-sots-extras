import { test } from "node:test";
import assert from "node:assert/strict";
import { asNow, before, updateTo, written } from "../scripts/rules/undo-math.mjs";

const GONE = "(gone)";
const flags = (/** @type {any} */ mine) => ({ system: { pool: 8 }, flags: { mine } });
const hero = () => flags({ lasting: { morale: 1 }, pools: [{ id: "a", name: "Tokens", value: 3 }, { id: "b", name: "Luck", value: 1 }, { id: "c", name: "Rope", value: 0 }], none: null });

/** Every kind of write an action makes, with the paths it writes to. */
const WRITES = /** @type {Record<string, [string[], (x: any) => void]>} */ ({
  "a number": [["system.pool"], (x) => { x.system.pool = 2; }],
  "a number that was not there": [["flags.mine.lasting.health"], (x) => { x.flags.mine.lasting.health = 1; }],
  "a value in something that was not there": [["flags.mine.wards.w1.left"], (x) => { x.flags.mine.wards = { w1: { left: 0 } }; }],
  "a value taken away": [["flags.mine.lasting"], (x) => { delete x.flags.mine.lasting; }],
  "nothing, where it was null": [["flags.mine.none"], (x) => { delete x.flags.mine.none; }],
  "a group of values": [["flags.mine.lasting"], (x) => { x.flags.mine.lasting = { health: 2, morale: 3 }; }],
  "a number in an entry of a list": [["flags.mine.pools"], (x) => { Object.assign(x.flags.mine.pools[1], { value: 9, held: 2 }); }],
  "entries out, in and changed": [["flags.mine.pools"], (x) => { x.flags.mine.pools = [{ id: "d", name: "New", value: 1 }, { id: "b", name: "Luck", value: 5 }]; }],
  "a list in another order": [["flags.mine.pools"], (x) => { x.flags.mine.pools.reverse(); }],
  "the first entry of a list": [["flags.mine.other"], (x) => { x.flags.mine.other = [{ id: "z", value: 1 }]; }],
  "a plain list": [["flags.mine.tags"], (x) => { x.flags.mine.tags = ["one", "two"]; }],
});

/** @returns {[any, any[]]} what stands after a write, and its record */
function act(/** @type {any} */ source, /** @type {string} */ name) {
  const [paths, write] = WRITES[name];
  const after = structuredClone(source);
  write(after);
  // as a flag on a message stores it
  return [after, JSON.parse(JSON.stringify(written(source, after, paths)))];
}

void test("an Undo leaves everything exactly as it was before", () => {
  for (const name of Object.keys(WRITES)) {
    const [after, changes] = act(hero(), name);
    assert.notDeepEqual(after, hero(), name);
    assert.deepEqual(before(after, changes), hero(), name);
  }
});

void test("two actions on one record go back to before the first", () => {
  const [one, first] = act(hero(), "entries out, in and changed");
  const [two, second] = act(one, "a number in an entry of a list");
  assert.deepEqual(before(two, [...first, ...second]), hero());
});

void test("what others changed since stays, and what the action changed goes back whatever came since", () => {
  const [after, changes] = act(hero(), "a number in an entry of a list");
  after.system.pool = 1;
  after.flags.mine.pools[0].value = 7;
  after.flags.mine.pools[1].value = 20;
  const want = hero();
  want.system.pool = 1;
  want.flags.mine.pools[0].value = 7;
  assert.deepEqual(before(after, changes), want);

  const [ward, woven] = act(hero(), "a value in something that was not there");
  ward.flags.mine.wards.w2 = { left: 3 };
  assert.deepEqual(before(ward, woven).flags.mine.wards, { w2: { left: 3 } });
});

void test("two Undos of the same value in any order each put back their own before", () => {
  const write = (/** @type {any} */ x, /** @type {number} */ n) => flags({ ...x.flags.mine, n });
  const zero = flags({ n: 10 });
  const [one, two] = [write(zero, 6), write(zero, 4)];
  const [first, second] = [written(zero, one, ["flags.mine.n"]), written(one, two, ["flags.mine.n"])];
  assert.equal(before(before(two, second), first).flags.mine.n, 10);
  assert.equal(before(two, first).flags.mine.n, 10);
  assert.equal(before(before(two, first), second).flags.mine.n, 6);
});

void test("what was in something gone since stays gone", () => {
  const start = hero();
  const after = structuredClone(start);
  after.flags.mine.lasting.morale = 4;
  const changes = written(start, after, ["flags.mine.lasting.morale"]);
  delete after.flags.mine.lasting;
  assert.deepEqual(before(after, changes), after);
  const [row, edits] = act(start, "a number in an entry of a list");
  row.flags.mine.pools.splice(1, 1);
  assert.deepEqual(before(row, edits), row);
});

void test("an update says only what differs, and takes away what is to go", () => {
  const from = { a: 1, b: { c: 1, d: 2 }, e: [1] };
  assert.deepEqual(updateTo(from, { a: 1, b: { c: 1 }, e: [2] }, () => GONE), { b: { d: GONE }, e: [2] });
  assert.deepEqual(updateTo(from, from, () => GONE), {});
});

void test("a value read before a write nobody waits for goes back as well, with what came around it", () => {
  const start = flags({});
  const kept = [asNow(start, "flags.mine.lasting.health"), asNow(start, "system.pool")];
  assert.deepEqual(before({ system: { pool: 1 }, flags: { mine: { lasting: { health: 2 } } } }, kept), start);
});
