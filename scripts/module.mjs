/**
 * Entry point of sots-extras. Each subsystem registers itself from here.
 * Nothing is logged on a normal load: a clean console is part of every test
 * pass.
 */
import { configure, registerGumshoe, restore } from "./gumshoe/configure.mjs";
import { registerSheets } from "./sheet/register.mjs";

/** The module's id, its flags scope and its settings namespace. */
export const MODULE_ID = "sots-extras";

registerGumshoe();
registerSheets();

Hooks.once("init", () => {
  const mod = game.modules?.get(MODULE_ID);
  if (mod) Object.assign(mod, { api: { gumshoe: { configure, restore } } });
});
