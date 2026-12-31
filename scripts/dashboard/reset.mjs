/**
 * Puts an adventure back to before it was played: the whole of it, or the
 * parts the GM ticks. The parts play alone changes are ticked as the window
 * opens; what somebody wrote, the heroes and the book's own text are not.
 */
import { cluesOf, keyOf } from "../adventure/clue.mjs";
import { copiesIn, sourceOf } from "../adventure/copies.mjs";
import { fightsPlayed, resetFights } from "../adventure/fight-kept.mjs";
import { cluesHad, freshFoe, freshProgress, freshUses } from "../adventure/reset-math.mjs";
import { idOf, sceneDocs } from "../adventure/scenes.mjs";
import { answersIn, clearAnswers, questionItems } from "../adventure/question.mjs";
import { fromBook, openImporter } from "../importer/open.mjs";
import { lockHtml } from "../locks.mjs";
import { partyHeroes } from "../party.mjs";
import { keep as keepPursuit, pursuit } from "../rules/chase.mjs";
import { formsOf, turnTo } from "../rules/foe-forms.mjs";
import { forgetRewards, freshen, rewardsHad } from "../rules/grants.mjs";
import { discard } from "../rules/refresh.mjs";
import { boardHead } from "../sheet/board-parts.mjs";
import { TRACKS } from "../sheet/layout.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { tickAll } from "../sheet/tick-all.mjs";
import { removal } from "../sheet/writes.mjs";
import { esc, words } from "../text.mjs";
import { opensAt } from "../window-size.mjs";
import { wipe, writtenOn } from "./board.mjs";
import { editProgress, progressOf, running, setStage } from "./table-record.mjs";

const t = words("Reset");

/** The parts in the order the window lists them; `ticked`: play alone changed it. */
const PARTS = /** @type {const} */ (["clues", "places", "foes", "fights", "answers", "decided", "montage", "rewards", "board", "notes", "heroes", "book"]);
const TICKED = new Set(["clues", "places", "foes", "fights", "answers", "montage", "rewards"]);

/** The questions the table answers, and those the GM or what the heroes did settles. */
const byTable = (/** @type {import("../adventure/question-math.mjs").Question} */ q) => q.who === "table";
const byOthers = (/** @type {import("../adventure/question-math.mjs").Question} */ q) => !byTable(q);

/** @typedef {typeof PARTS[number]} Part */
/** @typedef {{part: Part, count: string, notes: string[], why: string}} Line why: what keeps it from being ticked now, or "" */

const scenesIn = (/** @type {number} */ n) => t(n === 1 ? "Scene" : "Scenes", { n: String(n) });

/** The copies of an adventure's clues the world's heroes hold. */
const copiesOf = (/** @type {any} */ journal) => copiesIn((scope) => scope === String(journal.getFlag(MODULE_ID, "adventure")));

/** The tokens in its scenes of anyone but a hero. */
const tokensOf = (/** @type {any} */ scene) => /** @type {any[]} */ (scene.tokens.contents).filter((x) => /** @type {any} */ (game.actors?.get(x.actorId))?.type === "npc");

/** Everyone who stands in its scenes but the heroes, each once: a token with numbers of its own counts for itself. */
function castOf(/** @type {any[]} */ scenes) {
  const tokens = scenes.flatMap(tokensOf);
  return [...new Set(tokens.flatMap((x) => [game.actors?.get(x.actorId), ...(x.actorLink ? [] : [x.actor])]))].filter(Boolean);
}

/**
 * What to write on someone for them to stand as before play.
 * @param {any} actor
 */
function freshOf(actor) {
  const source = actor.toObject();
  const { tracks, foe } = freshFoe({
    tracks: Object.fromEntries(TRACKS.map(({ key }) => [key, source.system.resources?.[key]])),
    foe: source.flags?.[MODULE_ID]?.foe ?? {},
  });
  return {
    update: { ...Object.fromEntries(Object.entries(tracks).map(([k, n]) => [`system.resources.${k}.value`, n])), ...Object.fromEntries(Object.entries(foe).map(([k, v]) => [`flags.${MODULE_ID}.foe.${k}`, v])) },
    effects: actor.effects.map((/** @type {any} */ e) => e.id),
    items: actor.items.map((/** @type {any} */ i) => ({ id: i.id, uses: freshUses(i.flags[MODULE_ID] ?? {}) })).filter((/** @type {any} */ i) => Object.keys(i.uses).length),
    turned: Boolean(formsOf(actor)[0]?.kept),
  };
}

const hasPlayed = (/** @type {ReturnType<typeof freshOf>} */ f) => f.turned || f.effects.length > 0 || f.items.length > 0 || Object.keys(f.update).length > 0;

/** Whoever play has changed, or shown to the players. */
function metIn(/** @type {any[]} */ scenes) {
  const shown = new Set(scenes.flatMap(tokensOf).filter((x) => !x.hidden).map((x) => String(x.actorId)));
  const played = castOf(scenes).filter((a) => hasPlayed(freshOf(a))).map((a) => String(a.token?.actorId ?? a.id));
  return new Set([...shown, ...played]).size;
}

/** How many of its scenes the table has been to; the one it is on counts, but for the first, where an adventure begins, while nothing in it was shown. */
function beenTo(/** @type {import("./table-record.mjs").Progress} */ { visited = [], scene, focus = {}, places = {}, shown = {}, opened = {} }, /** @type {number|undefined} */ first) {
  const seen = [places, shown, opened].flatMap((x) => Object.keys(x));
  const been = new Set([...visited, ...(scene === undefined ? [] : [scene]), ...Object.keys(focus), ...seen].map(Number));
  return !seen.length && been.size === 1 && first !== undefined && been.has(first) ? 0 : been.size;
}

const bookOf = (/** @type {any} */ journal) => String(journal.getFlag(MODULE_ID, "adventure"));
const roundsOn = (/** @type {any} */ scene) => Object.keys(scene.getFlag(MODULE_ID, "montage") ?? {}).length;
const notesOf = (/** @type {any} */ journal) => Object.values(journal.getFlag(MODULE_ID, "notes") ?? {}).filter(Boolean).length;
const chaseOn = (/** @type {any} */ journal) => journal.id === running()?.id && pursuit() !== null;

/** What a reset would do to the fights. */
function fightLine(/** @type {any} */ journal, /** @type {any[]} */ scenes) {
  const all = scenes.map(fightsPlayed);
  const [again, lost, over] = /** @type {const} */ (["again", "lost", "over"]).map((k) => all.reduce((n, f) => n + f[k], 0));
  const chase = chaseOn(journal);
  return {
    n: again + lost + over + Number(chase),
    notes: [again ? t("Note.fights") : "", lost ? t("Note.lost", { n: String(lost) }) : "", over ? t("Note.over", { n: String(over) }) : "", chase ? t("Note.chase") : ""].filter(Boolean),
  };
}

/**
 * What there is to reset, a line for each part that has anything.
 * @param {any} journal
 * @returns {Promise<Line[]>}
 */
async function linesOf(journal) {
  const scenes = sceneDocs(journal);
  const progress = progressOf(idOf(journal));
  const fights = fightLine(journal, scenes);
  const counts = {
    clues: cluesHad(progress, copiesOf(journal).map((c) => keyOf(sourceOf(c) ?? c))),
    places: beenTo(progress, scenes.at(0)?.getFlag(MODULE_ID, "adventure")?.n),
    foes: metIn(scenes),
    fights: fights.n,
    answers: answersIn(bookOf(journal), byTable),
    decided: answersIn(bookOf(journal), byOthers),
    montage: scenes.reduce((n, x) => n + roundsOn(x), 0),
    rewards: rewardsHad(String(journal.id)),
    board: writtenOn(String(journal.id)),
    notes: notesOf(journal),
    heroes: partyHeroes().length,
  };
  const book = await (await fromBook())?.readable(journal) ?? "byHand";
  /** @type {Line[]} */
  const lines = [];
  for (const part of PARTS) {
    if (part === "book") {
      if (book !== "byHand") lines.push({ part, count: "", notes: [t("Note.book")], why: book === "ready" ? "" : t(`Why.${book}`) });
    } else if (counts[part]) {
      const count = part === "places" || part === "notes" ? scenesIn(counts[part]) : String(counts[part]);
      const note = ["answers", "decided", "montage"].includes(part) ? [] : [t(`Note.${part}`)];
      lines.push({ part, count, notes: part === "fights" ? fights.notes : note, why: "" });
    }
  }
  return lines;
}

/** @param {Line} line */
function lineHtml({ part, count, notes, why }) {
  const tick = `<input type="checkbox" name="${part}" ${TICKED.has(part) ? "checked" : ""}>`;
  // nothing could be read by unlocking it
  return `<li><label>${lockHtml(tick, why, { fixed: true })} ${esc(t(`Part.${part}`))}${count ? ` <span>${esc(count)}</span>` : ""}</label>${notes.length ? `<em>${esc(notes.join(" "))}</em>` : ""}</li>`;
}

/** Whole again, in their first form, with nothing on them; no words float over a token, for Foundry breaks where its scene goes meanwhile. */
async function makeWhole(/** @type {any} */ actor) {
  const first = formsOf(actor).at(0);
  if (first?.kept) await turnTo(actor, first.id);
  const { update, effects, items } = freshOf(actor);
  if (effects.length) await actor.deleteEmbeddedDocuments("ActiveEffect", effects, { animate: false });
  if (items.length) await actor.updateEmbeddedDocuments("Item", items.map((/** @type {any} */ i) => ({ _id: i.id, [`flags.${MODULE_ID}`]: i.uses })));
  if (Object.keys(update).length) await actor.update(update);
}

/** The people and foes of its scenes as before play, out of the players' sight. */
async function resetCast(/** @type {any[]} */ scenes) {
  for (const actor of castOf(scenes)) await makeWhole(actor);
  for (const scene of scenes) {
    const shown = tokensOf(scene).filter((x) => !x.hidden).map((x) => ({ _id: x.id, hidden: true }));
    if (shown.length) await scene.updateEmbeddedDocuments("Token", shown);
  }
}

/** Forgets what was found, and where the party went. */
async function resetProgress(/** @type {any} */ journal, /** @type {any[]} */ scenes, /** @type {{clues: boolean, places: boolean}} */ parts) {
  if (parts.clues) for (const copy of copiesOf(journal)) await copy.delete();
  await editProgress(idOf(journal), (progress) => /** @type {import("./table-record.mjs").Progress} */ (freshProgress(progress, parts)));
  if (parts.places) for (const scene of scenes) if (["away", "unseen"].some((k) => scene.getFlag(MODULE_ID, k))) await scene.update({ [`flags.${MODULE_ID}.away`]: removal(), [`flags.${MODULE_ID}.unseen`]: removal() });
  if (journal.id !== running()?.id) return;
  await setStage({ ...(parts.clues ? { tries: [], hints: {}, leads: { open: [], known: [] } } : {}), ...(parts.places ? { presented: null, speaker: null, shown: [], trail: [], picture: null, places: null } : {}) });
  const [first] = scenes;
  // the table goes back to where the adventure begins, unless it plays something else just now
  if (parts.places && first && scenes.some((s) => s.active && s !== first)) await first.activate();
  if (parts.clues) Hooks.callAll(/** @type {any} */ (`${MODULE_ID}.forgotten`));
}

/** The heroes as they were before they spent and lost anything. */
async function resetHeroes(/** @type {any} */ journal) {
  await discard();
  for (const hero of partyHeroes()) {
    const marks = hero.effects.filter((/** @type {any} */ e) => e.statuses.size).map((/** @type {any} */ e) => e.id);
    if (marks.length) await hero.deleteEmbeddedDocuments("ActiveEffect", marks);
  }
  await freshen(partyHeroes(), `${t("Again")}: ${journal.name}`);
}

/** The adventure's journal, its scenes, clues and open questions, and whoever stands in them. */
const partsIn = (/** @type {any} */ journal, /** @type {any[]} */ scenes) => [
  journal,
  ...scenes,
  ...cluesOf(bookOf(journal)),
  ...questionItems(bookOf(journal)),
  ...new Set(scenes.flatMap(tokensOf).map((x) => game.actors?.get(x.actorId))),
];

/**
 * Asks which parts go back.
 * @param {any} journal
 * @param {Line[]} lines
 * @returns {Promise<Set<Part>|null>}
 */
async function askParts(journal, lines) {
  const got = /** @type {Record<string, string>|false|null} */ (await foundry.applications.api.DialogV2.wait(/** @type {any} */ ({
    window: { title: t("Title", { name: journal.name }) },
    classes: ["sots-extras", "sots-roll-dialog", "sots-board", "sots-reset"],
    position: opensAt("page"),
    content: `${boardHead({ name: t("Title", { name: journal.name }) })}<p>${esc(t("Intro"))}</p><ul class="sots-reset-list"><li class="sots-reset-all"><label><input type="checkbox" data-sots-all> ${esc(t("All"))}</label></li>${lines.map(lineHtml).join("")}</ul>`,
    buttons: [
      { action: "ok", icon: "fa-solid fa-rotate-left", label: t("Ok"), callback: (/** @type {Event} */ _e, /** @type {any} */ button) => Object.fromEntries(new FormData(button.form).entries()) },
      { action: "cancel", label: t("Cancel"), default: true, callback: () => false },
    ],
    render: (/** @type {Event} */ _e, /** @type {any} */ dialog) => {
      const list = dialog.element.querySelector(".sots-reset-list");
      tickAll(list, list.querySelector("[data-sots-all]"), [...list.querySelectorAll("input[name]:enabled")]);
    },
    rejectClose: false,
  })));
  return got ? new Set(PARTS.filter((p) => got[p])) : null;
}

/**
 * Has the book's text written again, with the importer's window beside it to show how far it is.
 * @param {any} journal
 * @param {any[]} scenes
 */
async function readAgain(journal, scenes) {
  const reading = (await fromBook())?.asPrinted(journal, partsIn(journal, scenes));
  await openImporter();
  return reading;
}

/** The parts each put back by themselves, in the order that is done. */
const ORDER = /** @type {const} */ (["fights", "foes", "answers", "decided", "montage", "rewards", "board", "notes", "heroes"]);

/** @type {Record<typeof ORDER[number], (journal: any, scenes: any[]) => Promise<unknown>>} */
const RESETS = {
  fights: async (journal, scenes) => {
    if (chaseOn(journal)) await keepPursuit(null);
    for (const scene of scenes) await resetFights(scene);
  },
  foes: (_journal, scenes) => resetCast(scenes),
  answers: (journal) => clearAnswers(bookOf(journal), byTable),
  decided: (journal) => clearAnswers(bookOf(journal), byOthers),
  montage: async (_journal, scenes) => {
    for (const scene of scenes.filter(roundsOn)) await scene.update({ [`flags.${MODULE_ID}.montage`]: removal() });
  },
  rewards: (journal) => forgetRewards(journal),
  board: (journal) => wipe(String(journal.id)),
  notes: (journal) => journal.update({ [`flags.${MODULE_ID}.notes`]: removal() }),
  heroes: (journal) => resetHeroes(journal),
};

/** Tells the GM alone what went back, and what is still to do; what a reset could not do is not among the parts. */
const sayDone = (/** @type {any} */ journal, /** @type {Set<Part>} */ parts, /** @type {string[]} */ after) => foundry.documents.ChatMessage.create(/** @type {any} */ ({
  whisper: [game.user?.id],
  content: `${parts.size ? `<p>${esc(t("Done", { name: journal.name }))}</p><ul>${PARTS.filter((p) => parts.has(p)).map((p) => `<li>${esc(t(`Part.${p}`))}</li>`).join("")}</ul>` : ""}${after.map((x) => `<p>${esc(x)}</p>`).join("")}`,
}));

/** What of an adventure the GM wants back; null, and why, when that is nothing. */
async function chosen(/** @type {any} */ journal) {
  const lines = await linesOf(journal);
  const parts = lines.length ? await askParts(journal, lines) : new Set();
  if (parts?.size === 0) ui.notifications?.info(lines.length ? t("Nothing") : t("Fresh", { name: journal.name }));
  return parts?.size ? parts : null;
}

/** Whether some of its fights only an import can set up again, and whether a reset reaches any. */
function fightsToReset(/** @type {any} */ journal, /** @type {any[]} */ scenes) {
  const fights = scenes.map(fightsPlayed);
  return { lost: fights.some((f) => f.lost), reached: chaseOn(journal) || fights.some((f) => f.again || f.over) };
}

/**
 * Asks what of an adventure goes back to before play, and puts it back.
 * @param {any} journal the adventure's
 */
export async function resetAdventure(journal) {
  if (!game.user?.isGM || !journal) return;
  const parts = await chosen(journal);
  if (!parts) return;
  const scenes = sceneDocs(journal);
  const { lost, reached } = fightsToReset(journal, parts.has("fights") ? scenes : []);
  // the fights first: what they did to a foe goes with its tokens
  for (const part of ORDER) if (parts.has(part)) await RESETS[part](journal, scenes);
  if (parts.has("clues") || parts.has("places")) await resetProgress(journal, scenes, { clues: parts.has("clues"), places: parts.has("places") });
  const read = parts.has("book") ? await readAgain(journal, scenes) : true;
  if (!read) parts.delete("book");
  if (!reached && !parts.has("book")) parts.delete("fights");
  await sayDone(journal, parts, [...(read ? [] : [t("Unread")]), ...(lost && !parts.has("book") ? [t("Import")] : [])]);
}
