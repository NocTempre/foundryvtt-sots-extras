/** Combatants who act at the same time. */

/**
 * Has combatants act at the same time, or, for one alone, on its own again.
 * @param {any} combat
 * @param {any[]} who
 * @param {string} name what they go by
 * @returns {Promise<string[]>} the group made, by uuid
 */
export async function together(combat, who, name) {
  const were = new Set(who.map((c) => c._source.group).filter(Boolean));
  const [group] = who.length > 1 ? await combat.createEmbeddedDocuments("CombatantGroup", [{ name }]) : [];
  await combat.updateEmbeddedDocuments("Combatant", who.map((c) => ({ _id: c.id, group: group?.id ?? null })));
  // a group of one is none
  const over = [...were].filter((id) => combat.groups.has(id) && combat.combatants.filter((/** @type {any} */ c) => c._source.group === id).length < 2);
  if (over.length) {
    await combat.updateEmbeddedDocuments("Combatant", combat.combatants.filter((/** @type {any} */ c) => over.includes(c._source.group)).map((/** @type {any} */ c) => ({ _id: c.id, group: null })));
    await combat.deleteEmbeddedDocuments("CombatantGroup", over);
  }
  return group ? [String(group.uuid)] : [];
}
