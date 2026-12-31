/**
 * Which steps of a long live test are played, and what their results add up
 * to: pure, for steps.mjs. The states and the rules are shared with ACKS Extra.
 */

/** @typedef {"passed"|"failed"|"blocked"|"jumped over"|"not reached"} State blocked: a step it needs did not pass; jumped over: not asked for this time */
/** @typedef {{name: string, needs?: string[], whole?: boolean}} Step needs: steps whose outcome it uses, by name; whole: it adds up what all the others did */

/** How many steps before the one asked for are played too. */
export const BEFORE = 3;

/**
 * The steps to play: the ones asked for, those just before each, and what any of them needs.
 * @param {Step[]} steps
 * @param {string[]|null} wanted by name; none asked for is all of them
 * @returns {boolean[]}
 */
export function planOf(steps, wanted) {
  const at = (/** @type {string} */ name) => steps.findIndex((s) => s.name === name);
  const unknown = [...wanted ?? [], ...steps.flatMap((s) => s.needs ?? [])].filter((name) => at(name) < 0);
  if (unknown.length) throw new Error(`no such step: ${unknown.join(", ")}. The steps are: ${steps.map((s) => s.name).join(", ")}`);
  const asked = (wanted ?? []).map(at);
  if (!wanted) return steps.map(() => true);
  // what adds all of them up is played only with all of them
  const plan = steps.map((s, i) => !s.whole && asked.some((n) => i <= n && i >= n - BEFORE));
  const need = (/** @type {number} */ i) => {
    for (const name of steps[i].needs ?? []) {
      const n = at(name);
      if (plan[n]) continue;
      plan[n] = true;
      need(n);
    }
  };
  for (const [i, isIn] of [...plan.entries()]) if (isIn) need(i);
  return plan;
}

/**
 * What keeps a step from being played, or "".
 * @param {Step} step
 * @param {Map<string, State>} states of the steps before it
 */
export function blockedBy({ needs = [], whole = false }, states) {
  const missing = whole ? [...states.keys()] : needs;
  return missing.filter((name) => states.get(name) !== "passed").join(", ");
}

/** The steps a run is to go back to: those that failed, were blocked, or were never come to; none is all of them. */
export const leftOf = (/** @type {{name: string, state: State, whole?: boolean}[]} */ steps) => {
  const left = steps.filter((s) => !s.whole && ["failed", "blocked", "not reached"].includes(s.state)).map((s) => s.name);
  return left.length ? left : null;
};

/** Reads the names a run asks for, with a bar between: a step's own, or a part that any number of them have. None is all of them. */
export function namedIn(/** @type {Step[]} */ steps, /** @type {string} */ asked) {
  if (!asked) return null;
  return asked.split("|").map((x) => x.trim()).filter(Boolean).flatMap((x) => {
    const same = steps.filter((s) => s.name === x);
    const like = same.length ? same : steps.filter((s) => s.name.toLowerCase().includes(x.toLowerCase()));
    if (!like.length) throw new Error(`no step is called ${x}. The steps are: ${steps.map((s) => s.name).join(", ")}`);
    return like.map((s) => s.name);
  });
}
