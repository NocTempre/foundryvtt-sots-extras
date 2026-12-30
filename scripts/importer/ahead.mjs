/**
 * Work begun a few steps before it is needed, so what waits on a worker or on
 * the server is done side by side, while what comes of it is still used in order.
 */

/**
 * @template T
 * @param {string[]} keys what is wanted, in the order it is asked for
 * @param {number} most how many are under way at once
 * @param {(key: string) => Promise<T>} begin
 */
export function ahead(keys, most, begin) {
  /** @type {Map<string, Promise<T>>} */
  const going = new Map();
  let next = 0;
  return {
    /** What one key comes to, with those after it begun; a fault in one is told when it is asked for. */
    get(/** @type {string} */ key) {
      const at = keys.indexOf(key);
      for (next = Math.max(next, at); next < Math.min(keys.length, at + most); next++) {
        const one = begin(keys[next]);
        one.catch(() => undefined);
        going.set(keys[next], one);
      }
      const wanted = going.get(key) ?? begin(key);
      going.delete(key);
      return wanted;
    },
    /** Waits for those begun and never asked for. */
    rest: () => Promise.allSettled(going.values()),
  };
}

/**
 * Runs work on the same pages one after another, and any other side by side.
 * @returns {<T>(pages: number[], work: () => Promise<T>) => Promise<T>}
 */
export function byPage() {
  /** @type {Map<number, Promise<unknown>>} */
  const last = new Map();
  return (pages, work) => {
    const done = Promise.allSettled(pages.flatMap((n) => last.get(n) ?? [])).then(work);
    for (const n of pages) last.set(n, done);
    return done;
  };
}
