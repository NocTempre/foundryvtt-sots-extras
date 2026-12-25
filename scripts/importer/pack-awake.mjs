/**
 * Foundry forgets what a compendium holds five minutes after someone last got
 * or set something in it, a change to it under way or not: that change then
 * fails for a document that is there. A long import can come to that moment.
 * @param {any} doc one of those about to be changed, in a compendium or not
 */
export function keepAwake(doc) {
  if (doc.pack) /** @type {any} */ (game.packs?.get(doc.pack))?.get(doc.id);
}
