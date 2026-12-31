/**
 * What the optional rules that change the heroes' own abilities do once they
 * are turned: two more abilities on every hero, and a printed one under
 * another name. Both go through the table of the ability groups, where the GM
 * sees and edits them, and come off it when the rule is turned off. What a
 * hero spent on them stays on the hero, off the sheet.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { abilityGroups, abilityOf, giveTableBlanks } from "../sheet/ability-groups.mjs";
import { ability, abilityKey } from "../sheet/abilities.mjs";
import { heroes } from "../dashboard/table-heroes.mjs";
import { HOUSE_ABILITIES, itemsFor, readItems } from "./option-items.mjs";
import { OPTION_HOOK, optionOn } from "./option-on.mjs";
import { setTable } from "./rules.mjs";
import { getTable } from "./table-store.mjs";

/** The ability an optional rule gives another name. */
const RENAMED = "felonious-intent";
/** The abilities with another Talent under an optional rule, in the order of the Talents. */
const RETOLD = ["bind-wounds", "burglary"];

/**
 * The Talent an optional rule puts in place of an ability's own; null while it does not.
 * @param {string} key the ability's
 * @returns {{name: string, note: string}|null}
 */
export function otherTalent(key) {
  const at = RETOLD.indexOf(key);
  if (at < 0 || !optionOn("otherTalents")) return null;
  const item = itemsFor("otherTalents").at(at);
  return item ? { name: item.name, note: item.system?.note ?? "" } : null;
}

/**
 * The switch that is off for what is being given to a hero: a gun, an Ancestry, or a Profession the books do not print.
 * @param {any} item it, or its line in a compendium's index with the module's flags
 * @returns {import("./option-on.mjs").Option|null} null for what may be given
 */
export function barredBy(item) {
  const flags = item.flags?.[MODULE_ID] ?? {};
  const stamp = flags.import;
  const kind = String(stamp?.id ?? "").split(".")[1];
  const printed = stamp?.book === "core" || Boolean(flags.group);
  const origin = item.type === `${MODULE_ID}.origin` ? String(item.system.kind) : "";
  /** @type {import("./option-on.mjs").Option|null} */
  let rule = null;
  if (kind === "firearm") rule = "firearms";
  else if (origin === "ancestry") rule = "ancestries";
  else if (origin && !printed) rule = "ownProfessions";
  return rule && !optionOn(rule) ? rule : null;
}

/** The name a printed ability goes by while an optional rule gives it another; "" for its own. */
const nameNow = (/** @type {string} */ key) => (key === RENAMED && optionOn("dangerSense") ? (itemsFor("dangerSense").at(0)?.name ?? "") : "");

/** The same, as a change to an ability a hero is given. */
export function calledNow(/** @type {string} */ key) {
  const name = nameNow(key);
  return name ? { name } : {};
}

/** Changes the abilities the groups' table names, and keeps the rest of it. */
const changeTable = (/** @type {(abilities: any[], group: any) => any[]} */ by) => setTable("abilityGroups", getTable("abilityGroups").map((/** @type {any} */ g) => ({ ...g, abilities: by([...(g.abilities ?? [])], g) })));

/** The heroes at the table. */
const all = () => /** @type {any[]} */ (heroes().map((h) => game.actors?.get(h.id)).filter(Boolean));

/** Puts the articles' abilities in their group and on every hero, or takes them out of the groups. */
async function turnHouse(/** @type {boolean} */ on) {
  const items = itemsFor("divineMagic");
  const docs = /** @type {any[]} */ (await Promise.all(items.map((i) => foundry.utils.fromUuid(i.uuid))));
  const rows = docs.map((d, i) => ({ key: HOUSE_ABILITIES[i], name: String(d.name), group: String(d.system.categoryId) }));
  await changeTable((abilities, group) => [
    ...abilities.filter((a) => !HOUSE_ABILITIES.includes(a.key)),
    ...(on ? rows.filter((r) => r.group === group.name).map(({ key, name }) => ({ key, name })) : []),
  ]);
  if (on) for (const actor of all()) await giveTableBlanks(actor, new Set(actor.items.map((/** @type {any} */ i) => abilityKey(i, MODULE_ID))));
}

/** Gives the renamed ability its other name, or its own back; one the GM named by hand keeps that. */
async function turnName() {
  const own = ability(RENAMED)?.name ?? "";
  const other = itemsFor("dangerSense").at(0)?.name;
  if (!other) return;
  const [from, to] = optionOn("dangerSense") ? [own, other] : [other, own];
  await changeTable((abilities) => abilities.map((a) => (a.key === RENAMED && a.name === from ? { ...a, name: to } : a)));
  for (const actor of all()) {
    const item = abilityOf(actor, RENAMED);
    if (item?.name === from) await item.update({ name: to });
  }
}

/** Follows the switches, on one GM's seat. */
export function registerOptionPlay() {
  Hooks.once("ready", () => {
    void readItems();
  });
  Hooks.on(/** @type {any} */ (OPTION_HOOK), async (/** @type {string} */ key) => {
    await readItems();
    // the sheets were drawn before the names were read
    if (key === "otherTalents") for (const app of /** @type {any} */ (foundry).applications.instances.values()) if (app.document?.type === "pc") void app.render();
    if (!game.users?.activeGM?.isSelf || !abilityGroups().length) return;
    if (key === "divineMagic") await turnHouse(optionOn("divineMagic"));
    else if (key === "dangerSense") await turnName();
  });
}
