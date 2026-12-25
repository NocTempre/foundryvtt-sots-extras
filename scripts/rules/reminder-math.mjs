/**
 * What the reminder bar (reminders.mjs) says of an affliction, and how much of
 * the bar there is room for. Pure, so the unit tests check it without Foundry.
 */
import { affliction, ails } from "../sheet/afflictions.mjs";

/** What the table already counts: the module asks for a disease's test itself as a scene or an adventure begins. */
const COUNTED = new Set(["scene", "adventure"]);

/** The field of each kind of affliction that has a time in it, and the icon it stands under. */
const TIMES = /** @type {Record<string, {field: "moves"|"onset"|"duration", icon: string}>} */ ({
  disease: { field: "moves", icon: "fa-virus" },
  poison: { field: "onset", icon: "fa-flask" },
  curse: { field: "duration", icon: "fa-eye" },
});

/**
 * The time in an affliction that nothing else reminds the table of: how often
 * a disease moves, when a poison starts that has not taken hold, and how long
 * a curse lasts, each in the item's own words.
 * @param {any} item
 * @returns {{field: "moves"|"onset"|"duration", icon: string, time: string, asks: boolean}|null} asks: whether it has a test to ask for
 */
export function timeOf(item) {
  if (!ails(item)) return null;
  const ail = affliction(item);
  const { field, icon } = TIMES[ail.kind];
  const time = ail.lines.find((l) => l.field === field)?.text ?? "";
  const over = ail.kind === "disease" && ail.stages > 0 && !ail.stage;
  if (!time || over || (field === "moves" && COUNTED.has(time.toLowerCase()))) return null;
  return { field, icon, time, asks: Boolean(ail.resist) };
}

/**
 * How many of a row fit in the room there is, the rest going behind a button of their own.
 * @param {number[]} widths each one's, the gap after it included
 * @param {number} room
 * @param {number} more what the button for the rest takes
 */
export function fitting(widths, room, more) {
  let [used, n] = [0, 0];
  for (const w of widths) {
    used += w;
    if (used + (n + 1 < widths.length ? more : 0) <= room) n += 1;
    else break;
  }
  return n;
}
