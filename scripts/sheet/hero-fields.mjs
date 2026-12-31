/**
 * The boxes of the hero sheet that a step of making a hero fills, for the
 * builder to show and write: the sheet stays the only home of each, so what is
 * typed in one stands in the other. Lists the world has names for (Allegiances,
 * Spheres, languages, Professions) are the builder's own pick lists.
 */
import { MODULE_ID } from "./pack.mjs";
import { PRESET } from "../gumshoe/preset.mjs";
import { OFF } from "../pick-math.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { getTable } from "../rules/table-store.mjs";
import { change, tell } from "../rules/undo.mjs";
import { abilityGroups, groupColor, groupOf } from "./ability-groups.mjs";
import { isGear } from "./afflictions.mjs";
import { thresholdFor } from "./foe-build.mjs";
import { groupAbilities } from "./groups.mjs";
import { capOf, occupation, sorceryOf } from "./hero-build.mjs";
import { sheetOf, wealthOf } from "./homes.mjs";
import { TRACKS } from "./layout.mjs";
import { leading } from "./life.mjs";
import { add, read, remove, update } from "./lists.mjs";
import { temporaryOf } from "./temporary.mjs";
import { isOrigin } from "./origin.mjs";
import { noteOwn } from "./threshold.mjs";
import { inTurn } from "./writes.mjs";
import { abilityTip, boxTip, fixedTip, numbersTip } from "./hero-tips.mjs";
import { esc, words } from "../text.mjs";
import { whole } from "../numbers.mjs";
import { doesHtml } from "./item-does.mjs";
import { trackItem } from "./tracks.mjs";

/** @typedef {{name: string, label: string, value: string|number, tip: string, number?: boolean, tick?: {name: string, on: boolean, label: string, tip: string}, options?: {id: string, name: string, on: boolean, tip?: string}[], over?: string, effect?: string}} Field */
/** @typedef {{title?: string, tip?: string, group?: string, color?: string, pair?: boolean, fields: Field[]}} Section */

const t = words("Walk");
const isTrack = (/** @type {any} */ i) => i.type === "generalAbility" && Boolean(i.system.linkToResource);
/** An ability's rank, marked where it is past what it may have without the GM's word. */
const rank = (/** @type {any} */ i) => {
  const value = Number(i.system.rating) || 0;
  const cap = i.type === "investigativeAbility" ? capOf(i) : null;
  return { name: `rank.${i.id}`, label: String(i.name), value, tip: abilityTip(i), number: true, over: cap !== null && value > cap ? t("Over", { n: cap }) : "" };
};

/**
 * A hero's lasting abilities of a type, in the sheet's groups.
 * @param {any} actor
 * @param {"investigativeAbility"|"generalAbility"} type
 */
export function ranksOf(actor, type) {
  const items = actor.items.filter((/** @type {any} */ i) => i.type === type && !isTrack(i) && !temporaryOf(i));
  const groups = type === "generalAbility" ? ["General"] : abilityGroups("investigative").map((g) => g.name);
  return groupAbilities(items.map((/** @type {any} */ item) => ({ id: String(item.id), category: groupOf(item), sort: Number(item.sort) || 0, item })), groups).filter((g) => g.rows.length).map((g) => ({ group: g.group, items: g.rows.map((r) => /** @type {any} */ (r).item) }));
}

const ranks = (/** @type {any} */ actor, /** @type {"investigativeAbility"|"generalAbility"} */ type) =>
  ranksOf(actor, type).map(({ group, items }) => ({ title: type === "generalAbility" ? "" : group, tip: boxTip("investigative"), group, color: groupColor(group), pair: true, fields: items.map(rank) }));

/** A list's lines and the blank ones the rules still give, at least one. */
const blanks = (/** @type {number} */ have, /** @type {number} */ of) => Array.from({ length: Math.max(1, of - have) }, (_, i) => `new${have + i}`);

/**
 * The boxes a step fills.
 * @param {any} actor
 * @param {string} check
 * @param {{key: string, of: number}[]} lines the step's counts
 * @returns {Section[]}
 */
export function fieldsOf(actor, check, lines) {
  const sheet = sheetOf(actor);
  const stat = (/** @type {string} */ key) => ({ name: `stat.${key}`, label: t(`Fixed.${key}`), tip: fixedTip(key), value: whole(actor.system.stats?.[key]?.value ?? actor.system.stats?.[key]), number: true });
  const of = (/** @type {string} */ key) => lines.find((l) => l.key === key)?.of ?? 0;
  switch (check) {
    case "character": {
      const best = read("best", sheet.best);
      const line = (/** @type {string} */ id, value = "") => ({ name: `best.${id}`, label: t("Pick.best"), tip: boxTip("best"), value });
      return [{ fields: [{ name: "adjectives", label: t("Pick.adjectives"), tip: boxTip("adjectives"), value: String(sheet.adjectives ?? "") }, ...best.map((b) => line(b.id, b.text)), ...blanks(best.length, of("drives")).map((id) => line(id))] }];
    }
    case "investigative": return ranks(actor, "investigativeAbility");
    case "general": return ranks(actor, "generalAbility");
    case "tracks": return [{ pair: true, fields: actor.items.filter(isTrack).map(rank) }];
    case "thresholds": return [{ pair: true, fields: TRACKS.map(({ threshold }) => stat(threshold)) }];
    case "gear": {
      const gear = actor.items.filter(isGear).sort((/** @type {any} */ a, /** @type {any} */ b) => a.sort - b.sort);
      const iconic = gear.filter((/** @type {any} */ i) => i.getFlag(MODULE_ID, "iconic")).length;
      return [{ fields: [
        ...gear.map((/** @type {any} */ i) => ({ name: `gear.${i.id}`, label: t("Pick.gear"), tip: boxTip("gear"), value: String(i.name), tick: { name: `iconic.${i.id}`, on: Boolean(i.getFlag(MODULE_ID, "iconic")), label: t("Pick.iconic"), tip: boxTip("iconic") }, does: doesHtml(i, { still: true }) })),
        ...blanks(gear.length, gear.length + of("gear") - iconic).map((id) => ({ name: `gear.${id}`, label: t("Pick.gear"), tip: boxTip("gear"), value: "" })),
      ] }];
    }
    case "grit": return [{ pair: true, fields: [stat("grit")] }];
    case "start": {
      const levels = getTable("lifestyle");
      const at = whole(sheet.lifestyleLevel);
      return [{ fields: [
        { name: "wealth", label: t("Fixed.wealth"), tip: fixedTip("wealth"), value: wealthOf(sheet.wealth), number: true },
        ...(levels.length ? [{ name: "lifestyle", label: t("Pick.lifestyle"), tip: boxTip("lifestyle"), value: at, options: [{ id: "0", name: t("None"), tip: boxTip("lifestyle"), on: !at }, ...levels.map((l, i) => ({ id: String(i + 1), name: String(l.name), on: at === i + 1, tip: numbersTip("lifestyle", l, ["cost", "repute"]) }))] }] : []),
      ] }];
    }
    case "heroName": return [{ fields: [{ name: "name", label: t("Pick.name"), tip: boxTip("name"), value: String(actor.name) }] }];
    default: return [];
  }
}

/**
 * Writes one box to the sheet.
 * @param {any} actor
 * @param {string} name as fieldsOf names it
 * @param {string} typed
 * @param {boolean} on for a box to tick
 * @returns {Promise<unknown>|null} null for a box that is not one of these
 */
export function writeField(actor, name, typed, on) {
  const [what, id = ""] = name.split(".", 2);
  const value = typed.trim();
  const item = actor.items.get(id);
  const flag = (/** @type {Record<string, unknown>} */ data) => actor.setFlag(MODULE_ID, "sheet", data);
  switch (what) {
    case "adjectives": return flag({ adjectives: value });
    case "wealth": return flag({ wealth: whole(value) });
    case "lifestyle": return flag(leading(whole(value)));
    // a hero always has a name
    case "name": return value ? actor.update({ name: value }) : Promise.resolve();
    case "stat": return actor.update(noteOwn(actor, { system: { stats: { [id]: whole(value) } } }));
    // the points go with the rank: a new hero has spent none
    case "rank": return inTurn(actor, () => item?.update({ system: { rating: whole(value), pool: Math.max(0, Number(item.system.pool) + whole(value) - Number(item.system.rating)) } }));
    case "best": return inTurn(actor, () => {
      const now = sheetOf(actor).best;
      const has = read("best", now).some((e) => e.id === id);
      if (!has && !value) return undefined;
      const whichBest = () => {
        if (!has) return add("best", now, foundry.utils.randomID(), { text: value });
        return value ? update("best", now, id, { text: value }) : remove("best", now, id);
      };
      return flag({ best: whichBest() });
    });
    case "gear":
      if (item) return value ? item.update({ name: value }) : item.delete();
      // what a hero is made with is iconic, until it is unticked
      return value ? actor.createEmbeddedDocuments("Item", [{ type: "equipment", name: value, system: { categoryId: "general" }, flags: { [MODULE_ID]: { iconic: true } } }]) : Promise.resolve();
    case "iconic": return item ? item.setFlag(MODULE_ID, "iconic", on) : Promise.resolve();
    default: return null;
  }
}

/**
 * What putting a step back to how a new hero has it changes, by its check.
 * @param {any} actor
 * @param {string} check
 * @returns {{updates: {doc: any, update: Record<string, unknown>}[], gone: any[]}} only what differs now
 */
export function resetOf(actor, check) {
  /** @type {{doc: any, update: Record<string, unknown>}[]} */
  const all = [];
  /** @type {any[]} */
  let gone = [];
  const flags = (/** @type {Record<string, unknown>} */ data) => all.push({ doc: actor, update: Object.fromEntries(Object.entries(data).map(([k, v]) => [`flags.${MODULE_ID}.sheet.${k}`, v])) });
  const none = (/** @type {any[]} */ items) => all.push(...items.map((doc) => ({ doc, update: { "system.rating": 0, "system.pool": 0 } })));
  const abilities = (/** @type {"investigativeAbility"|"generalAbility"} */ type) => ranksOf(actor, type).flatMap((g) => g.items);
  switch (check) {
    case "profession": {
      const held = occupation(actor);
      if (held) all.push({ doc: held, update: { name: PRESET.occupationLabel } });
      gone = actor.items.filter(isOrigin);
      break;
    }
    case "character": flags({ adjectives: "", best: [] });
      break;
    case "investigative": none(abilities("investigativeAbility"));
      flags({ languages: [], tier: "" });
      break;
    case "allegiances": flags({ allegiances: [] });
      break;
    case "general": none(abilities("generalAbility"));
      break;
    case "tracks": none(actor.items.filter(isTrack));
      break;
    case "thresholds":
      // back to what the ranks bring
      for (const { key, threshold } of TRACKS) {
        const rating = Number(trackItem(actor, key)?.system.rating) || 0;
        all.push({ doc: actor, update: { [`system.stats.${threshold}`]: thresholdFor(rating, rulesValues()) ?? 0 } });
        flags({ [`ownThreshold.${key}`]: false });
      }
      break;
    case "sorcery": {
      const sorcery = sorceryOf(actor);
      if (sorcery) all.push({ doc: sorcery, update: { [`flags.${MODULE_ID}.role.track`]: OFF } });
      flags({ learned: "", spheres: [] });
      break;
    }
    case "gear": gone = actor.items.filter(isGear);
      break;
    case "grit": all.push({ doc: actor, update: { "system.stats.grit": 0 } });
      break;
    case "start": flags(/** @type {Record<string, unknown>} */ (foundry.utils.flattenObject({ wealth: 0, ...leading(0) })));
      break;
    default:
  }
  // a value never set is as good as blank
  const blank = (/** @type {any} */ v) => !v || v === OFF || (Array.isArray(v) && !v.length);
  const differs = (/** @type {any} */ doc, /** @type {string} */ path, /** @type {any} */ to) => {
    const now = foundry.utils.getProperty(doc.toObject(), path);
    return !(blank(now) && blank(to)) && !foundry.utils.equals(now, to);
  };
  return { gone, updates: all.map(({ doc, update: changes }) => ({ doc, update: Object.fromEntries(Object.entries(changes).filter(([path, to]) => differs(doc, path, to))) })).filter((u) => Object.keys(u.update).length) };
}

/**
 * Puts a step back to how a new hero has it; the chat line can undo it.
 * @param {any} actor
 * @param {string} check
 * @param {string} says what the chat line says
 */
export async function resetStep(actor, check, says) {
  const { updates, gone } = resetOf(actor, check);
  const ended = gone.map((/** @type {any} */ i) => ({ on: String(actor.uuid), type: /** @type {const} */ ("Item"), data: i.toObject() }));
  const changes = await inTurn(actor, async () => {
    const done = [];
    for (const u of updates) done.push(...(await change(u.doc, u.update)));
    if (gone.length) await actor.deleteEmbeddedDocuments("Item", gone.map((/** @type {any} */ i) => i.id));
    return done;
  });
  await tell(actor, `<p>${esc(says)}</p>`, { changes, ended });
}
