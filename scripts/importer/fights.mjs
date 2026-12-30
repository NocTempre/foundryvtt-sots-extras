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

/** The book's values of a foe's token in a fight, as a second import compares them. */
const tokenFields = (/** @type {Fight["foes"][number]} */ foe) =>
  foe.many ? fieldsOf({ [`flags.${MODULE_ID}.${MANY}`]: { n: foe.many.n, perHero: Boolean(foe.many.perHero) } }).map((f) => ({ ...f, show: (/** @type {any} */ v) => (v?.n ? t(v.perHero ? "ShownEach" : "Shown", { n: v.n }) : "1") })) : [];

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
    for (const fight of fights) {
      const id = `${book}.fight.${fight.key}`;
      if (made.has(id) && !again.has(id)) {
        const combat = /** @type {any} */ (game.combats?.find((/** @type {any} */ c) => stampOf(c).id === id));
        // one under way is the table's
        if (!combat || combat.started) continue;
        await keeper.keep([{ doc: combat, fields: fieldsOf({ name: fight.name }) }]);
        await keeper.keep(fight.foes.map((f) => ({ doc: scene.tokens.find((/** @type {any} */ x) => stampOf(x).id === id && stampOf(x).foe === f.uuid), fields: tokenFields(f) })));
        continue;
      }
      const at = placesOn(scene, fight.foes.length);
      const data = await Promise.all(fight.foes.map(async (f, i) => {
        const actor = /** @type {any} */ (foundry.utils.fromUuidSync(f.uuid));
        const flags = { [MODULE_ID]: { import: { id, book: bookIn(book), foe: f.uuid }, ...(f.many ? { [MANY]: { n: f.many.n, perHero: Boolean(f.many.perHero) } } : {}), ...(f.waits ? { [WAITS]: true } : {}) } };
        return foundry.utils.mergeObject((await actor.getTokenDocument({ ...at[i], name: f.name, hidden: true, ...(f.many ? { actorLink: false } : {}) })).toObject(), { flags });
      }));
      const tokens = await scene.createEmbeddedDocuments("Token", data);
      const combat = await /** @type {any} */ (CONFIG).Combat.documentClass.create({
        name: fight.name,
        scene: scene.id,
        active: false,
        flags: { [MODULE_ID]: { import: { id, book: bookIn(book) } } },
      });
      // added to the fight, not made with it: the system gives those who join the fight's own kind of turn
      await combat.createEmbeddedDocuments("Combatant", tokens.map((/** @type {any} */ x) => ({ actorId: x.actorId, tokenId: x.id, sceneId: scene.id, hidden: true })));
      await keeper.keep([{ doc: combat, made: true, fields: fieldsOf({ name: fight.name }) }]);
      // Foundry gives the tokens back in any order
      await keeper.keep(fight.foes.map((f) => ({ doc: tokens.find((/** @type {any} */ x) => stampOf(x).foe === f.uuid), made: true, fields: tokenFields(f) })));
      made.add(id);
      await scene.setFlag(MODULE_ID, "fights", [...made]);
    }
    await broughtAgain(scene);
  }
  // the scenes' other people, once the fights have placed theirs
  await writePeople(typed.flatMap(({ n, cast = [], foes = [] }) => (scenes.get(n) && !skip.has(`scene:${n}`) ? [{ scene: scenes.get(n), cast, foes }] : [])));
}
