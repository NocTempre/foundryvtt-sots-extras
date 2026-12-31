/**
 * The GUMSHOE system is tailored for SotS: the world uses the module's preset,
 * the rules of other GUMSHOE games are off, and the system's compendia for
 * other games sit in one folder while the generic ones stay in the system's
 * folders. The undo puts every compendium back where the system filed it.
 */
import { expect, test } from "./fixtures.mjs";

const readState = () => {
  const s = (/** @type {string} */ key) => game.settings?.get("investigator", /** @type {any} */ (key));
  const packs = [...(game.packs ?? [])].filter((p) => p.collection.startsWith("investigator."));
  const ours = (/** @type {any} */ p) => p.folder?.getFlag("sots-extras", "otherGamesFolder") === true;
  return {
    preset: s("systemPreset"),
    combatAbilities: s("combatAbilities"),
    on: ["useStabilityRules", "useSanityRules", "useBonds", "useTrauma", "useNetworkContacts", "useCards", "useMwStyleAbilities", "useLethalityAndAutofire", "useWoundStatusEffects"].filter((k) => s(k) !== false),
    turnPassing: s("useTurnPassingInitiative"),
    pcStats: Object.values(/** @type {any} */ (s("pcStats")) ?? {}).map((st) => st.name),
    kept: packs.filter((p) => !ours(p)).map((p) => p.metadata.name).sort((x, y) => (x < y ? -1 : Number(x > y))),
    folded: packs.filter(ours).length,
    all: packs.length,
    placement: Object.fromEntries(packs.map((p) => [p.collection, p.folder?.id ?? null])),
  };
};

/**
 * Runs the module's own configure (forced) or restore in the page.
 * @param {import("@playwright/test").Page} page
 * @param {"configure"|"restore"} verb
 */
const call = (page, verb) => page.evaluate((v) => {
  const api = /** @type {any} */ (game.modules?.get("sots-extras"))?.api;
  return api.gumshoe[v](v === "configure" ? { force: true } : undefined);
}, verb);

test("a new world asks its GM nothing about another game", async ({ gm }) => {
  await expect.poll(() => gm.evaluate(() => game.settings?.get("investigator", "systemPreset"))).toBe("sotsExtrasPreset");
  await expect(gm.locator("dialog.application[open]")).toHaveCount(0);
});

test("the world runs on the SotS preset with other games' rules off and their compendia folded away", async ({ gm, player }) => {
  await call(gm, "configure");
  const state = await gm.evaluate(readState);
  expect(state).toMatchObject({
    preset: "sotsExtrasPreset",
    combatAbilities: ["Warfare", "Sway", "Sorcery"],
    on: [],
    turnPassing: true,
    pcStats: ["Health Threshold", "Armor", "Morale Threshold", "Grit"],
    kept: ["missingAbilitiesNote", "opponentAbilities", "srdAbilities", "srdWeapons"],
  });
  expect(state.folded).toBe(state.all - 4);
  await expect.poll(() => player.evaluate(() => game.settings?.get("investigator", "systemPreset"))).toBe("sotsExtrasPreset");
});

test("the undo puts the compendia back where they were", async ({ gm }) => {
  await call(gm, "restore");
  const before = (await gm.evaluate(readState)).placement;
  expect((await gm.evaluate(readState)).folded).toBe(0);
  await call(gm, "configure");
  expect((await gm.evaluate(readState)).folded).toBeGreaterThan(0);
  await call(gm, "restore");
  expect((await gm.evaluate(readState)).placement).toEqual(before);
  await call(gm, "configure");
});

test("what the system shows for other games is off the screen while its rule is off", async ({ gm }) => {
  const seen = () => gm.evaluate(() => {
    const all = /** @type {any} */ (globalThis).CONFIG.statusEffects;
    return ["surprised", "exhausted", "hurt", "seriouslyWounded"].filter((id) => all[id] && all[id].hud !== false);
  });
  expect(await seen()).toEqual([]);
  // the buttons as Foundry has them, whichever of its groups is open
  expect(await gm.evaluate(() => Object.keys(/** @type {any} */ (globalThis).ui.controls.controls.tokens.tools).filter((n) => n.startsWith("investigator")))).toEqual([]);
  const types = async () => {
    await gm.evaluate(() => {
      void /** @type {any} */ (globalThis).Item.implementation.createDialog();
    });
    const dialog = gm.locator("dialog.application[open]");
    const values = await dialog.locator("select[name=type] option").evaluateAll((all) => all.map((o) => /** @type {HTMLOptionElement} */ (o).value));
    await dialog.locator("[data-action=close]").first().click();
    await expect(dialog).toHaveCount(0);
    return values;
  };
  const offered = await types();
  expect(offered).toEqual(expect.arrayContaining(["generalAbility", "weapon", "equipment"]));
  expect(offered.filter((v) => ["bond", "networkContact", "card", "pillarOfSanity", "sourceOfStability", "dedicatedPool"].includes(v))).toEqual([]);
  // a rule the GM turns on has its icon and its type back
  const set = (/** @type {boolean} */ on) => gm.evaluate(async (v) => {
    for (const key of ["useBonds", "useWoundStatusEffects"]) await game.settings?.set("investigator", /** @type {any} */ (key), /** @type {any} */ (v));
  }, on);
  await set(true);
  try {
    expect(await seen()).toEqual(["hurt", "seriouslyWounded"]);
    expect(await types()).toContain("bond");
  } finally {
    await set(false);
  }
});
