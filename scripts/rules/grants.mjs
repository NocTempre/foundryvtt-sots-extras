/**
 * What the GM gives the heroes, in one window: a refill, Advancement points,
 * Wealth, Favors, ranks, a rest. A reason fills in the rows the rules give for
 * it, and each row can be changed, taken out or given to some of them alone.
 * One card says what was given, its Undo takes it back, and what a hero
 * gained is noted in the hero's journal.
 */
import { linkPages } from "../page-links.mjs";
import { adventures } from "../adventure/scenes.mjs";
import { partyActor, partyHeroes, setMember } from "../party.mjs";
import { CUSTOM } from "../pick-math.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { allegianceKey } from "../sheet/allegiance-key.mjs";
import { groupColor, groupOf } from "../sheet/ability-groups.mjs";
import { boardHead } from "../sheet/board-parts.mjs";
import { granted } from "../sheet/hero-journal.mjs";
import { comeTo, landsOf } from "../sheet/lands.mjs";
import { add, owe, read } from "../sheet/lists.mjs";
import { ask } from "../sheet/ask.mjs";
import { factionLink, factionsFor } from "../sheet/factions.mjs";
import { finishedOf, wealthOf } from "../sheet/homes.mjs";
import { leading, ownRepute } from "../sheet/life.mjs";
import { stackHtml } from "../sheet/stack.mjs";
import { groupPick, TEMPORARY, temporaries, temporariesOf, temporaryItem, temporaryOf } from "../sheet/temporary.mjs";
import { changeRefresh } from "../sheet/pools.mjs";
import { inTurn, removal } from "../sheet/writes.mjs";
import { bondsOf, endBonds } from "./bond.mjs";
import { fading } from "./curses.mjs";
import { askResist } from "./diseases.mjs";
import { endingAnew } from "./effects.mjs";
import { namesOf } from "./names.mjs";
import { rulesValues, setRules } from "./rules.mjs";
import { gain, givePoints, renewHall, richLife, rulesNow, sanctumNames, sanctumOf } from "./sanctum.mjs";
import { getTable, paletteColor } from "./table-store.mjs";
import { change, changeItems, tell, valuesNow } from "./undo.mjs";
import { wornOff } from "./wracks.mjs";
import { usesOf } from "./worn.mjs";
import { actorWith } from "../find.mjs";
import { GM, onRelay, relay } from "../relay.mjs";
import { esc, listOf, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { WIDTHS } from "../window-size.mjs";

const t = words("Grants");

/** @typedef {{kind: string, pick?: string, name?: string, n?: number, all?: boolean, who?: string[], each?: boolean, good?: string, id?: string, when?: string, on?: boolean, key?: string, shown?: boolean, given?: string[], rest?: boolean}} Grant a row: pick: which refill, end or group; name: a faction, the land the heroes are in or a new ability; who: the heroes' ids, while not all; each, good and id: of an ability for one adventure, whether each hero gets the points, what they are good for and its place in the party's list; when: only on a row of an adventure's own rewards, what has to have happened, or ""; on: whether it did; key: what the reward is known by; shown: whether the players see it before it is given; given: the ids of the heroes who had it, none where the party did, unset until then; rest: whether the window picked who it is for, as those who have not had it */
/** @typedef {{page?: string, rows?: Grant[], had?: Record<string, Pick<Grant, "shown"|"given">>}} Rewards what an adventure gives at its end, on its journal, the page that says so, and what became of each reward by its key: beside the rows, so that one Undo leaves the others alone */
/** @typedef {"ally"|"enemy"} Side */

/** The world setting that keeps what each Grant button gives. */
const SETUPS = "grantSetups";

/** The flag of an adventure's journal that keeps its rewards. */
const REWARDS = "rewards";

/** The adventures' ends are given one after another. */
const ENDINGS = {};

/** The reasons an adventure's own rewards belong to. */
const ENDS = ["end", "momentous"];

/** What has a number, and the colour of its tokens. */
const COUNTED = /** @type {Record<string, string>} */ ({ advance: "advance", wealth: "wealth", tokens: "refresh", days: "ink", favor: "ally", grudge: "enemy", ally: "ally", enemy: "enemy", temporary: "temporary", sanctum: "sanctum" });

/** An Allegiance's kinds: the side each is on, and whether it is a rank that lasts. */
const OWES = /** @type {const} */ ({ favor: { side: "for", ranks: false }, grudge: { side: "against", ranks: false }, ally: { side: "for", ranks: true }, enemy: { side: "against", ranks: true } });

/** What some kinds are of. */
const PICKS = /** @type {Record<string, string[]>} */ ({ refill: ["general", "tracks", "lasting", "investigative", "sanctum"], ends: ["temporary", "glyphs", "lifestyle", "bonds"] });

/** The kinds as the list groups them; the abilities follow. */
const KINDS = /** @type {Record<string, string[]>} */ ({ points: ["advance", "wealth", "temporary", "sanctum"], allegiances: Object.keys(OWES), time: ["refill", "days", "tokens", "renew", "ends", "aside", "back"] });

/** What is so many for each hero, which a card says. */
const EACH = new Set(["advance", "wealth", ...Object.keys(OWES)]);

/** The kinds that say more of themselves. */
const OF = new Set([...Object.keys(PICKS), ...Object.keys(OWES), "aside", "temporary", "wealth"]);

const ABILITY = "ability:";

/** What gear keeps of its use: points lent, uses gone, worked this scene or adventure. */
const USED = ["lent", "used", "reputeUsed", "usedScene", "usedNow"];

/** @returns {Rewards} what an adventure gives at its end */
const rewardsOf = (/** @type {string} */ id) => /** @type {any} */ (game.journal)?.get(id)?.getFlag(MODULE_ID, REWARDS) ?? {};

/** An adventure's own rewards, each with its key; one no window has kept yet goes by its place. */
const rewardRows = (/** @type {string} */ id) => {
  const { rows = [], had = {} } = rewardsOf(id);
  return rows.map((g, i) => {
    const key = g.key || `reward${i + 1}`;
    return /** @type {Grant & {key: string}} */ ({ ...g, key, ...had[key] });
  });
};

/** What became so far of all an adventure's end gives, by its key: its own rewards, and the rows the rules add. */
const hadOf = (/** @type {string} */ id) => new Map([...Object.entries(rewardsOf(id).had ?? {}), ...rewardRows(id).map((g) => /** @type {const} */ ([g.key, g]))]);

/** What a row the rules add to an adventure's end is known by. */
const ruleKey = (/** @type {Grant} */ { kind, pick }) => ["end", kind, pick].filter(Boolean).join("_");

/**
 * Writes what became of some of an adventure's own rewards.
 * @param {string} id
 * @param {Record<string, Pick<Grant, "shown"|"given">>} marks by the reward's key
 */
async function markRewards(id, marks) {
  const written = Object.entries(marks).flatMap(([key, mark]) => Object.entries(mark).map(([field, value]) => [`flags.${MODULE_ID}.${REWARDS}.had.${key}.${field}`, value]));
  return written.length ? change(/** @type {any} */ (game.journal)?.get(id), Object.fromEntries(written)) : [];
}

/** How many of an adventure's own rewards were given, or shown to the players. */
export const rewardsHad = (/** @type {string} */ id) => rewardRows(id).filter((g) => g.given ?? g.shown).length;

/** Forgets who was given an adventure's own rewards, and hides them again. */
export async function forgetRewards(/** @type {any} */ journal) {
  if (rewardsOf(journal.id).had) await journal.update({ [`flags.${MODULE_ID}.${REWARDS}.had`]: removal() });
}

/**
 * An adventure's own rewards as this seat sees them: all of them for the GM, for a player those given or shown.
 * @param {string} id the adventure's journal's id
 */
export const rewardCards = (id) => rewardRows(id).filter((g) => g.kind && (game.user?.isGM || g.shown || g.given)).map((g) => {
  const what = wordsOf(g);
  const names = (g.given ?? []).map((who) => String(actorWith(who)?.name ?? "")).filter(Boolean);
  return { key: g.key, text: (g.given?.length ?? (g.all ? 2 : 0)) > 1 && EACH.has(g.kind) ? t("Did.each", { what }) : what, when: g.when ?? "", given: g.given ? listOf(names) : null, shown: Boolean(g.shown) };
});

/** Shows the players a reward before it is given, or hides it again. */
export const turnReward = (/** @type {string} */ id, /** @type {string} */ key) => inTurn(/** @type {any} */ (game.journal)?.get(id) ?? {}, () => markRewards(id, { [key]: { shown: !rewardRows(id).find((g) => g.key === key)?.shown } }));

/** The adventure of the scene on screen, or the only one there is. */
function adventureNow() {
  const all = adventures();
  const of = /** @type {any} */ (game.scenes)?.viewed?.getFlag(MODULE_ID, "adventure")?.journal;
  return String((all.find((j) => j.id === of) ?? (all.length === 1 ? all[0] : null))?.id ?? "");
}

/**
 * The rows the rules give for each reason, with the page that says so.
 * @type {Partial<Record<string, {page: string, rows: (heroes: any[]) => Grant[]}>>}
 */
const REASONS = {
  begin: { page: "SotS p. 97", rows: (heroes) => [{ kind: "refill", pick: "investigative" }, ...(sanctumOf() ? [{ kind: "refill", pick: "sanctum" }] : []), { kind: "renew" }, ...unbinding(heroes)] },
  rest: { page: "SotS p. 79, 98", rows: () => [{ kind: "days", n: 1 }, ...(int(rulesValues().restTokens) > 0 ? [{ kind: "tokens", n: int(rulesValues().restTokens) }] : [])] },
  refill: { page: "SotS p. 97", rows: () => [{ kind: "refill", pick: "general" }, { kind: "refill", pick: "tracks" }, { kind: "days", n: 1 }] },
  end: { page: "SotS p. 98, 127", rows: (heroes) => ending(heroes, int(rulesValues().advancePoints)) },
  momentous: { page: "SotS p. 98, 127", rows: (heroes) => ending(heroes, int(rulesValues().advancePoints) + int(rulesValues().advanceMomentous)) },
  travel: { page: "SotS p. 220", rows: () => [{ kind: "aside" }] },
  home: { page: "SotS p. 220", rows: () => [{ kind: "back" }] },
  helped: { page: "SotS p. 54", rows: () => [{ kind: "favor", n: 1 }] },
  thwarted: { page: "SotS p. 55", rows: () => [{ kind: "grudge", n: 1 }] },
  treasure: { page: "SotS p. 130", rows: () => [{ kind: "wealth", n: 0 }] },
  needs: { page: "SotS p. 224", rows: () => [{ kind: "temporary", pick: "General", n: 1 }] },
};

/**
 * The row that ends the heroes' bonds with animals, where there are any.
 * @param {any[]} heroes
 * @returns {Grant[]}
 */
const unbinding = (heroes) => (bondsOf(heroes).length ? [{ kind: "ends", pick: "bonds" }] : []);

/** Whether a hero has a Lifestyle, or Repute, that ends with the adventure (core p. 99, 127). */
const livesNow = (/** @type {any} */ actor) => ownRepute(actor).most > 0 || !["", "0"].includes(String(actor.getFlag(MODULE_ID, "sheet")?.lifestyleLevel ?? ""));

/**
 * What the end of an adventure gives; what no hero has to end is left out.
 * @param {any[]} heroes
 * @param {number} points
 * @returns {Grant[]}
 */
const ending = (heroes, points) => [
  { kind: "refill", pick: "general" },
  { kind: "refill", pick: "tracks" },
  ...(heroes.some((a) => Object.values(a.getFlag(MODULE_ID, "lasting") ?? {}).some((n) => int(n) > 0)) ? [{ kind: "refill", pick: "lasting" }] : []),
  ...(temporaries().length ? [{ kind: "ends", pick: "temporary" }] : []),
  ...(heroes.some((a) => fading(a).length) ? [{ kind: "ends", pick: "glyphs" }] : []),
  ...(heroes.some(livesNow) ? [{ kind: "ends", pick: "lifestyle" }] : []),
  ...unbinding(heroes),
  { kind: "advance", n: points },
  ...(sanctumOf() ? [{ kind: "sanctum", n: gain(heroes).n }] : []),
];

/**
 * The abilities the heroes have, by name, each with its group; none that is there for one adventure.
 * @param {any[]} heroes
 */
const abilitiesOf = (heroes) =>
  [...new Map(heroes.flatMap((a) => a.items.filter((/** @type {any} */ i) => ["generalAbility", "investigativeAbility"].includes(i.type) && !temporaryOf(i)).map((/** @type {any} */ i) => /** @type {[string, any]} */ ([i.name, i])))).values()].sort((a, b) => a.name.localeCompare(b.name));

/**
 * @param {string} kind
 * @param {any[]} abilities
 */
const colorOf = (kind, abilities) => {
  const item = kind.startsWith(ABILITY) ? abilities.find((i) => i.name === kind.slice(ABILITY.length)) : null;
  if (item) return item.system.linkToResource ? paletteColor(item.system.resourceId) : groupColor(groupOf(item));
  return paletteColor(COUNTED[kind] ?? "ink");
};

/**
 * A pick list's choices.
 * @param {string[]} keys
 * @param {string} at where their words are
 * @param {string} picked
 */
const options = (keys, at, picked) => keys.map((k) => `<option value="${esc(k)}" ${k === picked ? "selected" : ""}>${esc(t(`${at}.${k}`))}</option>`).join("");

/** Whether a row is the sanctum's, which no hero is given. */
const isHall = (/** @type {Grant} */ { kind, pick }) => kind === "sanctum" || (kind === "refill" && pick === "sanctum");

/** What an adventure's end gives the sanctum, and for whom. */
function hallSays(/** @type {any[]} */ heroes) {
  const { rich } = gain(heroes);
  const { adventure, life } = rulesNow();
  return [t("Says.sanctum", { n: adventure }), ...rich.map((name) => t("Says.sanctumLife", { n: life, name, life: richLife() }))].join(", ");
}

/**
 * What a row says of its kind: which refill, whose Favor, how rich a life.
 * @param {Grant} g
 */
function detail({ kind, pick = "", name = "", when }) {
  if (!kind || !OF.has(kind)) return "";
  const label = esc(t(`Of.${kind}`));
  const text = (/** @type {string} */ list) => `<input type="text" data-g="name" ${list ? `list="${list}"` : ""} value="${esc(name)}" placeholder="${label}" aria-label="${label}">`;
  if (kind in PICKS) return `<select data-g="pick" aria-label="${label}">${options(PICKS[kind], `Picks.${kind}`, pick)}</select>`;
  if (kind in OWES) return text("sots-grant-factions");
  if (kind === "aside") return text("sots-grant-lands");
  if (kind === "temporary") return `${text("")}${groupPick({ group: pick, field: 'data-g="pick"', own: 'data-g="own"', label: t("Group") })}`;
  // a reward says what it is pay for
  if (kind === "wealth" && when !== undefined) return text("");
  const levels = getTable("lifestyle");
  // treasure for a life of one kind: its cost for each hero
  if (kind === "wealth" && levels.length) return `<select data-treasure aria-label="${label}"><option value="">${label}</option>${levels.map((l) => `<option value="${int(l.cost)}">${esc(l.name ?? "")} (${int(l.cost)})</option>`).join("")}</select>`;
  return "";
}

/**
 * One row of the window.
 * @param {Grant} g
 * @param {any[]} heroes
 * @param {boolean} [given] whether the reason put it there
 */
function rowHtml(g, heroes, given = false) {
  const abilities = abilitiesOf(heroes);
  const { kind, n = 1, each = false, good = "", when } = g;
  const { all, who, on, rest } = whoseNow(g, heroes);
  const reward = when !== undefined;
  const counted = kind in COUNTED || kind.startsWith(ABILITY);
  const rowName = () => {
    if (kind.startsWith(ABILITY)) return kind.slice(ABILITY.length);
    return kind ? t(`Kinds.${kind}`) : t("More");
  };
  const name = rowName();
  const known = (/** @type {string} */ type) => abilities.filter((i) => i.type === type).map((i) => `<option value="${esc(ABILITY + i.name)}" ${kind === ABILITY + i.name ? "selected" : ""}>${esc(i.name)}</option>`).join("");
  const kinds = `${kind ? "" : `<option value="">${esc(t("Pick"))}</option>`}${Object.entries(KINDS).map(([group, list]) => `<optgroup label="${esc(t(`Groups.${group}`))}">${options(list, "Kinds", kind)}</optgroup>`).join("")}${["investigativeAbility", "generalAbility"].map((type) => `<optgroup label="${esc(t(`Groups.${type}`))}">${known(type)}</optgroup>`).join("")}`;
  const shares = kind === "temporary" ? `<select data-g="each" aria-label="${esc(t("Whose"))}"><option value="">${esc(t("Shared"))}</option><option value="each" ${each ? "selected" : ""}>${esc(t("Each"))}</option></select>` : "";
  const line = (/** @type {string} */ field, /** @type {string} */ label, /** @type {string} */ value) => `<label class="sots-grant-line"><b>${esc(t(label))}</b> <input type="text" data-g="${field}" value="${esc(value)}"></label>`;
  const lines = `${reward ? line("when", "If", when) : ""}${kind === "temporary" ? line("good", "Good", good) : ""}`;
  const peopleField = () => {
    if (isHall(g)) return "";
    return shares && !each
      ? shares
      : `${shares}<label class="sots-grant-all"><input type="checkbox" data-g="all" ${all ? "checked" : ""}> ${esc(t("All"))}</label><span class="sots-grant-who">${heroes.map((a) => `<label><input type="checkbox" data-g="who" value="${esc(a.id)}" ${all || who.includes(a.id) ? "checked" : ""} ${all ? "disabled" : ""}> ${esc(a.name)}</label>`).join("")}</span>`;
  };
  const people = peopleField();
  return `<div class="sots-grant" data-kind="${esc(kind)}" ${given ? "data-given" : ""} ${knownAs(g, rest)} style="--sots-extras-dot: ${esc(colorOf(kind, abilities))}">${reward ? `<input type="checkbox" class="sots-grant-on" data-g="on" ${on ? "checked" : ""} aria-label="${esc(t("Happened", { name }))}" data-tooltip>` : ""}<div class="sots-grant-what"><select data-g="kind" aria-label="${esc(kind ? t("Instead", { name }) : t("What"))}">${kinds}</select>${detail(g)}</div><div class="sots-grant-n">${counted ? stackHtml({ name, value: Math.max(0, int(n)), max: 99, input: 'data-g="n"', pile: "disabled" }) : ""}</div><div class="sots-grant-people">${people}</div><button type="button" class="sots-grant-drop" data-grant-drop aria-label="${esc(t("Drop", { name }))}"><i class="fa-solid fa-xmark" inert></i></button>${lines}${hadHtml(g)}<small class="sots-grant-says">${esc(says(g, heroes))}</small></div>`;
}

/** What a row keeps of itself that no field of it shows: which reward or row of the rules it is, who had it, and whether the window picked whom it is for. */
function knownAs(/** @type {Grant} */ { key, when, given }, /** @type {boolean} */ rest) {
  const ofRules = key ? `data-rule="${esc(key)}"` : "";
  return [when === undefined ? ofRules : `data-reward="${esc(key)}"`, given ? `data-had="${esc(given.join(" "))}"` : "", rest ? "data-rest" : ""].filter(Boolean).join(" ");
}

/**
 * Who a row is for, and whether it is given: a reward given before is not given again unasked, and is then for those it is meant for who have not had it.
 * @param {Grant} g on: only once the window has shown it
 * @param {any[]} heroes
 * @returns {Required<Pick<Grant, "on"|"all"|"who"|"rest">>}
 */
function whoseNow({ given, when, on, who, all = !who, rest = false }, heroes) {
  if (on !== undefined) return { on, all, who: who ?? [], rest };
  const left = (all ? heroes.map((a) => String(a.id)) : who ?? []).filter((id) => !given?.includes(id));
  const isRest = Boolean(given?.length) && left.length > 0;
  return { on: !when && !given, ...(isRest ? { all: false, who: left } : { all, who: who ?? [] }), rest: isRest };
}

/** The line that says who had a reward already. */
function hadHtml(/** @type {Grant} */ { given }) {
  if (!given) return "";
  const names = given.map((id) => String(actorWith(id)?.name ?? "")).filter(Boolean);
  return `<small class="sots-grant-had">${esc(names.length ? t("Had", { who: listOf(names) }) : t("HadAll"))}</small>`;
}

/**
 * What a row's small print says: what a refill leaves out, what the treasure comes to.
 * @param {Grant} g
 * @param {any[]} heroes
 */
function says({ kind, pick = "", n = 0, all, who, each }, heroes) {
  const rules = rulesValues();
  if (kind === "days") return t("Says.days", { n: int(rules.restHeals), days: int(rules.restClears) });
  if (kind === "wealth" && int(n)) return t("InAll", { n: int(n) * (all || !who ? heroes.length : who.length) });
  if (kind === "sanctum") return hallSays(heroes);
  if (kind === "refill" && pick === "investigative") return t("Says.investigative");
  if (kind === "temporary" && each) return t("Says.each");
  return ["renew", "aside", "back", "temporary", "tokens"].includes(kind) ? t(`Says.${kind}`) : "";
}

/**
 * The rows as they stand in the window.
 * @param {HTMLElement} form
 * @returns {Grant[]}
 */
const rowsIn = (form) => /** @type {HTMLElement[]} */ ([...form.querySelectorAll(".sots-grant")]).map(rowIn);

/**
 * @param {HTMLElement} row
 * @returns {Grant}
 */
function rowIn(row) {
  const value = (/** @type {string} */ key) => /** @type {HTMLInputElement|HTMLSelectElement|null} */ (row.querySelector(`[data-g="${key}"]`))?.value ?? "";
  const all = /** @type {HTMLInputElement|null} */ (row.querySelector('[data-g="all"]'))?.checked ?? true;
  const who = /** @type {HTMLInputElement[]} */ ([...row.querySelectorAll('[data-g="who"]:checked')]).map((el) => el.value);
  const pick = value("pick");
  const kind = value("kind");
  const on = /** @type {HTMLInputElement|null} */ (row.querySelector('[data-g="on"]'));
  return {
    kind,
    pick: pick === CUSTOM ? value("own").trim() || (game.i18n?.localize("SOTS-EXTRAS.Pick.Custom") ?? "") : pick,
    name: value("name").trim(),
    n: Math.max(0, int(value("n"))),
    all,
    ...(all ? {} : { who }),
    ...(kind === "temporary" ? { each: value("each") === "each", good: value("good").trim() } : {}),
    ...(on ? { when: value("when").trim(), on: on.checked, ...(row.dataset.reward ? { key: row.dataset.reward } : {}) } : {}),
    ...(row.dataset.rule ? { key: row.dataset.rule } : {}),
    ...(row.dataset.had === undefined ? {} : { given: row.dataset.had.split(" ").filter(Boolean) }),
    ...(row.dataset.rest === undefined ? {} : { rest: true }),
  };
}

/** The factions and the lands the heroes' sheets name, as lists to pick from. */
function namesHtml(/** @type {any[]} */ heroes) {
  const sheets = heroes.map((a) => a.getFlag(MODULE_ID, "sheet"));
  const factions = [...sheets.flatMap((s) => factionsFor(s?.land)).map((f) => f.name), ...sheets.flatMap((s) => read("allegiances", s?.allegiances).map((x) => x.name))];
  const lands = sheets.flatMap((s) => [s?.land, ...(landsOf(s)?.aside ?? []).map((x) => x.land)]);
  const list = (/** @type {string} */ id, /** @type {string[]} */ names) => `<datalist id="${id}">${[...new Set(names.filter(Boolean))].sort((a, b) => a.localeCompare(b)).map((n) => `<option value="${esc(n)}"></option>`).join("")}</datalist>`;
  return `${list("sots-grant-factions", factions)}${list("sots-grant-lands", lands)}`;
}

/** The pick of the adventure that ends, where the world has any. */
const adventurePick = () => (adventures().length ? `<select name="adventure" aria-label="${esc(t("Which"))}" data-tooltip><option value="">${esc(t("NoAdventure"))}</option>${adventures().map((j) => `<option value="${esc(j.id)}">${esc(j.name)}</option>`).join("")}</select>` : "");

/** The window's first line: the reason, and, while no Grant button is being set up, the adventure and the buttons beside it. */
function topHtml(/** @type {string} */ reason, /** @type {Side|""} */ side) {
  const known = !reason || reason in REASONS;
  const buttons = `<button type="button" class="sots-more" data-grant-keep data-tooltip="${esc(t("KeepRewards"))}">${esc(t("Keep"))}</button><button type="button" class="sots-more" data-grant-shares>${esc(t("Shares"))}</button>`;
  return `<div class="sots-grant-top"><label for="sots-grant-reason">${esc(t("Reason"))}</label><select id="sots-grant-reason" name="reason"><option value="">${esc(t("NoReason"))}</option>${options([...Object.keys(REASONS), "custom"], "Reasons", known ? reason : "custom")}</select><input type="text" name="said" aria-label="${esc(t("Said"))}" placeholder="${esc(t("Said"))}" value="${esc(known ? "" : reason)}">${side ? "" : adventurePick()}<small class="sots-grant-page"></small>${side ? "" : buttons}</div>`;
}

/**
 * The window, for a grant of any kind.
 * @param {{who?: any[], rows?: Grant[], reason?: string, side?: Side|"", adventure?: string}} [start] who: heroes it is opened for; side: the Grant button it sets up; adventure: the journal's id of the one that ends
 */
export async function openGrants({ who = [], rows = [], reason = "", side = "", adventure = "" } = {}) {
  const party = partyHeroes();
  const heroes = [...party, ...who.filter((a) => !party.includes(a))];
  if (!heroes.length) {
    void ui.notifications?.info(t("NoParty"));
    return;
  }
  const got = await askGrants(heroes, who.length ? { all: false, who: who.map((a) => String(a.id)) } : { all: true }, { rows, reason, side, adventure });
  if (!got) return;
  const { rows: given, said } = got;
  if (side && got.keep) {
    await keepSetup(side, { reason: said, rows: given });
    return;
  }
  const ticked = given.filter((g) => g.on !== false);
  // an adventure's end is given by one GM's client, one after another, so that no two give the same reward
  if (ENDS.includes(said) && got.adventure) await relay(REWARDS, { rows: ticked, heroes: heroes.map((a) => String(a.id)), reason: said, side, ended: got.adventure });
  else await give({ rows: ticked, heroes, reason: said, side });
}

/**
 * Shows the window and answers with what was picked: the rows, the reason in
 * the rules' word or the GM's own, and whether to keep it for a Grant button.
 * @param {any[]} heroes
 * @param {Partial<Grant>} whose who a new row is for
 * @param {{rows: Grant[], reason: string, side: Side|"", adventure: string}} start
 */
async function askGrants(heroes, whose, { rows, reason, side, adventure }) {
  const content = `${boardHead({ name: t("Title"), who: side ? t(`Sets.${side}`) : "" })}${topHtml(reason, side)}
<div class="sots-grant-list">${rows.map((g) => rowHtml(g, heroes)).join("")}</div><button type="button" class="sots-more" data-grant-more><i class="fa-solid fa-plus" inert></i> ${esc(t("More"))}</button>${namesHtml(heroes)}`;
  /** @type {{form?: HTMLFormElement}} */
  const shown = {};
  const got = await ask(t("Title"), content, t(side ? "Once" : "Give"), side ? { keep: t("Keep") } : {}, {
    cls: "sots-grants",
    width: WIDTHS.wide,
    follow: (/** @type {HTMLFormElement} */ drawn) => {
      shown.form = drawn;
      follow(drawn, heroes, whose, adventure);
    },
  });
  if (!got || !shown.form) return null;
  return { rows: rowsIn(shown.form), said: got.reason === "custom" ? String(got.said).trim() : String(got.reason), adventure: got.adventure ?? "", keep: Boolean(got.keep) };
}

/**
 * A row as it is once the GM made it into something else, no row of the rules' any more.
 * @param {HTMLElement} row
 * @param {string} field the one changed
 * @returns {Grant}
 */
function turned(row, field) {
  const g = rowIn(row);
  return { ...g, ...(field === "kind" ? { pick: "", name: "" } : {}), ...(row.dataset.rule ? { key: undefined, given: undefined } : {}), n: g.n || 1 };
}

/** Whom the GM picks is whom a reward is for. */
const settled = (/** @type {HTMLElement} */ row, /** @type {HTMLElement} */ { dataset }) => ["all", "who"].includes(String(dataset.g)) && delete row.dataset.rest;

/**
 * Keeps the window's rows in step with what is picked in them.
 * @param {HTMLFormElement} form
 * @param {any[]} heroes
 * @param {Partial<Grant>} whose who a new row is for
 * @param {string} ends the adventure it opens for the end of, or ""
 */
function follow(form, heroes, whose, ends) {
  const list = /** @type {HTMLElement} */ (form.querySelector(".sots-grant-list"));
  const fit = () => /** @type {any} */ (foundry.applications.instances.get(String(form.closest(".application")?.id)))?.setPosition({ height: "auto" });
  const reason = /** @type {HTMLSelectElement} */ (form.elements.namedItem("reason"));
  const adventure = /** @type {HTMLSelectElement|null} */ (form.elements.namedItem("adventure"));
  const keep = /** @type {HTMLElement|null} */ (form.querySelector("[data-grant-keep]"));
  const picked = () => (adventure && ENDS.includes(reason.value) ? adventure.value : "");
  const shown = () => {
    if (adventure) adventure.hidden = !ENDS.includes(reason.value);
    if (keep) keep.hidden = !picked();
    /** @type {HTMLElement} */ (form.elements.namedItem("said")).hidden = reason.value !== "custom";
    const page = /** @type {HTMLElement|null} */ (form.querySelector(".sots-grant-page"));
    if (page) {
      page.textContent = [REASONS[reason.value]?.page, rewardsOf(picked()).page].filter(Boolean).join("; ");
      linkPages(page);
    }
    fit();
  };
  /** @type {Map<string, HTMLElement[]>} an adventure's rows as the GM left them when another reason was picked */
  const left = new Map();
  let from = "";
  // the rows the reason gives, then the adventure's own; its Advancement stands in for the rules'
  const fill = () => {
    if (from) left.set(from, [.../** @type {NodeListOf<HTMLElement>} */ (list.querySelectorAll("[data-reward]"))]);
    for (const row of list.querySelectorAll("[data-given], [data-reward]")) row.remove();
    from = picked();
    // what the GM changed stays, and stands in for the reason's row of its kind
    const kept = rowsIn(form);
    list.prepend(...(left.get(from) ?? []));
    if (!left.has(from)) list.insertAdjacentHTML("afterbegin", rewardRows(from).map((g) => rowHtml({ ...g, when: (g.when ?? "") }, heroes)).join(""));
    const own = rowsIn(form).filter((g) => g.when !== undefined);
    const rows = (REASONS[reason.value]?.rows(heroes) ?? []).filter((g) => (g.kind !== "advance" || !own.some((r) => r.kind === "advance")) && !kept.some((r) => r.kind === g.kind && (r.pick ?? "") === (g.pick ?? "")));
    list.insertAdjacentHTML("afterbegin", rows.map((g) => rowHtml({ ...g, ...whose, ...(from ? { key: ruleKey(g) } : {}) }, heroes, true)).join(""));
    // who had the rules' rows as the window opens: what another GM gives meanwhile is not given again
    const had = hadOf(from);
    for (const row of /** @type {NodeListOf<HTMLElement>} */ (list.querySelectorAll("[data-rule]"))) {
      const given = had.get(String(row.dataset.rule))?.given;
      if (given) row.dataset.had = given.join(" ");
      else delete row.dataset.had;
    }
    shown();
  };
  const announce = (/** @type {HTMLElement} */ row) => {
    const line = row.querySelector(".sots-grant-says");
    if (line) line.textContent = says(rowIn(row), heroes);
  };
  form.addEventListener("click", (e) => {
    const button = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest("button"));
    if (button?.dataset.grantDrop !== undefined) button.closest(".sots-grant")?.remove();
    else if (button?.dataset.grantMore !== undefined) {
      list.insertAdjacentHTML("beforeend", rowHtml({ kind: "", ...whose, ...(picked() ? { when: "" } : {}) }, heroes));
      /** @type {HTMLElement|null} */ (list.lastElementChild?.querySelector("select"))?.focus();
    } else if (button?.dataset.grantKeep !== undefined) void keepRewards(picked(), rowsIn(form));
    else if (button?.dataset.grantShares !== undefined) void openShares();
    else return;
    fit();
  });
  form.addEventListener("input", (e) => {
    const row = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest(".sots-grant"));
    if (row) announce(row);
  });
  form.addEventListener("change", (e) => {
    const field = /** @type {HTMLSelectElement & HTMLInputElement} */ (e.target);
    if (field === reason && adventure && ENDS.includes(reason.value) && !adventure.value) adventure.value = adventureNow();
    if (field === reason || field === adventure) {
      fill();
      return;
    }
    const row = /** @type {HTMLElement|null} */ (field.closest(".sots-grant"));
    if (!row) return;
    // a row the GM changed is the GM's: another reason leaves it
    delete row.dataset.given;
    if (field.dataset.g === "kind" || field.dataset.g === "each" || (field.dataset.g === "pick" && rowIn(row).kind === "refill")) {
      row.outerHTML = rowHtml(turned(row, field.dataset.g), heroes);
      void fit();
      return;
    }
    settled(row, field);
    if (field.dataset.g === "all") {
      for (const box of /** @type {NodeListOf<HTMLInputElement>} */ (row.querySelectorAll('[data-g="who"]'))) {
        box.checked = field.checked;
        box.disabled = field.checked;
      }
    }
    if (field.dataset.treasure !== undefined) {
      const n = /** @type {HTMLInputElement|null} */ (row.querySelector('[data-g="n"]'));
      if (n) n.value = field.value || "0";
      n?.dispatchEvent(new Event("input", { bubbles: true }));
    }
    announce(row);
  });
  if (ends && adventure) {
    adventure.value = ends;
    fill();
  } else shown();
}

/**
 * Keeps the rows of an adventure's own rewards on its journal, as the window has them.
 * @param {string} id
 * @param {Grant[]} rows
 */
async function keepRewards(id, rows) {
  const journal = /** @type {any} */ (game.journal)?.get(id);
  if (!journal) return;
  const were = new Map(rewardRows(id).map((g) => [g.key, g]));
  // whom the window picked for now is not whom the reward is for
  const own = rows.filter((g) => g.kind && g.when !== undefined).map(({ on: _on, given: _given, rest, key = foundry.utils.randomID(), ...g }) => {
    const { all = true, who = [] } = were.get(key) ?? {};
    return { ...g, key, ...(rest ? { all, who } : {}) };
  });
  await journal.setFlag(MODULE_ID, REWARDS, { rows: own });
  ui.notifications?.info(t("Kept", { name: journal.name }));
}

/**
 * @typedef {object} Gift all that one hero is given, before any of it is written
 * @property {any} actor the hero
 * @property {Record<string, any>} sheet the hero's sheet as it will stand
 * @property {Record<string, unknown>} flags what is written on the hero
 * @property {Partial<Record<string, Record<string, unknown>>>} items what is written on each of the hero's items, by id
 * @property {boolean} back whether the ranks spent points wore off come back with those points
 * @property {any[]} gone items that end
 * @property {any[]} news items to be made
 * @property {any[]} over effects that end
 * @property {import("./undo.mjs").Ended[]} bound bonds that end
 */

/** Writes a value on the sheet a hero will have. */
const put = (/** @type {Gift} */ gift, /** @type {string} */ key, /** @type {unknown} */ value) => {
  gift.sheet[key] = value;
  gift.flags[`flags.${MODULE_ID}.sheet.${key}`] = value;
};

const putAll = (/** @type {Gift} */ gift, /** @type {Record<string, unknown>} */ values) => {
  for (const [k, v] of Object.entries(values)) put(gift, k, v);
};

const setItem = (/** @type {Gift} */ { items }, /** @type {any} */ item, /** @type {Record<string, unknown>} */ values) => {
  items[item.id] = { ...items[item.id], ...values };
};

/** A number of an item, with what the rows before gave it. */
const numberAt = (/** @type {Gift} */ { items }, /** @type {any} */ item, /** @type {string} */ path) => int(items[item.id]?.[path] ?? foundry.utils.getProperty(item, path));

/** Fills the pools of the abilities picked, never below what is there. */
function fillPools(/** @type {Gift} */ gift, /** @type {(i: any) => boolean} */ which) {
  for (const i of gift.actor.items.filter((/** @type {any} */ x) => String(x.type).endsWith("Ability") && which(x))) setItem(gift, i, { "system.pool": Math.max(numberAt(gift, i, "system.pool"), numberAt(gift, i, "system.rating") + (gift.back ? wornOff(i) : 0)) });
}

const isTrack = (/** @type {any} */ i) => Boolean(i.system.linkToResource) && ["health", "morale"].includes(i.system.resourceId);

/** Ends the injuries that last. */
function healLasting(/** @type {Gift} */ { actor, flags }) {
  for (const k of ["health", "morale"]) if (int(actor.getFlag(MODULE_ID, "lasting")?.[k])) flags[`flags.${MODULE_ID}.lasting.${k}`] = 0;
}

/**
 * What each refill does.
 * @type {Partial<Record<string, (gift: Gift) => void>>}
 */
const REFILLS = {
  general: (gift) => {
    fillPools(gift, (i) => i.type === "generalAbility" && !isTrack(i));
  },
  tracks: (gift) => {
    fillPools(gift, isTrack);
  },
  lasting: healLasting,
  investigative: (gift) => {
    fillPools(gift, (i) => i.type === "investigativeAbility");
    const allies = read("allegiances", gift.sheet.allegiances);
    if (allies.some((a) => a.pool < a.rating)) put(gift, "allegiances", allies.map((a) => ({ ...a, pool: Math.max(a.pool, a.rating) })));
  },
};

/** Days of rest: Health and Morale come back a little, and once there have been enough of them, in one rest or several, a lasting injury ends. */
function restDays(/** @type {Gift} */ gift, /** @type {number} */ n) {
  const rules = rulesValues();
  const { items } = gift.actor;
  for (const i of items.filter(isTrack)) setItem(gift, i, { "system.pool": Math.max(numberAt(gift, i, "system.pool"), Math.min(numberAt(gift, i, "system.rating"), numberAt(gift, i, "system.pool") + n * int(rules.restHeals))) });
  for (const k of ["health", "morale"]) {
    if (!int(gift.actor.getFlag(MODULE_ID, "lasting")?.[k])) continue;
    const at = `flags.${MODULE_ID}.rested.${k}`;
    const days = int(gift.flags[at] ?? gift.actor.getFlag(MODULE_ID, "rested")?.[k]) + n;
    gift.flags[at] = days;
    if (int(rules.restClears) > 0 && days >= int(rules.restClears)) gift.flags[`flags.${MODULE_ID}.lasting.${k}`] = 0;
  }
  // a day's rest, and what a blade drank that day is forgotten
  for (const i of items) if (i.getFlag(MODULE_ID, "drunk")) setItem(gift, i, { [`flags.${MODULE_ID}.drunk`]: 0 });
}

/** A new adventure: what gear lends comes back with the hero's own points, and what works once an adventure works again. */
function renewAll(/** @type {Gift} */ gift) {
  const { actor, sheet, flags } = gift;
  for (const i of actor.items) {
    const givenBack = USED.filter((k) => i.getFlag(MODULE_ID, k) && (k !== "used" || usesOf(i)?.renews));
    if (givenBack.length) setItem(gift, i, Object.fromEntries(givenBack.map((k) => [`flags.${MODULE_ID}.${k}`, ["lent", "used", "reputeUsed"].includes(k) ? 0 : false])));
  }
  gift.over = endingAnew(actor);
  if (namesOf(actor).used) flags[`flags.${MODULE_ID}.names.used`] = false;
  const best = read("best", sheet.best);
  if (best.some((b) => b.mark)) put(gift, "best", best.map((b) => ({ ...b, mark: false })));
}

/** What ends with an adventure: bonds, a Lifestyle, glyphs, or the abilities that were for it alone. */
function endWith(/** @type {Gift} */ gift, /** @type {string|undefined} */ pick) {
  if (pick === "bonds") gift.bound = bondsOf([gift.actor]);
  else if (pick === "lifestyle") putAll(gift, { ...leading(0), lifestylePaid: [] });
  else gift.gone.push(...(pick === "glyphs" ? fading(gift.actor) : temporariesOf(gift.actor)));
}

/** Ranks in an ability, with their points; a hero without it gets it as another hero's sheet has it. */
function giveRanks(/** @type {Gift} */ gift, /** @type {string} */ ability, /** @type {number} */ n) {
  const has = gift.actor.items.find((/** @type {any} */ i) => i.name === ability && i.type.endsWith("Ability") && !temporaryOf(i));
  if (has) {
    const [to, max] = [numberAt(gift, has, "system.rating") + n, int(has.system.max)];
    setItem(gift, has, { "system.rating": to, "system.pool": numberAt(gift, has, "system.pool") + n, ...(max > 0 && max < to ? { "system.max": to } : {}) });
    return;
  }
  // another hero's sheet has it: this one gets the same, with these ranks alone
  const from = abilitiesOf(partyHeroes()).find((i) => i.name === ability)?.toObject();
  if (from) gift.news.push({ type: from.type, name: from.name, img: from.img, flags: from.flags, system: { ...from.system, rating: n, pool: n } });
}

/**
 * What a row of each kind gives a hero.
 * @type {Partial<Record<string, (gift: Gift, g: Grant, n: number) => void>>}
 */
const GIVES = {
  refill: (gift, { pick = "" }) => {
    REFILLS[pick]?.(gift);
  },
  days: (gift, _g, n) => {
    if (n) restDays(gift, n);
  },
  renew: renewAll,
  ends: (gift, { pick }) => {
    endWith(gift, pick);
  },
  // the ranks stay whole under the land they are of; home is the one with no name
  aside: (gift, { name }) => {
    putAll(gift, comeTo(gift.sheet, name || t("Abroad")));
  },
  back: (gift) => {
    putAll(gift, comeTo(gift.sheet, ""));
  },
  advance: (gift, _g, n) => {
    if (n) put(gift, "advanceEarned", Math.max(0, int(gift.sheet.advanceEarned)) + n);
  },
  temporary: (gift, { id, name = "", pick }, n) => {
    gift.news.push(temporaryItem(gift.actor, { id: String(id), name, group: String(pick), ranks: n }, n));
  },
  wealth: (gift, _g, n) => {
    if (n) put(gift, "wealth", wealthOf(gift.sheet.wealth) + n);
  },
};

/** Gives a hero what one row says. */
function giveRow(/** @type {Gift} */ gift, /** @type {Grant} */ g) {
  const { kind, name } = g;
  const n = int(g.n);
  if (kind in GIVES) GIVES[kind]?.(gift, g, n);
  else if (kind in OWES && n && name) put(gift, "allegiances", owe(gift.sheet.allegiances, foundry.utils.randomID(), { name, ...OWES[/** @type {keyof typeof OWES} */ (kind)], points: n, uuid: factionLink(name) }, allegianceKey));
  else if (kind.startsWith(ABILITY) && n) giveRanks(gift, kind.slice(ABILITY.length), n);
}

/** Writes all a hero is given; what it answers is for the Undo. */
async function writeGift(/** @type {Gift} */ { actor, flags, items, gone, news, over, bound }) {
  // to another land and home the Allegiances change as one: a line from there is none of the others'
  const whole = `flags.${MODULE_ID}.sheet.land` in flags ? valuesNow(actor, Object.keys(flags)) : null;
  const kept = Object.entries(items).filter(([id]) => gone.every((i) => i.id !== id));
  const changes = [...(whole ?? []), ...(Object.keys(flags).length ? (await change(actor, flags)).filter(() => !whole) : []), ...(await changeItems(actor, kept.map(([id, u]) => ({ _id: id, ...u }))))];
  const ended = [...gone.map((i) => ({ on: String(actor.uuid), type: "Item", data: i.toObject() })), ...over.map((e) => ({ on: String(actor.uuid), data: e.toObject() })), ...bound];
  await endBonds(bound);
  if (gone.length) await actor.deleteEmbeddedDocuments("Item", gone.map((i) => i.id));
  // no words float over a token: the next scene may come meanwhile, which Foundry breaks on
  if (over.length) await actor.deleteEmbeddedDocuments("ActiveEffect", over.map((e) => e.id), { animate: false });
  const made = news.length ? (await actor.createEmbeddedDocuments("Item", news)).map((/** @type {any} */ i) => String(i.uuid)) : [];
  return { changes, ended, made };
}

/**
 * Everything a hero is given, worked out before any of it is written.
 * @param {any} actor
 * @param {Grant[]} rows
 * @param {Side|""} side
 * @param {boolean} ends whether an adventure ends with it
 */
async function giveTo(actor, rows, side, ends) {
  /** @type {Gift} */
  const gift = { actor, sheet: foundry.utils.deepClone(actor.getFlag(MODULE_ID, "sheet") ?? {}), flags: {}, items: {}, back: rows.some((r) => r.kind === "refill" && r.pick === "investigative"), gone: [], news: [], over: [], bound: [] };
  for (const g of rows) giveRow(gift, g);
  const finished = finishedOf(actor.getFlag(MODULE_ID, "sheet"), int(rulesValues().advancePoints));
  if (ends) put(gift, "finished", finished + 1);
  // the GM's own share, so that a Grant button gives it once
  if (side) put(gift, "given", { ...gift.sheet.given, [side]: int(gift.sheet.given?.[side]) + rows.reduce((sum, g) => sum + (g.kind === side ? int(g.n) : 0), 0) });
  return { ...(await writeGift(gift)), gained: rows.filter(isGain).map(wordsOf) };
}

/** Whether a row is for the journal: what a hero keeps, and Allegiances out of reach and back; a refill or a rest is not. */
const isGain = (/** @type {Grant} */ { kind, n, name }) => ["aside", "back"].includes(kind) || (int(n) > 0 && (["advance", "wealth"].includes(kind) || (kind in OWES && Boolean(name)) || kind.startsWith(ABILITY)));

/**
 * A row in words, without who it is for.
 * @param {Grant} g
 */
function wordsOf({ kind, pick = "", name = "", n = 0 }) {
  if (kind.startsWith(ABILITY)) return t("Did.count", { what: kind.slice(ABILITY.length), n: `+${n}` });
  if (pick === "lasting") return t("Did.lasting");
  if (kind in PICKS) return t(`Did.${kind}`, { what: t(`Picks.${kind}.${pick}`) });
  if (kind === "aside") return t("Did.aside", { land: name || t("Abroad") });
  const what = name ? `${t(`Kinds.${kind}`)}, ${name}` : t(`Kinds.${kind}`);
  return kind in COUNTED ? t("Did.count", { what, n }) : what;
}

/** Whether a row is points in one pile, for the party to take from. */
const shared = (/** @type {Grant} */ g) => isHall(g) || (g.kind === "temporary" && !g.each);

/** Whether a row gives anything at all: a kind picked, a number that is not 0, a faction with a name. */
const counts = (/** @type {Grant} */ { kind, n, name }) => Boolean(kind) && (kind in COUNTED || kind.startsWith(ABILITY) ? int(n) > 0 : true) && (kind in OWES || kind === "temporary" ? Boolean(name) : true);

/** Whether a row is for this hero. */
const forHero = (/** @type {Grant} */ g, /** @type {any} */ a) => !shared(g) && (Boolean(g.all) || Boolean(g.who?.includes(String(a.id))));

/** The rows that give anything, to anyone here; an ability for one adventure gets its id. */
const givable = (/** @type {Grant[]} */ rows, /** @type {any[]} */ heroes) => rows.filter(counts).map((g) => (g.kind === "temporary" ? { ...g, id: foundry.utils.randomID() } : g)).filter((g) => shared(g) || g.all || g.who?.some((id) => heroes.some((a) => a.id === id)));

/** Gives each hero their own rows, one after another; what it answers is for the Undo. */
async function giveHeroes(/** @type {any[]} */ reached, /** @type {Grant[]} */ kept, /** @type {string} */ why, /** @type {Side|""} */ side, /** @type {boolean} */ ends) {
  const all = {
    changes: /** @type {import("./undo.mjs").Change[]} */ ([]),
    ended: /** @type {import("./undo.mjs").Ended[]} */ ([]),
    made: /** @type {string[]} */ ([]),
    lines: /** @type {{on: string, id: string}[]} */ ([]),
  };
  for (const actor of reached) {
    const did = await inTurn(actor, () => giveTo(actor, kept.filter((g) => forHero(g, actor)), side, ends));
    all.changes.push(...did.changes);
    all.ended.push(...did.ended);
    all.made.push(...did.made);
    const id = await granted(actor, { why, what: did.gained });
    if (id) all.lines.push({ on: String(actor.uuid), id });
  }
  return all;
}

/**
 * Keeps the party's list of abilities for this adventure, which are the party's to share.
 * @param {Grant[]} kept
 * @param {any[]} heroes
 * @param {ReturnType<typeof temporaries>} had the list before
 */
async function listTemporaries(kept, heroes, had) {
  const added = kept.filter((g) => g.kind === "temporary");
  if (added.length && !partyActor() && heroes[0]) await setMember(String(heroes[0].id), true);
  const party = partyActor();
  const over = kept.some((g) => g.kind === "ends" && g.pick === "temporary");
  // what a hero left out still has stays on the list
  const stays = over ? had.filter((e) => heroes.some((a) => temporariesOf(a).some((/** @type {any} */ i) => temporaryOf(i) === e.id))) : had;
  const now = added.reduce((list, g) => add(TEMPORARY, list, String(g.id), { name: g.name, group: g.pick, ranks: int(g.n), each: g.each, good: g.good }), stays);
  return party && (added.length || now.length !== had.length) ? change(party, { [`flags.${MODULE_ID}.${TEMPORARY}`]: now }) : [];
}

/** What the rows of the sanctum give it. */
async function giveHall(/** @type {Grant[]} */ kept) {
  const points = kept.filter((g) => g.kind === "sanctum").reduce((sum, g) => sum + int(g.n), 0);
  return [...(points ? await givePoints(points) : []), ...(kept.some((g) => isHall(g) && g.kind === "refill") ? await renewHall() : [])];
}

/** Whom a row went to, in words. */
function whom(/** @type {Grant} */ g, /** @type {any[]} */ reached) {
  if (isHall(g)) return listOf(sanctumNames());
  if (shared(g)) return t("Shared");
  return g.all ? t("All") : reached.filter((a) => forHero(g, a)).map((a) => a.name).join(", ");
}

/**
 * The rows without what another GM has given since the window opened.
 * @param {Grant[]} rows given: who had a reward as the window told it
 * @param {any[]} heroes
 * @param {string} id the adventure's journal's id
 */
function notSince(rows, heroes, id) {
  const now = hadOf(id);
  return rows.flatMap((g) => {
    const given = now.get(String(g.key))?.given;
    if (!given || (shared(g) && g.given)) return [g];
    if (shared(g)) return [];
    const late = given.filter((x) => !g.given?.includes(x));
    if (!late.length) return [g];
    const who = heroes.map((a) => String(a.id)).filter((x) => (g.all || g.who?.includes(x)) && !late.includes(x));
    return who.length ? [{ ...g, all: false, who }] : [];
  });
}

/**
 * Gives what the rows say, and says so on a card.
 * @param {{rows: Grant[], heroes: any[], reason?: string, side?: Side|"", ended?: any}} what reason: one of the rules' own, or words; ended: the journal of the adventure that ends
 */
async function give({ rows, heroes, reason = "", side = "", ended: journal = null }) {
  const kept = givable(rows, heroes);
  if (!kept.length) {
    void ui.notifications?.info(t("Nothing"));
    return;
  }
  const why = [reason in REASONS ? t(`Reasons.${reason}`) : reason, journal?.name].filter(Boolean).join(": ");
  const had = temporaries();
  const reached = heroes.filter((a) => kept.some((g) => forHero(g, a)));
  const { changes, ended, made, lines } = await giveHeroes(reached, kept, why, side, ENDS.includes(reason));
  changes.push(...(await listTemporaries(kept, heroes, had)), ...(await giveHall(kept)));
  // the adventure knows what it gave, and to whom
  if (journal && kept.some((g) => g.key)) {
    const before = hadOf(journal.id);
    changes.push(...(await markRewards(journal.id, Object.fromEntries(kept.flatMap((g) => (g.key ? [[g.key, { given: [...new Set([...(before.get(g.key)?.given ?? []), ...reached.filter((a) => forHero(g, a)).map((a) => String(a.id))])] }]] : []))))));
  }
  // a rest's tokens come once, however long it lasts
  const n = kept.filter((g) => g.kind === "tokens").reduce((sum, g) => sum + int(g.n) * reached.filter((a) => forHero(g, a)).length, 0);
  if (n) changes.push(...(await changeRefresh((pool) => ({ value: pool.value + n }))));
  // Wealth is often thought of as one sum for the party
  const many = (/** @type {Grant} */ g) => g.kind === "wealth" && reached.filter((a) => forHero(g, a)).length > 1;
  const said = kept.map((g) => `<p>${esc(t("Did.row", { what: many(g) ? t("Did.each", { what: wordsOf(g) }) : wordsOf(g), who: whom(g, reached) }))}</p>`).join("");
  await tell(null, `${why ? `<p><b>${esc(why)}</b></p>` : ""}${said}`, { changes, made, ended, lines, by: t("Title") });
  // a disease that moves in the time gone by asks for its test
  if (ENDS.includes(reason)) await askResist(reached, "adventure");
  for (const g of kept.filter((x) => x.kind === "days")) await askResist(reached.filter((a) => forHero(g, a)), "day", int(g.n));
}

/**
 * Gives the heroes back all they have spent and lost, as the rules do between
 * one adventure and the next, on a card with its Undo.
 * @param {any[]} heroes
 * @param {string} why
 */
export const freshen = (heroes, why) => give({
  heroes,
  reason: why,
  rows: [...["general", "tracks", "lasting"].map((pick) => ({ kind: "refill", pick })), ...(REASONS.begin?.rows(heroes) ?? [])].map((g) => ({ ...g, all: true })),
});

/** @returns {Partial<Record<string, {reason: string, rows: Grant[]}>>} what each Grant button gives */
const setups = () => /** @type {any} */ (game.settings)?.get(MODULE_ID, SETUPS) ?? {};

/** The GM's share of each side, by the rules value that holds it. */
const SHARES = /** @type {const} */ ({ ally: { players: "buildAllies", gm: "gmAllies" }, enemy: { players: "buildEnemies", gm: "gmEnemies" } });
const SIDES = /** @type {Side[]} */ (["ally", "enemy"]);

/**
 * Keeps what a Grant button gives, and the share it comes to.
 * @param {Side} side
 * @param {{reason: string, rows: Grant[]}} setup
 */
async function keepSetup(side, setup) {
  await /** @type {any} */ (game.settings)?.set(MODULE_ID, SETUPS, { ...setups(), [side]: { ...setup, rows: setup.rows.map(({ key: _key, given: _given, rest: _rest, ...g }) => g) } });
  await setRules({ [SHARES[side].gm]: setup.rows.reduce((sum, g) => sum + (g.kind === side ? int(g.n) : 0), 0) });
}

/**
 * The rows a Grant button gives: as set up, one row alone with the share the rules values hold.
 * @param {Side} side
 * @returns {Grant[]}
 */
function shareRows(side) {
  const n = int(rulesValues()[SHARES[side].gm]);
  const rows = setups()[side]?.rows ?? [];
  if (!rows.length) return [{ kind: side, n: Math.max(1, n), all: true }];
  return rows.map((g) => (g.kind === side && rows.filter((x) => x.kind === side).length === 1 ? { ...g, n } : g));
}

/**
 * Gives the GM's share to every hero it is set up for who has not had it; one not set up yet is set up first.
 * @param {Side} side
 */
async function giveShare(side) {
  const setup = setups()[side];
  if (!setup?.rows.some((g) => g.kind === side && g.name)) {
    await openGrants({ side, rows: shareRows(side) });
    return;
  }
  const rows = shareRows(side);
  const heroes = partyHeroes().filter((a) => !int(a.getFlag(MODULE_ID, "sheet")?.given?.[side]) && rows.some((g) => g.all || (g.who ?? []).includes(String(a.id))));
  if (!heroes.length) {
    void ui.notifications?.info(t("HadIt"));
    return;
  }
  await give({ rows, heroes, reason: setup.reason, side });
}

/** Who assigns a new hero's Allies and Enemies: the players' share and the GM's, which a button gives. */
export async function openShares() {
  const rules = rulesValues();
  const box = (/** @type {string} */ key, /** @type {string} */ label) => `<input type="number" name="${key}" min="0" step="1" value="${rules[key] === undefined ? "" : int(rules[key])}" placeholder="0" aria-label="${esc(label)}">`;
  const content = `${boardHead({ name: t("Shares") })}<table class="sots-shares"><thead><tr><th></th><th scope="col">${esc(t("PlayersAssign"))}</th><th scope="col">${esc(t("GMAssigns"))}</th><th></th></tr></thead><tbody>${SIDES.map((side) => {
    const name = t(`Sides.${side}`);
    return `<tr><th scope="row">${esc(name)}</th><td>${box(SHARES[side].players, `${name}: ${t("PlayersAssign")}`)}</td><td>${box(SHARES[side].gm, `${name}: ${t("GMAssigns")}`)}</td><td><button type="button" class="sots-more" data-grant-side="${side}" data-tooltip="${esc(t("GrantHint"))}">${esc(t("Grant"))}</button></td></tr>`;
  }).join("")}</tbody></table><p>${esc(t("SharesSay"))} SotS p. 34</p>`;
  const save = async (/** @type {HTMLFormElement} */ form) => {
    const keys = SIDES.flatMap((side) => Object.values(SHARES[side]));
    const typed = Object.fromEntries(keys.map((k) => [k, /** @type {HTMLInputElement} */ (form.elements.namedItem(k)).value]).filter(([, v]) => v !== "").map(([k, v]) => [k, Math.max(0, int(v))]));
    if (Object.keys(typed).length) await setRules(typed);
  };
  /** @type {{form?: HTMLFormElement}} */
  const shown = {};
  const got = await ask(t("Shares"), content, t("Keep"), {}, {
    cls: "sots-grant-shares",
    width: WIDTHS.note,
    follow: (/** @type {HTMLFormElement} */ drawn) => {
      shown.form = drawn;
      const sideOf = (/** @type {Event} */ e) => /** @type {Side|undefined} */ (/** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest("[data-grant-side]"))?.dataset.grantSide);
      drawn.addEventListener("click", (e) => {
        const side = sideOf(e);
        if (side) void save(drawn).then(() => giveShare(side));
      });
      drawn.addEventListener("contextmenu", (e) => {
        const side = sideOf(e);
        if (!side) return;
        e.preventDefault();
        void save(drawn).then(() => openGrants({ side, reason: setups()[side]?.reason ?? "", rows: shareRows(side) }));
      });
    },
  });
  if (got && shown.form) await save(shown.form);
}

export function registerGrants() {
  onRelay(REWARDS, GM, ({ rows, heroes, reason, side, ended }) => inTurn(ENDINGS, () => {
    const all = heroes.map(actorWith).filter(Boolean);
    const journal = /** @type {any} */ (game.journal)?.get(ended);
    const left = notSince(rows, all, ended);
    if (givable(rows, all).length && !givable(left, all).length) {
      void ui.notifications?.info(t("Since", { name: journal?.name ?? "" }));
      return undefined;
    }
    return give({ rows: left, heroes: all, reason, side, ended: journal });
  }));
  Hooks.once("init", () => /** @type {any} */ (game.settings)?.register(MODULE_ID, SETUPS, { scope: "world", config: false, type: Object, default: {} }));
}
