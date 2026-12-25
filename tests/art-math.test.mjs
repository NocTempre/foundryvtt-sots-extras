import { test } from "node:test";
import assert from "node:assert/strict";
import { follow, stemOf, typeless } from "../scripts/sheet/art-math.mjs";
import { hash } from "../scripts/hash.mjs";
import { isMarkOf, mark } from "../scripts/importer/report-math.mjs";

const AT = "worlds/one/sots-extras/core-art1";

void test("a picture is told by its name, whatever its type or its cut", () => {
  assert.equal(stemOf(`${AT}.webp?v=12`), AT);
  assert.equal(stemOf(`${AT}.PNG`), AT);
});

void test("a picture that is gone is followed to the file that took its place, in any text", () => {
  const files = [`${AT}.avif`, "worlds/one/sots-extras/portraits/a.webp"];
  assert.equal(follow(`<img src=\\"${AT}.webp\\">, ${AT}.webp?v=1`, files), `<img src=\\"${AT}.avif\\">, ${AT}.avif?v=1`);
  assert.equal(follow("worlds/one/sots-extras/portraits/a.png", files), "worlds/one/sots-extras/portraits/a.webp");
});

void test("a picture that is there, one with nothing in its place and one from elsewhere stay as they are", () => {
  const same = `${AT}.webp ${AT}0.webp icons/svg/book.svg worlds/one/maps/core-art1.webp`;
  assert.equal(follow(same, [`${AT}.webp`, `${AT}.avif`]), same);
});

void test("an import knows its own picture by another type, and no other picture by it", () => {
  assert.equal(typeless(`"${AT}.webp"`), `"${AT}"`);
  assert.equal(mark(`${AT}.webp`), mark(`${AT}.avif`));
  assert.notEqual(mark(`${AT}.webp`), mark(`${AT}2.webp`));
  assert.notEqual(mark("icons/svg/book.svg"), mark("icons/svg/book.webp"));
});

void test("a mark 2026.12.23 left on a picture is still that picture's, and no other's", () => {
  const old = hash(JSON.stringify(`${AT}.webp`));
  assert.ok(isMarkOf(old, `${AT}.webp`));
  assert.ok(!isMarkOf(old, `${AT}2.webp`));
  assert.ok(isMarkOf(mark(`${AT}.webp`), `${AT}.avif`));
});
