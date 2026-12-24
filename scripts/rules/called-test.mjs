/**
 * The card on which a foe's special asks heroes for a test, with a button
 * apiece: posted as it is used (special-use.mjs), and again each round where
 * the test goes on (harm.mjs).
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { esc, words } from "../text.mjs";

/** The flag of such a card. */
export const CALLED = "specialTest";

/** @typedef {{item: string, id: string, track: "health"|"morale", n: number, lasts: string, out?: boolean, goes?: string}} Called item: the special's name; id: of the effect a failure leaves for `lasts`; out: a failure knocks unconscious; goes: the id of the effect that asks again, which a failure then ends */

const t = words("Special");

/**
 * @param {Called} test
 * @param {{uuid: string, name: string}[]} targets
 * @param {any} speaker
 * @param {{line?: string, flags?: Record<string, unknown>}} [more] line: what the card says first
 */
export const postCalled = (test, targets, speaker, { line = "", flags = {} } = {}) =>
  foundry.documents.ChatMessage.create(/** @type {any} */ ({
    speaker,
    content: `<div class="sots-extras sots-special-card">${line ? `<p>${esc(line)}</p>` : ""}${targets.map((x, at) => `<p class="sots-special-test"><b>${esc(x.name)}</b> <span>${esc(t("Test", { track: t(`Track.${test.track}`), n: test.n }))}</span> <button type="button" data-sots-special="${at}" data-board>${esc(t("Roll"))}</button></p>`).join("")}</div>`,
    flags: { [MODULE_ID]: { ...flags, [CALLED]: { ...test, targets } } },
  }));
