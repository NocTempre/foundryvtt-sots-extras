/** The hero a user plays, or has selected. */

/**
 * The hero a user tests with: their own character, else the token they control.
 * @returns {any}
 */
export function myHero() {
  const own = /** @type {any} */ (game.user)?.character;
  if (own) return own;
  const token = /** @type {any} */ (globalThis).canvas?.tokens?.controlled?.[0];
  return token?.actor?.isOwner ? token.actor : null;
}

/** @returns {any} the actor of the one hero token this user has selected and owns */
export function selectedHero() {
  const controlled = /** @type {any} */ (globalThis).canvas?.tokens?.controlled ?? [];
  const actor = controlled.length === 1 ? controlled[0].actor : null;
  return actor?.type === "pc" && actor.isOwner ? actor : null;
}
