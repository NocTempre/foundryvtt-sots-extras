/**
 * What the GM's seat of the scene screen shows, read from the adventure
 * journal and the table's progress; the stage and the shared Adventure board are
 * kept in step with it.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { allegianceName } from "../adventure/allegiances.mjs";
import { allKept, heldClues, openly } from "../adventure/copies.mjs";
import { asksHtml } from "../adventure/beat-asks.mjs";
import { shownWith } from "../adventure/handouts.mjs";
import { montageView } from "../adventure/montage.mjs";
import { montageKinds } from "../adventure/montage-pick.mjs";
import { screenParts } from "../adventure/scene-edit.mjs";
import { neededIn, askedIn, questionView, stillDue, tableAsks } from "../adventure/question.mjs";
import { isPlace, stepBeat } from "../adventure/scene-flag.mjs";
import { adventures as adventureJournals, idOf } from "../adventure/scenes.mjs";
import { actorWith } from "../find.mjs";
import { heroesHere, isUnseen, partyHeroes } from "../party.mjs";
import { scarView } from "../rules/scars.mjs";
import { words } from "../text.mjs";
import { publish } from "./board.mjs";
import { cardWords, castCards, initial, offered } from "./cast-bar.mjs";
import { openerRule, rowName } from "./clue-chains.mjs";
import { boardOf, canGet, exitsOf, factOf, playersView, stateOf as clueState, waysOut, withFacts } from "./clue-flow.mjs";
import { coreOwed, finders, foundBy, halves, isAdrift, isOpen, linkNames, tries } from "./clue-state.mjs";
import { cardOf, pinsOf, withKey } from "./foci.mjs";
import { told, toldBeat, viewedOf } from "./screen-map.mjs";
import { cluesIn, endingOf, standing, standingSeen, stateOf } from "./standing.mjs";
import { abilityNames, heroes, tokensOf } from "./table-heroes.mjs";
import { isApart, progressOf, running, scenesOf, setStage, tableOn } from "./table-record.mjs";

const t = words("Dashboard");
const s = words("Screen");
const q = words("Question");

/** @typedef {import("./table-record.mjs").Stage} Stage */

/**
 * @typedef {object} GmSeat what this GM picked on the screen
 * @property {number|null} prep the scene opened to prepare
 * @property {string[]} looking the heroes who look: what is marked found goes to them, by actor id
 * @property {boolean} graph whether the map shows the scenes when the open one has a picture
 * @property {import("./cast-bar.mjs").Adding} adding the list the bar's plus opens
 * @property {string} read the beat opened to read, by id, or "": the one the party is at
 * @property {string} editing the Scene this GM has the pen on for, by id, or ""
 * @property {boolean} earlier whether the clues of the scenes before are listed
 * @property {Set<string>} reading the clues whose rows are open to read, by id
 */

/** The heroes in a scene, not those the GM took out of it. */
const tableIn = (/** @type {any} */ x) => heroes(heroesHere(game.scenes?.get(x?.scene) ?? null));

/** Every ability's name, and that of each Allegiance the scenes' clues name, by its journal entry. */
function namesFor(/** @type {any[]} */ scenes) {
  const names = abilityNames();
  for (const c of cluesIn(scenes)) for (const u of c.allegiances) if (!(u in names)) names[u] = allegianceName(u);
  return names;
}

/** The Scene the table is on where that is somewhere else altogether: in another adventure, or a Scene of none. */
function elsewhereOf(/** @type {any} */ current) {
  const board = /** @type {any} */ (game.scenes?.active);
  // the GM on that very Scene prepares nothing: the bar would call the map in front of them another place
  const onBoard = board === game.scenes?.viewed && !board?.getFlag(MODULE_ID, "adventure");
  return current.scene && board && board.id !== current.scene && !onBoard ? String(board.name) : "";
}

/** The scene the running adventure is at, by its title. */
function titleAtTable() {
  const journal = running();
  return String(viewedOf(scenesOf(journal), tableOn(journal, progressOf(idOf(journal))), null)?.title ?? "");
}

/**
 * Where the adventure stands: its scenes, who is there, and what they know.
 * @param {any} journal the adventure's on the screen; it has a scene at least
 * @param {GmSeat} seat
 */
function readTable(journal, seat) {
  const progress = progressOf(idOf(journal));
  /** @type {any[]} */
  const scenes = scenesOf(journal);
  const at = tableOn(journal, progress);
  const current = viewedOf(scenes, at, null);
  // a scene opened to prepare shows in place of the table's, which stays where it is
  const scene = viewedOf(scenes, at, seat.prep);
  const table = tableIn(scene);
  const names = namesFor(scenes);
  const all = new Map(cluesIn(scenes).map((c) => [c.id, c]));
  // what the table knows: what it found, and every clue that teaches the same
  const known = withFacts([...all.values()], progress.found);
  // what every player may know of it: not a clue its finders keep back
  const shared = openly([...all.values()], progress.found);
  const { shown, pick } = standing(scene, { ...progress, found: known });
  return {
    journal,
    seat,
    progress,
    scenes,
    current,
    scene,
    doc: /** @type {any} */ (game.scenes?.get(scene.scene)),
    prepping: scene !== current || isApart(journal),
    elsewhere: elsewhereOf(current) || (isApart(journal) ? titleAtTable() : ""),
    table,
    lookers: table.filter((h) => seat.looking.includes(h.id)),
    held: heldClues(),
    names,
    all,
    known,
    shared,
    seen: withFacts([...all.values()], shared),
    shown,
    pick,
    active: scene.sections[pick],
    // the beat on the card in the drawer: where the party is, or one opened to read
    read: scene.sections.find((/** @type {any} */ x) => x.id === seat.read) ?? scene.sections[pick],
    visited: progress.visited ?? [],
    // the players see what finds a clue, and that it is core, once the GM shows it: for the adventure, or for one clue
    showSkills: journal.getFlag(MODULE_ID, "hideTries") === false,
    showCore: Boolean(journal.getFlag(MODULE_ID, "showCore")),
  };
}

/** @typedef {ReturnType<typeof readTable>} Table */

/** Whether this GM has the pen on for the scene shown. */
const isEdited = (/** @type {Table} */ { seat, scene }) => Boolean(scene.scene) && seat.editing === scene.scene;

const sceneTitle = (/** @type {Table} */ { scenes }, /** @type {number} */ n) => scenes.find((x) => x.n === n)?.title ?? t("SceneN", { n });
const heroName = (/** @type {Table} */ { table }, /** @type {string} */ id) => table.find((h) => h.id === id)?.name ?? String(actorWith(id)?.name ?? "");
const beatName = (/** @type {Table} */ { scene }, /** @type {any} */ x) => (x.title === scene.title || !x.title ? t("Opening") : x.title);
/** The heroes who found a clue, by id: those with a copy, else the one it was marked found by. */
function foundersOf(/** @type {Table} */ { held, progress }, /** @type {any} */ c) {
  const copies = held.get(String(c.uuid)) ?? [];
  const by = progress.found[c.id]?.by;
  return copies.length ? copies.map((/** @type {any} */ i) => String(i.parent.id)) : [by ?? ""].filter(Boolean);
}
const founderNames = (/** @type {Table} */ f, /** @type {any} */ c) => foundersOf(f, c).map((id) => heroName(f, id)).join(", ");
/** Where a clue came from, as the players read it. */
const fromOf = (/** @type {any} */ x, /** @type {string} */ title) => (title.trim() && title !== x?.title ? s("FromBeat", { beat: title }) : s("FromScene"));

/** What the players' seats read of a scene: its leads, what would find more, and whether it is the title scene. Its questions each seat reads from their items. */
function seatsRead(/** @type {Table} */ f, /** @type {any} */ x) {
  const { progress, known, seen, names, showSkills, showCore } = f;
  const { open } = standingSeen(x, progress, { known, seen });
  const { tries: tried, hints } = tries(open.map((i) => ({ ...x.sections[i], clues: x.sections[i].clues.filter((/** @type {any} */ c) => c.showSkills ?? showSkills) })), seen, tableIn(x), names);
  const leads = playersView(x.sections, f.shared, ledOf(f), { skills: showSkills, core: showCore, from: (/** @type {any} */ _c, /** @type {string} */ title) => fromOf(x, title), nameOf: (k) => names[k] ?? k, who: (_by, c) => founderNames(f, c) });
  return { scene: told(x), n: x.n, sceneId: x.scene, tries: tried, hints, leads, opening: x.titled ? { name: told(x) } : null };
}

/** The leads the table has whose answer it lacks, as every player knows it. */
const ledOf = (/** @type {Table} */ { progress, seen }) => Object.fromEntries(Object.entries(progress.led ?? {}).filter(([k]) => !(k in seen)));

/** The stage follows the table's scene, also while the GM looks at another; written only when it changed, so the re-render settles. */
async function keepStage(/** @type {Table} */ f, /** @type {Stage} */ stage) {
  const want = seatsRead(f, f.current);
  const had = { scene: stage.scene, n: stage.n, sceneId: stage.sceneId, tries: stage.tries, hints: stage.hints, leads: stage.leads, opening: stage.opening ?? null };
  if (JSON.stringify(want) !== JSON.stringify(had)) await setStage(want);
}

/** The adventure and its scenes, and which of them this seat looks at. */
function placeView(/** @type {Table} */ f) {
  const { journal, scenes, scene, current, visited, prepping, elsewhere } = f;
  const stateNow = (/** @type {any} */ x) => {
    if (x === scene) return "current";
    return visited.includes(x.n) ? "visited" : "unreached";
  };
  return {
    prepping,
    apart: prepping || Boolean(elsewhere),
    currentTitle: elsewhere || current.title,
    adventure: journal.name,
    scenes: scenes.map((x) => ({ n: x.n, title: x.title, current: x === scene, state: stateNow(x) })),
    leads: waysOut(scene.sections, scene.outs).map((n) => ({ n, title: sceneTitle(f, n), visited: visited.includes(n) })),
    sceneId: scene.scene ?? "",
    // the pen: on, the scene is changed here; off, it is only run
    editing: isEdited(f),
    // the scene's own data, set by hand here: number and type, links and clues
    edit: screenParts(f.doc, isEdited(f)),
    // what the scene reveals, over its clues for the GM
    revelation: String(scene.revelation ?? ""),
    // the GM's notes live on the GM-only journal, never in a setting every seat reads
    notes: String(journal.getFlag(MODULE_ID, "notes")?.[scene.n] ?? ""),
    // what a sorcerer left of the place
    scar: scarView(f.doc),
  };
}

/** Who is there, and the lines the book has them say. */
function peopleView(/** @type {Table} */ f, /** @type {Stage} */ stage, /** @type {Record<string, string>} */ hints) {
  const { seat, doc, scenes, scene, journal, table } = f;
  const finds = foundBy(f.all.values(), (c) => foundersOf(f, c));
  return {
    cast: castCards(doc, stage.speaker?.uuid, true),
    // the plus says what it is for until someone is in the party
    nobody: !partyHeroes().length,
    adding: seat.adding.open ? { groups: offered(doc, peopleOf(scenes.flatMap((x) => [...x.cast, ...x.foes]), journal).map((p) => p.uuid)) } : null,
    // the lines the book has read aloud, each presented with who says it
    lines: (scene.readaloud ?? []).map((/** @type {any} */ l, /** @type {number} */ i) => {
      const speaker = /** @type {any} */ (foundry.utils).fromUuidSync(l.speaker);
      return { i, name: speaker?.name ?? "", on: stage.speaker?.line === l.text };
    }),
    table: table.map((h) => ({ id: h.id, uuid: `Actor.${h.id}`, name: h.name, img: h.img, initial: initial(h.name), hidden: isUnseen(doc, h.id), ...cardWords(h.name, isUnseen(doc, h.id)), hint: hints[h.id] ?? "", finds: finds[h.id] ?? 0, looking: seat.looking.includes(h.id), ...tokensOf(game.actors?.get(h.id)) })),
  };
}

/** The scene's own page, and the pictures that follow it in the journal. */
function pagesView(/** @type {Table} */ { journal, scene }, /** @type {Stage} */ stage) {
  const own = journal.pages.contents.sort((/** @type {any} */ a, /** @type {any} */ b) => a.sort - b.sort).filter((/** @type {any} */ p) => p.id === scene.page || shownWith(p, scene.page));
  return {
    show: own.filter((/** @type {any} */ p) => p.type === "image").map((/** @type {any} */ p) => ({ id: p.id, name: p.name.slice(scene.title.length + 1).trim(), src: p.src, on: stage.presented === p.uuid })),
    pages: own.map((/** @type {any} */ p) => ({ id: p.id, name: p.name })),
  };
}

/** The adventure's name in its clues and questions. */
const bookOf = (/** @type {Table} */ { journal }) => String(journal.getFlag(MODULE_ID, "adventure"));

/** The questions the table answers: the title scene's before the first scene, with how many critical ones of the adventure are blank; or any other scene's own, above its clues. */
function questionsView(/** @type {Table} */ f) {
  const { scene, doc } = f;
  const book = bookOf(f);
  const questions = tableAsks(doc).map((x) => questionView(x, book, "asked"));
  const n = scene.titled ? stillDue(book) : 0;
  const left = n === 1 ? q("LeftOne") : q("Left", { n });
  return {
    opening: scene.titled ? { name: scene.title, questions, left: n ? left : "" } : null,
    asks: scene.titled ? null : { questions },
  };
}

/** The answers a scene needs, and what is settled in it and never asked of the table; a clue's own stand on its row too. */
function neededView(/** @type {Table} */ f) {
  const { scene, doc } = f;
  const book = bookOf(f);
  const needs = neededIn(doc, new Set(cluesIn([scene]).map((c) => String(c.uuid))));
  const settles = scene.titled ? [] : askedIn(doc).filter((x) => x.who !== "table" && needs.every((n) => n.uuid !== x.uuid));
  return [...needs.map((x) => questionView(x, book, "needed")), ...settles.map((x) => ({ ...questionView(x, book, "needed"), settles: true, owed: false }))];
}

/** The scene's beats are its one list, over the stage and the map: each a button to read it, with its clues found so far. */
function beatsView(/** @type {Table} */ f) {
  const { scene, shown, pick, progress, read } = f;
  const seen = progress.shown?.[scene.n] ?? [];
  return scene.sections.map((/** @type {any} */ x, /** @type {number} */ i) => {
    const title = withKey(x.n, beatName(f, x));
    return {
      i,
      id: x.id,
      title,
      place: isPlace(x),
      unseen: isPlace(x) && !seen.includes(x.id),
      read: x === read && i !== pick,
      // one of two or more endings: the one that happens, the others fading beside it
      ...endingOf(scene.sections, i),
      label: shown[i].length ? t("Section", { name: title, found: shown[i].filter((/** @type {any} */ c) => progress.found[c.id]).length, total: shown[i].length }) : title,
      state: stateOf(x, i, pick, progress.places?.[scene.n]),
    };
  });
}

/** How a beat comes: after the one before it, in any order, or in its place. */
const comesOf = (/** @type {any} */ x, first = false) => [["", "After", !x.place && !x.either], ["place", "Any", x.place && !x.either], ...(first ? [] : [["either", "Instead", x.either]])]
  .map(([value, label, on]) => ({ value, label: `SOTS-EXTRAS.Foci.${label}`, on: Boolean(on) }));

/** The beat on the card, its note for the GM and all it has; where the party is, and the steps either side. */
async function beatView(/** @type {Table} */ f) {
  const { active, read, scene, pick, journal, progress } = f;
  if (!active) return active;
  const note = String(read.note ?? "");
  const stands = (/** @type {any} */ x) => !x.out;
  const at = scene.sections.indexOf(read);
  return {
    id: read.id,
    here: active.id,
    away: read !== active,
    title: withKey(active.n, beatName(f, active)),
    name: withKey(read.n, beatName(f, read)),
    // the scene's own first part has no name of its own till it is given one
    heading: read.title === scene.title ? "" : String(read.title ?? ""),
    n: read.n,
    note,
    // the note as read, each person it names a link to their sheet; the box to change it only while editing
    html: await foundry.applications.ux.TextEditor.implementation.enrichHTML(linkNames(note, peopleOf([...scene.cast, ...scene.foes], journal))),
    step: t("BeatOf", { n: scene.sections.slice(0, pick + 1).filter(stands).length, count: scene.sections.filter(stands).length }),
    asks: asksHtml(read.asks, toldBeat(scene, read), isEdited(f)),
    comes: comesOf(read, read === scene.sections[0]),
    out: Boolean(read.out),
    place: isPlace(read),
    shown: Boolean(progress.shown?.[scene.n]?.includes(read.id)),
    spot: Boolean(read.spot),
    // a pin needs a picture to stand on
    canPin: Boolean(f.doc?.getFlag(MODULE_ID, "picture")?.src),
    montages: montageKinds(read.montage ?? "", scene.montage),
    back: stepBeat(scene.sections, pick, -1) !== pick,
    next: stepBeat(scene.sections, pick, 1) !== pick,
    earlier: read !== scene.sections[0],
    later: read !== scene.sections.at(-1),
    // with the pen on the arrows open the part beside the one on the card, and nobody moves
    before: scene.sections[at - 1]?.id,
    after: scene.sections[at + 1]?.id,
    ...cardOf(scene, read, progress, (x) => beatName(f, x), isEdited(f)),
  };
}

/** The clues' drawer: the scene's by beat, whether the table can leave it, and those left open in the scenes before. */
function cluesView(/** @type {Table} */ f) {
  const { scene, scenes, journal, visited, known, pick, seat } = f;
  const needed = neededView(f);
  const row = (/** @type {any} */ c) => ({ ...clueRow(f, c), told: needed.filter((x) => x.returns.some((r) => r.uuid === c.uuid)) });
  // a clue left open in a scene the table has been to can still be found
  const earlier = scenes
    .filter((x) => x !== scene && visited.includes(x.n))
    .map((x) => ({ title: x.title, clues: cluesIn([x]).filter((c) => !(c.id in known) && isOpen(c, known)) }))
    .filter((x) => x.clues.length);
  return {
    showSkills: f.showSkills,
    showCore: f.showCore,
    drawerPages: [{ id: "clues", group: "drawer", label: "SOTS-EXTRAS.Dashboard.Clues" }, { id: "table", group: "drawer", label: "SOTS-EXTRAS.Dashboard.ForTable" }],
    holdFree: Boolean(journal.getFlag(MODULE_ID, "holdFree")),
    scene: {
      id: scene.scene,
      title: scene.title,
      kind: String(scene.kind ?? ""),
      page: scene.page,
      clueless: scene.sections.every((/** @type {any} */ x) => !x.clues.length),
      sections: scene.sections.map((/** @type {any} */ x, /** @type {number} */ i) => ({ index: i, open: i === pick, label: beatName(f, x), clues: x.clues.map(row) })).filter((/** @type {any} */ x) => x.clues.length),
    },
    needed,
    way: wayOut(f),
    earlier: { open: seat.earlier, count: earlier.reduce((sum, x) => sum + x.clues.length, 0), scenes: seat.earlier ? earlier.map((x) => ({ title: x.title, clues: x.clues.map(row) })) : [] },
  };
}

/**
 * What the GM's seat shows, and the stage and the Adventure board kept in step with it.
 * @param {any} journal the adventure's on the screen, or null
 * @param {Stage} stage
 * @param {GmSeat} seat
 */
export async function gmView(journal, stage, seat) {
  // adventures begun by hand that have no scene yet, each offered its first
  if (!journal) return { empty: true, bare: adventureJournals().filter((/** @type {any} */ j) => !scenesOf(j).length).map((/** @type {any} */ j) => ({ id: j.id, name: j.name })) };
  const f = readTable(journal, seat);
  const { hints } = seatsRead(f, f.scene);
  if (!isApart(journal)) {
    await publish(journal.id, boardOf(f.scenes, f.shared, ledOf(f), { core: f.showCore, from: (_c, title, x) => fromOf(x, title), who: (_by, c) => founderNames(f, c) }));
    await keepStage(f, stage);
  }
  const beats = beatsView(f);
  return {
    empty: false,
    ...placeView(f),
    ...peopleView(f, stage, hints),
    ...pagesView(f, stage),
    ...questionsView(f),
    beats,
    ...pinsOf(f.scene, beats, f.progress),
    beat: await beatView(f),
    // a montage goes round the table, the whole scene or the beat on the card: the rounds told so far
    montage: montageView(f.doc, f.scene, f.read, f.table),
    ...cluesView(f),
  };
}

/** The states a clue is put in, each with its button's icon. */
const STATES = /** @type {const} */ ([["none", "fa-regular fa-circle"], ["lead", "fa-solid fa-magnifying-glass"], ["clue", "fa-solid fa-check"]]);

/** What finds a clue, in words, and that nobody can where so. */
function findersSay(/** @type {Table} */ { names }, /** @type {any} */ c, /** @type {boolean} */ held) {
  if (c.general) return t("Anyone");
  const skills = [...c.abilities.map((/** @type {string} */ k) => names[k] ?? k), ...c.allegiances.map((/** @type {string} */ k) => t("Ally", { name: names[k] ?? k }))].join(t(c.together ? "And" : "Or"));
  if (!skills) return t("RowNoFinder");
  const asks = c.rank > 1 ? t("RowRank", { skills, n: c.rank }) : skills;
  return held ? asks : t("RowWho", { skills: asks, who: t("RowNobody") });
}

/** Each hero who can find a clue with their rank in what finds it, named where the clue names more than one: the best way, or all of those needed together. */
function ableOf(/** @type {any} */ c, /** @type {ReturnType<typeof finders>} */ who) {
  if (c.general) return [];
  const several = c.abilities.length + c.allegiances.length > 1;
  return who.map((h) => ({ id: h.id, name: h.name, tip: h.ways.map((w) => `${w.name} ${w.rank}`).join(", "), ways: (c.together ? h.ways : h.ways.slice(0, 1)).map((w) => ({ name: several ? w.name : "", rank: w.rank })) }));
}

/** What a clue's row says in place of who can find it: another clue says the same, who found it, or what it waits for; nothing while it is open to find. */
function insteadOf(/** @type {Table} */ f, /** @type {any} */ c) {
  const { all, known, held, progress: { found } } = f;
  const same = c.id in known && !(c.id in found) ? [...all.values()].find((x) => factOf(x) === factOf(c) && x.id in found) : null;
  if (same) return t("RowSame", { name: rowName(same) });
  const name = c.id in found ? founderNames(f, c) : "";
  if (name) return t(allKept(held.get(String(c.uuid)) ?? [], c.meant, found[c.id]) ? "FoundKept" : "FoundBy", { name });
  if (isAdrift(c)) return t("Gap.adrift");
  return isOpen(c, known) ? "" : t("RowWaits", { names: openerRule(c, all) });
}

/** What a state's button says: taking a clue back names everyone it is taken from, where several hold it. */
function stateSays(/** @type {Table} */ f, /** @type {any} */ c, /** @type {string} */ key) {
  const several = key === "none" && c.id in f.progress.found && foundersOf(f, c).length > 1;
  return several ? t("TakeAll", { names: founderNames(f, c) }) : t(`State.${key}`);
}

/** One clue as a row of the drawer: its name, how far the table is with it, and who can find it or what it waits for. */
function clueRow(/** @type {Table} */ f, /** @type {any} */ c) {
  const { progress, table, names, lookers, known, seat } = f;
  const state = clueState(c, progress.found, progress.led ?? {});
  const who = finders(c, table, names);
  const { lead, learn } = halves(c);
  const says = findersSay(f, c, who.length > 0);
  const able = ableOf(c, who);
  const instead = insteadOf(f, c);
  return {
    id: c.id,
    // its buttons' ids: a redraw puts the cursor back by them
    at: `sots-clue-${String(c.id).replaceAll(/\W/gu, "-")}`,
    uuid: c.uuid,
    name: rowName(c),
    core: c.core,
    state,
    states: STATES.map(([key, icon]) => ({ key, icon, label: stateSays(f, c, key), on: key === state, off: key === "clue" && !learn })),
    gated: !isOpen(c, known),
    dim: lookers.length > 0 && who.every((h) => !lookers.some((x) => x.id === h.id)),
    sub: instead || says,
    note: state === "clue" ? "" : (c.note ?? ""),
    reading: seat.reading.has(c.id),
    lead,
    learn,
    gm: c.gm ?? "",
    // who can find it stands in the row, or in what the row opens to while the row says something else
    able: instead ? [] : able,
    who: instead ? says : "",
    ableRead: instead ? able : [],
  };
}

/** Whether the table can leave the scene, in one line: the scenes a clue it found leads to, or that nobody here can find one. One core clue is enough to move on, even while none found says where to. */
function wayOut(/** @type {Table} */ f) {
  const { scene, all, table, known, journal, names } = f;
  const owed = coreOwed(scene.sections, known, table, journal.getFlag(MODULE_ID, "wild") ?? [], names);
  const wild = owed?.wild.length ? t("Wild", { heroes: owed.wild.map((w) => `${w.name} (${w.via})`).join(", ") }) : "";
  const exits = exitsOf(scene.sections, scene.outs, all, table, known);
  const open = exits.filter((x) => x.state === "open");
  if (open.length) return { open: true, text: t("WayOpen", { scenes: open.map((x) => sceneTitle(f, x.n)).join(t("AndList")) }), wild: "" };
  const linked = exits.some((x) => x.state !== "unset");
  // still to be found is no trouble; that nobody at the table can is
  const still = !table.length || (linked ? exits.some((x) => x.state === "yes") : Boolean(owed?.missing.some((c) => canGet(c, all, table, known))));
  const shut = linked ? t(still ? "WayShut" : "WayNone") : t(still ? "CoreOwed" : "CoreNone");
  if (owed) return { open: false, still, text: shut, wild };
  if (scene.sections.some((/** @type {any} */ x) => x.clues.some((/** @type {any} */ c) => c.core))) return { open: true, text: t(linked ? "CoreNoWay" : "CoreFound"), wild: "" };
  return linked ? { open: false, still, text: shut, wild } : null;
}

/**
 * An adventure's people, for a beat's note to name and the bar to offer: those
 * given, then every person and foe imported from the adventure's book.
 * @param {string[]} there by uuid
 * @param {any} journal the adventure's journal
 * @returns {{uuid: string, name: string}[]}
 */
function peopleOf(there, journal) {
  const book = journal.getFlag(MODULE_ID, "import")?.book;
  const own = there.map((uuid) => /** @type {any} */ (foundry.utils).fromUuidSync(uuid)).filter(Boolean);
  const imported = book ? (game.actors?.contents ?? []).filter((/** @type {any} */ a) => a.type !== "pc" && a.getFlag(MODULE_ID, "import")?.book === book) : [];
  return [...new Set([...own, ...imported])].map((/** @type {any} */ a) => ({ uuid: String(a.uuid), name: String(a.name) }));
}
