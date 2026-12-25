/** The designer filled in by hand, as one types an imported Profession or Ancestry over. */
import { expect } from "@playwright/test";

/** @typedef {import("@playwright/test").Locator} Locator */

/**
 * Types an origin into its designer and saves it.
 * @param {ReturnType<typeof import("./hands.mjs").hands>} hands
 * @param {Locator} form the designer
 * @param {any} system what the item is to hold; what is not in the world by hand is dropped in
 */
export async function design({ type, drop }, form, system) {
  const count = (/** @type {string} */ css, /** @type {number} */ n) => expect(form.locator(css)).toHaveCount(n);
  if (await form.locator("[name=kind]").inputValue() !== system.kind) await type(form.locator("[name=kind]"), system.kind);
  await count("[data-own]", system.kind === "ancestry" ? 1 : 0);
  let n = 0;
  for (const [i, link] of system.abilities.entries()) {
    const own = system.kind === "ancestry" && link.includes(".");
    if (link.includes(".")) await drop(form.locator(".sots-design-made"), { type: "Item", uuid: link });
    else await form.locator("[name='grant.new']").selectOption(link);
    if (!own) await count("[data-grant]", ++n);
    const stands = form.locator(own ? "[name='own.stands']" : `[name='grant.${n - 1}.stands']`);
    if (system.stands[i]) await type(stands, system.stands[i]);
  }
  for (const [i, key] of system.social.entries()) {
    await form.locator("select[name=social]").selectOption(key);
    await count("[data-list=social]", i + 1);
  }
  for (const [i, key] of system.forbidden.entries()) {
    await form.locator("select[name=forbidden]").selectOption(key);
    await count("[data-list=forbidden]", i + 1);
  }
  for (const [i, uuid] of system.attacks.entries()) {
    await drop(form.locator(".sots-design-made"), { type: "Item", uuid });
    await count("[data-list=attacks]", i + 1);
  }
  for (const [i, uuid] of system.factions.entries()) {
    await drop(form.locator(".sots-design-made"), { type: "JournalEntry", uuid });
    await count("[data-list=factions]", i + 1);
  }
  for (const [i, p] of system.pieces.entries()) {
    await form.locator(`[data-action=addPiece][data-is=${p.is}]`).click();
    await count("[data-piece]", i + 1);
    await type(form.locator(`[name='piece.${i}.text']`), p.text);
    if (p.is === "spend" && p.cost !== null) await type(form.locator(`[name='piece.${i}.cost']`), p.cost);
    if (p.is === "swap") for (const [at, side] of ["gone", "taken"].entries()) await form.locator(`[name='piece.${i}.${side}']`).selectOption(p.abilities[at]);
  }
  for (const key of ["armor", "lifestyle", "note"]) if (system[key]) await type(form.locator(`[name=${key}]`), system[key]);
  if (system.ref) await drop(form.locator(".sots-design-made"), { type: "JournalEntryPage", uuid: system.ref });
  await form.locator("button[type=submit]").click();
}
