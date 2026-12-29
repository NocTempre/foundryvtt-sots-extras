/** A scene of bad luck, made up for when it ends. */
import { MODULE_ID } from "../sheet/pack.mjs";
import { abilityKey } from "../sheet/abilities.mjs";
import { esc } from "../text.mjs";
import { NOW } from "./effect-math.mjs";
import { RAN_OUT } from "./effects.mjs";
import { change, tell } from "./undo.mjs";

/** A scene of bad luck is over: the hero has a point of their luck more, over its rank too (core p. 29). */
async function makesUp(/** @type {any} */ effect) {
  const actor = effect.parent;
  const luck = effect.system.changes.some((/** @type {any} */ c) => c.key === `${NOW}.badLuck`) ? [...(actor?.items ?? [])].find((i) => abilityKey(i, MODULE_ID) === "ridiculous-luck") : null;
  if (!luck) return;
  const changes = await change(luck, { "system.pool": (Number(luck.system.pool) || 0) + 1 });
  await tell(actor, `<p>${esc(game.i18n?.format("SOTS-EXTRAS.Effects.MakesUp", { name: actor.name, ability: luck.name }) ?? "")}</p>`, { changes });
}

export function registerBadLuck() {
  Hooks.on(/** @type {any} */ (RAN_OUT), (/** @type {any} */ effect) => {
    void makesUp(effect);
  });
}
