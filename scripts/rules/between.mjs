/**
 * The time between: a rest, the end of an adventure and the start of the
 * next, done for the party at once by the GM from the quick references'
 * tools. Each step reads the rules' values and leaves out what they do not
 * hold. Every change is on one card, whose Undo puts all of it back.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { add, read } from "../sheet/lists.mjs";
import { wealthOf } from "../sheet/homes.mjs";
import { addTokens, changePartyPools, partyPools } from "../sheet/pools.mjs";
import { fading } from "./curses.mjs";
import { ownMaster } from "./frenzy.mjs";
import { namesOf } from "./names.mjs";
import { rulesValues } from "./rules.mjs";
import { getTable } from "./table-store.mjs";
import { usesOf } from "./worn.mjs";

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Between.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));
const int = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);

/** The sheet's own fields one of these steps may change. */
const FIELDS = ["allegiances", "best", "wealth", "lifestyleLevel", "lifestyleMarks", "advanceEarned"];

/** Whether the rules hold anything for the time between. */
export const betweenOffered = () => int(rulesValues().restHeals) > 0 || int(rulesValues().advancePoints) > 0;

const party = () => /** @type {any[]} */ (game.actors?.contents ?? []).filter((a) => a.type === "pc" && a.hasPlayerOwner);

/** What gear keeps of its use: points lent, uses gone, worked this scene or adventure, Health drunk today. */
const USED = /** @type {const} */ (["lent", "used", "usedScene", "usedNow", "drunk"]);

/**
 * The gear a hero has used, with how.
 * @param {any} actor
 * @returns {{id: string, flags: Record<string, unknown>}[]}
 */
const usedOf = (actor) =>
  actor.items
    .map((/** @type {any} */ i) => ({ id: String(i.id), flags: Object.fromEntries(USED.map((k) => [k, i.getFlag(MODULE_ID, k) ?? (k.startsWith("used") && k !== "used" ? false : 0)])) }))
    .filter((/** @type {{flags: Record<string, unknown>}} */ u) => Object.values(u.flags).some(Boolean));

/**
 * What a hero has now, to put back.
 * @param {any} actor
 */
function kept(actor) {
  const sheet = actor.getFlag(MODULE_ID, "sheet") ?? {};
  return {
    pools: Object.fromEntries(actor.items.filter((/** @type {any} */ i) => /Ability$/.test(i.type)).map((/** @type {any} */ i) => [i.id, int(i.system.pool)])),
    sheet: foundry.utils.deepClone(Object.fromEntries(FIELDS.map((k) => [k, sheet[k] ?? null]))),
    lasting: { health: 0, morale: 0, ...actor.getFlag(MODULE_ID, "lasting") },
    called: namesOf(actor).used,
    gear: usedOf(actor),
    glyphs: fading(actor).map((/** @type {any} */ i) => i.toObject()),
  };
}

/**
 * @param {any} actor
 * @param {Record<string, number>} pools by item id
 */
async function setPools(actor, pools) {
  const changes = Object.entries(pools).filter(([id, n]) => actor.items.get(id) && int(actor.items.get(id).system.pool) !== n).map(([id, n]) => ({ _id: id, "system.pool": n }));
  if (changes.length) await actor.updateEmbeddedDocuments("Item", changes);
}

/**
 * A type of ability's pools, back to their ratings.
 * @param {any} actor
 * @param {string} type
 */
const full = (actor, type) => Object.fromEntries(actor.items.filter((/** @type {any} */ i) => i.type === type).map((/** @type {any} */ i) => [i.id, Math.max(int(i.system.pool), int(i.system.rating))]));

const healed = { health: 0, morale: 0 };

/**
 * One step, for one hero.
 * @param {any} actor
 * @param {{what: "rest"|"end"|"begin", days: number, points: number, level: number, pays: number, wealth: number}} step
 */
async function pass(actor, { what, days, points, level, pays, wealth }) {
  const rules = rulesValues();
  const sheet = actor.getFlag(MODULE_ID, "sheet") ?? {};
  if (what === "rest") {
    // a day's rest, and what a blade drank that day is forgotten
    const fed = days > 0 ? usedOf(actor).filter((u) => u.flags.drunk) : [];
    if (fed.length) await actor.updateEmbeddedDocuments("Item", fed.map((u) => ({ _id: u.id, [`flags.${MODULE_ID}.drunk`]: 0 })));
    const tracks = actor.items.filter((/** @type {any} */ i) => i.system?.linkToResource && ["health", "morale"].includes(i.system.resourceId));
    await setPools(actor, Object.fromEntries(tracks.map((/** @type {any} */ i) => [i.id, Math.max(int(i.system.pool), Math.min(int(i.system.rating), int(i.system.pool) + days * int(rules.restHeals)))])));
    if (int(rules.restClears) > 0 && days >= int(rules.restClears)) await actor.setFlag(MODULE_ID, "lasting", healed);
    return;
  }
  if (what === "end") {
    await setPools(actor, full(actor, "generalAbility"));
    const gone = fading(actor).map((/** @type {any} */ i) => i.id);
    if (gone.length) await actor.deleteEmbeddedDocuments("Item", gone);
    await actor.update({ [`flags.${MODULE_ID}`]: { lasting: healed, sheet: { advanceEarned: Math.max(0, int(sheet.advanceEarned)) + points, ...(wealth ? { wealth: wealthOf(sheet.wealth) + wealth } : {}) } } });
    return;
  }
  await setPools(actor, full(actor, "investigativeAbility"));
  // what gear lends comes back with the hero's own points
  const worked = usedOf(actor).map((u) => ({ _id: u.id, [`flags.${MODULE_ID}`]: { lent: 0, usedNow: false, usedScene: false, ...(usesOf(actor.items.get(u.id))?.renews ? { used: 0 } : {}) } }));
  if (worked.length) await actor.updateEmbeddedDocuments("Item", worked);
  await ownMaster(actor);
  if (namesOf(actor).used) await actor.setFlag(MODULE_ID, "names", { used: false });
  await actor.setFlag(MODULE_ID, "sheet", {
    allegiances: read("allegiances", sheet.allegiances).map((a) => ({ ...a, pool: a.rating })),
    best: read("best", sheet.best).map((b) => ({ ...b, mark: false })),
    ...(getTable("lifestyle").length ? { lifestyleLevel: level, wealth: Math.max(0, wealthOf(sheet.wealth) - pays), lifestyleMarks: [] } : {}),
  });
}

/** The GM says what passes and for whom. */
export async function openBetween() {
  const heroes = party();
  if (!heroes.length) return void ui.notifications?.info(t("NoParty"));
  const rules = rulesValues();
  const levels = getTable("lifestyle");
  const tokens = int(rules.restTokens);
  const num = (/** @type {string} */ name, /** @type {number} */ value, /** @type {string} */ label, only = "", min = 0) => `<div class="form-group ${only}"><label>${esc(label)}</label><input type="number" name="${name}" min="${min}" step="1" value="${value}"></div>`;
  const got = await foundry.applications.api.DialogV2.prompt(/** @type {any} */ ({
    window: { title: t("Title") },
    position: { width: 520 },
    classes: ["sots-extras", "sots-roll-dialog", "sots-between"],
    content: `<div class="form-group"><label>${esc(t("What"))}</label><select name="what">${["rest", "end", "begin"].map((k) => `<option value="${k}">${esc(t(`Whats.${k}`))}</option>`).join("")}</select></div>
${num("days", 1, t("Days"), "for-rest", 0)}${tokens ? num("tokens", tokens, t("Tokens"), "for-rest") : ""}${num("points", int(rules.advancePoints), t("Points"), "for-end")}
${levels.length ? `<div class="form-group for-end"><label>${esc(t("Treasure"))}</label><select name="treasure"><option value="" data-cost="0">—</option>${levels.map((l, n) => `<option value="${n + 1}" data-cost="${int(l.cost)}">${esc(String(l.name ?? ""))} (${int(l.cost)})</option>`).join("")}</select></div>` : ""}${num("wealth", 0, t("Wealth"), "for-end")}<p class="for-end sots-treasure"></p>
<p class="for-rest">${esc(t("Says.rest", { n: int(rules.restHeals), days: int(rules.restClears) }))}</p><p class="for-end">${esc(t("Says.end"))}</p><p class="for-begin">${esc(t("Says.begin"))}</p>
<table><tbody>${heroes.map((a, i) => {
    const sheet = a.getFlag(MODULE_ID, "sheet") ?? {};
    const level = int(sheet.lifestyleLevel);
    return `<tr><td><label><input type="checkbox" name="in${i}" checked> ${esc(a.name)}</label></td>${levels.length ? `<td class="for-begin"><select name="level${i}" aria-label="${esc(t("Lifestyle", { name: a.name }))}"><option value="0" data-cost="0">—</option>${levels.map((l, n) => `<option value="${n + 1}" data-cost="${int(l.cost)}" ${level === n + 1 ? "selected" : ""}>${esc(String(l.name ?? ""))} (${int(l.cost)})</option>`).join("")}</select></td><td class="for-begin"><label>${esc(t("Pays"))} <input type="number" name="pays${i}" min="0" step="1" value="${int(levels[level - 1]?.cost)}"></label> ${esc(t("Of", { n: wealthOf(sheet.wealth) }))}</td>` : ""}</tr>`;
  }).join("")}</tbody></table>`,
    ok: { label: t("Go"), callback: (/** @type {any} */ _e, /** @type {any} */ button) => Object.fromEntries(new FormData(button.form).entries()) },
    render: (/** @type {Event} */ _event, /** @type {any} */ dialog) => {
      // a level picked puts its cost in what the hero pays
      dialog.element.addEventListener("change", (/** @type {Event} */ e) => {
        const select = /** @type {HTMLSelectElement} */ (e.target);
        const pays = select.name?.startsWith("level") ? select.form?.elements.namedItem(select.name.replace("level", "pays")) : null;
        if (pays instanceof HTMLInputElement) pays.value = select.selectedOptions[0]?.dataset.cost ?? "0";
        // treasure for a life of one kind: its cost for each hero, and what that makes for the party
        const form = /** @type {HTMLFormElement} */ (dialog.element.querySelector("form"));
        const wealth = /** @type {HTMLInputElement} */ (form.elements.namedItem("wealth"));
        if (select.name === "treasure") wealth.value = select.selectedOptions[0]?.dataset.cost ?? "0";
        const [each, n] = [int(wealth.value), form.querySelectorAll("tbody input[type=checkbox]:checked").length];
        const line = form.querySelector(".sots-treasure");
        if (line) line.textContent = each ? t("InAll", { n: each * n, heroes: n }) : "";
      });
    },
    rejectClose: false,
  }));
  if (!got) return;
  const answers = /** @type {Record<string, string>} */ (/** @type {unknown} */ (got));
  const what = /** @type {"rest"|"end"|"begin"} */ (answers.what);
  const chosen = heroes.flatMap((actor, i) => (answers[`in${i}`] ? [{ actor, level: int(answers[`level${i}`]), pays: Math.max(0, int(answers[`pays${i}`])) }] : []));
  if (!chosen.length) return;
  const was = Object.fromEntries(chosen.map(({ actor }) => [actor.id, kept(actor)]));
  const [days, points, wealth] = [Math.max(0, int(answers.days)), Math.max(0, int(answers.points)), Math.max(0, int(answers.wealth))];
  for (const { actor, level, pays } of chosen) await pass(actor, { what, days, points, level, pays, wealth });
  // a rest's tokens come once, however long it lasts
  const n = what === "rest" ? Math.max(0, int(answers.tokens)) * chosen.length : 0;
  if (n && !partyPools().length) await changePartyPools((pools) => (pools.length ? pools : add("pools", pools, "party", {})));
  const pool = partyPools()[0];
  if (n) await addTokens(pool.id, n);
  const names = chosen.map(({ actor }) => actor.name).join(", ");
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({
    content: `<div class="sots-extras sots-band-card"><p>${esc(t(`Did.${what}`, { names, days, points }))}${what === "end" && wealth ? ` ${esc(t("Paid", { n: wealth }))}` : ""}${n ? ` ${esc(t("Gave", { n }))}` : ""}</p><button type="button" data-sots-between-undo>${esc(t("Undo"))}</button></div>`,
    flags: { [MODULE_ID]: { between: { was, tokens: n ? { pool: pool.id, n } : null } } },
  }));
}

/** @param {MouseEvent} event */
async function onClick(event) {
  const button = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-sots-between-undo]");
  if (!(button instanceof HTMLButtonElement) || button.disabled || !game.user?.isGM) return;
  const message = /** @type {any} */ (game.messages?.get(String(button.closest("[data-message-id]")?.getAttribute("data-message-id"))));
  const flag = message?.getFlag(MODULE_ID, "between");
  if (!flag || flag.undone) return;
  button.disabled = true;
  for (const [id, was] of Object.entries(flag.was)) {
    const actor = /** @type {any} */ (game.actors?.get(id));
    if (!actor) continue;
    await setPools(actor, /** @type {any} */ (was).pools);
    await actor.update({ [`flags.${MODULE_ID}`]: { lasting: /** @type {any} */ (was).lasting, sheet: /** @type {any} */ (was).sheet } });
    const { called, glyphs, gear } = /** @type {any} */ (was);
    const worked = (gear ?? []).filter((/** @type {any} */ u) => actor.items.has(u.id)).map((/** @type {any} */ u) => ({ _id: u.id, [`flags.${MODULE_ID}`]: u.flags }));
    if (worked.length) await actor.updateEmbeddedDocuments("Item", worked);
    if (namesOf(actor).used !== Boolean(called)) await actor.setFlag(MODULE_ID, "names", { used: Boolean(called) });
    const back = (glyphs ?? []).filter((/** @type {any} */ g) => !actor.items.get(g._id));
    if (back.length) await actor.createEmbeddedDocuments("Item", back, { keepId: true });
  }
  const pool = partyPools().find((p) => p.id === flag.tokens?.pool);
  if (pool) await addTokens(pool.id, -Math.min(pool.value, flag.tokens.n));
  await message.update({ content: `<div class="sots-extras sots-band-card"><p>${esc(t("Undone"))}</p></div>`, [`flags.${MODULE_ID}.between.undone`]: true });
}

export function registerBetween() {
  Hooks.once("ready", () => document.body.addEventListener("click", (event) => void onClick(event)));
  Hooks.on("renderChatMessageHTML", (/** @type {any} */ _message, /** @type {HTMLElement} */ html) => {
    if (!game.user?.isGM) html.querySelector("[data-sots-between-undo]")?.remove();
  });
}
