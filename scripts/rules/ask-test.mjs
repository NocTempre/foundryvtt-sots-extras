/**
 * The GM asks heroes for a test. A row of the Difficulty quick reference opens
 * the board with that Difficulty on it; the GM picks the ability, who rolls,
 * and whether the players read the number or how it compares with a usual test
 * (core p. 56). Each hero asked has a line and a button on one card, which
 * says who passed; where one leads for the rest, the call for help does it
 * (assist.mjs).
 */
import { onCard, onPress, postCard } from "../chat.mjs";
import { int } from "../numbers.mjs";
import { heroesHere } from "../party.mjs";
import { onRelay, relay } from "../relay.mjs";
import { abilityKey } from "../sheet/abilities.mjs";
import { boardHead, switchField, whoField } from "../sheet/board-parts.mjs";
import { itemColor } from "../sheet/ability-groups.mjs";
import { keyOf } from "../sheet/layout.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { pipsHtml } from "../sheet/pips.mjs";
import { ask, levelPicks, thanUsual } from "../sheet/rolls.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { onBest } from "../sheet/best-thing.mjs";
import { esc, words } from "../text.mjs";
import { askForHelp, mayAsk } from "./assist.mjs";
import { answersFor, followTest, onFollowed } from "./follow.mjs";
import { levelOf, levelsOf } from "./levels.mjs";
import { getTable } from "./table-store.mjs";
import { sync } from "./undo.mjs";
import { WIDTHS } from "../window-size.mjs";

/** @typedef {{item: string, name: string}} Asked item: the hero's ability, by uuid; name: the hero's */
/** @typedef {{ability: string, n: number, level: string, words: string, targets: Asked[], done?: Record<number, boolean>, tests?: Record<number, string>}} Call words: what the players read in place of the number, or empty; done: who passed, by place; tests: the message of each one's test */

const FLAG = "askedTest";
const t = words("AskTest");

/** What an ability goes by on every hero's sheet. */
export const idOf = (/** @type {any} */ item) => abilityKey(item, MODULE_ID) || keyOf(String(item.name));

/** A hero's abilities a test is made of, Health and Morale among them. */
export const testsOf = (/** @type {any} */ actor) => [...actor.items].filter((/** @type {any} */ i) => i.type === "generalAbility");

/** Whether a hero has something to roll it with: a rank, or a track of their own. */
export const able = (/** @type {any} */ item) => Boolean(item) && (Boolean(item.system.linkToResource) || int(item.system.rating) > 0);

const levelNow = (/** @type {number} */ n) => levelOf(n, levelsOf(getTable("difficulty")));

/** A Difficulty as its number, and its name where the table has one. */
const numberSays = (/** @type {number} */ n, /** @type {string} */ level) => t(level ? "Level" : "Number", { n, level });

/**
 * Keeps the board in step: whose points stand under each portrait, who is
 * picked, the banner's level and what the players will read.
 * @param {HTMLFormElement} form
 * @param {any[]} heroes
 */
function follow(form, heroes) {
  const value = (/** @type {string} */ name) => /** @type {HTMLInputElement|null} */ (form.elements.namedItem(name))?.value ?? "";
  const boxes = /** @type {HTMLInputElement[]} */ ([...form.querySelectorAll("input[name=who]")]);
  const items = () => heroes.map((h) => testsOf(h).find((i) => idOf(i) === value("ability")));
  const leads = () => value("how") === "one";
  /** Picks whoever has a rank, or the one with the most points to lead. */
  const pick = () => {
    const all = items();
    const most = Math.max(...all.map((i) => (able(i) ? int(i.system.pool) : -1)));
    const first = all.findIndex((i) => able(i) && int(i.system.pool) === most);
    for (const [at, box] of boxes.entries()) {
      const item = all[at];
      box.disabled = !item;
      box.checked = able(item) && (!leads() || at === first);
      const note = box.closest("label")?.querySelector("small");
      if (note) note.innerHTML = able(item) ? pipsHtml({ rating: int(item.system.rating), pool: int(item.system.pool), color: itemColor(item), label: t("Points", { n: int(item.system.pool) }) }) : esc(t("NoRanks"));
    }
  };
  const says = () => {
    const n = int(value("difficulty"));
    const level = levelNow(n);
    const than = thanUsual(n);
    const [name, line] = [form.closest(".application")?.querySelector(".sots-board-head i"), form.querySelector(".sots-ask-reads")];
    if (name) name.textContent = level;
    if (line) line.textContent = t("Reads", { words: value("see") === "words" && than ? than : numberSays(n, level) });
    form.querySelector("[data-who-all]")?.toggleAttribute("hidden", leads());
    // with no one picked there is no one to ask
    form.querySelector("button[data-action=ok]")?.toggleAttribute("disabled", !boxes.some((b) => b.checked));
  };
  form.addEventListener("input", says);
  form.addEventListener("change", (event) => {
    const from = /** @type {HTMLInputElement} */ (event.target);
    if (["ability", "how"].includes(from.name)) pick();
    // one leads: picking another takes the lead from the one before
    if (from.name === "who" && leads()) for (const box of boxes) box.checked = box === from;
    says();
  });
  pick();
  says();
}

/**
 * Opens the board that asks for a test.
 * @param {number} difficulty what it starts at
 */
export async function openAskTest(difficulty) {
  if (!game.user?.isGM) return;
  const heroes = heroesHere();
  const abilities = new Map(heroes.flatMap((h) => testsOf(h).map((i) => /** @type {[string, string]} */ ([idOf(i), String(i.name)]))));
  if (!abilities.size) {
    ui.notifications?.info(t("NoHeroes"));
    return;
  }
  const list = [...abilities].sort(([, a], [, b]) => a.localeCompare(b, game.i18n?.lang));
  const than = thanUsual(difficulty);
  const got = await ask(
    t("Title"),
    [
      boardHead({ name: t("Title"), who: levelNow(difficulty), category: "General" }),
      levelPicks(difficulty),
      `<div class="form-group"><label>${esc(t("Ability"))}</label><select name="ability">${list.map(([id, name]) => `<option value="${esc(id)}" ${id === "athletics" ? "selected" : ""}>${esc(name)}</option>`).join("")}</select></div>`,
      `<div class="form-group"><label>${esc(t("Difficulty"))}</label><input type="number" name="difficulty" min="0" step="1" value="${difficulty}"></div>`,
      heroes.some(mayAsk) ? switchField(t("Rolls"), "how", [{ id: "each", label: t("Each") }, { id: "one", label: t("One") }], "each") : "",
      whoField(t("Who"), heroes.map((h) => ({ id: String(h.id), name: String(h.name), img: String(h.img ?? ""), note: " " })), { all: t("All") }),
      than ? switchField(t("See"), "see", [{ id: "words", label: t("Words") }, { id: "number", label: t("AsNumber") }], "words") : "",
      '<p class="sots-ask-reads" aria-live="polite"></p>',
    ].join(""),
    t("Ask"),
    {},
    { cls: "sots-ask-dialog", many: ["who"], width: WIDTHS.note, follow: (form) => { follow(form, heroes); } },
  );
  if (!got) return;
  const answers = /** @type {Record<string, any>} */ (got);
  const n = int(answers.difficulty);
  const reads = answers.see === "words" ? thanUsual(n) : "";
  const items = heroes.filter((h) => answers.who.includes(h.id)).map((h) => testsOf(h).find((i) => idOf(i) === answers.ability)).filter(Boolean);
  if (!items.length) return;
  if (answers.how === "one") await askForHelp(items[0], n, reads);
  else await postAsked({ ability: String(items[0].name), n, level: levelNow(n), words: reads, targets: items.map((i) => ({ item: String(i.uuid), name: String(i.parent.name) })) });
}

/** The card, as a player reads it; what only the GM or a hero's own player has is drawn on their seat. */
const postAsked = (/** @type {Call} */ call) => postCard(null, `<header class="sots-banner sots-ask-head">${esc(t("Card", { ability: call.ability }))}</header>
<p class="sots-ask-says">${esc(call.words ? t("Than", { words: call.words }) : numberSays(call.n, call.level))}</p>
<ul>${call.targets.map((x, at) => `<li><b>${esc(x.name)}</b> <button type="button" data-sots-asked="${at}" data-board>${esc(t("Roll"))}</button></li>`).join("")}</ul>`, { kind: "ask", flags: { [FLAG]: call } });

/** Each seat's own part of the card: who may roll, who has, and the number for the GM. */
function draw(/** @type {any} */ message, /** @type {HTMLElement} */ html) {
  const call = /** @type {Call|undefined} */ (message.getFlag(MODULE_ID, FLAG));
  if (!call) return;
  const line = html.querySelector(".sots-ask-says");
  if (line && call.words && game.user?.isGM) line.textContent = t("GmSays", { says: numberSays(call.n, call.level), words: call.words });
  for (const button of /** @type {NodeListOf<HTMLButtonElement>} */ (html.querySelectorAll("[data-sots-asked]"))) {
    const at = int(button.dataset.sotsAsked);
    const done = call.done?.[at];
    if (done === undefined && sync(call.targets[at]?.item ?? "")?.parent?.isOwner) continue;
    const says = document.createElement("em");
    says.textContent = t("Waits");
    if (done !== undefined) {
      says.textContent = t(done ? "Passed" : "Failed");
      says.dataset.passed = String(done);
    }
    button.replaceWith(says);
  }
}

/**
 * A test a player says they rolled, checked: it is theirs, on a hero of theirs, with a Difficulty.
 * @param {string} userId
 * @param {string} test its message's id
 * @returns {{item: any, total: number, passed: boolean}|null}
 */
export function rolledBy(userId, test) {
  const message = /** @type {any} */ (game.messages?.get(test));
  const user = game.users?.get(userId);
  const base = message?.system?.difficulty?.base;
  const item = sync(String(message?.system?.abilityUuid ?? ""));
  if (!user || typeof base !== "number" || !answersFor(user, message) || !item?.parent?.testUserPermission(user, "OWNER")) return null;
  const total = int(message.rolls[0]?.total);
  return { item, total, passed: total >= base };
}

/** The board's card and its buttons, on every seat. */
export function registerAskTest() {
  onPress("[data-sots-asked]", (button, message) => {
    const call = /** @type {Call|undefined} */ (message?.getFlag(MODULE_ID, FLAG));
    const at = int(button.dataset.sotsAsked);
    const item = call && call.done?.[at] === undefined ? sync(call.targets[at]?.item ?? "") : null;
    if (item?.parent?.isOwner) void followTest(item, call?.n ?? 0, { kind: FLAG, card: message.id, at }, { words: call?.words, answered: () => message.getFlag(MODULE_ID, FLAG)?.done?.[at] !== undefined });
  });
  onCard(draw);
  // a best thing in life used on a test that had counted
  onBest((test) => {
    const message = /** @type {any} */ (game.messages?.get(test));
    for (const card of /** @type {any[]} */ (game.messages?.contents ?? [])) {
      const at = Object.entries(card.getFlag(MODULE_ID, FLAG)?.tests ?? {}).find(([, id]) => id === test)?.[0];
      if (at !== undefined) void inTurn(card, () => card.setFlag(MODULE_ID, FLAG, { done: { [at]: int(message.rolls[0]?.total) >= Number(message.system.difficulty.base) } }));
    }
  });
  onFollowed(FLAG, ({ card, at }, { message }) => relay(FLAG, { card, at, test: message?.id ?? "" }));
  onRelay(FLAG, (/** @type {any} */ data, /** @type {string} */ userId) => {
    const card = /** @type {any} */ (game.messages?.get(String(data?.card)));
    const at = int(data?.at);
    const asked = /** @type {Call|undefined} */ (card?.getFlag(MODULE_ID, FLAG))?.targets[at];
    // a player's word is checked against the test they rolled: this ability, on this hero of theirs
    const rolled = rolledBy(userId, String(data?.test));
    if (!asked || rolled?.item.uuid !== asked.item) return undefined;
    return inTurn(card, async () => {
      if (card.getFlag(MODULE_ID, FLAG).done?.[at] === undefined) await card.setFlag(MODULE_ID, FLAG, { done: { [at]: rolled.passed }, tests: { [at]: String(data.test) } });
    });
  });
}
