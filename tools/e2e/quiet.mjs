/**
 * The wait for "nothing more comes of this", in place of a fixed pause: over
 * when every seat has had all the server knows, and none has anything under
 * way. What a test can name, such as a card or a number, it waits for itself.
 */
import { watchWork, workDone } from "./smoke/work.mjs";

/** @typedef {import("@playwright/test").Page} Page */

/** The seats joined now, by their pages: what one does reaches the others. */
export const seated = /** @type {Set<Page>} */ (new Set());

/** One act may lead to the next, on another seat, so often at the most. */
const ROUNDS = 8;

/**
 * Runs in the page, after `workDone`: waits for what moves without being
 * work, and then asks the server, which answers after all it had to tell
 * before.
 */
async function still() {
  const g = /** @type {any} */ (globalThis);
  const from = performance.now();
  /** Something that never comes to rest is not waited for longer. */
  const LONGEST = 2000;
  /** Words and numbers that rise from a token take two seconds, and Foundry breaks when the scene goes before they are gone. */
  const RISEN = 5000;
  const { CanvasAnimation } = g.foundry.canvas.animation;
  // most are named by a symbol, which Object.keys passes over
  const drawn = () => Reflect.ownKeys(CanvasAnimation.animations).map((k) => CanvasAnimation.animations[k]);
  const rises = () => drawn().some((a) => a.context === g.canvas.interface);
  const moves = () => g.canvas?.loading || drawn().length
    // Foundry slides each new card in, and logs an error if the card is gone by then
    || document.querySelector("#chat-notifications :is(.spacer, .message[hidden])")
    || document.getAnimations().some((a) => a.playState === "running" && Number(a.effect?.getComputedTiming().endTime) <= LONGEST);
  while (performance.now() - from < LONGEST ? moves() : rises() && performance.now() - from < RISEN) {
    await new Promise((r) => {
      setTimeout(r, 20);
    });
  }
  await g.game.time.sync();
}

/**
 * Waits until nothing is under way on any seat. In a page, `__sotsQuiet()` does the same.
 */
export async function quiet() {
  const pages = [...seated].filter((page) => !page.isClosed());
  const each = (/** @type {(page: Page) => Promise<unknown>} */ what) => Promise.all(pages.map(what));
  // a page loaded anew since has lost it
  await each((page) => page.evaluate(watchWork));
  for (let round = 0; round < ROUNDS; round++) {
    await each((page) => page.evaluate(() => {
      /** @type {any} */ (globalThis).__sotsWork.isAsked = false;
    }));
    const ends = await Promise.all(pages.map((page) => page.evaluate(workDone, null)));
    // the first round ends what the test did; one after the server's word, in which nobody asked for more, is the last
    if (round && ends.every((end) => !end.isAsked && !end.restless)) return;
    await each((page) => page.evaluate(still));
  }
}
