/** Foundry's own status effects, set or cleared on someone. */

/**
 * Sets or clears one of Foundry's own status effects.
 * @param {any} actor
 * @param {string} id
 * @param {boolean} active
 */
export async function mark(actor, id, active) {
  if (CONFIG.statusEffects.some((/** @type {any} */ e) => e.id === id) && actor.statuses.has(id) !== active) await actor.toggleStatusEffect(id, { active, overlay: id === /** @type {any} */ (CONFIG).specialStatusEffects.DEFEATED });
}
