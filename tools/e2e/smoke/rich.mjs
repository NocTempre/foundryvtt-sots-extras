/**
 * What the smoke gives its made-up world so that every button has something to
 * stand for: each rules value set, a few rows in the tables, and a hero with
 * one of everything a sheet draws a button for. All of it is invented.
 */
import { RULES } from "../../../scripts/rules/schema.mjs";
import { NAME } from "../windows.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const TEXTS = /** @type {Record<string, string>} */ ({ generalDamage: "1d6", allyLifestyle: "Example plain life", refreshTokens: "2" });
const bands = (/** @type {string} */ what) => [{ name: `Example ${what}` }, { name: `Example worn ${what}`, edge: 0, penalty: 1 }, { name: `Example torn ${what}`, edge: 6, penalty: 2 }, { name: `Example lost ${what}`, edge: 11 }];

/** Every value an automation reads, so that none is off: a Difficulty is 4, anything else 2. */
const VALUES = {
  ...Object.fromEntries(RULES.map(({ key, text }) => [key, text ? (TEXTS[key] ?? "Example") : 2 + 2 * Number(key.endsWith("Test"))])),
  bestBonus: 1,
  tables: {
    difficulty: [{ n: 3, name: "Mild", example: "Example words." }, { n: 4, name: "Fair" }],
    healthBands: bands("skin"),
    moraleBands: bands("nerve"),
    lifestyle: [{ name: "Example thin life", cost: 1, repute: -2 }, { name: "Example plain life", cost: 2, repute: 0 }, { name: "Example fine life", cost: 3, repute: 2 }],
    fees: [{ name: "Example back room", cost: 2 }],
    languages: [{ name: "Example cant", text: "Made-up words." }, { name: "Example hymns", ranks: 2, ability: "Forgotten Lore" }],
    sorcerySources: [{ name: "Example well", text: "Made-up words." }],
    ranges: [["Example nose", 1], ["Example room", 10], ["Example street", 40], ["Example field", 100], ["Example sky", null]].map(([name, distance]) => ({ name, distance })),
    wards: Array.from({ length: 5 }, (_, i) => ({ uses: i + 1, band: Math.min(4, i), most: i + 1 })),
    hazards: [{ kind: "Example fall", each: 2, step: 2 }, { kind: "Example steam", name: "a wisp", modifier: 1, armor: true }],
    burns: [{ name: "Example oil", difficulty: 4, rounds: "3" }],
    curse: [{ name: "Example dark", points: -1 }, { name: "Example tooth", points: 1 }, { name: "Example last word", points: 2, dies: true }],
    corruptionArea: [{ spend: 1, single: "1 die", point: "1", close: "1" }],
    corruptionStages: ["1", "2", "3"].map((stage, i) => ({ stage, effect: "Example hum.", heals: "a week", cleanse: "some", loss: i + 1, dark: i + 2, grit: true, ability: "sorcery", cost: 1, least: 1 })),
    dangerLevels: [{ name: "Example mild", tracks: 4, bonus: 1, defenses: "Example words." }, { name: "Example grim", tracks: 12, bonus: 3, specials: "One." }],
    heroTiers: [{ name: "Example green", tracks: 9, trackMin: 2, general: 15, fewer: 2 }, { name: "Example grey", more: 2, enemies: 1, newEnemies: 1 }],
    heroSteps: ["profession", "character", "investigative", "allegiances", "general", "tracks", "thresholds", "sorcery", "gear", "grit", "start", "heroName"].map((check, i) => ({ step: `${i + 1}.`, text: "Example step.", check })),
    heroTemplates: [{ name: "Example porter", told: "Made-up words.", tracks: "Health 8, Morale 8", allies: "Example guild 1", abilities: "Athletics 6, Warfare 4" }],
    montage: [{ key: "road", name: "Example road", parts: [{ label: "Example trouble", asks: "What went wrong?", who: "nextPlayer" }, { label: "Example way out", asks: "Who mended it?", who: "samePlayer" }] }],
    factions: [{ name: "Example guild" }, { name: "Example rivals" }, { name: "Example choir", land: "Example coast" }],
    ownValues: [{ list: "cover", name: "Example crate", adds: 1 }],
    buildPoints: [{ players: "2", points: 10 }],
  },
};

const mine = (/** @type {Record<string, unknown>} */ flags) => ({ "sots-extras": flags });
const thing = (/** @type {string} */ name, /** @type {string} */ categoryId, /** @type {Record<string, unknown>} */ fields, /** @type {Record<string, unknown>} */ flags = {}) => ({ name: `Example ${name}`, type: "equipment", system: { categoryId, fields }, flags: mine(flags) });
const STAGES = { stage1: "Made-up itch.", stage2: "Made-up hum.", stage3: "Made-up glow." };

/** One of each thing whose line on the sheet has buttons of its own. */
const CARRIED = [
  { name: "Example bow", type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", tags: ["Reload 2", "Obvious"], damage: { modifier: 1 } }, flags: mine({ unloaded: 2 }) },
  { name: "Example wand", type: "sots-extras.ability", system: { kind: "attack", ability: "sorcery", tags: ["Uses 3", "Recharge 1"], damage: { modifier: 1 } }, flags: mine({ used: 1 }) },
  thing("hourglass", "general", { rolls: "1-6 minutes" }),
  thing("coat", "protective", { armor: 1, grit: 1 }),
  thing("charm", "sorcerous", { uses: 2, wealth: 1, corruption: 1, spheres: "Example tide", hurts: "Morale" }, { worn: true, used: 1 }),
  thing("ring", "sorcerous", { pool: 2 }, { worn: true, ranks: [{ kind: "rank", to: "charm", n: 1 }, { kind: "spends", from: "charm", to: "vigilance" }, { kind: "points", to: "vigilance", n: 1 }] }),
  thing("vial", "poison", { test: "Difficulty 4 Morale", minor: "Made-up hiccups.", severe: "Louder ones." }),
  thing("draught", "poison", { test: "Difficulty 4 Health", minor: "Made-up shakes.", severe: "Worse ones.", minorHarm: "1", antidotes: 1 }, { taken: true }),
  thing("dregs", "poison", { minor: "Made-up shakes.", severe: "Worse ones.", antidotes: 1 }, { taken: true, effect: "minor" }),
  thing("cough", "disease", { ...STAGES, difficulty: 4, resist: "Health", harder: 6, harderWhen: "It rains.", commands: "3, 4, 5", refuse: "1, 2, 3" }, { stage: 1 }),
  thing("grudge", "curse", { ...STAGES, power: 2, effect: "Made-up whispers.", escape: "Example words." }, { stage: 1 }),
  thing("mark", "glyph", { trigger: "Example step.", effect: "Example light.", power: 2, attack: 6 }),
  { name: "Example found clue", type: "sots-extras.clue", system: { text: "Example words.", scene: 1 } },
];

/** What stands on the sheet itself, beside what `stage` gives it. */
const SHEET = {
  advanceEarned: 20,
  advances: [{ id: "v0", text: "Example lesson", cost: 2 }],
  learned: "Example well",
  spheres: [{ id: "s0", name: "Example tide", health: true, morale: false }, { id: "s1", name: "Example smoke", health: false, morale: true }],
  languages: [{ id: "l0", name: "Example cant" }, { id: "l1", name: "Example hymns" }],
  changes: [{ id: "c0", text: "Example tail" }],
  lifestyleFree: 2,
  repute: { kind: "high", now: 2, most: 2 },
};

/**
 * Sets the rules and gives the heroes what they lack for the rest of the buttons.
 * @param {Page} gm
 * @param {{hero: string, other: string}} heroes
 */
export async function makeRich(gm, heroes) {
  await gm.evaluate((values) => /** @type {any} */ (game).settings.set("sots-extras", "rules", values), VALUES);
  await gm.evaluate(async ([name, ids, carried, sheet]) => {
    const g = /** @type {any} */ (game);
    const { Actor } = /** @type {any} */ (foundry).documents;
    const script = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/${file}`, location.href).href);
    const [hero, other] = [g.actors.get(ids.hero), g.actors.get(ids.other)];
    const journal = g.journal.getName(`${name} journal`);
    const [guild, ...rest] = hero.getFlag("sots-extras", "sheet").allegiances;
    // a list's line that points at a document has a button to open it
    await hero.update({ "flags.sots-extras": {
      sheet: { ...sheet, spheres: sheet.spheres.map((s, i) => ({ ...s, uuid: i ? "" : journal.uuid })), allegiances: [{ ...guild, uuid: journal.uuid, unranked: 1 }, ...rest.map((/** @type {any} */ r) => ({ ...r, unranked: 1 }))] },
      lasting: { health: 1, morale: 1 },
      names: { own: "Example Name", known: "Example Friend" },
      self: { id: "examplePerson000", as: "now" },
    } });
    await other.setFlag("sots-extras", "names", { own: "Example Friend" });
    const [{ originCopy }, { setFree }] = [await script("sheet/origin.mjs"), await script("rules/sorcery-track.mjs")];
    const origin = originCopy(g.items.getName(`${name} owlfolk`));
    await hero.createEmbeddedDocuments("Item", [...carried, origin, { ...origin, name: "Example second skin", flags: { "sots-extras": { ...origin.flags["sots-extras"], inPlay: true } } }]);
    await setFree(hero, true);
    // one linked; the ghost has none, and its sheet offers to make it
    const own = await (await script("sheet/hero-journal.mjs")).makeJournal(hero);
    await own.pages.contents.find((/** @type {any} */ p) => p.getFlag("sots-extras", "heroPage") === "corruption")?.update({ "text.content": "<p>Example hum</p><p>Example tail</p>" });
    // points spent, for a token to give back
    await hero.updateEmbeddedDocuments("Item", ["Warfare", "Athletics", "Charm"].map((n) => ({ "_id": hero.items.getName(n).id, "system.pool": 1 })));
    // the same person once more: a ghost, whose sheet has no abilities yet
    const ghost = await Actor.create({ name: `${name} ghost`, type: "pc", flags: { "sots-extras": { self: { id: "examplePerson000", as: "ghost" }, ghost: { ranks: {}, body: false } } } });
    for (let i = 0; i < 100 && ghost.items.size < 35; i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
    await ghost.deleteEmbeddedDocuments("Item", ghost.items.filter((/** @type {any} */ i) => i.type.endsWith("Ability")).map((/** @type {any} */ i) => i.id));
  }, /** @type {const} */ ([NAME, heroes, CARRIED, SHEET]));
}
