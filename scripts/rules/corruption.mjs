/**
 * Corruption in play. Every point spent must be addressed: a card offers the
 * sorcerer the two ways, inward (a Health test whose Difficulty grows with
 * the points) or outward (allies nearby test Morale, and lose some on a
 * failure). Spent on damage, each point also adds a die and a bonus
 * (rolls.mjs). Off while the Corruption values are unset.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { askGm, gmHere, onAskGm, onRelay, relay } from "../relay.mjs";
import { boardAsked } from "../sheet/board.mjs";
import { boardHead } from "../sheet/board-parts.mjs";
import { add } from "../sheet/lists.mjs";
import { ask } from "../sheet/ask.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { AREAS } from "./corruption-math.mjs";
import { bandNames } from "./field.mjs";
import { followTest, onFollowed } from "./follow.mjs";
import { paletteColor, paletteIcon } from "./table-store.mjs";
import { scarButton } from "./scars.mjs";
import { amountBefore, amountOf, change, tell } from "./undo.mjs";
import { messageOf, onCard, onPress, postCard } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { myHero } from "../sheet/my-hero.mjs";

const t = words("Corruption");

/**
 * A hero's track ability.
 * @param {any} actor
 * @param {"health"|"morale"} track
 */
const trackItem = (actor, track) => actor?.items?.find((/** @type {any} */ i) => i.system?.linkToResource && i.system?.resourceId === track);

/** @typedef {{inward: number, outward: number, loss: number}} Ways the inward test's Difficulty, the allies' test's, and what failing that costs */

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
