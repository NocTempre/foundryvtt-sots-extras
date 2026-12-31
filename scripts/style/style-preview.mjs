/**
 * The Style window's preview: a piece of a hero sheet, a roll's board, a chat
 * card and the scene screen, drawn with the module's own classes and parts,
 * in the colours, shapes and letterings of a draft nobody else sees yet.
 */
import { pointsRow } from "../sheet/board-parts.mjs";
import { iconHtml } from "../sheet/icons.mjs";
import { pipsHtml } from "../sheet/pips.mjs";
import { faceVars } from "../fonts.mjs";
import { wornBy } from "../rules/table-store.mjs";
import { esc, words } from "../text.mjs";
import { faceFor, frameVars, markVars, styleVars, wholeStyle } from "./style-math.mjs";

/** @typedef {import("./style-draft.mjs").Draft} Draft */
/** @typedef {{key: string, name: string, abilities: {key: string, name: string}[]}} Group an ability group: its key in the draft, its name, and what is in it */

const t = words("Style.Example");
const DIE = "1 2 3 4 5 6";
/** What the example's rows show. */
const SHOWN = { low: -2, high: 9, firstBand: -1, secondBand: -2, health: 7, morale: 5, needs: 3, points: 5, left: 4, difficulty: 4 };

const styled = (/** @type {Record<string, string>} */ vars) => esc(Object.entries(vars).map(([name, value]) => `${name}: ${value}`).join("; "));

/** The lettering a kind of window starts in, for a player with no choice of their own. */
const lettered = (/** @type {Draft} */ draft, /** @type {string} */ kind) => styled(faceVars(faceFor(kind, {}, draft)));

/**
 * One track, down to its second band.
 * @param {Draft} draft
 * @param {"health"|"morale"} key
 * @param {string} name
 */
function track(draft, key, name) {
  const pips = Array.from({ length: SHOWN.high - SHOWN.low + 1 }, (_, i) => {
    const n = i + SHOWN.low;
    const band = n <= SHOWN.secondBand ? 2 : Number(n <= SHOWN.firstBand);
    const at = n === SHOWN[key];
    return `<span class="sots-tpip ${at ? "current" : ""}" ${band ? `data-band="${band}"` : ""}>${n}</span>`;
  });
  return `<div class="sots-track" data-shades="${key}" style="--sots-extras-dot: var(--sots-extras-pip-${key})"><span class="sots-label">${iconHtml(draft[`icon-${key}`], draft[key], wholeStyle(draft))}${esc(name)}</span><div class="sots-pips">${pips.join("")}</div></div>`;
}

/**
 * A group's box with its first two abilities.
 * @param {Draft} draft
 * @param {Group} group
 */
function groupBox(draft, group) {
  const color = String(draft[group.key]);
  const lines = group.abilities.slice(0, 2).map(({ key, name }, i) => {
    // Corruption has a colour of its own, as on the sheet
    const own = key === "corruption" ? String(draft.corruption) : color;
    return `<div class="sots-style-ability"><span class="sots-name">${esc(name)}</span>${pipsHtml({ rating: 2, pool: 2 - i, color: own, label: name })}</div>`;
  });
  return `<div class="sots-box" style="--sots-extras-dot: ${esc(color)}"><h3 class="sots-boxtitle">${iconHtml(draft[`icon-${group.key}`], color, wholeStyle(draft))}${esc(group.name)}</h3>${lines.join("")}</div>`;
}

/**
 * The preview's own properties: the draft over what the page has.
 * @param {Draft} draft
 * @param {string[]} marks the palette's keys
 */
export function previewVars(draft, marks) {
  const url = (/** @type {string|number|undefined} */ path) => (path ? `url("${foundry.utils.getRoute(String(path))}")` : "none");
  return {
    ...styleVars(wholeStyle(draft)),
    ...markVars(Object.fromEntries(marks.map((key) => [key, String(draft[key])])), wholeStyle(draft)),
    "--sots-extras-art-logo": url(draft["art-logo"]),
    "--sots-extras-art-paper": url(draft.pictures === "plain" ? "" : draft["art-paper"]),
  };
}

/** A window's title bar. */
const bar = (/** @type {string} */ title, { who = "", icon = "" } = {}) => `<div class="sots-style-bar">${iconHtml(icon)}<b>${esc(title)}</b><i>${esc(who)}</i></div>`;

/** A face on the scene screen: a letter in a ring. */
const face = (/** @type {string} */ name, /** @type {"hero"|"foe"} */ side, turn = false) => `<span class="sots-style-face ${turn ? "is-turn" : ""}" data-side="${side}">${esc(name.slice(0, 1))}</span>`;

/**
 * The Adventure board's cards in the draft's frames, colours and icons: one the table has, and three it does not have yet.
 * @param {Draft} draft
 */
export function previewBoard(draft) {
  const row = words("Style.Row");
  const mark = (/** @type {string} */ key) => `<span class="sots-mark">${iconHtml(draft[`icon-${key}`], draft[key] || draft[wornBy(key)], wholeStyle(draft))}</span>`;
  const card = (/** @type {string} */ cls, /** @type {string} */ name, /** @type {string[]} */ ...marks) => `<article class="sots-board-card ${cls}">${marks.map(mark).join("")}<p>${esc(row(name))}</p></article>`;
  return `<div class="sots-extras sots-dashboard sots-style-board" style="${lettered(draft, "clues")}">${card("is-clue", "clue", "clue")}${card("is-lead is-needed", "core", "clue", "core")}${card("is-question is-blank is-needed", "critical", "askGm", "critical")}${card("is-reward is-blank", "reward", "reward")}</div>`;
}

/**
 * The preview's markup.
 * @param {Draft} draft
 * @param {{groups: Group[], health: string, morale: string}} names
 */
export function previewHtml(draft, { groups, health, morale }) {
  const shown = groups.length > 1 ? [groups[0], groups.find((g) => g.key === "group-sorcerer") ?? groups[1]] : groups;
  const general = groups.at(-1);
  const color = String(draft[general?.key ?? ""] ?? "");
  const logo = draft["art-logo"] ? "<div class=\"sots-style-logo\"></div>" : "<div class=\"sots-style-title\">Swords of the Serpentine</div>";
  const hits = DIE.split(" ").map((n) => `<li class="${Number(n) >= SHOWN.needs ? "is-hit" : ""}">${n}</li>`).join("");
  return `
    <div class="sots-extras sots-hero sots-style-window" style="${lettered(draft, "hero")}">
      ${bar(t("hero"), { icon: String(draft["icon-hero"] ?? "") })}
      <div class="sots-page">
        ${logo}
        <div class="sots-box sots-trackbox">${track(draft, "health", health)}${track(draft, "morale", morale)}</div>
        <h2 class="sots-banner">${esc(t("banner"))}</h2>
        <div class="sots-style-pair">${shown.map((g) => groupBox(draft, g)).join("")}</div>
      </div>
    </div>
    <div class="sots-extras sots-roll-dialog sots-board sots-loose sots-style-window" style="${lettered(draft, "rolls")}; ${styled(frameVars({ own: color }, wholeStyle(draft)))}">
      ${bar(general?.abilities[0]?.name ?? "", { who: t("hero"), icon: String(draft[`icon-${general?.key}`] ?? "") })}
      <div class="sots-page">
        <div class="sots-odds"><strong>${esc(t("needs"))}</strong><ol>${hits}</ol></div>
        ${pointsRow({ name: "", value: 1, min: 0, max: SHOWN.points, color })}
        <div class="sots-style-ability"><span class="sots-name">${esc(t("difficulty"))}</span><span class="sots-style-field">${SHOWN.difficulty}</span></div>
        <div class="sots-style-pair"><span class="sots-style-button is-main">${esc(t("once"))}</span><span class="sots-style-button">${esc(t("keep"))}</span></div>
      </div>
    </div>
    <div class="sots-extras sots-chat is-foe sots-style-card" style="${lettered(draft, "cards")}"><b>${esc(t("foe"))}</b> ${esc(t("hit"))} <em>${esc(health)}</em>. <a>SotS p. 12</a> <small>${esc(t("armor"))}</small></div>
    <div class="sots-extras sots-style-scene" style="${lettered(draft, "scene")}">${face(t("hero"), "hero", true)}${face(t("other"), "hero")}${face(t("foe"), "foe")}<span>${esc(t("turn"))}</span></div>`;
}
