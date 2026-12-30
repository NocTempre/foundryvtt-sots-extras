/**
 * Deletes fights at once. Foundry goes on using the one its tracker shows as
 * each of the others goes, so that one is let go first.
 * @param {any[]} fights
 */
export async function deleteFights(fights) {
  if (!fights.length) return;
  const tracker = /** @type {any} */ (ui.combat);
  if (fights.includes(tracker.viewed)) tracker.viewed = null;
  await foundry.documents.Combat.deleteDocuments(fights.map((f) => f.id));
  await tracker.render({ combat: null });
}
