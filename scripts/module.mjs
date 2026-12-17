/**
 * Entry point of sots-extras. Each subsystem registers itself from here; there
 * are none yet. Nothing is logged on a normal load: a clean console is part of
 * every test pass.
 */

/** The module's id, its flags scope and its settings namespace. */
export const MODULE_ID = "sots-extras";

Hooks.once("init", () => {
  const mod = game.modules?.get(MODULE_ID);
  if (mod) Object.assign(mod, { api: { id: MODULE_ID } });
});
