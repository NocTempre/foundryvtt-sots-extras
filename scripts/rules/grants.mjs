/**
 * What the GM gives the heroes, in one window: a refill, Advancement points,
 * Wealth, Favors, ranks, a rest. A reason fills in the rows the rules give for
 * it, and each row can be changed, taken out or given to some of them alone.
 * One card says what was given, its Undo takes it back, and what a hero
 * gained is noted in the hero's journal.
 */
import { linkPages } from "../importer/page-links.mjs";
import { adventures } from "../adventure/scenes.mjs";
import { partyActor, partyHeroes, setMember } from "../party.mjs";
import { CUSTOM } from "../pick-math.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { allegianceKey } from "../importer/allegiance.mjs";
import { groupColor, groupOf } from "../sheet/ability-groups.mjs";
import { boardHead } from "../sheet/board-parts.mjs";
import { granted } from "../sheet/hero-journal.mjs";
import { comeTo, landsOf } from "../sheet/lands.mjs";
import { add, owe, read } from "../sheet/lists.mjs";
import { ask } from "../sheet/rolls.mjs";
import { factionLink, factionsFor } from "../sheet/factions.mjs";
import { wealthOf } from "../sheet/homes.mjs";
import { reputeFrom } from "../sheet/life-math.mjs";
import { ownRepute } from "../sheet/lifestyle.mjs";
import { stackHtml } from "../sheet/stack.mjs";
import { groupPick, TEMPORARY, temporaries, temporariesOf, temporaryItem, temporaryOf } from "../sheet/temporary.mjs";
import { changeRefresh, refreshPool } from "../sheet/pools.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { bondsOf, endBonds } from "./bond.mjs";
import { fading } from "./curses.mjs";
import { askResist } from "./diseases.mjs";
import { endingAnew } from "./effects.mjs";
import { namesOf } from "./names.mjs";
import { rulesValues, setRules } from "./rules.mjs";
import { gain, givePoints, renewHall, richLife, rulesNow, sanctumOf } from "./sanctum.mjs";
import { getTable, paletteColor } from "./table-store.mjs";
import { change, changeItems, tell } from "./undo.mjs";
import { wornOff } from "./wracks.mjs";
import { usesOf } from "./worn.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";

const t = words("Grants");

/** @typedef {{kind: string, pick?: string, name?: string, n?: number, all?: boolean, who?: string[], each?: boolean, good?: string, id?: string, when?: string, on?: boolean}} Grant a row: pick: which refill, end or group; name: a faction, the land the heroes are in or a new ability; who: the heroes' ids, while not all; each, good and id: of an ability for one adventure, whether each hero gets the points, what they are good for and its place in the party's list; when: only on a row of an adventure's own rewards, what has to have happened, or ""; on: whether it did */
/** @typedef {{page?: string, rows?: Grant[]}} Rewards what an adventure gives at its end, on its journal, and the page that says so */
/** @typedef {"ally"|"enemy"} Side */

/** The world setting that keeps what each Grant button gives. */
const SETUPS = "grantSetups";

/** The flag of an adventure's journal that keeps its rewards. */
const REWARDS = "rewards";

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

/** The kinds that say more of themselves. */
const OF = new Set([...Object.keys(PICKS), ...Object.keys(OWES), "aside", "temporary", "wealth"]);

const ABILITY = "ability:";

/** What gear keeps of its use: points lent, uses gone, worked this scene or adventure. */
const USED = ["lent", "used", "reputeUsed", "usedScene", "usedNow"];

/** @returns {Rewards} what an adventure gives at its end */
const rewardsOf = (/** @type {string} */ id) => /** @type {any} */ (game.journal)?.get(id)?.getFlag(MODULE_ID, REWARDS) ?? {};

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
  const { kind, n = 1, all = !g.who, who = [], each = false, good = "", when, on = !when } = g;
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
  const line = (/** @type {string} */ key, /** @type {string} */ label, /** @type {string} */ value) => `<label class="sots-grant-line"><b>${esc(t(label))}</b> <input type="text" data-g="${key}" value="${esc(value)}"></label>`;
  const lines = `${reward ? line("when", "If", when) : ""}${kind === "temporary" ? line("good", "Good", good) : ""}`;
  const peopleField = () => {
    if (isHall(g)) return "";
    return shares && !each
      ? shares
      : `${shares}<label class="sots-grant-all"><input type="checkbox" data-g="all" ${all ? "checked" : ""}> ${esc(t("All"))}</label><span class="sots-grant-who">${heroes.map((a) => `<label><input type="checkbox" data-g="who" value="${esc(a.id)}" ${all || who.includes(a.id) ? "checked" : ""} ${all ? "disabled" : ""}> ${esc(a.name)}</label>`).join("")}</span>`;
  };
  const people = peopleField();
  return `<div class="sots-grant" data-kind="${esc(kind)}" ${given ? "data-given" : ""} ${reward ? "data-reward" : ""} style="--sots-extras-dot: ${esc(colorOf(kind, abilities))}">${reward ? `<input type="checkbox" class="sots-grant-on" data-g="on" ${on ? "checked" : ""} aria-label="${esc(t("Happened", { name }))}" data-tooltip>` : ""}<div class="sots-grant-what"><select data-g="kind" aria-label="${esc(kind ? t("Instead", { name }) : t("What"))}">${kinds}</select>${detail(g)}</div><div class="sots-grant-n">${counted ? stackHtml({ name, value: Math.max(0, int(n)), max: 99, input: 'data-g="n"', pile: "disabled" }) : ""}</div><div class="sots-grant-people">${people}</div><button type="button" class="sots-grant-drop" data-grant-drop aria-label="${esc(t("Drop", { name }))}"><i class="fa-solid fa-xmark" inert></i></button>${lines}<small class="sots-grant-says">${esc(says(g, heroes))}</small></div>`;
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
    ...(on ? { when: value("when").trim(), on: on.checked } : {}),
  };
}

/**
 * The window, for a grant of any kind.
 * @param {{who?: any[], rows?: Grant[], reason?: string, side?: Side|""}} [start] who: heroes it is opened for; side: the Grant button it sets up
 */
export async function openGrants({ who = [], rows = [], reason = "", side = "" } = {}) {
  const party = partyHeroes();
  const heroes = [...party, ...who.filter((a) => !party.includes(a))];
  if (!heroes.length) {
    void ui.notifications?.info(t("NoParty"));
    return;
  }
  const whose = who.length ? { all: false, who: who.map((a) => String(a.id)) } : { all: true };
  const factions = new Set([...heroes.flatMap((a) => factionsFor(a.getFlag(MODULE_ID, "sheet")?.land)).map((f) => f.name), ...heroes.flatMap((a) => read("allegiances", a.getFlag(MODULE_ID, "sheet")?.allegiances).map((x) => x.name))].filter(Boolean));
  const lands = new Set(heroes.flatMap((a) => {
    const sheet = a.getFlag(MODULE_ID, "sheet");
    return [sheet?.land, ...(landsOf(sheet)?.aside ?? []).map((x) => x.land)];
  }).filter(Boolean));
  const list = (/** @type {string} */ id, /** @type {Set<string>} */ names) => `<datalist id="${id}">${[...names].sort((a, b) => a.localeCompare(b)).map((n) => `<option value="${esc(n)}"></option>`).join("")}</datalist>`;
  const known = !reason || reason in REASONS;
  const content = `${boardHead({ name: t("Title"), who: side ? t(`Sets.${side}`) : "" })}<div class="sots-grant-top"><label for="sots-grant-reason">${esc(t("Reason"))}</label><select id="sots-grant-reason" name="reason"><option value="">${esc(t("NoReason"))}</option>${options([...Object.keys(REASONS), "custom"], "Reasons", known ? reason : "custom")}</select><input type="text" name="said" aria-label="${esc(t("Said"))}" placeholder="${esc(t("Said"))}" value="${esc(known ? "" : reason)}">${side || !adventures().length ? "" : `<select name="adventure" aria-label="${esc(t("Which"))}" data-tooltip><option value="">${esc(t("NoAdventure"))}</option>${adventures().map((j) => `<option value="${esc(j.id)}">${esc(j.name)}</option>`).join("")}</select>`}<small class="sots-grant-page"></small>${side ? "" : `<button type="button" class="sots-more" data-grant-keep data-tooltip="${esc(t("KeepRewards"))}">${esc(t("Keep"))}</button>`}${side ? "" : `<button type="button" class="sots-more" data-grant-shares>${esc(t("Shares"))}</button>`}</div>
<div class="sots-grant-list">${rows.map((g) => rowHtml(g, heroes)).join("")}</div><button type="button" class="sots-more" data-grant-more><i class="fa-solid fa-plus" inert></i> ${esc(t("More"))}</button>${list("sots-grant-factions", factions)}${list("sots-grant-lands", lands)}`;
  /** @type {{form?: HTMLFormElement}} */
  const shown = {};
  const got = await ask(t("Title"), content, t(side ? "Once" : "Give"), side ? { keep: t("Keep") } : {}, {
    cls: "sots-grants",
    width: 860,
    follow: (/** @type {HTMLFormElement} */ drawn) => {
      shown.form = drawn;
      follow(drawn, heroes, whose);
    },
  });
  if (!got || !shown.form) return;
  const given = rowsIn(shown.form);
  const said = got.reason === "custom" ? String(got.said).trim() : String(got.reason);
  if (side && got.keep) {
    await keepSetup(side, { reason: said, rows: given });
    return;
  }
  await give({ rows: given.filter((g) => g.on !== false), heroes, reason: said, side, adventure: ENDS.includes(said) ? (/** @type {any} */ (game.journal)?.get((got.adventure ?? ""))?.name ?? "") : "" });
}

/**
 * Keeps the window's rows in step with what is picked in them.
 * @param {HTMLFormElement} form
 * @param {any[]} heroes
 * @param {Partial<Grant>} whose who a new row is for
 */
function follow(form, heroes, whose) {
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
  // the rows the reason gives, then the adventure's own; its Advancement stands in for the rules'
  const fill = () => {
    for (const row of list.querySelectorAll("[data-given], [data-reward]")) row.remove();
    const own = rewardsOf(picked()).rows ?? [];
    const rows = (REASONS[reason.value]?.rows(heroes) ?? []).filter((g) => g.kind !== "advance" || !own.some((r) => r.kind === "advance"));
    list.insertAdjacentHTML("afterbegin", [...rows.map((g) => rowHtml({ ...g, ...whose }, heroes, true)), ...own.map((g) => rowHtml({ ...g, when: (g.when ?? "") }, heroes))].join(""));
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
      const g = rowIn(row);
      const same = field.dataset.g !== "kind" ? {} : { pick: "", name: "" };
      row.outerHTML = rowHtml({ ...g, ...same, n: g.n || 1 }, heroes);
      void fit();
      return;
    }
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
  shown();
}

/**
 * Keeps the rows of an adventure's own rewards on its journal, as the window has them.
 * @param {string} id
 * @param {Grant[]} rows
 */
async function keepRewards(id, rows) {
  const journal = /** @type {any} */ (game.journal)?.get(id);
  if (!journal) return;
  const own = rows.filter((g) => g.kind && g.when !== undefined).map(({ on: _on, ...g }) => g);
  await journal.setFlag(MODULE_ID, REWARDS, { ...rewardsOf(id), rows: own });
  ui.notifications?.info(t("Kept", { name: journal.name }));
}

/**
 * Everything a hero is given, worked out before any of it is written.
 * @param {any} actor
 * @param {Grant[]} rows
 * @param {Side|""} side
 */
async function giveTo(actor, rows, side) {
  const rules = rulesValues();
  const sheet = foundry.utils.deepClone(actor.getFlag(MODULE_ID, "sheet") ?? {});
  /** @type {Record<string, unknown>} */
  const flags = {};
  const put = (/** @type {string} */ key, /** @type {unknown} */ value) => {
    sheet[key] = value;
    flags[`flags.${MODULE_ID}.sheet.${key}`] = value;
  };
  /** @type {Partial<Record<string, Record<string, unknown>>>} */
  const items = {};
  const set = (/** @type {any} */ item, /** @type {Record<string, unknown>} */ values) => {
    items[item.id] = { ...items[item.id], ...values };
  };
  const at = (/** @type {any} */ item, /** @type {string} */ path) => int(items[item.id]?.[path] ?? foundry.utils.getProperty(item, path));
  const fill = (/** @type {(i: any) => boolean} */ which) => {
    for (const i of actor.items.filter((/** @type {any} */ x) => String(x.type).endsWith("Ability") && which(x))) set(i, { "system.pool": Math.max(at(i, "system.pool"), at(i, "system.rating") + (back ? wornOff(i) : 0)) });
  };
  // the ranks spent points wore off come back with those points
  const back = rows.some((r) => r.kind === "refill" && r.pick === "investigative");
  const track = (/** @type {any} */ i) => Boolean(i.system.linkToResource) && ["health", "morale"].includes(i.system.resourceId);
  const heal = () => {
    for (const k of ["health", "morale"]) if (int(actor.getFlag(MODULE_ID, "lasting")?.[k])) flags[`flags.${MODULE_ID}.lasting.${k}`] = 0;
  };
  const owes = (/** @type {{name: string, side: "for"|"against", points: number, ranks: boolean, uuid: string}} */ o) => {
    put("allegiances", owe(sheet.allegiances, foundry.utils.randomID(), o, allegianceKey));
  };
  /** @type {any[]} */
  const gone = [];
  /** @type {any[]} */
  const news = [];
  /** @type {any[]} */
  let over = [];
  /** @type {import("./undo.mjs").Ended[]} */
  let bound = [];
  /** @type {string[]} */
  const gained = [];
  for (const g of rows) {
    const { kind, pick, name = "" } = g;
    const n = int(g.n);
    if (kind === "refill") {
      if (pick === "general") fill((i) => i.type === "generalAbility" && !track(i));
      if (pick === "tracks") fill(track);
      if (pick === "lasting") heal();
      if (pick === "investigative") {
        fill((i) => i.type === "investigativeAbility");
        if (read("allegiances", sheet.allegiances).some((a) => a.pool < a.rating)) put("allegiances", read("allegiances", sheet.allegiances).map((a) => ({ ...a, pool: Math.max(a.pool, a.rating) })));
      }
    } else if (kind === "days" && n) {
      for (const i of actor.items.filter(track)) set(i, { "system.pool": Math.max(at(i, "system.pool"), Math.min(at(i, "system.rating"), at(i, "system.pool") + n * int(rules.restHeals))) });
      if (int(rules.restClears) > 0 && n >= int(rules.restClears)) heal();
      // a day's rest, and what a blade drank that day is forgotten
      for (const i of actor.items) if (i.getFlag(MODULE_ID, "drunk")) set(i, { [`flags.${MODULE_ID}.drunk`]: 0 });
    } else if (kind === "renew") {
      // what gear lends comes back with the hero's own points
      for (const i of actor.items) {
        const givenBack = USED.filter((k) => i.getFlag(MODULE_ID, k) && (k !== "used" || usesOf(i)?.renews));
        if (givenBack.length) set(i, Object.fromEntries(givenBack.map((k) => [`flags.${MODULE_ID}.${k}`, ["lent", "used", "reputeUsed"].includes(k) ? 0 : false])));
      }
      over = endingAnew(actor);
      if (namesOf(actor).used) flags[`flags.${MODULE_ID}.names.used`] = false;
      if (read("best", sheet.best).some((b) => b.mark)) put("best", read("best", sheet.best).map((b) => ({ ...b, mark: false })));
    } else if (kind === "ends" && pick === "bonds") bound = bondsOf([actor]);
    else if (kind === "ends" && pick === "lifestyle") for (const [k, v] of Object.entries({ lifestyleLevel: 0, lifestylePaid: [], repute: reputeFrom(0) })) put(k, v);
    else if (kind === "ends") gone.push(...(pick === "glyphs" ? fading(actor) : temporariesOf(actor)));
    // the ranks stay whole under the land they are of; home is the one with no name
    else if (kind === "aside" || kind === "back") for (const [k, v] of Object.entries(comeTo(sheet, kind === "back" ? "" : name || t("Abroad")))) put(k, v);
    else if (kind === "advance" && n) put("advanceEarned", Math.max(0, int(sheet.advanceEarned)) + n);
    else if (kind === "temporary") news.push(temporaryItem(actor, { id: String(g.id), name, group: String(pick), ranks: n }, n));
    else if (kind === "wealth" && n) put("wealth", wealthOf(sheet.wealth) + n);
    else if (kind in OWES && n && name) owes({ name, ...OWES[/** @type {keyof typeof OWES} */ (kind)], points: n, uuid: factionLink(name) });
    else if (kind.startsWith(ABILITY) && n) {
      const has = actor.items.find((/** @type {any} */ i) => i.name === kind.slice(ABILITY.length) && i.type.endsWith("Ability") && !temporaryOf(i));
      if (has) {
        const [to, max] = [at(has, "system.rating") + n, int(has.system.max)];
        set(has, { "system.rating": to, "system.pool": at(has, "system.pool") + n, ...(max > 0 && max < to ? { "system.max": to } : {}) });
      } else {
        // another hero's sheet has it: this one gets the same, with these ranks alone
        const from = abilitiesOf(partyHeroes()).find((i) => i.name === kind.slice(ABILITY.length))?.toObject();
        if (from) news.push({ type: from.type, name: from.name, img: from.img, flags: from.flags, system: { ...from.system, rating: n, pool: n } });
      }
    }
    if (isGain(g)) gained.push(wordsOf(g));
  }
  // the GM's own share, so that a Grant button gives it once
  if (side) put("given", { ...sheet.given, [side]: int(sheet.given?.[side]) + rows.reduce((sum, g) => sum + (g.kind === side ? int(g.n) : 0), 0) });
  const changes = [...(Object.keys(flags).length ? await change(actor, flags) : []), ...(await changeItems(actor, Object.entries(items).filter(([id]) => gone.every((i) => i.id !== id)).map(([id, u]) => ({ _id: id, ...u }))))];
  const ended = [...gone.map((i) => ({ on: String(actor.uuid), type: "Item", data: i.toObject() })), ...over.map((e) => ({ on: String(actor.uuid), data: e.toObject() })), ...bound];
  await endBonds(bound);
  if (gone.length) await actor.deleteEmbeddedDocuments("Item", gone.map((i) => i.id));
  if (over.length) await actor.deleteEmbeddedDocuments("ActiveEffect", over.map((e) => e.id));
  const made = news.length ? (await actor.createEmbeddedDocuments("Item", news)).map((/** @type {any} */ i) => String(i.uuid)) : [];
  return { changes, ended, made, gained };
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

/**
 * Gives what the rows say, and says so on a card.
 * @param {{rows: Grant[], heroes: any[], reason?: string, side?: Side|"", adventure?: string}} what reason: one of the rules' own, or words; adventure: the name of the one that ends
 */
async function give({ rows, heroes, reason = "", side = "", adventure = "" }) {
  const kept = rows.filter(counts).map((g) => (g.kind === "temporary" ? { ...g, id: foundry.utils.randomID() } : g)).filter((g) => shared(g) || g.all || g.who?.some((id) => heroes.some((a) => a.id === id)));
  if (!kept.length) {
    void ui.notifications?.info(t("Nothing"));
    return;
  }
  const why = [reason in REASONS ? t(`Reasons.${reason}`) : reason, adventure].filter(Boolean).join(": ");
  const forHero = (/** @type {Grant} */ g, /** @type {any} */ a) => !shared(g) && (g.all || Boolean(g.who?.includes(String(a.id))));
  /** @type {import("./undo.mjs").Change[]} */
  const changes = [];
  /** @type {import("./undo.mjs").Ended[]} */
  const ended = [];
  /** @type {string[]} */
  const made = [];
  /** @type {{on: string, id: string}[]} */
  const lines = [];
  const had = temporaries();
  const reached = heroes.filter((a) => kept.some((g) => forHero(g, a)));
  for (const actor of reached) {
    const did = await inTurn(actor, () => giveTo(actor, kept.filter((g) => forHero(g, actor)), side));
    changes.push(...did.changes);
    ended.push(...did.ended);
    made.push(...did.made);
    const id = await granted(actor, { why, what: did.gained });
    if (id) lines.push({ on: String(actor.uuid), id });
  }
  // abilities for this adventure are the party's to share; what a hero left out still has stays on its list
  const added = kept.filter((g) => g.kind === "temporary");
  if (added.length && !partyActor() && heroes[0]) await setMember(String(heroes[0].id), true);
  const party = partyActor();
  const over = kept.some((g) => g.kind === "ends" && g.pick === "temporary");
  const now = added.reduce((list, g) => add(TEMPORARY, list, String(g.id), { name: g.name, group: g.pick, ranks: int(g.n), each: g.each, good: g.good }), over ? had.filter((e) => heroes.some((a) => temporariesOf(a).some((/** @type {any} */ i) => temporaryOf(i) === e.id))) : had);
  if (party && (added.length || now.length !== had.length)) changes.push(...(await change(party, { [`flags.${MODULE_ID}.${TEMPORARY}`]: now })));
  const points = kept.filter((g) => g.kind === "sanctum").reduce((sum, g) => sum + int(g.n), 0);
  if (points) changes.push(...(await givePoints(points)));
  if (kept.some((g) => isHall(g) && g.kind === "refill")) changes.push(...(await renewHall()));
  // a rest's tokens come once, however long it lasts
  const n = kept.filter((g) => g.kind === "tokens").reduce((sum, g) => sum + int(g.n) * reached.filter((a) => forHero(g, a)).length, 0);
  if (n) await changeRefresh((pool) => ({ value: pool.value + n }));
  const pool = refreshPool();
  const whom = (/** @type {Grant} */ g) => {
    if (isHall(g)) return (sanctumOf()?.name ?? "");
    if (shared(g)) return t("Shared");
    return g.all ? t("All") : reached.filter((a) => forHero(g, a)).map((a) => a.name).join(", ");
  };
  const sayings = [
    ...kept.map((g) => t("Did.row", { what: wordsOf(g), who: whom(g) })),
  ];
  await tell(null, `${why ? `<p><b>${esc(why)}</b></p>` : ""}${sayings.map((s) => `<p>${esc(s)}</p>`).join("")}`, { changes, made, ended, lines, tokens: n && pool ? { pool: pool.id, n } : null, by: t("Title") });
  // a disease that moves in the time gone by asks for its test
  if (["end", "momentous"].includes(reason)) await askResist(reached, "adventure");
  for (const g of kept.filter((x) => x.kind === "days")) await askResist(reached.filter((a) => forHero(g, a)), "day", int(g.n));
}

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
  await /** @type {any} */ (game.settings)?.set(MODULE_ID, SETUPS, { ...setups(), [side]: setup });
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
    width: 520,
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
  Hooks.once("init", () => /** @type {any} */ (game.settings)?.register(MODULE_ID, SETUPS, { scope: "world", config: false, type: Object, default: {} }));
}
