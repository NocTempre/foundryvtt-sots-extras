/**
 * Investigative points: a spend of them, and a use of an item that is worth some.
 */
import { abilityPage, toldField, toldOf } from "./told.mjs";
import { hallAsked, hallFor, hallPays, hallRow } from "../rules/sanctum.mjs";
import { boughtHtml, spentHtml } from "./bought.mjs";
import { buy, buyFields } from "./buy.mjs";
import { followBuy } from "./buy-picks.mjs";
import { boardAsked } from "./board.mjs";
import { groupOf, itemColor, placeOf } from "./ability-groups.mjs";
import { boardHead, pointsRow, switchField } from "./board-parts.mjs";
import { lending } from "./lending.mjs";
import { castSpell, spellsOffered } from "../rules/spells.mjs";
import { isPastLast } from "../rules/hero-bands.mjs";
import { usesOf } from "../rules/worn.mjs";
import { useUp } from "../rules/uses.mjs";
import { givenBy, nameOf, waysOf } from "../rules/ranks.mjs";
import { addressCorruption, isCorruption } from "../rules/corruption-cost.mjs";
import { corruptionWays, followWays, typedWays } from "../rules/corruption-ways.mjs";
import { castCurse, cursesOffered, drawGlyph, dying, glyphsOffered } from "../rules/curses.mjs";
import { loreOf, weaveWard } from "../rules/weave.mjs";
import { pendUndo, tell, poolPaid } from "../rules/undo.mjs";
import { nowOf } from "../rules/effects.mjs";
import { healWith, pointHeals } from "../rules/healing.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { anyFields, followAny } from "./any-ability.mjs";
import { ask } from "./ask.mjs";
import { saysGood, saysOut } from "./board-says.mjs";
import { isRolling, whileRolling } from "./rolling.mjs";

const t = words("Roll");

/** What a point may be spent as, as the board's switch lists it: the ability's name, and the item that lets it. */
const waySays = (/** @type {any} */ actor, /** @type {import("../rules/ranks.mjs").Way} */ way) => (way.by ? t("WayBy", { ability: nameOf(actor, way.key), item: way.by }) : nameOf(actor, way.key));

/**
 * What the points on a board are spent as: a choice where there is one, a line where an item leaves none.
 * @param {any} actor
 * @param {import("../rules/ranks.mjs").Way[]} ways
 * @param {number} at the one picked
 */
const waysField = (actor, ways, at = 0) => {
  if (ways.length > 1) return switchField(t("SpentAs"), "as", ways.map((w, i) => ({ id: String(i), label: waySays(actor, w) })), String(at));
  return ways[0]?.by ? `<p class="hint">${esc(t("SpentAs"))} ${esc(waySays(actor, ways[0]))}</p>` : "";
};

/**
 * What the points buy follows what they are spent as.
 * @param {HTMLFormElement} form
 * @param {(at: number) => void} draw
 */
const followWay = (form, draw) => {
  form.addEventListener("change", (event) => {
    const select = /** @type {HTMLSelectElement} */ (event.target);
    if (select.name === "as") draw(int(select.value));
  });
};

/**
 * Puts what one ability's points buy in place of another's.
 * @param {HTMLFormElement} form
 * @param {any} item
 * @param {import("../rules/ranks.mjs").Way} way
 */
function drawBuys(form, item, way) {
  const old = form.querySelector(".sots-buys");
  if (!old) return;
  old.outerHTML = buyFields(item, way);
  followBuy(form);
}

const LUCK = "ridiculous-luck";
/** In a scene of bad luck no point of this ability goes (core p. 29), nor one spent as it; the GM ends the scene of it. */
const outOfLuck = (/** @type {any} */ actor, /** @type {string} */ key) => key === LUCK && Boolean(nowOf(actor).badLuck);
const warnLuck = (/** @type {any} */ actor) => {
  void ui.notifications?.warn(t("BadLuck", { name: actor.name, ability: nameOf(actor, LUCK) }), { console: false });
};

/**
 * What a point spent this way heals, as its button says it; nothing where it heals nothing.
 * @param {import("../rules/ranks.mjs").Way|undefined} way
 */
const healSays = (way) => {
  const track = way ? pointHeals(way.key) : null;
  return track ? (game.i18n?.format("SOTS-EXTRAS.Heal.Restore", { track: game.i18n.localize(`SOTS-EXTRAS.Heal.${track}`) }) ?? "") : "";
};

/**
 * What holds for a spend before anything is picked.
 * @param {any} item
 * @param {{any?: import("./any-ability.mjs").Any, as?: string, does?: string}} options
 */
function spendFacts(item, { any, as = "", does = "" }) {
  const hall = hallFor(item);
  const pool = Number(item.system.pool ?? 0);
  const all = pool + (hall?.n ?? 0);
  const ways = waysOf(item).filter((w) => !outOfLuck(item.parent, w.key));
  const corrupts = isCorruption(item);
  return {
    item,
    any,
    does,
    hall,
    pool,
    all,
    ways,
    corrupts,
    // a defeated hero spends only on pleading for their life
    out: groupOf(item) !== "Social" && isPastLast(item.parent),
    wanted: Math.max(0, ways.findIndex((w) => w.key === as)),
    buys: all > 0 && !corrupts,
    heals: (/** @type {import("../rules/ranks.mjs").Way|undefined} */ way) => (all > 0 ? healSays(way) : ""),
  };
}

/** @typedef {ReturnType<typeof spendFacts>} Facts */

/**
 * The window of a spend.
 * @param {Facts} facts
 */
const spendBoard = ({ item, any, hall, pool, all, ways, corrupts, out, wanted, buys }) =>
  boardHead({ name: item.name, who: item.parent?.name, category: groupOf(item), color: itemColor(item) })
  + anyFields(item, any)
  + saysGood(item)
  + saysOut(item.parent, out, "Pleads")
  + (buys ? waysField(item.parent, ways, wanted) : "")
  + pointsRow({ name: "spend", value: Math.min(1, pool), min: 0, max: pool, category: groupOf(item), color: itemColor(item) })
  + hallRow(item, hall, { start: pool > 0 ? 0 : 1, total: true })
  + (buys ? buyFields(item, ways[wanted]) + toldField({ limit: "Spend" }) : "")
  + (corrupts ? corruptionWays(Math.min(1, all)) + (all > 0 ? toldField({ limit: "Sorcery" }) : "") : "");

/**
 * What else the points go on: healing, and what only Corruption does.
 * @param {Facts} facts
 */
const otherSpends = ({ item, all, ways, corrupts, heals }) => ({
  curse: corrupts && cursesOffered() && (all > 0 || dying(item.parent)) ? t("Curse") : undefined,
  glyph: corrupts && all > 0 && glyphsOffered() ? t("Glyph") : undefined,
  heal: ways.map(heals).find(Boolean),
  // a ward may be woven in a fight or out of one
  ward: loreOf(item.parent)?.id === item.id ? game.i18n?.localize("SOTS-EXTRAS.Ward.Button") : undefined,
  spell: corrupts && all > 0 && spellsOffered() ? game.i18n?.localize("SOTS-EXTRAS.Spells.Button") : undefined,
});

/**
 * Keeps the window in step with what the points are spent as.
 * @param {Facts} facts
 * @param {HTMLFormElement} form
 */
function followSpend({ item, any, ways, corrupts, wanted, heals }, form) {
  if (corrupts) followWays(form);
  if (any) followAny(form, any);
  const heal = /** @type {HTMLElement|null} */ (form.querySelector('button[data-action="heal"]'));
  const healsAs = (/** @type {number} */ at) => {
    if (!heal) return;
    heal.hidden = !heals(ways[at]);
    heal.textContent = heals(ways[at]);
  };
  healsAs(wanted);
  followWay(form, (at) => {
    drawBuys(form, item, ways[at]);
    healsAs(at);
  });
}

/**
 * Has the system spend the points, on a card with an Undo for them and what they bought.
 * @param {any} item
 * @param {{spend: number, fromHall: number}} points
 * @param {NonNullable<Parameters<typeof pendUndo>[1]>} undo
 */
async function postSpend(item, { spend, fromHall }, undo) {
  pendUndo(item.uuid, undo);
  try {
    await lending(item, { spend, lent: fromHall }, (as) => as.system.spendAbility(spend));
  } finally {
    pendUndo(item.uuid, null);
  }
}

/**
 * What the card of a spend is told: a point nobody said anything of has a blank for it, but Corruption says what it does on a card of its own.
 * @param {{text: string, key: string, spend: number, bought: {asks?: boolean}|null, corrupts: boolean}} of
 */
const toldBy = ({ text, key, spend, bought, corrupts }) => ({
  text,
  page: spend || text ? abilityPage(key) : "",
  ...(spend && bought?.asks ? { asks: true } : {}),
  ...(spend && !text && !bought && !corrupts ? { blank: true } : {}),
});

/**
 * Spends the points the window was left with, and says what they buy.
 * @param {Facts} facts
 * @param {Partial<Record<string, string>>} got
 * @param {import("../rules/ranks.mjs").Way} way
 */
async function paySpend({ item, hall, pool: most, corrupts, buys, does }, got, way) {
  const own = Math.max(0, Math.min(most, int(got.spend)));
  // the points may have gone while the window was open
  const pool = Math.max(0, int(item.system.pool));
  if (own > pool) {
    void ui.notifications?.warn(t("Fewer", { name: item.name }), { console: false });
    return;
  }
  const fromHall = hallAsked(hall, got.sanctum);
  const spend = own + fromHall;
  const bought = buys ? await buy(item, got, way) : null;
  const text = toldOf(got) || does;
  const told = toldBy({ text, key: way.key, spend, bought, corrupts });
  if (spend < 1) {
    // no point spent, as for one the GM gives: the effect has a line of its own
    if (bought || text) await tell(item.parent, bought ? boughtHtml(bought.bought) : "", { ...bought, told });
    return;
  }
  const shared = await hallPays(item.parent, hall, fromHall);
  await postSpend(item, { spend, fromHall }, {
    ...bought, told,
    ...(bought || text || way.by || fromHall ? { says: spentHtml(item, spend, way, hall && fromHall ? { n: fromHall, name: hall.name } : null) } : {}),
    changes: [...poolPaid(item, own), ...shared, ...(bought?.changes ?? [])],
  });
  if (corrupts) await addressCorruption(item.parent, spend, typedWays(got));
}

/** The same, unless another window of the ability is still spending: its points are counted first. */
const spendOnce = async (/** @type {Facts} */ facts, /** @type {Partial<Record<string, string>>} */ got, /** @type {import("../rules/ranks.mjs").Way} */ way) => {
  if (!isRolling(facts.item)) await whileRolling(facts.item, () => paySpend(facts, got, way));
};

/**
 * A spend of one point at once, or of what the window says. Corruption always opens it: what it buys is the choice.
 * @param {any} item an investigative ability
 * @param {{menu?: any[], board?: boolean, any?: import("./any-ability.mjs").Any, as?: string, does?: string}} [options] what else the window's menu offers, whether to open it, its own choice of ability, the key of the one the point is wanted as, and what it does where that is known
 */
export async function spendInvestigative(item, options = {}) {
  const facts = spendFacts(item, options);
  const { pool, all, ways, corrupts } = facts;
  // with no point but the sanctum's, whose place matters, the window asks
  const asBoard = (options.board ?? boardAsked()) || facts.out || corrupts || (pool < 1 && all > 0);
  if (!asBoard && isRolling(item)) return;
  if (!asBoard && pool < 1) {
    void ui.notifications?.warn(t("NoPoints", { name: item.name }), { console: false });
    return;
  }
  if (!ways.length) {
    warnLuck(item.parent);
    return;
  }
  const follow = (/** @type {HTMLFormElement} */ form) => {
    followSpend(facts, form);
  };
  const got = await ask(item.name, spendBoard(facts), t("SpendOk"), otherSpends(facts), { board: asBoard, menu: options.menu, follow });
  if (!got) return;
  const way = ways.find((_, i) => i === int(got.as ?? facts.wanted)) ?? ways[0];
  if (got.curse) await castCurse(item);
  else if (got.glyph) await drawGlyph(item);
  else if (got.spell) await castSpell(item);
  else if (got.ward) await weaveWard(item.parent, int(got.spend));
  else if (got.heal) await healWith(item, way.key);
  else await spendOnce(facts, got, way);
}

/**
 * A use of an item that is worth points of an ability: the window asks what
 * they buy, and the item pays. Its card's Undo gives the use back.
 * @param {any} item
 */
export async function usePoints(item) {
  const actor = item.parent;
  const ways = givenBy(item).filter((w) => !outOfLuck(actor, w.key));
  if (!ways.length) {
    warnLuck(actor);
    return;
  }
  const points = (/** @type {import("../rules/ranks.mjs").Way} */ way) => pointsRow({ name: "spend", value: int(way.n), min: 1, max: int(way.n), category: placeOf(way.key)?.group ?? "" });
  const got = await ask(
    t("UseTitle", { name: item.name }),
    `${boardHead({ name: item.name, who: actor.name, category: placeOf(ways[0].key)?.group ?? "" })}${saysOut(actor, isPastLast(actor), "Pleads")}${ways.length > 1 ? waysField(actor, ways) : `<p class="hint">${esc(t("SpentAs"))} ${esc(waySays(actor, ways[0]))}</p>`}${points(ways[0])}${buyFields(item, ways[0])}${toldField({ limit: "Spend" })}`,
    t("Use"),
    {},
    {
      board: true,
      follow: (form) => {
        followWay(form, (at) => {
          const row = form.querySelector(".sots-points");
          if (row) row.outerHTML = points(ways[at]);
          drawBuys(form, item, ways[at]);
        });
      },
    },
  );
  if (!got || usesOf(item)?.ready === false) return;
  const way = ways[int(got.as)] ?? ways[0];
  const n = Math.max(1, Math.min(int(way.n), int(got.spend)));
  const bought = await buy(item, got, way);
  const used = usesOf(item) ? await useUp(item) : [];
  const text = toldOf(got);
  const says = `<p>${t(n === 1 ? "UsedAsOne" : "UsedAs", { name: `<b>${esc(actor.name)}</b>`, item: `<b>${esc(item.name)}</b>`, n, ability: `<b>${esc(nameOf(actor, way.key))}</b>` })}</p>`;
  await tell(actor, says + (bought ? boughtHtml(bought.bought) : ""), { ...bought, changes: [...used, ...(bought?.changes ?? [])], told: { text, page: text ? abilityPage(way.key) : "", ...(bought?.asks ? { asks: true } : {}) } });
}
