/**
 * What ails a hero: the diseases and curses the hero holds and the poisons
 * taken, each one of the system's equipment items in its own category
 * (gumshoe/categories.mjs). A disease's stage, that a poison was taken
 * and is not just carried, and which effect it settled into are flags on the hero's copy; every word and number
 * is the item's own. Pure, so the unit tests check it without Foundry.
 */
import { isCarried, STAGES } from "../gumshoe/categories.mjs";
import { MODULE_ID } from "./pack.mjs";
import { int, whole } from "../numbers.mjs";
import { trimmed } from "../text.mjs";

/** The categories that can ail a hero. */
const AILS = new Set(["disease", "curse", "poison"]);

/** Those that get worse stage by stage: a disease by its test, a curse as the GM says. */
const STAGED = new Set(["disease", "curse"]);

const flag = (/** @type {any} */ item, /** @type {string} */ key) => item?.flags?.[MODULE_ID]?.[key];

/** Whether an item ails its hero: a disease or a curse always, a poison once it is taken. */
export const ails = (/** @type {any} */ item) => item?.type === "equipment" && AILS.has(item.system?.categoryId) && (!isCarried(item.system.categoryId) || flag(item, "taken") === true);

/** Whether an item is in the Gear list. A weapon the importer read off a line of the list is not: the line is there. */
export const isGear = (/** @type {any} */ item) =>
  item?.type === "weapon" || (item?.type === `${MODULE_ID}.ability` && item.system?.kind === "attack" && !flag(item, "imported")) || (item?.type === "equipment" && isCarried(String(item.system?.categoryId ?? "")) && !ails(item));

/**
 * The test an affliction is resisted with: the track's, and its Difficulty.
 * A poison gives both in a line of text; the first number in it counts.
 * @param {unknown} said the text, or the Difficulty
 * @param {unknown} [track] the track's name, where it stands apart
 * @returns {{track: "health"|"morale", difficulty: number}|null}
 */
export function resistOf(said, track) {
  const line = `${typeof said === "number" ? said || "" : trimmed(said)} ${trimmed(track)}`;
  const difficulty = Number((/\d+/u.exec(line))?.[0]);
  const named = (/health|morale/iu.exec(line))?.[0]?.toLowerCase();
  return difficulty && named ? { track: /** @type {"health"|"morale"} */ (named), difficulty } : null;
}

/**
 * What a list gives for a stage: the numbers are one a stage, with commas between.
 * @param {unknown} said
 * @param {number} stage
 */
export const atStage = (said, stage) => whole(trimmed(said).split(",")[stage - 1]);

/** Whether passing its test only keeps it from getting worse. */
const holdsOf = (/** @type {string} */ kind, /** @type {any} */ fields) => kind === "disease" && fields.holds === true;

/** What the GM lets the players read of a curse; all of anything else. */
const showsOf = (/** @type {string} */ kind, /** @type {any} */ fields) => ({ stages: kind !== "curse" || fields.showsStages === true, escape: kind !== "curse" || fields.showsEscape === true });

/**
 * One affliction as the sheet shows it.
 * @param {any} item
 */
export function affliction(item) {
  const fields = item.system?.fields ?? {};
  const kind = String(item.system?.categoryId ?? "");
  const stages = STAGED.has(kind) ? STAGES.map((f) => trimmed(fields[f])) : [];
  while (stages.length && !stages.at(-1)) stages.pop();
  const stage = Math.max(0, Math.min(stages.length, int(flag(item, "stage"))));
  const settled = kind === "poison" ? trimmed(flag(item, "effect")) : "";
  const effect = settled === "minor" || settled === "severe" ? settled : "";
  const shownFields = () => {
    if (kind === "poison") return effect ? [effect] : ["onset", "test", "minor", "severe"];
    return kind === "curse" ? ["effect", "duration", "escape"] : ["moves", "special"];
  };
  /** the lines under the name, each the field it is and what it says; of a poison that took hold, the effect it has */
  const lines = shownFields().map((field) => ({ field, text: trimmed(fields[field]) })).filter((l) => l.text);
  const now = (/** @type {string} */ field) => (kind === "disease" && stage ? atStage(fields[field], stage) : 0);
  const harder = kind === "disease" ? whole(fields.harder) : 0;
  const whichResist = () => {
    if (kind === "disease") return resistOf(Number(fields.difficulty) || 0, fields.resist);
    return kind === "poison" && !effect ? resistOf(fields.test) : null;
  };
  return {
    id: item.id,
    uuid: item.uuid,
    name: String(item.name ?? ""),
    kind,
    power: kind === "curse" ? whole(fields.power) : 0,
    stages: stages.length,
    stage,
    holds: holdsOf(kind, fields),
    shows: showsOf(kind, fields),
    stageText: stage ? stages[stage - 1] : "",
    effect,
    antidotes: kind === "poison" ? whole(fields.antidotes) : 0,
    resist: whichResist(),
    lines,
    /** how often it goes a stage better or worse */
    moves: kind === "disease" ? trimmed(fields.moves) : "",
    /** the test to resist it when that is harder, and when it is */
    harder: harder ? { difficulty: harder, when: trimmed(fields.harderWhen) } : null,
    /** what this stage adds to some tests: the ability's, for what they are to do */
    raises: { n: now("raises"), on: trimmed(fields.raisesOn), when: trimmed(fields.raisesWhen) },
    /** what it adds to tests without air, and the dice it takes as a scene starts, off which track */
    breath: now("breath"),
    dice: now("dice"),
    diceOn: /** @type {"health"|"morale"} */ (/morale/iu.test(trimmed(fields.diceOn)) ? "morale" : "health"),
    /** what commands its host: the Difficulty, and the Morale that refuses it */
    command: now("commands") ? { difficulty: now("commands"), loss: now("refuse") } : null,
  };
}

/**
 * An affliction as a player reads it: a curse's stages and its escape clause
 * are learned in play (SotS p. 123-124), so they are there once the GM shows them.
 * @param {ReturnType<typeof affliction>} ail
 */
export const asPlayer = (ail) => ({
  ...ail,
  ...(ail.shows.stages ? {} : { stage: 0, stages: 0, stageText: "" }),
  lines: ail.lines.filter((l) => l.field !== "escape" || ail.shows.escape),
});

/**
 * The fields of an item's own window that a player does not see: of a curse,
 * what is not shown yet, the stages it has not come to, and the GM's two switches.
 * @param {any} item
 * @returns {string[]}
 */
export function hiddenFields(item) {
  if (item?.type !== "equipment" || item.system?.categoryId !== "curse") return [];
  const { shows, stage } = affliction(item);
  const later = STAGES.filter((_, i) => !shows.stages || i >= stage);
  return [...later, ...(shows.escape ? [] : ["escape"]), "showsStages", "showsEscape"];
}

/**
 * What the test to resist does, as the flags it changes: a disease a stage
 * better or worse, within the stages it has, and never better where a passed
 * test only holds it; a poison its minor effect when
 * resisted and its severe one when not. Null for nothing: no such words on the
 * item, or no stage left to go to.
 * @param {ReturnType<typeof affliction>} ail
 * @param {boolean} passed
 * @returns {{stage: number}|{effect: "minor"|"severe"}|null}
 */
export function resisted({ kind, stage, stages, holds, effect, lines }, passed) {
  if (kind === "poison") {
    const takes = passed ? "minor" : "severe";
    return !effect && lines.some((l) => l.field === takes) ? { effect: takes } : null;
  }
  const next = Math.max(0, Math.min(stages, stage + (passed ? -Number(!holds) : 1)));
  return kind === "disease" && next !== stage ? { stage: next } : null;
}
