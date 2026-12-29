/**
 * What a disease does to its hero, from the numbers its own item gives: tests
 * to resist it fall due as the time it moves in goes by, some stages take
 * Health as a scene starts, and what commands its host does so by a card.
 * Bad water, or whatever else spreads it, asks for a test not to catch it.
 */
import { partyHeroes } from "../party.mjs";
import { onRelay, relay } from "../relay.mjs";
import { affliction, ails } from "../sheet/afflictions.mjs";
import { boardAsked } from "../sheet/board.mjs";
import { boardHead } from "../sheet/board-parts.mjs";
import { current, trackName } from "../sheet/tracks.mjs";
import { trackTest } from "../sheet/track-test.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { ask } from "../sheet/rolls.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { answersFor, onFollowed } from "./follow.mjs";
import { loseMorale } from "./frenzy.mjs";
import { resistAffliction } from "./ailments.mjs";
import { change, sync, tell } from "./undo.mjs";
import { onCard, onPress } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";

/** @typedef {{kind: "resist"|"loss"|"command"|"catch", actor: string, item: string, n?: number, loss?: number, track?: "health"|"morale", done?: boolean}} Card item: the disease's uuid, on the hero or where the GM keeps it; track: what a scene's loss comes off */

const number = (/** @type {string} */ name, /** @type {string} */ label, /** @type {number} */ value) => `<div class="form-group"><label>${esc(label)}</label><input name="${name}" type="number" min="0" step="1" value="${value}"></div>`;
const t = words("Disease");
const FLAG = "disease";

/**
 * @param {any} actor
 * @param {string} line
 * @param {[string, string][]} buttons
 * @param {Card} card
 */
const post = (actor, line, buttons, card) => tell(actor, `<p>${esc(line)}</p>${buttons.map(([what, label]) => `<button type="button" data-sots-disease="${what}"${["test", "harder", "lose"].includes(what) ? " data-board" : ""}>${esc(label)}</button>`).join("")}`, { flags: { [FLAG]: card } });

/** Whether nothing is left to resist: no stage of a disease on its hero, or a poison that has taken hold. */
const isOver = (/** @type {ReturnType<typeof affliction>} */ ail) => (ail.stages > 0 && !ail.stage) || Boolean(ail.effect);

/** The diseases a hero is ill with: a stage of them has shown. */
const illnesses = (/** @type {any} */ actor) => [...actor.items].filter((i) => ails(i) && i.system.categoryId === "disease").map((item) => ({ item, ail: affliction(item) })).filter(({ ail }) => !isOver(ail));

/**
 * Asks a hero for the test to resist what ails them, a disease or a poison.
 * @param {any} item the affliction, on the hero
 * @param {number} [times] how often it fell due
 */
export async function askTest(item, times = 1) {
  const { resist, harder } = affliction(item ?? {});
  if (!resist) return;
  const label = (/** @type {number} */ n) => t("Resist", { track: trackName(resist.track), n });
  /** @type {[string, string][]} */
  const buttons = [["test", label(resist.difficulty)]];
  if (harder) buttons.push(["harder", `${label(harder.difficulty)}: ${harder.when}`]);
  await post(item.parent, t(times > 1 ? "DueTimes" : "Due", { name: item.parent.name, item: item.name, n: times }), buttons, { kind: "resist", actor: item.parent.uuid, item: item.uuid, n: times });
}

/** Whether a card still asks for the test against an affliction. */
export const isAsked = (/** @type {any} */ item) => /** @type {any[]} */ (game.messages?.contents ?? []).some((m) => {
  const card = /** @type {Card|undefined} */ (m.getFlag(MODULE_ID, FLAG));
  return card?.kind === "resist" && card.item === item.uuid && !card.done;
});

/**
 * Time has gone by: each disease that moves in it asks its hero for the test.
 * @param {any[]} actors
 * @param {"scene"|"day"|"adventure"} time
 * @param {number} [times] how often it went by
 */
export async function askResist(actors, time, times = 1) {
  for (const actor of actors) {
    for (const { item, ail } of illnesses(actor)) if (ail.moves.toLowerCase() === time) await askTest(item, times);
  }
}

/** A scene starts: what the stage takes of each hero's Health or Morale, where its text says so. */
async function askLosses(/** @type {any[]} */ actors) {
  for (const actor of actors) {
    for (const { item, ail } of illnesses(actor)) {
      if (ail.dice) await post(actor, t("Takes", { name: actor.name, item: item.name, stage: ail.stage, text: ail.stageText }), [["lose", t("Lose", { track: trackName(ail.diceOn), n: ail.dice })]], { kind: "loss", actor: actor.uuid, item: item.uuid, n: ail.dice, track: ail.diceOn });
    }
  }
}

/**
 * What commands a hero through their disease does it: obey, or lose Morale.
 * @param {any} item the disease, on the hero
 */
export async function command(item) {
  const { command: asks } = affliction(item);
  const actor = item.parent;
  if (!game.user?.isGM || !asks || !actor) return;
  const got = /** @type {any} */ (await ask(t("Command"), `${boardHead({ name: item.name, who: actor.name, track: "morale" })}<div class="form-group"><label>${esc(t("Says"))}</label><input name="says" type="text"></div>${number("n", t("Difficulty"), asks.difficulty)}${number("loss", t("Refusing"), asks.loss)}`, t("Go")));
  if (!got) return;
  const [n, loss] = [Math.max(0, int(got.n)), Math.max(0, int(got.loss))];
  const says = String(got.says ?? "").trim();
  await post(actor, t(says ? "Commands" : "CommandsBare", { name: actor.name, item: item.name, says, n }), [["obey", t("Obey")], ["refuse", t("Refuse", { n: loss })]], { kind: "command", actor: actor.uuid, item: item.uuid, n, loss });
}

/** @typedef {{uuid: string, name: string, caught: number, tainted: number}} Catching a disease someone can catch */

/** @returns {Promise<Catching[]>} the diseases that say how hard they are not to catch, from the world and its packs; the world's own first */
export async function catching() {
  /** @type {Map<string, Catching>} */
  const all = new Map();
  const add = (/** @type {any} */ i, /** @type {string} */ uuid) => {
    const f = i.system?.fields ?? {};
    if (i.type === "equipment" && i.system?.categoryId === "disease" && (int(f.caught) || int(f.tainted)) && !all.has(i.name)) all.set(i.name, { uuid, name: i.name, caught: int(f.caught), tainted: int(f.tainted) });
  };
  for (const i of game.items ?? []) add(i, i.uuid);
  for (const p of /** @type {any[]} */ (game.packs?.contents ?? []).filter((x) => x.documentName === "Item")) for (const e of await p.getIndex({ fields: ["system.categoryId", "system.fields.caught", "system.fields.tainted"] })) add(e, String(p.getUuid(e._id)));
  return [...all.values()];
}

/**
 * The GM asks someone for the test not to catch a disease.
 * @param {any} actor
 */
async function expose(actor) {
  const list = await catching();
  if (!game.user?.isGM || !actor || !list.length) return;
  const follow = (/** @type {HTMLFormElement} */ form) => {
    const at = (/** @type {string} */ name) => /** @type {HTMLInputElement} */ (form.elements.namedItem(name));
    const set = () => {
      const d = list[Number(at("which").value)];
      at("n").value = String((at("meant").checked ? d.tainted : d.caught) || d.caught || d.tainted);
    };
    form.addEventListener("change", (event) => {
      if (/** @type {HTMLInputElement} */ (event.target).name !== "n") set();
    });
    set();
  };
  const got = /** @type {any} */ (await ask(t("Expose"), `${boardHead({ name: t("Expose"), who: actor.name, track: "health" })}<div class="form-group"><label>${esc(t("Which"))}</label><select name="which">${list.map((d, i) => `<option value="${i}">${esc(d.name)}</option>`).join("")}</select></div><div class="form-group"><label>${esc(t("Meant"))}</label><input name="meant" type="checkbox"></div><div class="form-group"><label>${esc(t("Difficulty"))}</label><input name="n" type="number" min="0" step="1"></div>`, t("Go"), {}, { follow }));
  const d = got && list[Number(got.which)];
  if (!d) return;
  const n = Math.max(0, int(got.n));
  await post(actor, t("Exposed", { name: actor.name }), [["test", t("Resist", { track: trackName("health"), n })]], { kind: "catch", actor: actor.uuid, item: d.uuid, n });
}

/** They caught it: a copy of the disease goes on the hero, at its first stage. Only on the GM's client, which can read where it is kept. */
async function infect(/** @type {any} */ actor, /** @type {string} */ uuid) {
  const kept = /** @type {any} */ (await foundry.utils.fromUuid(uuid));
  if (kept?.type !== "equipment" || kept.system.categoryId !== "disease" || [...actor.items].some((i) => i.name === kept.name && ails(i))) return;
  const data = kept.toObject();
  delete data._id;
  const [made] = await actor.createEmbeddedDocuments("Item", [foundry.utils.mergeObject(data, { flags: { [MODULE_ID]: { stage: 1 } } })]);
  await tell(actor, `<p>${esc(t("Caught", { name: actor.name, item: kept.name }))}</p>`, { made: [made.uuid], gm: String(actor.name) });
}

/** What is left of a card once it is answered: the same again while it was due more than once, and there is still something to resist. */
const answered = (/** @type {Card} */ card) => (card.kind === "resist" && int(card.n) > 1 && !isOver(affliction(sync(card.item) ?? {})) ? { n: int(card.n) - 1 } : { done: true });

/** Marks a card answered, on the GM's client where the player may not write it. */
const close = (/** @type {any} */ message) => (message.isOwner ? message.setFlag(MODULE_ID, FLAG, answered(message.getFlag(MODULE_ID, FLAG))) : relay("diseaseDone", { message: message.id }));

/** Rolls the test to resist a disease; answered once its result is in (ailments.mjs says what came of it, and tells the card). */
function rollResist(/** @type {any} */ actor, /** @type {any} */ item, /** @type {any} */ message, /** @type {boolean} */ harderOne) {
  const { resist, harder } = affliction(item);
  const { item: track } = current(actor, resist?.track ?? "health");
  if (resist && track) void resistAffliction(item, track, harderOne && harder ? harder.difficulty : resist.difficulty, message.id);
}

/** Takes what a scene's start does to a hero off one track: a click takes the stage's dice, a right click asks how many. */
async function takeLoss(/** @type {any} */ actor, /** @type {any} */ item, /** @type {any} */ message, /** @type {boolean} */ asked) {
  const card = /** @type {Card} */ (message.getFlag(MODULE_ID, FLAG));
  // a card from before a loss had a track was of Health
  const track = card.track ?? "health";
  const got = await ask(item.name, `${boardHead({ name: item.name, who: actor.name, track })}${number("dice", t("Dice", { track: trackName(track) }), int(card.n))}`, t("Go"), {}, { board: asked });
  if (!got) return;
  await close(message);
  await inTurn(actor, async () => {
    const roll = await new foundry.dice.Roll(`${Math.max(0, int(got.dice))}d6`).evaluate();
    const { item: pool, value } = current(actor, track);
    if (pool) await tell(actor, `<p>${esc(t("Lost", { name: actor.name, item: item.name, track: trackName(track), n: int(roll.total) }))}</p>${await roll.render()}`, { rolls: [roll], changes: await change(pool, { "system.pool": value - int(roll.total) }) });
  });
}

/** Answers what a disease commands: the hero obeys, or loses Morale. */
async function answerCommand(/** @type {any} */ actor, /** @type {any} */ item, /** @type {any} */ message, /** @type {string|undefined} */ what) {
  const loss = int(message.getFlag(MODULE_ID, FLAG).loss);
  await close(message);
  if (what === "obey") await tell(actor, `<p>${esc(t("Obeys", { name: actor.name, item: item.name }))}</p>`);
  if (what === "refuse") await tell(actor, `<p>${esc(t("Refuses", { name: actor.name, item: item.name, n: loss }))}</p>`, { changes: await loseMorale(actor, loss) });
}

/**
 * @param {HTMLButtonElement} button
 * @param {any} message
 */
async function onClick(button, message) {
  const card = /** @type {Card|undefined} */ (message?.getFlag(MODULE_ID, FLAG));
  const actor = card ? sync(card.actor) : null;
  if (!card || !actor?.isOwner || card.done) return;
  const what = button.dataset.sotsDisease;
  const asked = boardAsked();
  if (card.kind === "catch") {
    void trackTest(actor, "health", int(card.n), { kind: "catch", card: message.id }, { resist: true, disease: true });
    return;
  }
  const item = sync(card.item);
  if (!item || (card.kind === "resist" && isOver(affliction(item)))) {
    void ui.notifications?.info(t("Over"));
    if (item) await close(message);
    return;
  }
  if (card.kind === "resist") rollResist(actor, item, message, what === "harder");
  else if (what === "lose") await takeLoss(actor, item, message, asked);
  else await answerCommand(actor, item, message, what);
}

export function registerDiseases() {
  onFollowed("catch", async ({ card }, { passed, message }) => {
    const said = /** @type {any} */ (game.messages?.get(card));
    const asked = /** @type {Card|undefined} */ (said?.getFlag(MODULE_ID, FLAG));
    const actor = asked ? sync(asked.actor) : null;
    if (!asked || asked.done || !actor) return undefined;
    if (passed) {
      await close(said);
      return tell(actor, `<p>${esc(t("Escapes", { name: actor.name }))}</p>`);
    }
    return relay("infect", { message: card, test: message?.id ?? "" });
  });
  onRelay("infect", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    const card = /** @type {Card|undefined} */ (message?.getFlag(MODULE_ID, FLAG));
    const actor = card ? sync(card.actor) : null;
    const user = game.users?.get(userId);
    if (card?.kind !== "catch" || card.done || !actor || !(user?.isGM || answersFor(user, game.messages?.get(String(data?.test))))) return;
    await message.setFlag(MODULE_ID, FLAG, { done: true });
    await infect(actor, card.item);
  });
  onRelay("diseaseDone", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    const actor = sync(String(message?.getFlag(MODULE_ID, FLAG)?.actor));
    if (actor?.testUserPermission(game.users?.get(userId), "OWNER")) return message.setFlag(MODULE_ID, FLAG, answered(message.getFlag(MODULE_ID, FLAG)));

    return undefined;
  });
  // one GM's client asks, as the next scene starts
  Hooks.on(/** @type {any} */ (`${MODULE_ID}.scene`), async () => {
    if (!game.users?.activeGM?.isSelf) return;
    const heroes = partyHeroes();
    await askResist(heroes, "scene");
    await askLosses(heroes);
  });
  onPress("[data-sots-disease]", onClick);
  // on the card of someone who breathed what they should not (hazards.mjs)
  onPress("[data-sots-air=expose]", (_button, message) => {
    if (game.user?.isGM) void expose(sync(String(message?.getFlag(MODULE_ID, "air")?.actor ?? "")));
  });
  onCard((message, html) => {
    const card = /** @type {Card|undefined} */ (message.getFlag(MODULE_ID, FLAG));
    if (!card) return;
    const mine = sync(card.actor)?.isOwner;
    for (const b of /** @type {NodeListOf<HTMLButtonElement>} */ (html.querySelectorAll("[data-sots-disease]"))) b.disabled = Boolean(card.done) || !mine;
  });
}
