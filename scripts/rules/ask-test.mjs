/**
 * The GM asks heroes for a test. A row of the Difficulty quick reference opens
 * the board with that Difficulty on it; the GM picks the ability, who rolls,
 * and whether the players read the number or how it compares with a usual test
 * (core p. 56). Each hero asked has a line and a button on one card, which
 * says who passed; where one leads for the rest, the call for help does it
 * (assist.mjs). One roll may be held to several Difficulties, each with what
 * it gives in the GM's own words (BtL p. 72).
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
import { ask } from "../sheet/ask.mjs";
import { levelPicks, thanUsual } from "../sheet/board-says.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { onBest } from "../sheet/best-thing.mjs";
import { esc, words } from "../text.mjs";
import { askForHelp, mayAsk } from "./assist.mjs";
import { answersFor, followTest, onFollowed } from "./follow.mjs";
import { levelOf, levelsOf } from "./levels.mjs";
import { getTable } from "./table-store.mjs";
import { sync } from "./undo.mjs";
import { WIDTHS } from "../window-size.mjs";
import { messageAt } from "../find.mjs";

/** @typedef {{item: string, name: string}} Asked item: the hero's ability, by uuid; name: the hero's */
/** @typedef {{n: number, says: string, words: string}} Step a Difficulty the roll is held to; says: what meeting it gives; words: what the players read in place of the number, or empty */
/** @typedef {{ability: string, n: number, steps?: Step[], level: string, words: string, targets: Asked[], done?: Record<number, boolean>, totals?: Record<number, number>, tests?: Record<number, string>}} Call steps: where there are several Difficulties, each of them, lowest first, and n is the lowest; words: what the players read in place of the number, or empty; done: who passed, by place; totals: what they rolled, where there are several Difficulties; tests: the message of each one's test */

const FLAG = "askedTest";
/** On a roll's own card: the Difficulties it met or missed. */
const MET = "met";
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

/** Which of its Difficulties a total meets. */
const metBy = (/** @type {Step[]} */ steps, /** @type {number} */ total) => steps.map((x) => ({ ...x, passed: total >= x.n }));

/** What a Difficulty is to whoever reads it: the GM the number, a player the words where the GM chose them. */
const stepSays = (/** @type {Step} */ x) => (x.words && !game.user?.isGM ? x.words : String(x.n));

/** One Difficulty as a line, marked met or missed once there is a roll. */
function stepLine(/** @type {Step & {passed?: boolean}} */ x, /** @type {string} */ says) {
  const mark = x.passed === undefined ? "" : `<i class="fa-solid ${x.passed ? "fa-check" : "fa-xmark"}" role="img" aria-label="${esc(t(x.passed ? "Met" : "Missed"))}"></i>`;
  return `<li${mark && ` data-passed="${x.passed}"`}>${mark}<b>${esc(says)}</b> <span>${esc(x.says)}</span></li>`;
}

const stepsHtml = (/** @type {Step[]} */ steps, says = stepSays) => `<ol class="sots-extras sots-ask-steps">${steps.map((x) => stepLine(x, says(x))).join("")}</ol>`;

/** One more Difficulty on the board, with what it gives. */
const stepRow = (/** @type {number} */ n) => `<div class="form-group sots-ask-step"><label>${esc(t("Difficulty"))}</label><input type="number" name="also" min="0" step="1" value="${n}" aria-label="${esc(t("Difficulty"))}"><input type="text" name="alsoSays" placeholder="${esc(t("Gives"))}" aria-label="${esc(t("Gives"))}"><button type="button" class="sots-remove" data-ask-less aria-label="${esc(t("Less"))}" data-tooltip><i class="fa-solid fa-xmark" inert></i></button></div>`;

/**
 * The Difficulties the board holds, lowest first.
 * @param {Record<string, any>} answers
 * @returns {Step[]}
 */
function stepsOf(answers) {
  const more = answers.also.map((/** @type {string} */ x, /** @type {number} */ i) => ({ n: int(x), says: String(answers.alsoSays[i] ?? "") }));
  return [{ n: int(answers.difficulty), says: String(answers.gives ?? "") }, ...more]
    .map((x) => ({ n: x.n, says: x.says.trim(), words: answers.see === "words" ? thanUsual(x.n) : "" }))
    .sort((a, b) => a.n - b.n);
}

/**
 * Lets the board hold more than one Difficulty. Each then says what it gives,
 * and everyone rolls alone, since one roll for the rest has one Difficulty.
 * @param {HTMLFormElement} form
 * @param {() => void} says
 */
function followSteps(form, says) {
  const redraw = () => {
    const more = Boolean(form.querySelector(".sots-ask-step"));
    form.querySelector("[name=gives]")?.toggleAttribute("hidden", !more);
    const each = /** @type {HTMLElement|null} */ (form.querySelector("[data-switch=each]"));
    each?.closest(".form-group")?.toggleAttribute("hidden", more);
    if (more && each?.getAttribute("aria-pressed") === "false") each.click();
    says();
  };
  form.addEventListener("click", (event) => {
    const on = /** @type {HTMLElement} */ (event.target);
    const less = on.closest("[data-ask-less]");
    const more = on.closest("[data-ask-more]");
    if (less) less.closest(".sots-ask-step")?.remove();
    if (more) {
      const all = /** @type {HTMLInputElement[]} */ ([...form.querySelectorAll("[name=difficulty], [name=also]")]);
      more.parentElement?.insertAdjacentHTML("beforebegin", stepRow(Math.max(...all.map((x) => int(x.value))) + 1));
      /** @type {HTMLInputElement|undefined} */ ([...form.querySelectorAll("[name=also]")].at(-1))?.select();
    }
    if (less || more) redraw();
  });
}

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
  followSteps(form, says);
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
      `<div class="form-group"><label>${esc(t("Difficulty"))}</label><input type="number" name="difficulty" min="0" step="1" value="${difficulty}"><input type="text" name="gives" hidden placeholder="${esc(t("Gives"))}" aria-label="${esc(t("Gives"))}"></div>`,
      `<div class="sots-ask-more"><button type="button" class="sots-add" data-ask-more><i class="fa-solid fa-plus" inert></i> ${esc(t("More"))}</button></div>`,
      heroes.some(mayAsk) ? switchField(t("Rolls"), "how", [{ id: "each", label: t("Each") }, { id: "one", label: t("One") }], "each") : "",
      whoField(t("Who"), heroes.map((h) => ({ id: String(h.id), name: String(h.name), img: String(h.img ?? ""), note: " " })), { all: t("All") }),
      than ? switchField(t("See"), "see", [{ id: "words", label: t("Words") }, { id: "number", label: t("AsNumber") }], "words") : "",
      '<p class="sots-ask-reads" aria-live="polite"></p>',
    ].join(""),
    t("Ask"),
    {},
    { cls: "sots-ask-dialog", many: ["who", "also", "alsoSays"], width: WIDTHS.note, follow: (form) => { follow(form, heroes); } },
  );
  if (!got) return;
  const answers = /** @type {Record<string, any>} */ (got);
  const steps = stepsOf(answers);
  const [{ n, words: reads }] = steps;
  const items = heroes.filter((h) => answers.who.includes(h.id)).map((h) => testsOf(h).find((i) => idOf(i) === answers.ability)).filter(Boolean);
  if (!items.length) return;
  if (answers.how === "one" && steps.length === 1) await askForHelp(items[0], n, reads);
  else await postAsked({ ability: String(items[0].name), n, level: levelNow(n), words: reads, ...(steps.length > 1 ? { steps } : {}), targets: items.map((i) => ({ item: String(i.uuid), name: String(i.parent.name) })) });
}

/** The card, as a player reads it; what only the GM or a hero's own player has is drawn on their seat. */
const postAsked = (/** @type {Call} */ call) => postCard(null, `<header class="sots-banner sots-ask-head">${esc(t("Card", { ability: call.ability }))}</header>
${call.steps ? stepsHtml(call.steps, (x) => x.words || String(x.n)) : `<p class="sots-ask-says">${esc(call.words ? t("Than", { words: call.words }) : numberSays(call.n, call.level))}</p>`}
<ul>${call.targets.map((x, at) => `<li><b>${esc(x.name)}</b> <button type="button" data-sots-asked="${at}" data-board>${esc(t("Roll"))}</button></li>`).join("")}</ul>`, { kind: "ask", flags: { [FLAG]: call } });

/** How a hero's roll went: passed or failed, or how many of the Difficulties it met. */
function wentSays(/** @type {Call} */ call, /** @type {number} */ at) {
  if (!call.steps) return t(call.done?.[at] ? "Passed" : "Failed");
  return t("MetOf", { n: metBy(call.steps, call.totals?.[at] ?? 0).filter((x) => x.passed).length, all: call.steps.length });
}

/** Each seat's own part of the card: who may roll, who has, and the number for the GM. */
function draw(/** @type {any} */ message, /** @type {HTMLElement} */ html) {
  const met = message.getFlag(MODULE_ID, MET);
  if (met) html.querySelector(".message-content")?.insertAdjacentHTML("beforeend", stepsHtml(met));
  const call = /** @type {Call|undefined} */ (message.getFlag(MODULE_ID, FLAG));
  if (!call) return;
  const line = html.querySelector(".sots-ask-says");
  const steps = html.querySelector(".sots-ask-steps");
  if (steps && call.steps) steps.outerHTML = stepsHtml(call.steps);
  if (line && call.words && game.user?.isGM) line.textContent = t("GmSays", { says: numberSays(call.n, call.level), words: call.words });
  for (const button of /** @type {NodeListOf<HTMLButtonElement>} */ (html.querySelectorAll("[data-sots-asked]"))) {
    const at = int(button.dataset.sotsAsked);
    const done = call.done?.[at];
    if (done === undefined && sync(call.targets[at]?.item ?? "")?.parent?.isOwner) continue;
    const says = document.createElement("em");
    says.textContent = t("Waits");
    if (done !== undefined) {
      says.textContent = wentSays(call, at);
      says.dataset.passed = String(done);
    }
    button.replaceWith(says);
  }
}

/**
 * A test a player says they rolled, checked: it is theirs, on a hero of theirs, with a Difficulty.
 * @param {any} user
 * @param {string} test its message's id
 * @returns {{item: any, total: number, passed: boolean}|null}
 */
export function rolledBy(user, test) {
  const message = /** @type {any} */ (game.messages?.get(test));
  const base = message?.system?.difficulty?.base;
  const item = sync(String(message?.system?.abilityUuid ?? ""));
  if (!user || typeof base !== "number" || !answersFor(user, message) || !item?.parent?.testUserPermission(user, "OWNER")) return null;
  const total = int(message.rolls[0]?.total);
  return { item, total, passed: total >= base };
}

/**
 * What a roll comes to on the card that asked, and on its own card where it is
 * held to several Difficulties.
 * @param {any} card
 * @param {number|string} at
 * @param {any} test the roll's message
 */
async function wentOn(card, at, test) {
  const { steps } = card.getFlag(MODULE_ID, FLAG);
  const total = int(test.rolls[0]?.total);
  if (steps) await test.setFlag(MODULE_ID, MET, metBy(steps, total));
  await card.setFlag(MODULE_ID, FLAG, { done: { [at]: total >= Number(test.system.difficulty.base) }, tests: { [at]: String(test.id) }, ...(steps ? { totals: { [at]: total } } : {}) });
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
      if (at !== undefined) void inTurn(card, () => wentOn(card, at, message));
    }
  });
  onFollowed(FLAG, ({ card, at }, { message }) => relay(FLAG, { card, at, test: message?.id ?? "" }));
  onRelay(FLAG, (data) => sync(messageAt(data?.card)?.getFlag(MODULE_ID, FLAG)?.targets[int(data?.at)]?.item ?? "")?.parent, (data, user) => {
    const card = /** @type {any} */ (game.messages?.get(String(data?.card)));
    const at = int(data?.at);
    const asked = /** @type {Call|undefined} */ (card?.getFlag(MODULE_ID, FLAG))?.targets[at];
    // a player's word is checked against the test they rolled: this ability, on this hero of theirs
    const rolled = rolledBy(user, String(data?.test));
    if (!asked || rolled?.item.uuid !== asked.item) return undefined;
    return inTurn(card, async () => {
      if (card.getFlag(MODULE_ID, FLAG).done?.[at] === undefined) await wentOn(card, at, game.messages?.get(String(data.test)));
    });
  });
}
