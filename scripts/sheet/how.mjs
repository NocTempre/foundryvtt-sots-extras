/**
 * How a result was made, on its card: one line of working that opens to a row
 * for each value that went in, linked to the sheet or item that holds it. It
 * is written as the roll is made, so what changes later does not change it,
 * and nothing in it edits the roll. Nor does the system's list of
 * Difficulties, once the test has met one.
 */
import { MODULE_ID } from "./pack.mjs";
import { seesFoe } from "../rules/sees.mjs";
import { onCard } from "../chat.mjs";
import { esc, words } from "../text.mjs";

/** @typedef {import("./how-math.mjs").Row} Row */
/** @typedef {{line: string, rows: Row[], sent?: number, words?: string, foe?: {uuid: string, says: string}}} How sent: the Difficulty the test was rolled against; words: all a player is told of it, where the GM asked for it that way; foe: whose Threshold that was, and how hard in words */

const FLAG = "how";
const t = words("How");

/** @type {Map<string, How>} how each test was made, by ability, until the system posts its card */
const pending = new Map();

/**
 * Keeps how a test was made for the card the system is about to post.
 * @param {string} uuid the ability
 * @param {How|null} how
 */
export function pendHow(uuid, how) {
  if (how) pending.set(uuid, how);
  else pending.delete(uuid);
}

/** The flags a card of the module's own carries it in. */
export const howFlag = (/** @type {How} */ how) => ({ [FLAG]: how });

/**
 * @param {any} message
 * @param {HTMLElement} html
 */
function draw(message, html) {
  const how = /** @type {How|undefined} */ (message.getFlag(MODULE_ID, FLAG));
  const content = html.querySelector(".message-content");
  const { base, hidden } = message.system?.difficulty ?? {};
  // left blank, the Difficulty is still the GM's to pick there
  if (typeof base === "number" && message.rolls?.length) for (const select of html.querySelectorAll(".investigator-ability-test select")) /** @type {HTMLSelectElement} */ (select).disabled = true;
  // a Difficulty the GM keeps hidden is not given away by its working
  if (!how || !content || message.isContentVisible === false) return;
  // a foe's Threshold this seat may not see is in words, and the rows it could be read from are left out
  const sees = (/** @type {string} */ uuid, /** @type {import("../rules/sees.mjs").FoeStat} */ stat) => seesFoe(/** @type {any} */ (foundry.utils.fromUuidSync(uuid, { strict: false })), stat);
  const whichLabel = () => {
    if (how.foe && !sees(how.foe.uuid, "threshold")) return how.foe.says;
    return how.words && !game.user?.isGM ? how.words : null;
  };
  const label = whichLabel();
  if (hidden && !game.user?.isGM && label === null) return;
  const rows = how.rows.filter((r) => (label === null || !r.foe) && (!r.gm || game.user?.isGM) && (!r.spentBy || sees(r.spentBy, "malus")));
  // a card of before the Difficulty stood may have had another picked on it
  if (label === null && typeof how.sent === "number" && typeof base === "number" && base !== how.sent) rows.push({ text: t("Changed", { n: base }) });
  const box = document.createElement("details");
  box.className = "sots-extras sots-card-how";
  const row = (/** @type {Row} */ r) => {
    const doc = r.uuid ? /** @type {any} */ (foundry.utils.fromUuidSync(r.uuid, { strict: false })) : null;
    const may = doc?.testUserPermission?.(game.user, "LIMITED");
    // Foundry opens a content link's document itself
    return `<li>${may ? `<a class="content-link" data-link data-uuid="${esc(String(r.uuid))}">${esc(r.text)}</a>` : esc(r.text)}</li>`;
  };
  box.innerHTML = `<summary>${esc(label ?? how.line)}</summary><ul>${rows.map(row).join("")}</ul>`;
  content.append(box);
}

export function registerHow() {
  Hooks.on("preCreateChatMessage", (/** @type {any} */ message) => {
    const uuid = String(message.system?.abilityUuid ?? "");
    const how = message.type === "abilityTest" ? pending.get(uuid) : null;
    if (!how) return;
    pending.delete(uuid);
    message.updateSource({ [`flags.${MODULE_ID}.${FLAG}`]: how, ...(how.words ? { "system.difficulty.hidden": true } : {}) });
  });
  onCard(draw);
}
