/**
 * The fights an adventure brings, each saved as a Foundry encounter on its
 * scene before play: named after the beat its foes are printed in, not
 * started, and hidden from the players with its foes' tokens. Foundry's own
 * Begin starts it (rules/muster.mjs). The scene notes which fights the import
 * made, so one that was fought or deleted does not come back. The people and
 * foes of no fight stand on it hidden too (who.mjs).
 */
import { fieldsOf } from "./keep.mjs";
import { bookIn } from "../adventure/scope.mjs";
import { MANY, WAITS } from "../rules/muster-math.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { againOn, broughtAgain } from "../adventure/fight-kept.mjs";
import { scenesOf } from "../adventure/scenes.mjs";
import { placesOn, writePeople } from "../adventure/who.mjs";
import { words } from "../text.mjs";

/** @typedef {{key: string, name: string, foes: {uuid: string, name: string, many: import("../rules/muster-math.mjs").Many|null, waits?: boolean}[]}} Fight name of a foe: as its token has it; waits: it comes into the fight later, when the GM shows it */

const t = words("Muster");
const stampOf = (/** @type {any} */ doc) => doc.getFlag(MODULE_ID, "import") ?? {};

/** The fight an import made, by its id. */
const fightOf = (/** @type {string} */ id) => /** @type {any} */ (game.combats?.find((/** @type {any} */ c) => stampOf(c).id === id));

/** The book's values of a foe's token in a fight, as a second import compares them. */
const tokenFields = (/** @type {Fight["foes"][number]} */ foe) =>
  foe.many ? fieldsOf({ [`flags.${MODULE_ID}.${MANY}`]: { n: foe.many.n, perHero: Boolean(foe.many.perHero) } }).map((f) => ({ ...f, show: (/** @type {any} */ v) => (v?.n ? t(v.perHero ? "ShownEach" : "Shown", { n: v.n }) : "1") })) : [];

/**
 * Makes the fights of one scene, those of a kind in one save, since a book has
 * dozens. What an import cut short had made of one, before the scene noted it,
 * is gone on with.
 * @param {string} book its id
 * @param {any} scene
 * @param {{id: string, fight: Fight, anew: boolean}[]} list id: the import's; anew: brought again after a reset, whatever is there
 * @param {import("./keep.mjs").Keeper} keeper
 */
async function makeFights(book, scene, list, keeper) {
  // each has its id before it is made: Foundry gives them back in any order
  const combats = list.map(({ id, fight, anew }) => ({ id, fight, _id: String((anew ? null : fightOf(id))?.id ?? foundry.utils.randomID()) }));
  /** @type {{id: string, foe: Fight["foes"][number], _id: string}[]} */
  const rows = [];
  /** @type {any[]} */
  const fresh = [];
  for (const { id, fight, anew } of list) {
    const loose = anew ? [] : scene.tokens.filter((/** @type {any} */ x) => stampOf(x).id === id);
    const owed = [];
    for (const foe of fight.foes) {
      const at = loose.findIndex((/** @type {any} */ x) => stampOf(x).foe === foe.uuid);
      const _id = String(at < 0 ? foundry.utils.randomID() : loose.splice(at, 1)[0].id);
      rows.push({ id, foe, _id });
      if (at < 0) owed.push({ foe, _id });
    }
    const at = placesOn(scene, owed.length, undefined, fresh);
    fresh.push(...(await Promise.all(owed.map(async ({ foe: f, _id }, i) => {
      const actor = /** @type {any} */ (foundry.utils.fromUuidSync(f.uuid));
      const flags = { [MODULE_ID]: { import: { id, book: bookIn(book), foe: f.uuid }, ...(f.many ? { [MANY]: { n: f.many.n, perHero: Boolean(f.many.perHero) } } : {}), ...(f.waits ? { [WAITS]: true } : {}) } };
      return { ...foundry.utils.mergeObject((await actor.getTokenDocument({ ...at[i], name: f.name, hidden: true, ...(f.many ? { actorLink: false } : {}) })).toObject(), { flags }), _id };
    }))));
  }
  if (fresh.length) await scene.createEmbeddedDocuments("Token", fresh, { keepId: true });
  const unmade = combats.filter((c) => !game.combats?.has(c._id));
  // by create alone: that is where the system gives a fight its kind
  if (unmade.length) await /** @type {any} */ (CONFIG).Combat.documentClass.create(unmade.map(({ id, fight, _id }) => ({ _id, name: fight.name, scene: scene.id, active: false, flags: { [MODULE_ID]: { import: { id, book: bookIn(book) } } } })), { keepId: true });
  const docs = combats.map(({ id, fight, _id }) => ({ id, fight, combat: /** @type {any} */ (game.combats?.get(_id)) }));
  for (const { id, combat } of docs) {
    const joins = rows.filter((r) => r.id === id && !combat.combatants.some((/** @type {any} */ c) => c.tokenId === r._id)).map((r) => scene.tokens.get(r._id));
    // added to the fight, not made with it: the system gives those who join the fight's own kind of turn
    if (joins.length) await combat.createEmbeddedDocuments("Combatant", joins.map((/** @type {any} */ x) => ({ actorId: x.actorId, tokenId: x.id, sceneId: scene.id, hidden: true })));
  }
  await keeper.keep(docs.map(({ fight, combat }) => ({ doc: combat, made: true, fields: fieldsOf({ name: fight.name }) })));
  await keeper.keep(rows.map((r) => ({ doc: scene.tokens.get(r._id), made: true, fields: tokenFields(r.foe) })));
}

/**
 * @param {string} book its id
 * @param {any} journal the adventure's
 * @param {{n: number, fights?: Fight[], cast?: string[], foes?: string[]}[]} typed the scenes as the importer read them
 * @param {Set<string>} skip review keys left unchecked
 * @param {import("./keep.mjs").Keeper} keeper
 */
export async function writeFights(book, journal, typed, skip, keeper) {
  const scenes = new Map(scenesOf(journal).map((s) => [s.n, /** @type {any} */ (game.scenes?.get(s.scene))]));
  for (const { n, fights = [] } of typed) {
    const scene = scenes.get(n);
    if (!scene || !fights.length || skip.has(`scene:${n}`)) continue;
    const again = againOn(scene);
    const made = new Set(/** @type {string[]} */ scene.getFlag(MODULE_ID, "fights"));
    const all = fights.map((fight) => ({ id: `${book}.fight.${fight.key}`, fight }));
    const owed = all.filter(({ id }) => !made.has(id) || again.has(id)).map((x) => ({ ...x, anew: again.has(x.id) }));
    // one under way is the table's
    const there = all.filter(({ id }) => made.has(id) && !again.has(id)).map((x) => ({ ...x, combat: fightOf(x.id) })).filter(({ combat }) => combat && !combat.started);
    await keeper.keep(there.map(({ fight, combat }) => ({ doc: combat, fields: fieldsOf({ name: fight.name }) })));
    await keeper.keep(there.flatMap(({ id, fight }) => fight.foes.map((f) => ({ doc: scene.tokens.find((/** @type {any} */ x) => stampOf(x).id === id && stampOf(x).foe === f.uuid), fields: tokenFields(f) }))));
    if (owed.length) {
      await makeFights(book, scene, owed, keeper);
      await scene.setFlag(MODULE_ID, "fights", [...new Set([...made, ...owed.map((x) => x.id)])]);
    }
    await broughtAgain(scene);
  }
  // the scenes' other people, once the fights have placed theirs
  await writePeople(typed.flatMap(({ n, cast = [], foes = [] }) => (scenes.get(n) && !skip.has(`scene:${n}`) ? [{ scene: scenes.get(n), cast, foes }] : [])));
}
