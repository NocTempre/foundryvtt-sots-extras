/**
 * A test the system does not make after all, refused by it or by something else
 * that listens: nothing kept for its card is left for the next one's.
 */
import { pending as attacks } from "./card-store.mjs";
import { forgetBest } from "./best-thing.mjs";
import { pendHow } from "./how.mjs";
import { pendTold } from "./told.mjs";
import { pendRetry } from "../rules/retry-note.mjs";
import { pendDice } from "../rules/twice.mjs";
import { forgetPaid, tell } from "../rules/undo.mjs";
import { esc, words } from "../text.mjs";

const t = words("Roll");

/**
 * Makes a test, and says whether its card came: the system does not.
 * @param {string} uuid the ability
 * @param {() => Promise<unknown>} test
 * @returns {Promise<boolean>}
 */
export async function hasCard(uuid, test) {
  /** @type {string[]} */
  const posted = [];
  const hook = Hooks.on("createChatMessage", (/** @type {any} */ message, /** @type {any} */ _options, /** @type {string} */ userId) => {
    if (userId === game.user?.id && message.system?.abilityUuid === uuid) posted.push(message.id);
  });
  try {
    await test();
  } finally {
    Hooks.off("createChatMessage", hook);
    if (!posted.length) await forget(uuid);
  }
  return posted.length > 0;
}

/** Drops all that was kept for the card of an ability's test. */
async function forget(/** @type {string} */ uuid) {
  attacks.delete(uuid);
  pendHow(uuid, null);
  pendRetry(uuid, null);
  pendTold(uuid, "");
  await pendDice(uuid, { n: 0, worst: false });
  forgetPaid(uuid);
  forgetBest(uuid);
}

/**
 * Says that a test was not made, with an Undo for what its window had taken by then.
 * @param {any} item the ability
 * @param {import("../rules/undo.mjs").Did} took
 */
export async function giveBack(item, took) {
  if (took.changes?.length || took.made?.length || took.ended?.length) await tell(item.parent, `<p>${esc(t("Unmade", { name: item.name }))}</p>`, took);
}
