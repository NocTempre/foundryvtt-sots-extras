/**
 * What a beat asks of the heroes, on the GM's drawer: a button for each ask
 * while the beat is read, and its fields while it is edited. The import fills
 * them and the GM types the same by hand; the button posts the card
 * (group-ask.mjs), and a chase opens its window, filled in.
 */
import { askEffects, askNames, postGroupAsk } from "../rules/group-ask.mjs";
import { ASK_KINDS, ASK_LEAVES, askFrom, asksFrom, hasPools, isPaid } from "../rules/group-ask-math.mjs";
import { openPursuit } from "../rules/chase-app.mjs";
import { onFoe } from "../rules/effect-math.mjs";
import { willLast } from "../rules/effects.mjs";
import { trackName } from "../sheet/cards.mjs";
import { signed } from "../sheet/how-math.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { ABILITIES } from "../sheet/abilities.mjs";
import { idOf } from "../rules/ask-test.mjs";
import { partyHeroes } from "../party.mjs";
import { esc, words } from "../text.mjs";

/** @typedef {import("../rules/group-ask-math.mjs").Ask} Ask */
/** @typedef {(change: (asks: Ask[]) => Ask[]) => unknown} Edit */

const t = words("GroupAsk");
const side = words("Pursuit");

/** Every ability an ask of this kind may name, by key: the sheet's, and any the heroes have of their own. */
function abilitiesFor(/** @type {boolean} */ paid) {
  const printed = ABILITIES.filter((a) => (paid ? a.kind !== "track" : a.kind !== "investigative")).map((a) => /** @type {[string, string]} */ ([a.key, a.name]));
  const own = partyHeroes().flatMap((h) => [...h.items]).filter((i) => i.type === "generalAbility" || (paid && i.type === "investigativeAbility")).filter((i) => !(paid && i.system.linkToResource)).map((i) => /** @type {[string, string]} */ ([idOf(i), String(i.name)]));
  return [...new Map([...printed, ...own])].sort(([, a], [, b]) => a.localeCompare(b, game.i18n?.lang));
}

const option = (/** @type {string} */ value, /** @type {string} */ label, /** @type {string} */ now) => `<option value="${esc(value)}" ${value === now ? "selected" : ""}>${esc(label)}</option>`;
const select = (/** @type {string} */ field, /** @type {string} */ label, /** @type {[string, string][]} */ list, /** @type {string} */ now) => `<select data-ask-set="${field}" aria-label="${esc(label)}">${list.map(([k, name]) => option(k, name, now)).join("")}</select>`;
const number = (/** @type {string} */ field, /** @type {string} */ label, /** @type {number} */ value, min = 0) => `<input type="number" data-ask-set="${field}" min="${min}" step="1" value="${value || ""}" aria-label="${esc(label)}">`;
const line = (/** @type {string} */ label, /** @type {string} */ html) => `<div class="sots-ask-line"><b>${esc(label)}</b><div>${html}</div></div>`;
const none = () => /** @type {[string, string]} */ (["", t("None")]);

/** The abilities it may be tested with, one pick each, and a pick that adds another. */
function withPicks(/** @type {Ask} */ ask) {
  const list = abilitiesFor(false);
  const has = ask.keys.map((key, i) => select(`keys.${i}`, t("With"), [...list, none()], key));
  const more = select(`keys.${ask.keys.length}`, t("OrAnother"), [["", t(ask.keys.length ? "OrAnother" : "Pick")], ...list.filter(([key]) => !ask.keys.includes(key))], "");
  return [...has, more].join("");
}

/** The foes of the world an effect may hold against. */
const foes = () => (game.actors?.contents ?? []).filter((/** @type {any} */ a) => a.type === "npc" && !a.getFlag(MODULE_ID, "npc")).map((/** @type {any} */ a) => /** @type {[string, string]} */ ([a.uuid, a.name])).sort((/** @type {[string, string]} */ [, a], /** @type {[string, string]} */ [, b]) => a.localeCompare(b, game.i18n?.lang));

/** What goes on a hero: the module's own words first, then the effects of the rules values; and the foe it is against, where it is against one. */
function givesPick(/** @type {Ask} */ ask, /** @type {[string, string][]} */ own) {
  const effects = askEffects();
  const list = effects.map((r) => /** @type {[string, string]} */ ([r.id, r.n === null ? r.name : `${r.name} ${r.how === "add" ? signed(r.n) : r.n}`]));
  // one the GM took out of the rules values since says so, and is not lost by looking
  if (ask.leaves && [...own, ...list].every(([id]) => id !== ask.leaves)) list.push([ask.leaves, t("Gone")]);
  const against = onFoe(effects.find((r) => r.id === ask.leaves)?.stat ?? "") ? `<span class="sots-ask-phrase">${esc(t("Against"))}${select("against", t("AgainstWhom"), [["", t("PickFoe")], ...foes()], ask.against)}</span>` : "";
  return select("leaves", t("LeavesWith"), [none(), ...own, ...list], ask.leaves) + against;
}

/** What a failure does, on the lines under a test from each hero. */
function failure(/** @type {Ask} */ ask) {
  const tracks = /** @type {[string, string][]} */ (["health", "morale"].map((k) => [k, trackName(k)]));
  const leaves = ASK_LEAVES.map((k) => /** @type {[string, string]} */ ([k, t(`Leaves.${k}`)]));
  const ends = ask.leaves ? select("endsKey", t("Ends"), [["", willLast(ask.leaves) || t("Rest")], ...abilitiesFor(false)], ask.endsKey) + (ask.endsKey ? number("endsAt", t("EndsAt"), ask.endsAt) : "") : "";
  return line(t("Fails"), `<span>${esc(t("Damage"))}</span><input type="text" data-ask-set="damage" value="${esc(ask.damage)}" placeholder="${esc(t("DamageHint"))}" aria-label="${esc(t("Damage"))}">${select("track", t("Track"), tracks, ask.track)}`) + line("", givesPick(ask, leaves) + ends);
}

/** What it takes in points, and what else pays at a worse rate. */
function price(/** @type {Ask} */ ask) {
  const list = abilitiesFor(true);
  const picks = /** @type {[string, string][]} */ ([none(), ...list]);
  return line(t("Needs"), `${number("need", t("Need"), ask.need, 1)}${select("keys.0", t("With"), picks, ask.keys[0] ?? "")}<span class="sots-ask-phrase">${esc(t("AtMost"))}${number("most", t("Most"), ask.most)}${esc(t("ARound"))}</span>`)
    + line(t("Or"), `${number("orCount", t("OrCount"), ask.orCount)}${select("orKey", t("OrWith"), picks, ask.orKey)}<span>${esc(t("CountAsOne"))}</span>`);
}

/** What each hero may pay, and the effect it puts on them. */
const purchase = (/** @type {Ask} */ ask) => line(t("Costs"), `${number("need", t("Cost"), ask.need, 1)}${select("keys.0", t("With"), [none(), ...abilitiesFor(true)], ask.keys[0] ?? "")}`) + line(t("Gives"), givesPick(ask, []));

/** A phrase that stays together on its line. */
const phrase = (/** @type {string} */ html) => `<span class="sots-ask-phrase">${html}</span>`;
const sides = () => /** @type {[string, string][]} */ (["b", "a"].map((s) => [s, side(`Side.${s}`)]));

/** How one side of a chase wins, and for the pursuers what loses one of them. */
function winning(/** @type {import("../rules/group-ask-math.mjs").ChaseAsk} */ chase, /** @type {"a"|"b"} */ s) {
  const { wins, at, beaten } = chase.wins[s];
  const ways = /** @type {[string, string][]} */ ([["", side("Wins.usual")], ["empty", side("Wins.empty")], ["lead", side("Wins.lead")]]);
  const on = `chase.wins.${s}`;
  const more = {
    "": s === "b" ? phrase(`${esc(t("LostAt"))}${number("chase.trail", side("LosesAt"), chase.trail)}`) : "",
    "empty": phrase(`${esc(side("Wins.and"))}${select(`${on}.beaten`, side("Wins.Who"), [["", side("Wins.nobody")], ...foes()], beaten)}${beaten ? esc(side("Wins.isBeaten")) : ""}`),
    "lead": number(`${on}.at`, side("Lead"), at, 1),
  };
  return line(side(`Side.${s}`), `<span>${esc(t("Win"))}</span>${select(`${on}.wins`, side("Wins.Title"), ways, wins)}${more[wins]}`);
}

/** A chase: what everyone tests with, how each side wins, and the points that come back in one between two pools. */
function chasing(/** @type {Ask} */ ask) {
  const chase = /** @type {import("../rules/group-ask-math.mjs").ChaseAsk} */ (ask.chase);
  const { back } = chase;
  const comes = hasPools(chase) ? line(t("PointsBack"), `${phrase(`${esc(t("After"))}${number("chase.back.after", side("Tests"), back.after)}${esc(t("TestsOf"))}`)}${select("chase.back.of", side("WhoGets"), sides(), back.of)}${phrase(`${esc(t("TheyGet"))}${number("chase.back.n", side("PointsBack"), back.n)}`)}`) : "";
  return line(t("Everyone"), `<span>${esc(t("TestsWith"))}</span>${select("keys.0", t("With"), [["", t("AsUsual")], ...abilitiesFor(false)], ask.keys[0] ?? "")}`) + winning(chase, "b") + winning(chase, "a") + comes;
}

const FIELDS = /** @type {Record<Ask["kind"], (ask: Ask) => string>} */ ({
  each: (ask) => line(t("With"), withPicks(ask)) + line(t("Difficulty"), number("difficulty", t("Difficulty"), ask.difficulty)) + failure(ask),
  sum: (ask) => line(t("With"), withPicks(ask)) + line(t("Needs"), `${number("need", t("NeedPassed"), ask.need, 1)}<span>${esc(t("PassedAt"))}</span>${number("difficulty", t("Difficulty"), ask.difficulty)}`),
  points: price,
  buy: purchase,
  chase: chasing,
});

/** An ask's fields; what it is called starts as the beat's own title. */
const editor = (/** @type {Ask} */ ask, /** @type {string} */ title) => `<fieldset class="sots-beat-ask" data-ask="${esc(ask.id)}">
  ${line(t("Name"), `<input type="text" data-ask-set="name" value="${esc(ask.name)}" placeholder="${esc(title)}" aria-label="${esc(t("Name"))}"><button type="button" data-ask-do="remove" aria-label="${esc(t("Remove"))}" data-tooltip="${esc(t("Remove"))}"><i class="fa-solid fa-trash"></i></button>`)}
  ${line(t("AskFor"), select("kind", t("AskFor"), ASK_KINDS.map((k) => [k, t(`Kind.${k}`)]), ask.kind))}
  ${FIELDS[ask.kind](ask)}
</fieldset>`;

/** What the button says: who is asked, for what. */
const says = (/** @type {Ask} */ ask) => ask.kind === "chase" ? t("SetUpChase") : t("AskHeroes", { what: isPaid(ask) ? t("PointsOf", { n: ask.need, ability: askNames(ask) }) : `${askNames(ask)}${ask.difficulty ? ` ${ask.difficulty}` : ""}` });

/**
 * The asks of the beat on show, as the drawer draws them.
 * @param {unknown} list
 * @param {string} title the beat's
 * @param {boolean} editing
 */
export function asksHtml(list, title, editing) {
  const asks = asksFrom(list);
  if (editing) return `<div class="sots-beat-asks is-editing">${asks.map((a) => editor(a, title)).join("")}<button type="button" data-ask-do="add"><i class="fa-solid fa-plus"></i> ${esc(t("Add"))}</button></div>`;
  return asks.length ? `<div class="sots-beat-asks" data-title="${esc(title)}">${asks.map((a) => `<button type="button" class="sots-screen-go" data-ask="${esc(a.id)}" data-ask-do="post" ${a.name ? `data-tooltip="${esc(a.name)}"` : ""}>${esc(says(a))}</button>`).join("")}</div>` : "";
}

/** An ask with one field changed; an ability set to none leaves the list. */
function withField(/** @type {Ask} */ ask, /** @type {string} */ field, /** @type {string} */ value) {
  const [name, place] = field.split(".");
  if (name !== "keys") {
    const next = foundry.utils.deepClone(ask);
    foundry.utils.setProperty(next, field, value);
    return askFrom(next);
  }
  const keys = [...ask.keys];
  keys[Number(place)] = value;
  return askFrom({ ...ask, keys: [...new Set(keys)] });
}

/**
 * The asks' buttons and fields, wired when the drawer is drawn.
 * @param {HTMLElement} part
 * @param {() => {asks: Ask[], title: string, name: string}} read the beat's, as they are now; title: what the players may see it called; name: its own, for the GM
 * @param {Edit} edit
 */
export function wireAsks(part, read, edit) {
  const root = /** @type {HTMLElement|null} */ (part.querySelector(".sots-beat-asks"));
  if (!root || !game.user?.isGM) return;
  const idAt = (/** @type {Element} */ el) => el.closest("[data-ask]")?.getAttribute("data-ask");
  root.addEventListener("click", (event) => {
    const button = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (event.target).closest("[data-ask-do]"));
    if (!button) return;
    const id = idAt(button);
    if (button.dataset.askDo === "add") void edit((list) => [...list, askFrom({ id: foundry.utils.randomID() })]);
    else if (button.dataset.askDo === "remove") void edit((list) => list.filter((a) => a.id !== id));
    else {
      const { asks, title, name } = read();
      const ask = asks.find((a) => a.id === id);
      if (ask) void (ask.kind === "chase" ? openPursuit("chase", { ask, title: name }) : postGroupAsk(ask, title));
    }
  });
  root.addEventListener("change", (event) => {
    const field = /** @type {HTMLInputElement} */ (event.target);
    const { askSet } = field.dataset;
    if (askSet) void edit((list) => list.map((a) => (a.id === idAt(field) ? withField(a, askSet, field.value) : a)));
  });
}
