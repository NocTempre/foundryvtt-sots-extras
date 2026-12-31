/**
 * Every window of the module and what opens it, for the specs that go through
 * them all: windows.spec.mjs holds each frame to the style guide, smoke/buttons.spec.mjs
 * presses every button. A window that stands in neither list fails
 * tests/conventions/smoke.test.mjs.
 */

import { MADE_FOE } from "./made-foe.mjs";
import { keeperTab, keeperText } from "./made-keeper.mjs";
import { importerAt, rulesOwn, sheetRead, sheetSaved, styleArt, tableAt, typedText } from "./smoke/brought.mjs";
import { postCards, postLateCards } from "./smoke/cards.mjs";
import { chaseAt, chaseKept, chasePlanned, clueChained, fightHidden, fightOpens, grantsEnd, partyHomeless, sanctumMoves, sceneOver, walkAt } from "./smoke/moments.mjs";

/** The start of every name these specs make. */
export const NAME = "sots-extras windows check";

/** @typedef {{hero: string, foe: string, at?: string}} Ids at: which moment, for one that opens at several */
/** @typedef {{open: (ids: Ids) => unknown, is?: string[], through?: string[], player?: boolean}} Opens what opens it, in the page; `is`: the windows' classes, none for one that asks; through: classes that only hand on to it; player: a player may open it too */
/** What opens each window that has a frame, and the colour its frame takes: a name in styles/values.css. */
export const WINDOWS = /** @type {Record<string, Opens & {subject: string}>} */ ({
  hero: { is: ["HeroSheet"], player: true, subject: "frame-hero", open: ({ hero }) => /** @type {any} */ (game).actors.get(hero).sheet.render({ force: true }) },
  foe: { is: ["FoeSheet"], subject: "frame-foe", open: ({ foe }) => /** @type {any} */ (game).actors.get(foe).sheet.render({ force: true }) },
  notes: { is: ["FoeSheet"], subject: "frame-foe", open: ({ foe }) => /** @type {any} */ (game).actors.get(foe).sheet.open("notes") },
  party: { is: ["PartySheet"], player: true, subject: "frame-hero", open: async () => (await import(/** @type {string} */ ("/modules/sots-extras/scripts/sheet/party-sheet.mjs"))).openParty("pools") },
  clue: { is: ["ClueSheet"], subject: "c-bar", open: () => /** @type {any} */ (game).items.getName("sots-extras windows check clue").sheet.render({ force: true }) },
  question: { is: ["QuestionSheet"], subject: "c-bar", open: () => /** @type {any} */ (game).items.getName("sots-extras windows check question").sheet.render({ force: true }) },
  item: { is: ["AbilityItemSheet"], subject: "c-bar", open: () => /** @type {any} */ (game).items.getName("sots-extras windows check attack").sheet.render({ force: true }) },
  origin: { is: ["OriginSheet"], subject: "frame-ancestry", open: () => /** @type {any} */ (game).items.getName("sots-extras windows check owlfolk").sheet.render({ force: true }) },
  importer: { is: ["ImporterApp"], subject: "c-bar", open: async () => {
    const { ImporterApp } = await import(/** @type {string} */ ("/modules/sots-extras/scripts/importer/importer.mjs"));
    await new ImporterApp().render({ force: true });
  } },
  manager: { is: ["ClueManager"], subject: "c-bar", open: async () => (await import(/** @type {string} */ ("/modules/sots-extras/scripts/dashboard/clue-manager.mjs"))).openClueManager(1) },
  picture: { is: ["ArtPicker"], player: true, subject: "c-bar", open: async ({ hero }) => {
    const it = await import(/** @type {string} */ ("/modules/sots-extras/scripts/sheet/art-picker.mjs"));
    void it.pickPortrait(/** @type {any} */ (game).actors.get(hero));
  } },
  journal: { is: ["JournalEntrySheet"], subject: "c-bar", open: () => /** @type {any} */ (game).journal.getName("sots-extras windows check journal").sheet.render({ force: true }) },
  rules: { is: ["RulesApp"], player: true, subject: "c-bar", open: () => {
    const { type: Window } = /** @type {any} */ (game).settings.menus.get("sots-extras.rules");
    return new Window().render({ force: true });
  } },
  fonts: { is: ["FontsApp"], player: true, subject: "c-bar", open: () => {
    const { type: Window } = /** @type {any} */ (game).settings.menus.get("sots-extras.fonts");
    return new Window().render({ force: true });
  } },
  style: { is: ["StyleApp"], subject: "c-bar", open: () => {
    const { type: Window } = /** @type {any} */ (game).settings.menus.get("sots-extras.style");
    return new Window().render({ force: true });
  } },
  icons: { is: ["IconPicker"], subject: "c-bar", open: async () => {
    const [{ pickIcon }, { styleOf }] = await Promise.all(["icon-picker", "style"].map((file) => import(`/modules/sots-extras/scripts/style/${file}.mjs`)));
    void pickIcon({ key: "health", name: "Health", color: "#8f1d1d", style: styleOf(), current: "hearts", twin: () => "", use: String });
  } },
  options: { is: ["OptionsApp"], subject: "c-bar", open: () => {
    const { type: Window } = /** @type {any} */ (game).settings.menus.get("sots-extras.options");
    return new Window().render({ force: true });
  } },
  table: { is: ["ReferenceSheet"], player: true, subject: "c-bar", open: async () => (await import(/** @type {string} */ ("/modules/sots-extras/scripts/rules/references.mjs"))).openTable("difficulty") },
  chase: { is: ["PursuitApp"], subject: "c-bar", open: async () => (await import(/** @type {string} */ ("/modules/sots-extras/scripts/rules/chase-app.mjs"))).openPursuit() },
  test: { player: true, subject: "group", open: async ({ hero }) => {
    const it = await import(/** @type {string} */ ("/modules/sots-extras/scripts/sheet/rolls.mjs"));
    void it.rollTest(/** @type {any} */ (game).actors.get(hero).items.getName("Athletics"), { board: true });
  } },
  attack: { player: true, subject: "frame-health", open: async ({ hero }) => {
    const it = await import(/** @type {string} */ ("/modules/sots-extras/scripts/sheet/rolls.mjs"));
    void it.rollTest(/** @type {any} */ (game).actors.get(hero).items.getName("Warfare"), { board: true });
  } },
  hazards: { subject: "frame-health", open: async () => {
    const it = await import(/** @type {string} */ ("/modules/sots-extras/scripts/rules/hazards.mjs"));
    void it.openHazards();
  } },
  ask: { subject: "group", open: async () => {
    const it = await import(/** @type {string} */ ("/modules/sots-extras/scripts/rules/ask-test.mjs"));
    void it.openAskTest(4);
  } },
  contest: { is: ["PursuitApp"], subject: "c-bar", open: async () => (await import(/** @type {string} */ ("/modules/sots-extras/scripts/rules/chase-app.mjs"))).openPursuit(null, "contest") },
  shares: { subject: "c-bar", open: async () => {
    const it = await import(/** @type {string} */ ("/modules/sots-extras/scripts/rules/grants.mjs"));
    void it.openShares();
  } },
});

/** The rest: what stands on the screen without a frame, the buttons put in Foundry's own frame, and the windows another one brings up. */
export const OTHERS = /** @type {Record<string, Opens & {fight?: boolean, pursuit?: "chase"|"contest", option?: string, bare?: boolean, blank?: boolean, at?: string}>} */ ({
  // the smoke's own (smoke/rich.mjs): a hero of no abilities who plays on dead
  ghost: { is: ["HeroSheet"], open: () => /** @type {any} */ (game).actors.getName("sots-extras windows check ghost").sheet.render({ force: true }) },
  screen: { is: ["DashboardApp"], player: true, open: async () => (await import(/** @type {string} */ ("/modules/sots-extras/scripts/dashboard/dashboard.mjs"))).openScreen() },
  managerAsks: { is: ["ClueManager"], open: async () => (await import(/** @type {string} */ ("/modules/sots-extras/scripts/dashboard/clue-manager.mjs"))).openClueManager(null, "questions") },
  // a question whose answer returns in a scene of several beats: the list of them is on no other's
  questionReturns: { is: ["QuestionSheet"], open: () => /** @type {any} */ (game).items.find((/** @type {any} */ i) => i.type === "sots-extras.question" && i.system.returns.length).sheet.render({ force: true }) },
  // the same screen, on what the scene controls turn it to
  board: { is: ["DashboardApp"], player: true, open: () => /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard").setView("board") },
  map: { is: ["DashboardApp"], player: true, open: () => /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard").setView("map") },
  handouts: { is: ["DashboardApp"], player: true, open: () => /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard").togglePane("handouts") },
  cast: { is: ["DashboardApp"], open: () => /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard").togglePane("cast") },
  pages: { is: ["DashboardApp"], open: () => /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard").togglePane("pages") },
  tableNotes: { is: ["DashboardApp"], player: true, open: () => /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard").togglePane("notes") },
  // asks before a book goes; the made-up one is smoke/occasions.mjs's
  takeOut: { open: async () => {
    const { takeOut } = await import(/** @type {string} */ ("/modules/sots-extras/scripts/importer/take-out.mjs"));
    void takeOut("made-up", "Example book");
  } },
  // the chat's cards (smoke/cards.mjs), and once more where a maneuver is tested against
  cards: { player: true, open: postCards },
  cardsTested: { option: "maneuverTest", open: postCards },
  cardsLate: { fight: true, open: postLateCards },
  // under way (smoke/occasions.mjs), for the GM and for whoever plays a hero in it
  chaseOn: { is: ["PursuitApp"], player: true, pursuit: "chase", open: async () => (await import(/** @type {string} */ ("/modules/sots-extras/scripts/rules/chase-app.mjs"))).openPursuit() },
  contestOn: { is: ["PursuitApp"], player: true, pursuit: "contest", open: async () => (await import(/** @type {string} */ ("/modules/sots-extras/scripts/rules/chase-app.mjs"))).openPursuit(null, "contest") },
  // the same at moments it does not come to by itself (smoke/moments.mjs)
  chasePlanned: { is: ["PursuitApp"], open: chasePlanned },
  chaseKept: { is: ["PursuitApp"], open: chaseKept },
  ...Object.fromEntries(["up", "group", "pen", "caught", "tie"].map((at) => [`chase-${at}`, { is: ["PursuitApp"], pursuit: /** @type {const} */ ("chase"), at, open: chaseAt }])),
  clueChained: { is: ["ClueManager"], open: clueChained },
  partyHomeless: { is: ["PartySheet"], open: partyHomeless },
  sanctumMoves: { open: sanctumMoves },
  special: { is: ["AbilityItemSheet"], open: () => /** @type {any} */ (game).items.getName("sots-extras windows check special").sheet.render({ force: true }) },
  // a world with an adventure that has no scene yet
  bare: { is: ["DashboardApp"], bare: true, open: async () => (await import(/** @type {string} */ ("/modules/sots-extras/scripts/dashboard/dashboard.mjs"))).openScreen() },
  fightOpens: { is: ["CarouselApp"], fight: true, open: fightOpens },
  fightHidden: { is: ["CarouselApp"], fight: true, open: fightHidden },
  fight: { is: ["CarouselApp"], player: true, fight: true, open: () => undefined },
  // a foe in the fight has more to press than one at rest
  foeInFight: { is: ["FoeSheet"], fight: true, open: ({ foe }) => /** @type {any} */ (game).combat.combatants.find((/** @type {any} */ c) => c.actorId === foe).actor.sheet.render({ force: true }) },
  small: { is: ["sots-extras-mini", "sots-extras-refresh", "sots-extras-reminders"], player: true, fight: true, open: ({ hero }) => /** @type {any} */ (globalThis).canvas.tokens?.placeables.find((/** @type {any} */ t) => t.actor?.id === hero)?.control() },
  rail: { is: ["SceneControls", "TopicApp"], player: true, open: () => undefined },
  navigation: { is: ["SceneNavigation"], open: () => /** @type {any} */ (globalThis).ui.nav?.expand?.() },
  compendium: { is: ["CompendiumDirectory"], open: () => /** @type {any} */ (globalThis).ui.sidebar.changeTab("compendium", "primary") },
  settings: { is: ["SettingsConfig"], through: ["ImporterMenu"], player: true, open: async () => {
    const window = /** @type {any} */ (game).settings.sheet;
    await window.render({ force: true });
    window.changeTab("sots-extras", "categories");
  } },
  walk: { is: ["HeroWalk"], player: true, open: async () => {
    const { panel, topics, isWalk } = await import(/** @type {string} */ ("/modules/sots-extras/scripts/rules/reference-group.mjs"));
    const topic = topics().find(isWalk);
    if (!panel(topic)?.rendered) /** @type {any} */ (globalThis).ui.controls.controls.sotsReferences.tools[topic.id].onChange(new Event("x"), true);
  } },
  walkDesigns: { is: ["HeroWalk"], option: "ownProfessions", at: "1", open: walkAt },
  walkFills: { is: ["HeroWalk"], at: "7", open: walkAt },
  walkGear: { is: ["HeroWalk"], player: true, at: "9", open: walkAt },
  walkEnds: { is: ["HeroWalk"], at: "12", open: walkAt },
  saveSheet: { is: ["OfficialSave"], player: true, blank: true, open: sheetSaved },
  readSheet: { is: ["OfficialRead"], player: true, at: keeperText(keeperTab({ B1: "Example hero", B2: "Example trade", B17: "4" })), open: sheetRead },
  foeText: { is: ["FoeTextApp"], at: MADE_FOE, open: typedText },
  lines: { is: ["LinesApp"], at: "Example line\nAnother example line", open: typedText },
  // what a book says beside what the table has (smoke/brought.mjs)
  rulesOwn: { is: ["RulesApp"], open: rulesOwn },
  ...Object.fromEntries(["own", "tools", "short", "copy"].map((at) => [`table-${at}`, { is: ["ReferenceSheet"], at, open: tableAt }])),
  ...Object.fromEntries(["shelf", "report", "paused", "list"].map((at) => [`importer-${at}`, { is: ["ImporterApp"], at, open: importerAt }])),
  styleArt: { is: ["StyleApp"], open: styleArt },
  styleTable: { is: ["StyleApp"], through: ["StyleSheet"], open: async () => {
    const { writeStyle } = await import(/** @type {string} */ ("/modules/sots-extras/scripts/style/style-doc.mjs"));
    const id = await writeStyle({ values: {}, icons: {} }, { name: "sots-extras windows check style", from: "" });
    await /** @type {any} */ (game).tables.get(id).sheet.render({ force: true });
  } },
  grants: { open: async () => {
    const { openGrants } = await import(/** @type {string} */ ("/modules/sots-extras/scripts/rules/grants.mjs"));
    void openGrants();
  } },
  grantsEnd: { open: grantsEnd },
  sceneOver: { is: ["sots-extras-refresh"], open: sceneOver },
  charge: { open: async () => {
    const { openCharge } = await import(/** @type {string} */ ("/modules/sots-extras/scripts/rules/spending.mjs"));
    void openCharge();
  } },
});

/**
 * Makes what the windows open on, besides a hero and a foe: rules, items and a journal, all made up.
 * @param {import("@playwright/test").Page} gm
 */
export async function makeWindowDocs(gm) {
  await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "rules", { chaseTest: 4, airTest: 4, airHeld: 3, airDazed: 2, tables: { difficulty: [{ n: 3, name: "Mild" }, { n: 4, name: "Fair" }] } }));
  await gm.evaluate(async (name) => {
    const said = Array.from({ length: 30 }, () => "words of an example").join(" ");
    const its = name.replace(/ journal$/u, "");
    await /** @type {any} */ (foundry).documents.Item.createDocuments([{ name: `${its} clue`, type: "sots-extras.clue" }, { name: `${its} question`, type: "sots-extras.question", system: { critical: true, options: [{ name: "Example twin", uuid: "" }] } }, { name: `${its} attack`, type: "sots-extras.ability", system: { kind: "attack", ability: "warfare" } }, { name: `${its} owlfolk`, type: "sots-extras.origin", system: { kind: "ancestry", abilities: ["vigilance", "skulduggery"], stands: ["Ears that turn", ""], forbidden: ["servility"] } }]);
    await /** @type {any} */ (foundry).documents.JournalEntry.createDocuments([{ name, categories: [{ name: "Places" }], pages: ["Harbour", "Market"].map((page) => ({ name: `Example ${page}`, type: "text", text: { content: `<p>${said}</p><h2>Example heading</h2><table><thead><tr><th>Who</th><th>Rank</th></tr></thead><tbody><tr><td>Porter</td><td>2</td></tr><tr><td>Clerk</td><td>3</td></tr></tbody></table>` } })) }]);
  }, `${NAME} journal`);
}
