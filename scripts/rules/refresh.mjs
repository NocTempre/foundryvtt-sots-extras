/**
 * Refresh tokens. A foe carries the tokens its stat block gives; when the GM
 * marks it defeated in the combat tracker (or from its sheet), they go onto
 * the party's stack, once per foe. The GM adds those for a challenge or a
 * scene without a fight on the Party sheet (party-pools.mjs). A hero
 * takes one with a click beside a spent General ability, the hero's own first;
 * the GM's client moves them (relay.mjs), since it keeps the world's pools.
 * Tokens earned in a chase wait until it ends; when a new scene begins, the GM
 * says whether those left are discarded.
 */
import { isBout } from "./bout.mjs";
import { groupColor, groupOf } from "../sheet/ability-groups.mjs";
import { played as heroes } from "../party.mjs";
import { boardHead, stackField } from "../sheet/board-parts.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { changeRefresh, refreshPool, undoTokens } from "../sheet/pools.mjs";
import { drawStack, leftHtml, stackHtml } from "../sheet/stack.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { onRelay, relay } from "../relay.mjs";
import { chasing } from "./chase.mjs";
import { onRisen } from "./defeat.mjs";
import { namesOf } from "./names.mjs";
import { given, joined, refilled, released } from "./refresh-math.mjs";
import { optionOn } from "./option-on.mjs";
import { isMook } from "./options.mjs";
import { rulesValues } from "./rules.mjs";
import { isFoe } from "./sides.mjs";
import { paletteColor } from "./table-store.mjs";
import { leaveScar } from "./scars.mjs";
import { change, tell } from "./undo.mjs";
import { esc, words } from "../text.mjs";
import { whole } from "../numbers.mjs";
import { postCard } from "../chat.mjs";

const { DialogV2 } = foundry.applications.api;
const t = words("Refresh");
const TAKES = {};
/** Where a hero's own tokens are kept: those their true name gave (names.mjs). */
const OWN = `flags.${MODULE_ID}.names.tokens`;

/**
 * Puts tokens on the party's stack: apart from the others in a chase, until it ends.
 * @param {number} n
 * @returns {Promise<import("./undo.mjs").Tokens>} what an Undo takes back
 */
async function put(n) {
  const held = chasing();
  const left = unused();
  // a question about tokens that were all used since is not one about these
  await changeRefresh((pool) => ({ ...given(pool, n, held), ...(left ? {} : { ended: false }) }));
  return { pool: String(refreshPool()?.id), n, ...(held ? { held } : {}) };
}

/** What a line in the chat adds while tokens wait for the end of a chase. */
const waits = (/** @type {import("./undo.mjs").Tokens} */ tokens) => (tokens.held ? `<p>${esc(t("Waits"))}</p>` : "");

/**
 * What a foe is worth: the number it carries, or by the optional rule one for a Mook and one a hero for anyone else.
 * @param {any} foe
 */
export function worthOf(foe) {
  const { foeMook, foeNamed } = rulesValues();
  if (!optionOn("moreTokens") || !foeMook || !foeNamed) return whole(foe?.getFlag?.(MODULE_ID, "foe")?.refresh);
  return isMook(foe) ? foeMook : foeNamed * heroes().length;
}

/**
 * What a villain is worth by the optional rule beyond any other foe, for the GM to add.
 * @returns {{key: "foeBoss"|"foeLegend", n: number}[]}
 */
export function worthMore() {
  const rules = rulesValues();
  const plain = rules.foeNamed;
  if (!optionOn("moreTokens") || !plain) return [];
  return /** @type {const} */ (["foeBoss", "foeLegend"]).map((key) => ({ key, n: Math.max(0, whole(rules[key]) - plain) * heroes().length })).filter((x) => x.n);
}

/**
 * Puts a defeated foe's tokens on the party's stack, once.
 * @param {any} actor the foe (a token's own actor for an unlinked token)
 */
export async function awardRefresh(actor) {
  const foe = actor?.getFlag?.(MODULE_ID, "foe") ?? {};
  // a weapon may make a kill worth more (powers.mjs)
  const times = Math.max(1, whole(foe.reward));
  const worth = worthOf(actor);
  const n = worth * times;
  if (!game.user?.isGM || !n || foe.refreshed) return;
  // marked first, so a second press meanwhile gives none
  const marked = await change(actor, { [`flags.${MODULE_ID}.foe.refreshed`]: true });
  const tokens = await put(n);
  // what went where, so a reset can take it back
  const changes = [...marked, ...(await change(actor, { [`flags.${MODULE_ID}.foe.given`]: tokens }))];
  await tell(actor, `<p>${esc(t("Awarded", { name: actor.name, n }))}</p>${times > 1 ? `<p>${esc(t("AwardWorks", { n: worth, times }))}</p>` : ""}${waits(tokens)}`, { changes, tokens });
}

/**
 * Undoes a foe's award: its tokens leave the stack (as many as are still
 * there), and the foe may be defeated again.
 * @param {any} actor the foe
 */
export async function takeBackRefresh(actor) {
  const foe = actor?.getFlag?.(MODULE_ID, "foe") ?? {};
  if (!game.user?.isGM || !foe.refreshed) return;
  if (foe.given?.pool) await undoTokens(foe.given);
  await actor.setFlag(MODULE_ID, "foe", { refreshed: false, given: null });
  await postCard(actor, `<p>${esc(t("TakenBack", { name: actor.name, n: whole(foe.given?.n) }))}</p>`, { kind: "refresh" });
}

/**
 * The GM's awards that no foe carries.
 * @param {"Solved"|"Quiet"} why a challenge met, or a scene without a fight
 * @param {number} n
 * @param {Record<string, unknown>} [data] for its words
 */
export async function award(why, n, data = {}) {
  if (!game.user?.isGM || !whole(n)) return;
  const tokens = await put(whole(n));
  await tell(null, `<p>${esc(t(why, { ...data, n: whole(n) }))}</p>${waits(tokens)}`, { tokens });
}

/** Lets the table use what a chase holds back; once it is over, or when the GM says so. */
export async function release() {
  const pool = refreshPool();
  const n = whole(pool?.held);
  if (!game.user?.isGM || !n) return;
  await changeRefresh(released);
  await tell(null, `<p>${esc(t("Released", { n }))}</p>`);
}

/** Tokens left on the stack and on the heroes; those a chase holds back are not left over, since nobody could use them yet. */
export const unused = () => whole(refreshPool()?.value) + heroes().reduce((sum, a) => sum + namesOf(a).tokens, 0);

/** Whether the GM is to say what happens to the last scene's tokens: some are still there. */
export const asking = () => Boolean(refreshPool()?.ended) && unused() > 0;

/** Discards every token left on the stack and on the heroes. */
export async function discard() {
  const pool = refreshPool();
  const n = unused();
  if (!game.user?.isGM || !n) return;
  /** @type {import("./undo.mjs").Change[]} */
  const changes = [];
  for (const actor of heroes()) if (namesOf(actor).tokens) changes.push(...(await change(actor, { [OWN]: 0 })));
  const gone = whole(pool?.value);
  await changeRefresh(() => ({ value: 0, ended: false }));
  await tell(null, `<p>${esc(t("Discarded", { n }))}</p>`, { changes, ...(pool && gone ? { tokens: { pool: pool.id, n: -gone } } : {}) });
}

/**
 * The scene is over: what nobody used is discarded, or kept for the next.
 * @param {boolean} keep
 */
export async function endScene(keep) {
  const pool = refreshPool();
  if (!game.user?.isGM) return;
  await leaveScar(game.scenes.active);
  if (!pool) return;
  const n = unused();
  if (keep || !n) {
    await changeRefresh(() => ({ ended: false }));
    return;
  }
  await discard();
}

/** How many tokens a hero may take now: their own, and the party's. */
const there = (/** @type {any} */ actor) => namesOf(actor).tokens + whole(refreshPool()?.value);

/** What an ability's pool holds, as the arithmetic reads it. */
const poolOf = (/** @type {any} */ ability) => ({ pool: whole(ability?.system?.pool), rating: whole(ability?.system?.rating) });

/** Whether tokens can refill this: a spent General pool, never Health or Morale. */
const spent = (/** @type {any} */ ability) => ability?.type === "generalAbility" && !ability.system.linkToResource && poolOf(ability).pool < poolOf(ability).rating;

/**
 * The button beside an ability that takes a token; none where there is nothing to refill or nothing to take.
 * @param {any} ability
 * @returns {{points: number, color: string, label: string}|null}
 */
export function takeShown(ability) {
  if (!spent(ability) || !ability.isOwner) return null;
  const { points } = refilled(poolOf(ability), Math.min(1, there(ability.parent)), rulesValues().refreshRate);
  return points ? { points, color: paletteColor("refresh"), label: t("Take", { ability: ability.name, points }) } : null;
}

/**
 * A click beside an ability: one token, or a window for how many and what they give.
 * @param {any} ability
 * @param {boolean} asked whether the window was
 */
export async function takeToken(ability, asked) {
  if (!spent(ability) || !ability.isOwner) return;
  const got = asked ? await askTake(ability) : { n: 1 };
  if (got) await relay("take", { item: ability.uuid, ...got });
}

/**
 * How many tokens go into an ability, and the points they give.
 * @param {any} ability
 * @returns {Promise<{n: number, points?: number}|null>} points: only where they were typed over the rules'
 */
async function askTake(ability) {
  const rate = rulesValues().refreshRate;
  const { pool, rating } = poolOf(ability);
  const most = refilled(poolOf(ability), there(ability.parent), rate).take;
  if (!most) return null;
  const byRules = (/** @type {unknown} */ n) => refilled(poolOf(ability), whole(n), rate).points;
  const color = paletteColor("refresh");
  const got = /** @type {any} */ (await DialogV2.prompt(/** @type {any} */ ({
    window: { title: t("TakeTitle", { ability: ability.name }) },
    classes: ["sots-extras", "sots-roll-dialog", "sots-board", "sots-take-board"],
    content: `${boardHead({ name: ability.name, who: ability.parent?.name ?? "", category: groupOf(ability) })}
<div class="sots-points"${color ? ` style="--sots-extras-dot: ${esc(color)}"` : ""}><b>${esc(t("Tokens"))}</b><span class="sots-stack-left">${leftHtml(most, 1)}</span>${stackHtml({ name: t("Tokens"), value: 1, min: 1, max: most, input: 'name="n"', pile: "data-roll-now" })}</div>
${stackField({ name: "points", label: t("Points"), value: 0, max: rating - pool, color: groupColor(groupOf(ability)) })}<p class="hint" data-says></p>`,
    render: (/** @type {any} */ _e, /** @type {any} */ dialog) => {
      const form = /** @type {HTMLFormElement} */ (dialog.element.querySelector("form"));
      const field = (/** @type {string} */ name) => /** @type {HTMLInputElement} */ (form.elements.namedItem(name));
      let typed = false;
      const follow = (/** @type {Event} */ event) => {
        if (event.target === field("points")) typed = field("points").value !== "";
        const rules = byRules(field("n").value);
        if (!typed) {
          field("points").value = String(rules);
          drawStack(field("points"));
        }
        const to = Math.min(rating, pool + whole(field("points").value));
        const says = form.querySelector("[data-says]");
        if (says) says.textContent = t("Works", { n: whole(field("n").value), rate: String(rate), rules, ability: ability.name, from: pool, to, rating });
      };
      form.addEventListener("input", follow);
      follow(new Event("open"));
    },
    ok: { label: t("TakeOk"), callback: (/** @type {any} */ _e, /** @type {any} */ button) => Object.fromEntries(new FormData(button.form).entries()) },
    rejectClose: false,
  })));
  return got ? { n: whole(got.n), ...(got.points === "" || whole(got.points) === byRules(got.n) ? {} : { points: whole(got.points) }) } : null;
}

/** @typedef {{item: string, own: number, shared: number, points: number}} Took what one line in the chat says went into an ability */

/** The last line in the chat, where it is one for this ability that still stands. */
function lineBefore(/** @type {any} */ ability) {
  const message = /** @type {any} */ (game.messages?.contents.at(-1));
  const took = /** @type {Took|undefined} */ (message?.getFlag(MODULE_ID, "took"));
  const undo = message?.getFlag(MODULE_ID, "undo");
  return took && took.item === ability.uuid && undo && !undo.done ? { message, took, undo } : null;
}

/** Where tokens came from, in words. */
const fromSays = (/** @type {Took} */ { own, shared }) => [...(shared ? [t("FromStack", { n: shared })] : []), ...(own ? [t("FromOwn", { n: own })] : [])].join(", ");

/**
 * Moves tokens into an ability, on the GM's client: the hero's own first, then
 * the party's. Takes for one ability, one after another, are one line in the chat.
 * @param {{item: string, n: number, points?: number}} asked points: where they were typed over the rules'
 */
async function take({ item, n, points: typed }) {
  const ability = /** @type {any} */ (foundry.utils.fromUuidSync(item));
  const actor = ability?.parent;
  if (!spent(ability)) return;
  const byRules = refilled(poolOf(ability), Math.min(whole(n), there(actor)), rulesValues().refreshRate);
  const { pool, rating } = poolOf(ability);
  const points = typeof typed === "number" ? Math.min(whole(typed), rating - pool) : byRules.points;
  if (!byRules.take || !points) return;
  const own = Math.min(byRules.take, namesOf(actor).tokens);
  const shared = byRules.take - own;
  const changes = await change(ability, { "system.pool": pool + points });
  if (own) changes.push(...(await change(actor, { [OWN]: namesOf(actor).tokens - own })));
  const from = refreshPool();
  if (shared) await changeRefresh((p) => ({ value: p.value - shared }));
  const before = lineBefore(ability);
  const took = { item: ability.uuid, own: whole(before?.took.own) + own, shared: whole(before?.took.shared) + shared, points: whole(before?.took.points) + points };
  const tokens = took.shared ? { pool: String(from?.id), n: -took.shared } : null;
  const html = `<p>${esc(t("Took", { name: actor.name, n: took.own + took.shared, ability: ability.name, points: took.points, now: pool + points, rating }))}</p><p>${esc(fromSays(took))}</p>`;
  if (!before) {
    await tell(actor, html, { changes, tokens, flags: { took } });
    return;
  }
  await before.message.update({ content: `<div class="sots-extras sots-band-card">${html}</div>`, [`flags.${MODULE_ID}.took`]: took, [`flags.${MODULE_ID}.undo`]: { ...before.undo, changes: joined(before.undo.changes, changes), tokens } });
}

/** A new scene has begun: with tokens left from the one before, the Party sheet asks the GM about them. */
async function sceneBegan() {
  if (unused()) await changeRefresh(() => ({ ended: true }));
}

export function registerRefresh() {
  onRisen(takeBackRefresh);
  onRelay("take", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const user = game.users?.get(userId);
    const ability = /** @type {any} */ (foundry.utils.fromUuidSync(String(data?.item)));
    if (user && ability?.parent?.testUserPermission(user, "OWNER")) return inTurn(TAKES, () => take(data));

    return undefined;
  });
  // the GM marks a foe defeated: its tokens go to the party. An ally who falls gives none, nor a foe who fled, nor one in a friendly bout
  Hooks.on("updateCombatant", (/** @type {any} */ combatant, /** @type {any} */ changes, /** @type {any} */ _options, /** @type {string} */ userId) => {
    if (changes?.defeated === true && combatant.getFlag(MODULE_ID, "left") !== "fled" && userId === game.user?.id && isFoe(combatant) && !isBout(combatant.parent)) void awardRefresh(combatant.actor);
  });
  Hooks.on("updateScene", (/** @type {any} */ _scene, /** @type {any} */ changes) => {
    if (changes.active === true && game.users?.activeGM?.isSelf) void sceneBegan();
  });
  // Foundry puts the table on a new scene at once while it is on none, and tells of no change to it
  Hooks.on("createScene", (/** @type {any} */ scene) => {
    if (scene.active && game.users?.activeGM?.isSelf) void sceneBegan();
  });
  // a chase that is over, or put away, holds nothing back
  Hooks.on("updateSetting", (/** @type {any} */ setting) => {
    if (setting.key === `${MODULE_ID}.contest` && game.users?.activeGM?.isSelf && !chasing()) void release();
  });
}
