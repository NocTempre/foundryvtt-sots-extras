/**
 * The hero sheet's dots take the colour of what they count: an ability's
 * group colour, the palette's for the tracks, and the Health circles darken
 * band by band in the palette's own shades, and Corruption stands apart from
 * its group. A style the GM puts in use redraws an open sheet. What it made
 * is deleted after.
 */
import { expect, test } from "./fixtures.mjs";

const NAME = "sots-extras dots check";

/**
 * A computed style of the first element a selector finds in the open hero sheet.
 * @param {import("@playwright/test").Page} page
 * @param {string} selector
 * @param {string} prop
 */
const styleOf = (page, selector, prop) =>
  page.evaluate(([sel, p]) => {
    const el = document.querySelector(`.sots-extras.sots-hero:not(.sots-foe) ${sel}`);
    return el ? getComputedStyle(el).getPropertyValue(p) : "none";
  }, /** @type {const} */ ([selector, prop]));

/** @param {string} hex */
const rgb = (hex) => `rgb(${[1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;

test("the hero sheet's dots are coloured by what they count", async ({ gm }) => {
  const id = await gm.evaluate(async (name) => {
    const g = /** @type {any} */ (game);
    for (const a of g.actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
    const pc = await /** @type {any} */ (foundry.documents.Actor).create({ name, type: "pc" });
    await pc.sheet.render({ force: true });
    return pc.id;
  }, NAME);
  const was = await gm.evaluate(async () => {
    const { getTable } = await import(new URL("/modules/sots-extras/scripts/rules/table-store.mjs", location.href).href);
    return { style: /** @type {any} */ (game).settings.get("sots-extras", "style"), bands: getTable("healthBands") };
  });
  try {
    // the bands have no seed (they come with the user's book), so the spec sets edges of its own
    await gm.evaluate(async () => {
      const { getTable } = await import(new URL("/modules/sots-extras/scripts/rules/table-store.mjs", location.href).href);
      const { setTable } = await import(new URL("/modules/sots-extras/scripts/rules/rules.mjs", location.href).href);
      const rows = getTable("healthBands").map((/** @type {any} */ r, /** @type {number} */ i) => ({ ...r, edge: [null, 2, 5, 9][i] }));
      await setTable("healthBands", rows);
    });
    const sheet = gm.locator(".sots-extras.sots-hero:not(.sots-foe)");
    // a new hero gets the sheet's abilities, or takes them from the toolbar
    await expect(sheet.locator(".sots-track").first()).toBeVisible();
    if (await sheet.locator("[data-action=addAbilities]").count()) await sheet.locator("[data-action=addAbilities]").click();
    // Health and Morale are the only tracks: Corruption is an ability, in its group
    await expect(sheet.locator(".sots-track")).toHaveCount(2);
    const colors = await gm.evaluate(async (pcId) => {
      const pc = /** @type {any} */ (game).actors.get(pcId);
      const item = (/** @type {string} */ n) => pc.items.find((/** @type {any} */ i) => i.name === n);
      await item("Charm").update({ "system.rating": 1, "system.pool": 1 });
      await item("Corruption").update({ "system.rating": 1, "system.pool": 1 });
      await item("Health").update({ "system.rating": 8, "system.pool": 8 });
      const { groupColor } = await import(new URL("/modules/sots-extras/scripts/sheet/ability-groups.mjs", location.href).href);
      const { paletteColor } = await import(new URL("/modules/sots-extras/scripts/rules/table-store.mjs", location.href).href);
      return { social: groupColor("Social"), health: paletteColor("health"), corruption: paletteColor("corruption"), shades: [1, 2, 3].map((n) => paletteColor(`health${n}`)) };
    }, id);
    expect(colors.social && colors.health, "the seeds give every colour").toBeTruthy();

    // an ability's dot takes its group's colour
    await expect.poll(() => styleOf(gm, '[data-category="Social"] .sots-pip.filled', "background-color")).toBe(rgb(colors.social));
    // the Health circle the track is on takes the palette's Health colour while unharmed, darker in a band below
    await expect.poll(() => styleOf(gm, ".sots-track .sots-tpip.current", "background-color")).toBe(rgb(colors.health));
    const bands = await sheet.locator(".sots-track").first().locator(".sots-tpip").evaluateAll((els) => els.map((e) => e.getAttribute("data-band")));
    expect(new Set(bands).size, "each band the spec set has its circles").toBe(4);
    for (const [i, shade] of colors.shades.entries()) await expect.poll(() => styleOf(gm, `.sots-track .sots-tpip.held[data-band="${i + 1}"]`, "background-color")).toBe(rgb(shade));
    await expect.poll(() => styleOf(gm, '[data-category="Sorcerer"] .sots-pip.filled', "background-color")).toBe(rgb(colors.corruption));

    // with the game-icons module on, the group and the track carry the icons the tables name
    if (await gm.evaluate(() => Boolean(/** @type {any} */ (game).modules.get("game-icons-net")?.active))) {
      const icon = await gm.evaluate(async () => {
        const { getTable, paletteIcon } = await import(new URL("/modules/sots-extras/scripts/rules/table-store.mjs", location.href).href);
        return { social: getTable("abilityGroups").find((/** @type {any} */ r) => r.name === "Social")?.icon, health: paletteIcon("health") };
      });
      await expect.poll(() => styleOf(gm, '[data-category="Social"] .sots-grouptitle .sots-extras-icon', "--sots-extras-icon")).toContain(`${icon.social}.svg`);
      await expect.poll(() => styleOf(gm, ".sots-track .sots-label .sots-extras-icon", "--sots-extras-icon")).toContain(`${icon.health}.svg`);
    }
    await sheet.screenshot({ path: "aia-tmp/shots/sheet-dots.png" });

    // a style with another Health, put in use, redraws the open sheet
    await gm.evaluate(async (name) => {
      const { lookOf, useStyle, writeStyle } = await import(new URL("/modules/sots-extras/scripts/style/style-doc.mjs", location.href).href);
      const look = lookOf("");
      await useStyle(await writeStyle({ ...look, values: { ...look.values, health: "#00aa00" } }, { name, from: "" }));
    }, NAME);
    await expect.poll(() => styleOf(gm, ".sots-track .sots-tpip.current", "background-color")).toBe("rgb(0, 170, 0)");
  } finally {
    await gm.evaluate(async ({ pcId, name, style, bands }) => {
      const g = /** @type {any} */ (game);
      const { setTable } = await import(new URL("/modules/sots-extras/scripts/rules/rules.mjs", location.href).href);
      await setTable("healthBands", bands);
      await g.settings.set("sots-extras", "style", style);
      for (const made of g.tables.filter((/** @type {any} */ x) => x.name === name)) await made.delete();
      await g.actors.get(pcId)?.delete();
    }, { pcId: id, name: NAME, ...was });
  }
});
