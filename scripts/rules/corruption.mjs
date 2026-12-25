/**
 * Corruption in play. Every point spent must be addressed: a card offers the
 * sorcerer the two ways, inward (a Health test whose Difficulty grows with
 * the points) or outward (allies nearby test Morale, and lose some on a
 * failure). Spent on damage, each point also adds a die and a bonus
 * (rolls.mjs). Off while the Corruption values are unset.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { roleOf } from "../sheet/abilities.mjs";
import { askGm, gmHere, onAskGm, onRelay, relay } from "../relay.mjs";
import { rulesValues } from "./rules.mjs";
import { boardAsked } from "../sheet/board.mjs";
import { boardHead } from "../sheet/board-parts.mjs";
import { add } from "../sheet/lists.mjs";
import { ask } from "../sheet/rolls.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { AREAS } from "./corruption-math.mjs";
import { bandNames } from "./field.mjs";
import { followTest, onFollowed } from "./follow.mjs";
import { paletteColor, paletteIcon } from "./table-store.mjs";
import { scarButton } from "./scars.mjs";
import { amountBefore, amountOf, change, tell } from "./undo.mjs";
import { messageOf, onCard, onPress, postCard } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { int, whole } from "../numbers.mjs";

const t = words("Corruption");

/** The values addressing Corruption reads; null while any is unset. */
function values() {
  const r = rulesValues();
  const keys = ["internalBase", "internalStep", "externalBase", "externalStep", "externalLoss"];
  return keys.every((k) => k in r) ? r : null;
}

/** @param {any} item */
export const isCorruption = (item) => roleOf(item, MODULE_ID).corruption;

/**
 * A hero's track ability.
 * @param {any} actor
 * @param {"health"|"morale"} track
 */
const trackItem = (actor, track) => actor?.items?.find((/** @type {any} */ i) => i.system?.linkToResource && i.system?.resourceId === track);

/** @typedef {{inward: number, outward: number, loss: number}} Ways the inward test's Difficulty, the allies' test's, and what failing that costs */

/**
 * What addressing so many points asks for, by the rules; null while they are unset.
 * @param {number} n
 * @returns {Ways|null}
 */
function waysOf(n) {
  const r = values();
  return r ? { inward: int(r.internalBase) + int(r.internalStep) * n, outward: int(r.externalBase) + int(r.externalStep) * n, loss: int(r.externalLoss) } : null;
}

const WAYS = /** @type {const} */ (["inward", "outward", "loss"]);

/**
 * Both ways on the board that spends the points, each number to type over.
 * @param {number} n
 */
export function corruptionWays(n) {
  const ways = waysOf(n);
  if (!ways) return "";
  const field = (/** @type {keyof Ways} */ k) => `<div class="form-group"><label>${esc(t(`Way.${k}`))}</label><input name="way.${k}" type="number" min="0" step="1" value="${ways[k]}"></div>`;
  return `<fieldset class="sots-ways"><legend>${esc(t("Address"))}</legend><div><b>${esc(t("Way.In"))}</b>${field("inward")}</div><div><b>${esc(t("Way.Out"))}</b>${field("outward")}${field("loss")}</div></fieldset>`;
}

/**
 * The numbers go with the points until they are typed over.
 * @param {HTMLFormElement} form
 */
export function followWays(form) {
  const input = (/** @type {string} */ name) => /** @type {HTMLInputElement|null} */ (form.elements.namedItem(name));
  const look = () => {
    const ways = waysOf(Math.max(1, int(input("spend")?.value) + int(input("sanctum")?.value)));
    for (const k of WAYS) {
      const el = input(`way.${k}`);
      if (ways && el && !el.dataset.typed) el.value = String(ways[k]);
    }
  };
  for (const kind of ["input", "change"]) {
    form.addEventListener(kind, (event) => {
      const el = /** @type {HTMLInputElement} */ (event.target);
      if (el.name.startsWith("way.")) el.dataset.typed = "1";
      else look();
    });
  }
  look();
}

/**
 * The numbers as the board left them.
 * @param {Record<string, any>} got
 * @returns {Partial<Ways>}
 */
export const typedWays = (got) => Object.fromEntries(WAYS.filter((k) => got[`way.${k}`] !== undefined && got[`way.${k}`] !== "").map((k) => [k, whole(got[`way.${k}`])]));

/**
 * Posts the choice that spending Corruption calls for.
 * @param {any} actor the sorcerer
 * @param {number} n points spent
 * @param {Partial<Ways>} [typed] numbers set by hand on the board
 * @param {string} [id] the card's, where something has to know it beforehand
 * @returns {Promise<string>} the card's uuid; empty where the rules ask nothing
 */
export async function addressCorruption(actor, n, typed = {}, id = foundry.utils.randomID()) {
  const r = values();
  const ruled = waysOf(n);
  if (!r || !ruled || n < 1) return "";
  const { inward, outward, loss } = { ...ruled, ...typed };
  const own = [
    ...(inward === ruled.inward ? [] : [t("TypedIn", { n: inward, was: ruled.inward })]),
    ...(outward === ruled.outward ? [] : [t("TypedOut", { n: outward, was: ruled.outward })]),
    ...(loss === ruled.loss ? [] : [t("TypedLoss", { n: loss, was: ruled.loss })]),
  ];
  await postCard(actor, `<p>${esc(t("Spent", { name: actor.name, n }))}</p><p>${esc(t("Works", { n, base: r.internalBase, step: r.internalStep, inward: ruled.inward, out: r.externalBase, outStep: r.externalStep, outward: ruled.outward }))}</p>${own.length ? `<p>${esc(own.join(" "))}</p>` : ""}
<button type="button" data-sots-corruption="inward" data-board data-difficulty="${inward}">${esc(t("Inward", { n: inward }))}</button>
<button type="button" data-sots-corruption="outward" data-difficulty="${outward}" data-loss="${loss}">${esc(t("Outward", { n: outward, loss }))}</button>`, { kind: "corruption", _id: id, flags: { corruption: { actor: actor.uuid, n } } });
  return `ChatMessage.${id}`;
}

/**
 * The hero a user tests with: their own character, else the token they control.
 * @returns {any}
 */
export function myHero() {
  const own = /** @type {any} */ (game.user)?.character;
  if (own) return own;
  const token = /** @type {any} */ (globalThis).canvas?.tokens?.controlled?.[0];
  return token?.actor?.isOwner ? token.actor : null;
}

/**
 * Notes on the card the way its sorcerer chose, unless one was chosen before.
 * @param {any} message
 * @param {string} way
 * @returns {Promise<boolean>} whether this choice is the one that counts
 */
const settleWay = (message, way) => inTurn(message, async () => {
  if (message.getFlag(MODULE_ID, "corruption").chose) return false;
  await message.setFlag(MODULE_ID, "corruption", { chose: way });
  return true;
});

/** Who tests with a sorcerer who let Corruption out: their allies, as far as the band both books say. */
const alliesSay = (/** @type {string} */ name) => {
  const range = bandNames()[AREAS.indexOf("medium")];
  return range ? t("AlliesTo", { name, range }) : t("Allies", { name });
};

/**
 * One way for each spend: of two presses the first counts, and the GM's client says which that was.
 * @param {HTMLButtonElement} choice
 */
async function chooseWay(choice) {
  // asked of the click itself, before anything is waited for
  const board = boardAsked();
  const message = messageOf(choice);
  const flag = message?.getFlag(MODULE_ID, "corruption");
  const actor = flag ? /** @type {any} */ (foundry.utils.fromUuidSync(flag.actor)) : null;
  if (!actor?.isOwner || flag.chose) return;
  const { sotsCorruption: way = "", difficulty, loss } = choice.dataset;
  if (!(await (gmHere() ? askGm("corruptionWay", { message: message.id, way }) : settleWay(message, way)))) return;
  if (way === "inward") {
    const health = trackItem(actor, "health");
    if (health) await followTest(health, Number(difficulty), { kind: "inward", actor: actor.uuid }, { board });
    return;
  }
  await postCard(actor, `<p>${esc(alliesSay(actor.name))}</p><button type="button" data-sots-ally-test="${Number(difficulty)}" data-board data-loss="${Number(loss)}">${esc(t("AllyTest", { n: Number(difficulty), loss: Number(loss) }))}</button>${scarButton(Number(flag.n))}`, { kind: "corruption", flags: { allies: { of: actor.uuid } } });
}

/**
 * @param {HTMLButtonElement} pressed
 */
function onClick(pressed) {
  const choice = pressed.closest("[data-sots-corruption]");
  if (choice instanceof HTMLButtonElement) {
    void chooseWay(choice);
    return;
  }
  const wrote = pressed.closest("[data-sots-changed]");
  if (wrote) {
    void writeChange(messageOf(wrote));
    return;
  }
  const ally = pressed.closest("[data-sots-ally-test]");
  if (ally instanceof HTMLButtonElement) {
    const hero = myHero();
    const morale = trackItem(hero, "morale");
    if (!morale) {
      ui.notifications?.warn(t("NoHero"), { console: false });
      return;
    }
    if (messageOf(ally)?.getFlag(MODULE_ID, "allies")?.of === hero.uuid) {
      ui.notifications?.warn(t("NotTheirs", { name: hero.name }), { console: false });
      return;
    }
    const loss = amountOf(ally, Number(ally.dataset.loss));
    void followTest(morale, Number(ally.dataset.sotsAllyTest), { kind: "corruption", item: morale.uuid, loss });
  }
}

/**
 * The ally failed: the track takes the loss.
 * @param {any} item the track's ability
 * @param {number} n
 */
async function lose(item, n) {
  const changes = await change(item, { "system.pool": Number(item.system.pool ?? 0) - n });
  await tell(item.parent, `<p>${esc(t("Lost", { name: item.parent?.name ?? "", n, track: item.name }))}</p>`, { changes });
}

/**
 * What changed on the sorcerer goes on the sheet, in the player's words.
 * @param {any} message the card that says whether it shows
 */
async function writeChange(message) {
  const flag = message?.getFlag(MODULE_ID, "changed");
  const actor = /** @type {any} */ (flag ? foundry.utils.fromUuidSync(flag.actor) : null);
  if (!actor?.isOwner || flag.done) return;
  const label = t(flag.shows ? "Shows" : "Small");
  const got = await ask(t("Changed"), `${boardHead({ name: t("Changed"), who: actor.name, color: paletteColor("corruption"), icon: paletteIcon("corruption") })}<div class="form-group"><label>${esc(label)}</label><input name="text" type="text"></div>`, t("Write"));
  const text = (got?.text ?? "").trim();
  if (!text) return;
  const says = flag.shows ? t("Noticeable", { text }) : text;
  const at = `flags.${MODULE_ID}.sheet.changes`;
  const changes = await inTurn(actor, () => change(actor, { [at]: add("changes", actor.getFlag(MODULE_ID, "sheet")?.changes, foundry.utils.randomID(), { text: says }) }));
  await tell(actor, `<p>${esc(t("Written", { name: actor.name, text: says }))}</p>`, { changes });
  // the card is the GM's where the GM rolled
  if (message.isOwner) await message.setFlag(MODULE_ID, "changed", { ...flag, done: true });
  else await relay("changeWritten", { message: message.id });
}

export function registerCorruption() {
  onAskGm("corruptionWay", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    const flag = message?.getFlag(MODULE_ID, "corruption");
    const may = flag && ["inward", "outward"].includes(data.way) && /** @type {any} */ (foundry.utils.fromUuidSync(flag.actor))?.testUserPermission(game.users?.get(userId), "OWNER");
    return may ? settleWay(message, data.way) : false;
  });
  onRelay("changeWritten", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    const flag = message?.getFlag(MODULE_ID, "changed");
    if (flag && /** @type {any} */ (foundry.utils.fromUuidSync(flag.actor))?.testUserPermission(game.users?.get(userId), "OWNER")) return message.setFlag(MODULE_ID, "changed", { ...flag, done: true });

    return undefined;
  });
  // the body changes either way; failing, it shows
  onFollowed("inward", async ({ actor: uuid }, { passed }) => {
    const actor = /** @type {any} */ (foundry.utils.fromUuidSync(uuid));
    if (actor) await tell(actor, `<p>${esc(t(passed ? "Hidden" : "Seen", { name: actor.name }))}</p><button type="button" data-sots-changed>${esc(t("WriteIt"))}</button>`, { flags: { changed: { actor: uuid, shows: !passed } } });
  });
  onFollowed("corruption", ({ item, loss }, { passed }) => {
    const track = passed ? null : foundry.utils.fromUuidSync(item);
    return track ? lose(track, loss) : null;
  });
  onCard((message, html) => {
    // once the sorcerer has chosen, the choice stays, marked, and the other way closes
    const chose = message.getFlag(MODULE_ID, "corruption")?.chose;
    if (chose) {
      for (const b of /** @type {NodeListOf<HTMLButtonElement>} */ (html.querySelectorAll("[data-sots-corruption]"))) {
        b.disabled = true;
        b.setAttribute("aria-pressed", String(b.dataset.sotsCorruption === chose));
      }
    }
    const changed = message.getFlag(MODULE_ID, "changed");
    if (changed) for (const b of html.querySelectorAll("[data-sots-changed]")) /** @type {HTMLButtonElement} */ (b).disabled = changed.done || !(/** @type {any} */ (foundry.utils.fromUuidSync(changed.actor))?.isOwner);
    // what a failure costs, to type over
    for (const b of html.querySelectorAll("[data-sots-ally-test]")) amountBefore(b, Number(/** @type {HTMLElement} */ (b).dataset.loss), t("Loss"));
  });
  onPress("[data-sots-corruption], [data-sots-changed], [data-sots-ally-test]", onClick);
}
