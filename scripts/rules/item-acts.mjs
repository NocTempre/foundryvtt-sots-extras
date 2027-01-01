/**
 * What pressing a piece of gear does, by the rows of its own list
 * (ranks-math.mjs): an effect on whoever has it or on whoever is targeted, a
 * fire the GM's hazards window opens on. Where the row names a test, it is made first.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { targetsNow } from "../sheet/card-store.mjs";
import { usePoints } from "../sheet/spend-board.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { abilityOf } from "../sheet/ability-groups.mjs";
import { docAt } from "../find.mjs";
import { onRelay, relay } from "../relay.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { nowOf, onNow, readyOf, swap } from "./effects.mjs";
import { setCover } from "./field.mjs";
import { followTest, onFollowed } from "./follow.mjs";
import { openHazards } from "./hazards.mjs";
import { tell, together } from "./undo.mjs";
import { giveBack, sayUse, useUp } from "./uses.mjs";
import { ranksOn, usesOf } from "./worn.mjs";

/** @typedef {{item: string, row: number, on: string[]}} Use item: its uuid; row: the row of its list; on: the tokens targeted, by uuid */

const KIND = "itemUse";
const t = words("Uses");

/** @typedef {import("./ranks-math.mjs").Row} Row */

/**
 * A row of an item, read from the item itself: what is asked for says only which.
 * @param {any} item
 * @param {number|null} at
 * @returns {Row|undefined}
 */
const rowOf = (item, at) => (at === null ? undefined : ranksOn(item)[int(at)]);

/**
 * Takes the use a press costs. Presses wait for each other on the item, so one that comes before the last is saved finds no use left.
 * @param {any} item
 * @returns {Promise<import("./undo.mjs").Change[]|null>} for an Undo; null when no use was left
 */
const takeUse = (item) => inTurn(item, async () => {
  const u = usesOf(item);
  if (!u) return [];
  return u.ready ? useUp(item) : null;
});

/**
 * Puts a row's effect on some, with one card to undo it all by.
 * @param {any} item
 * @param {import("./ranks-math.mjs").Row} row
 * @param {any[]} actors
 */
async function putOnThem(item, row, actors) {
  const ready = readyOf(String(row.what));
  if (!ready || !actors.length) return;
  const used = await takeUse(item);
  if (!used) return;
  const done = [];
  for (const actor of actors) done.push(await swap(actor, [ready.id], ready, { item: item.uuid }));
  await tell(item.parent, `<p>${esc(t("PutsOn", { name: item.parent.name, item: item.name, effect: ready.name, on: actors.map((a) => a.name).join(", ") }))}</p><p>@UUID[${item.uuid}]{${esc(item.name)}}</p>`, together(...done, { changes: used }));
}

/** What a use comes to, once its test is passed or where it needs none. */
async function carryOut(/** @type {Use} */ use) {
  const [item, row] = [/** @type {any} */ (docAt(use.item)), rowOf(docAt(use.item), use.row)];
  if (!row) return;
  if (row.kind === "self") await putOnThem(item, row, [item.parent]);
  // what is on others, and the hazards, are the GM's client's
  else await relay(KIND, use);
}

/**
 * Whether a row can do its work now; says why where it can't.
 * @param {import("./ranks-math.mjs").Row} row
 * @param {string[]} on
 */
function mayStart(row, on) {
  const whyNot = () => {
    if (row.kind === "opens") return "";
    if (!readyOf(String(row.what))) return "NoNumber";
    return row.kind === "target" && !on.length ? "NoTarget" : "";
  };
  const why = whyNot();
  if (why) void ui.notifications?.info(t(why));
  return !why;
}

/**
 * Uses an item for one of its rows.
 * @param {any} item
 * @param {number} at
 */
async function useRow(item, at) {
  const row = rowOf(item, at);
  const use = { item: item.uuid, row: at, on: targetsNow().map((x) => x.uuid) };
  if (!row || !mayStart(row, use.on)) return;
  const ability = row.test ? abilityOf(item.parent, row.test) : null;
  if (ability) await followTest(ability, null, { kind: KIND, ...use });
  else await carryOut(use);
}

/**
 * A press on what an item does; a right click gives a use back.
 * @param {any} item
 * @param {{row?: number|null, back?: boolean}} [how] row: the row of its list pressed
 */
export async function useItem(item, { row = null, back = false } = {}) {
  const u = usesOf(item);
  if (back) {
    if (u) await giveBack(item);
    return;
  }
  if (u && !u.ready) {
    void ui.notifications?.info(t(u.left ? "Rests" : "Spent", { item: item.name }));
    return;
  }
  const kind = rowOf(item, row)?.kind;
  if (kind === "points") await usePoints(item);
  else if (row !== null && kind) await useRow(item, row);
  else {
    const used = await takeUse(item);
    if (used) await sayUse(item, "", used);
  }
}

/**
 * Sets how strong the cover someone takes behind a thing is: a click on the last token there takes it off.
 * Clicks wait for each other on the effects, since putting one on waits its turn on the actor.
 * @param {any} item what the cover is taken behind
 * @param {number} n
 */
export const takeCover = ({ parent: actor, uuid }, n) => inTurn(actor.effects, () => setCover(actor, "health", int(nowOf(actor).cover?.health) === n ? n - 1 : n, { item: uuid }));

/** Cover ends with the thing it was taken behind; cover set on the fight screen is of no thing, and stays. */
function coverGone(/** @type {any} */ item, /** @type {any} */ _options, /** @type {string} */ userId) {
  if (userId === game.user?.id && item.parent && onNow(item.parent, "cover")?.getFlag(MODULE_ID, "item") === item.uuid) void setCover(item.parent, "health", 0);
}

export function registerItemActs() {
  Hooks.on("deleteItem", coverGone);
  onFollowed(KIND, (use, { passed }) => (passed ? carryOut(use) : undefined));
  onRelay(KIND, (use) => docAt(use.item)?.parent, async (/** @type {Use} */ use) => {
    const [item, row] = [/** @type {any} */ (docAt(use.item)), rowOf(docAt(use.item), use.row)];
    if (row?.kind === "target") {
      const actors = [...new Set(use.on.map((uuid) => /** @type {any} */ (docAt(uuid))?.actor).filter(Boolean))];
      await putOnThem(item, row, actors);
      return;
    }
    if (row?.kind !== "opens") return;
    const used = await takeUse(item);
    if (!used) return;
    await sayUse(item, "", used);
    // the asker does not wait for the GM to be done with the window
    void openHazards({ fire: row.what === "damp" ? "damp" : "burn", name: item.name, on: use.on, burns: row.fire ?? "" });
  });
}
