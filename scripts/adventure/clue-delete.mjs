/**
 * Deleting a clue others go by: its links go with it, and the GM is told
 * first what nobody could reach any more. A clue left with nothing that leads
 * to it is marked (`adrift` on the clue), so it stays out of sight until
 * something leads there again, or the GM unticks it on its sheet.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { goneWith } from "../dashboard/clue-state.mjs";
import { rowName } from "../dashboard/clue-chains.mjs";
import { paletteColor, paletteIcon } from "../rules/table-store.mjs";
import { boardHead } from "../sheet/board-parts.mjs";
import { esc, words } from "../text.mjs";
import { progressOf } from "../dashboard/table-record.mjs";
import { beatsOf, waysIn } from "./beats.mjs";
import { CLUE, clueOf, keyOf } from "./clue.mjs";
import { pictureOf } from "./picture.mjs";
import { cutOff, withoutNeed } from "./ways.mjs";
import { withoutClue } from "./scene-flag.mjs";
import { flagOf, seatName } from "./scene-names.mjs";
import { idOf } from "./scenes.mjs";

const t = words("Clue.Delete");

/**
 * A scene's paths once a clue is gone, how many needed it, and the names of the parts nobody could reach any more; null where none needed it.
 * @param {any} a the scene's flag
 * @param {import("./beats.mjs").Beat[]} beats
 * @param {string} key
 */
function pathsLeft(a, beats, key) {
  const ways = beats.length ? waysIn(a) : [];
  const gone = ways.filter((w) => w.needs.includes(key)).length;
  if (!gone) return null;
  const journal = game.journal?.get(a.journal);
  const play = journal ? progressOf(idOf(journal)) : null;
  const left = withoutNeed(ways, key, play?.opened?.[a.n] ?? []);
  const here = beats.find((b) => b.id === play?.focus?.[a.n]) ?? beats[0];
  return { ways: left, gone, cut: cutOff(here.id, ways, left).map((id) => beats.find((b) => b.id === id)?.title ?? "") };
}

/**
 * All that goes with a clue: what to write once it is deleted, and what the GM is told.
 * @param {any} item
 */
function planOf(item) {
  const { book } = item.system;
  const key = keyOf(item);
  const mates = book ? /** @type {any[]} */ (game.items?.contents ?? []).filter((i) => i.type === CLUE && i.system.book === book) : [item];
  const byKey = new Map(mates.map((i) => [keyOf(i), i]));
  const clues = mates.map(clueOf);
  const plan = goneWith(key, clues);
  const scenes = /** @type {any[]} */ (game.scenes?.contents ?? []);
  const sceneAt = (/** @type {unknown} */ n) => scenes.find((s) => book && flagOf(s)?.book === book && Number(flagOf(s).n) === n);
  const inScene = (/** @type {string} */ kind, /** @type {string} */ name, /** @type {any} */ scene) => (scene ? t(`${kind}In`, { name, scene: seatName(scene) }) : t(kind, { name }));
  /** @type {any[]} */
  const writes = [];
  /** @type {string[]} */
  const cut = [];
  let paths = 0;
  for (const scene of scenes) {
    /** @type {Record<string, unknown>} */
    const change = {};
    const a = flagOf(scene);
    const beats = a && a.book === book ? beatsOf(a) : [];
    if (beats.some((b) => b.clues.includes(key))) change[`flags.${MODULE_ID}.adventure.sections`] = withoutClue(beats, key);
    const picture = a && a.book === book ? pictureOf(scene) : null;
    if (picture?.spots.some((s) => s.clue === key)) change[`flags.${MODULE_ID}.picture.spots`] = picture.spots.filter((s) => s.clue !== key);
    const left = pathsLeft(a, beats, key);
    if (left) {
      paths += left.gone;
      cut.push(...left.cut.map((title) => inScene("Room", title, scene)));
      change[`flags.${MODULE_ID}.adventure.ways`] = left.ways;
    }
    if (Object.keys(change).length) writes.push({ _id: scene.id, ...change });
  }
  return {
    leads: plan.leads,
    paths,
    unreachable: [
      ...plan.lost.map((c) => inScene("Clue", rowName(c), sceneAt(byKey.get(c.id)?.system.scene))),
      ...plan.scenes.map((n) => sceneAt(n)).filter(Boolean).map((s) => t("Scene", { name: seatName(s) })),
      ...cut,
    ],
    clues: plan.changes.map(({ id, ...system }) => ({ _id: byKey.get(id).id, system })),
    scenes: writes,
  };
}

/** What the question says: the links that go, then what is out of reach. */
function saysOf(/** @type {ReturnType<typeof planOf>} */ { leads, paths, unreachable }) {
  const count = (/** @type {string} */ what, /** @type {number} */ n) => (n ? t(n === 1 ? what : `${what}s`, { n: String(n) }) : "");
  const links = [count("Lead", leads), count("Path", paths)].filter(Boolean);
  const goes = links.length ? `<p>${esc(t(links.length > 1 ? "GoBoth" : "Go", { a: links[0], b: links[1] ?? "" }))}</p>` : "";
  return goes + (unreachable.length ? `<p><strong>${esc(t("Unreachable"))}</strong></p><ul>${unreachable.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "");
}

/**
 * Deletes a clue and its links, once the GM is sure. One nothing goes by is Foundry's to ask about.
 * @param {any} item
 * @returns {Promise<boolean>} whether it was asked here
 */
export async function deleteClue(item) {
  const plan = planOf(item);
  if (!plan.leads && !plan.paths) return false;
  const name = t("Ask", { name: rowName(clueOf(item)) });
  const sure = await foundry.applications.api.DialogV2.wait(/** @type {any} */ ({
    classes: ["sots-extras", "sots-roll-dialog", "sots-board"],
    window: { title: name },
    content: `${boardHead({ name, color: paletteColor("clue"), icon: paletteIcon("clue") })}${saysOf(plan)}`,
    buttons: [{ action: "yes", label: t("Yes"), callback: () => true }, { action: "no", label: t("No"), default: true, callback: () => false }],
    rejectClose: false,
  }));
  if (sure !== true) return true;
  // read again: the table may have gone on while the GM thought
  const now = planOf(item);
  if (now.clues.length) await foundry.documents.Item.updateDocuments(now.clues);
  if (now.scenes.length) await foundry.documents.Scene.updateDocuments(now.scenes);
  await item.delete();
  return true;
}

/** Has the Items directory's Delete ask here for a clue, and frees a clue from its mark once something leads to it. */
export function registerClueDelete() {
  Hooks.on("getItemContextOptions", (/** @type {any} */ _app, /** @type {any[]} */ options) => {
    const entry = options.find((o) => String(o.icon).includes("fa-trash"));
    // Foundry's menus call the one or the other
    const verb = entry && ["onClick", "callback"].find((k) => typeof entry[k] === "function");
    if (!verb) return;
    const own = entry[verb];
    entry[verb] = async (/** @type {any[]} */ ...args) => {
      const li = /** @type {HTMLElement} */ (args.find((x) => x instanceof HTMLElement));
      const item = /** @type {any} */ (game.items?.get(String(li.dataset.entryId)));
      if (item?.type === CLUE && game.user?.isGM && await deleteClue(item)) return undefined;
      return own(...args);
    };
  });
  Hooks.on("preUpdateItem", (/** @type {any} */ item, /** @type {any} */ change) => {
    if (item.type !== CLUE || !item.system.adrift) return;
    if (change.system?.after || change.system?.also?.length) change.system.adrift = false;
  });
}
