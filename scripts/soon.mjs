/** How long a window waits, in thousandths of a second, so that several changes at once draw it one time. */
export const SOON = 50;

/** How long a window rests after a draw, as so many times what the draw took, and never longer than this, in thousandths of a second. */
const REST = 3;
const LONGEST = 1000;

/**
 * Draws at once and then rests: what is asked for meanwhile is drawn once, after
 * it. So a book coming in, a change at every moment, leaves the page time for its own work.
 * @param {() => Promise<unknown>|undefined} draw
 */
export function paced(draw) {
  let [busy, again] = [false, false];
  const go = async () => {
    again = busy;
    if (busy) return;
    busy = true;
    const began = performance.now();
    try {
      await draw();
    } finally {
      setTimeout(() => {
        busy = false;
        if (again) void go();
      }, Math.min(LONGEST, REST * (performance.now() - began)));
    }
  };
  return go;
}
