/**
 * The occasions the smoke gives its made-up world: a chase or a contest under
 * way, a foe with forms and marks, a sanctum, and a scene in parts that asks
 * and tells. Without them those windows stand there with half their buttons
 * unseen. All of it is invented.
 */
import { NAME } from "../windows.mjs";

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {{hero: string, other: string, foe: string, second: string}} Actors */

/** What both sides of a chase go by: one of nearly every rule, so that each has its line. */
const CHASE = [
  { rule: "lead", on: "all", n: 6 }, { rule: "pool", on: "b" }, { rule: "foe", on: "b", n: 1 }, { rule: "act", on: "all", n: 1, of: "test" },
  { rule: "back", on: "all", n: 1, tests: 2 }, { rule: "link", on: "all" }, { rule: "sail", on: "all" }, { rule: "bolt", on: "a" },
];

/**
 * What a foe, the party's sanctum and the first scene need for the rest of their buttons.
 * @param {Page} gm
 * @param {Actors} actors
 * @param {string[]} scenes the made-up adventure's, none in a fight
 */
export async function makeOccasions(gm, actors, scenes) {
  await gm.evaluate(async ([name, ids, [first]]) => {
    const g = /** @type {any} */ (game);
    const script = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/${file}`, location.href).href);
    const foe = g.actors.get(ids.foe);
    await foe.update({ "flags.sots-extras.foe": { refresh: 1, perHero: { health: true }, ends: { name: "Example thread", hit: 6, maneuver: true }, alt: { armor: { n: 1, when: "Example words", on: false } } } });
    await foe.createEmbeddedDocuments("Item", [{ name: "Example trick", type: "sots-extras.ability", system: { kind: "special", cost: 1, uses: { most: 2 } } }]);
    const { addForm, formsOf, nameForm } = await script("rules/foe-forms.mjs");
    await addForm(foe);
    for (const [i, form] of formsOf(foe).entries()) await nameForm(foe, form.id, `Example shape ${i + 1}`);
    // what the bar of reminders has to say
    const { BLEEDS } = await script("rules/effects.mjs");
    await g.actors.get(ids.hero).toggleStatusEffect(BLEEDS, { active: true });
    await g.settings.set("sots-extras", "sanctum", true);
    const party = g.actors.get(g.settings.get("sots-extras", "party"));
    await party.setFlag("sots-extras", "sanctum", {
      points: 12,
      sites: [{ id: "cellar", name: "Example cellar", here: [ids.hero] }, { id: "loft", name: "Example loft", here: [] }],
      abilities: [{ id: "e0", key: "warfare", name: "Warfare", kind: "general", ranks: 2, pool: 1, paid: 2, at: "cellar" }, { id: "e1", key: "charm", name: "Charm", kind: "investigative", pool: 1, places: [{ id: "p0", name: "Example room", paid: 3 }, { id: "p1", name: "Example cook", person: true, paid: 3 }], at: "cellar" }],
    });
    // what a book brought, to be taken out
    const by = { import: { id: "made-up.example", book: "made-up" } };
    await g.actors.documentClass.create({ name: "Example guard", type: "npc", flags: { "sots-extras": by } });
    await g.items.documentClass.create({ name: "Example words", type: "sots-extras.clue", system: { book: "made-up", scene: 1, key: "example", text: "Example words." }, flags: { "sots-extras": by } });
    if (!first) return;
    const scene = g.scenes.get(first);
    const page = g.journal.getName(`${name} journal`).pages.contents[0].uuid;
    const { journal, sections: [quay] } = scene.getFlag("sots-extras", "adventure");
    const ask = { name: "Example ask", keys: ["athletics"], difficulty: 4, damage: "1", track: "health" };
    await scene.update({ "flags.sots-extras": {
      scar: 1,
      adventure: {
        sections: [
          { ...quay, place: true, holds: [page], note: "Example note.", asks: [{ ...ask, id: "ask0", kind: "each" }, { ...ask, id: "ask1", kind: "points", keys: ["charm"], need: 1 }, { ...ask, id: "ask2", kind: "chase" }] },
          { id: "steps", title: "Example steps", clues: [], place: true, note: "Example note." },
          { id: "road", title: "Example road", clues: [], montage: "road" },
        ],
        ways: [{ a: quay.id, b: "steps", note: "Example words.", needs: ["two"] }, { a: "steps", b: "road", note: "", needs: [] }],
      },
    } });
    await scene.createEmbeddedDocuments("Token", [ids.foe, ids.second].map((actorId, i) => ({ actorId, name: g.actors.get(actorId).name, x: 100 + 150 * i, y: 100 })));
    for (const key of ["one", "two", "three"]) await g.items.getName(`${name} adventure ${key}`).update({ "system.text": `Example answer ${key}.`, "system.lead": `Example lead ${key}.` });
    // found, for the table's own board to have cards to tie
    await g.settings.set("sots-extras", "dashboard", { ...g.settings.get("sots-extras", "dashboard"), [journal]: { scene: 1, found: { [g.items.getName(`${name} adventure one`).id]: { by: ids.hero } } } });
    await g.settings.set("sots-extras", "stage", { ...g.settings.get("sots-extras", "stage"), adventure: journal, presented: page, shown: [page] });
  }, /** @type {const} */ ([NAME, actors, scenes]));
}

/**
 * Starts a chase or a contest: the heroes against the foes on the scene, someone up on their first turn.
 * @param {Page} gm
 * @param {"chase"|"contest"} kind
 */
export async function startPursuit(gm, kind) {
  await gm.evaluate(async ([what, chase]) => {
    const script = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/rules/${file}`, location.href).href);
    const [{ contestFrom, started }, { people, synced }, { keep }] = [await script("chase-math.mjs"), await script("chase-people.mjs"), await script("chase.mjs")];
    const rows = people().map((/** @type {any} */ r) => ({ ...r, side: r.foe ? "a" : "b", key: "athletics", lit: true, skull: r.foe, bolt: r.foe }));
    if (!["a", "b"].every((side) => rows.some((/** @type {any} */ r) => r.side === side))) throw new Error("a chase needs someone on each side");
    await keep(started(synced(contestFrom({ kind: what, rows, rules: what === "chase" ? chase : [{ rule: "fail", on: "all" }] }))));
  }, /** @type {const} */ ([kind, CHASE]));
}
