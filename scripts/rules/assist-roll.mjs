/** The roll of a test others are in on, from the card they answered on (assist.mjs). */
import { onPress } from "../chat.mjs";
import { relay } from "../relay.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { rollTest } from "../sheet/test-roll.mjs";
import { standing, sum } from "./assist.mjs";

/** @typedef {import("./assist.mjs").Call} Call */

/** The leader's roll, with what was given: it counts those who answered in time. */
async function rollWithHelp(/** @type {Call} */ call, /** @type {any} */ message) {
  const item = /** @type {any} */ (foundry.utils.fromUuidSync(call.item));
  if (!item?.parent?.isOwner) return;
  if (await rollTest(item, { difficulty: call.difficulty, words: call.words, help: sum(call) })) await relay("assist", { message: message.id, how: "rolled", counted: standing(call).map(([id]) => id) });
}

export function registerAssistRoll() {
  onPress("[data-sots-assist=roll]", async (_button, message) => {
    const call = /** @type {Call|undefined} */ (message?.getFlag(MODULE_ID, "assist"));
    if (call && !call.rolled) await rollWithHelp(call, message);
  });
}
