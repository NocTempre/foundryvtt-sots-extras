/**
 * "Save changes" on a roll's board: what was changed on it that has a home of
 * its own is written there, by whoever may edit that home, and said in the
 * chat with an Undo. What belongs to the one roll is never saved.
 */
import { fight, combatantOf, setCover, setRange } from "../rules/field.mjs";
import { pairKey } from "../rules/fight-math.mjs";
import { endStat } from "../rules/effects.mjs";
import { getTable } from "../rules/table-store.mjs";
import { setTable } from "../rules/rules.mjs";
import { change, tell } from "../rules/undo.mjs";
import { readPick } from "../pick.mjs";
import { signed } from "./how-math.mjs";
import { MODULE_ID } from "./pack.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";

/** @typedef {import("../rules/undo.mjs").Change} Change */
/** @typedef {Partial<Pick<import("../rules/undo.mjs").Undo, "changes"|"made"|"ended">>} Done */
/** @typedef {{says: string, run: () => Promise<Done>}} Saver says: what it saves, and as what */

const t = words("Save");

/**
 * One value on a document, when it was changed and this user may edit it.
 * @param {any} doc
 * @param {string} path
 * @param {unknown} typed
 * @param {string} label
 * @returns {Saver[]}
 */
export function saveValue(doc, path, typed, label) {
  const was = foundry.utils.getProperty(doc ?? {}, path);
  const n = Math.trunc(Number(typed));
  if (!doc?.isOwner || typed === "" || typed === undefined || !Number.isFinite(n) || n === was) return [];
  return [{ says: t("Value", { name: doc.name, label, n }), run: async () => ({ changes: (await change(doc, { [path]: n })).map((c) => ({ ...c, set: true })) }) }];
}

/**
 * What stands between two in a fight, or in effect on one of them.
 * @param {any} actor whose it is
 * @param {string} label
 * @param {() => Promise<Done>} run
 * @returns {Saver[]}
 */
const saveStanding = (actor, label, run) => (actor?.isOwner ? [{ says: t("Field", { name: combatantOf(actor)?.name ?? actor.name, label }), run }] : []);

/**
 * The range between two in the fight.
 * @param {any} a
 * @param {any} b
 * @param {number} n
 * @returns {Promise<Done>}
 */
async function keepRange(a, b, n) {
  const combat = fight();
  const [one, two] = [combatantOf(a), combatantOf(b)];
  if (!one || !two) return {};
  const path = `flags.${MODULE_ID}.field.ranges.${pairKey(one.id, two.id)}`;
  const was = foundry.utils.getProperty(combat, path);
  await setRange({ a: one.id, b: two.id, n });
  return { changes: [{ uuid: String(combat.uuid), path, was, now: n, set: true }] };
}

/** What stands in the fight that a pick of a board changes: the cover, the range, or something in effect. */
function saveStands(/** @type {import("./pieces.mjs").Piece} */ p, /** @type {{id?: unknown, n: number}|null|undefined} */ picked, /** @type {string} */ label, /** @type {{actor: any, target?: any, track?: string}} */ { actor, target, track }) {
  const [n, range] = [picked?.n ?? 0, Number(picked?.id ?? 0)];
  if (["cover", "ownCover"].includes(p.key) && n !== (p.row?.n ?? 0)) {
    const who = p.key === "cover" ? target : actor;
    return saveStanding(who, label, () => setCover(who, track, n));
  }
  if (p.key === "range" && combatantOf(actor) && combatantOf(target) && range !== (Number(p.value) || 0)) return saveStanding(actor, label, () => keepRange(actor, target, range));
  // what is in effect ends when it is left out
  if (["surprised", "harder", "dazed"].includes(p.key) && !picked) return saveStanding(actor, label, () => endStat(actor, p.key));
  return [];
}

/**
 * What the picks of a board would save.
 * @param {import("./pieces.mjs").Piece[]} pieces
 * @param {Record<string, any>} got
 * @param {{actor: any, target?: any, track?: string}} who
 * @returns {Saver[]}
 */
export function savePieces(pieces, got, who) {
  return pieces.flatMap((p) => {
    const name = `on.${p.key}`;
    if (got[name] === undefined || got[name] === p.value) return [];
    if (got[name] === "custom") return saveOwn(p.key, String(got[`${name}.label`] ?? "").trim(), int(got[`${name}.n`]), p.label);
    const picked = readPick(got, name, p.entries);
    // an entry of the table's own stands for what the fight keeps; one of the GM's adds only to a roll
    if (picked && !p.table.includes(picked)) return [];
    return saveStands(p, picked, `${p.label}: ${picked ? `${picked.name} (${signed(picked.n)})` : t("Off")}`, who);
  });
}

/**
 * A custom entry goes on its list for good: the GM's own values (scripts/rules/tables/ownValues.mjs).
 * @param {string} list
 * @param {string} name
 * @param {number} adds
 * @param {string} label
 * @returns {Saver[]}
 */
function saveOwn(list, name, adds, label) {
  if (!game.user?.isGM || !name) return [];
  const rows = getTable("ownValues");
  if (rows.some((r) => r.list === list && r.name === name && r.adds === adds)) return [];
  return [{ says: t("Own", { list: label, name, n: signed(adds) }), run: async () => {
    await setTable("ownValues", [...rows.filter((r) => r.list !== list || r.name !== name), { list, name, adds }]);
    return {};
  } }];
}

/**
 * Writes them one after another, and says what was saved.
 * @param {any} actor who the board was for
 * @param {Saver[]} savers
 */
export async function save(actor, savers) {
  /** @type {{changes: import("../rules/undo.mjs").Change[], made: string[], ended: import("../rules/undo.mjs").Ended[]}} */
  const done = { changes: [], made: [], ended: [] };
  for (const s of savers) {
    const { changes = [], made = [], ended = [] } = await s.run();
    done.changes.push(...changes);
    done.made.push(...made);
    done.ended.push(...ended);
  }
  await tell(actor, `<p>${esc(t("Saved"))}</p><ul>${savers.map((s) => `<li>${esc(s.says)}</li>`).join("")}</ul>`, done);
}

/**
 * The button's state: dim until something that can be saved has changed, and what that is beside it.
 * @param {HTMLFormElement} form
 * @param {(got: Record<string, any>) => Saver[]} savers
 */
export function followSaves(form, savers) {
  const button = /** @type {HTMLButtonElement|null} */ (form.querySelector("button[data-action=save]"));
  if (!button) return;
  const line = document.createElement("p");
  line.className = "sots-saves";
  button.parentElement?.before(line);
  const look = () => {
    const now = savers(Object.fromEntries(new FormData(form).entries()));
    button.disabled = !now.length;
    line.textContent = now.length ? t("Will", { list: now.map((s) => s.says).join("; ") }) : "";
  };
  // after the board has worked out what follows from the change
  for (const kind of ["input", "change", "click"]) form.addEventListener(kind, () => setTimeout(look));
  look();
}
