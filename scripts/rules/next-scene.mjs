/**
 * A defeated hero is back as the next scene starts, conscious and still in the
 * band above: past the last band of Health still Seriously Wounded (core
 * p. 79), of Morale still Panicked (core p. 83). The track comes up to that
 * band's lowest number, with a line in the chat that undoes it. The dead stay
 * so, and a ghost's body is its own matter.
 */
import { partyHeroes } from "../party.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { bandOf, edgesOf, OUT } from "./bands.mjs";
import { bandName } from "./hero-bands.mjs";
import { backUp } from "./defeat.mjs";
import { getTable } from "./table-store.mjs";
import { change, tell } from "./undo.mjs";
import { esc } from "../text.mjs";
import { MOVED } from "./effects.mjs";

/** Brings back every hero who is past the last band of a track; on the GM's client. */
async function comeBack() {
  for (const track of /** @type {const} */ (["health", "morale"])) {
    const edges = edgesOf(getTable(`${track}Bands`));
    if (!edges) continue;
    for (const hero of partyHeroes()) {
      const item = hero.items.find((/** @type {any} */ i) => i.system?.linkToResource && i.system?.resourceId === track);
      if (!item || hero.getFlag(MODULE_ID, "fate") === "dead" || hero.getFlag(MODULE_ID, "ghost") || bandOf(Number(item.system.pool), edges) < OUT) continue;
      const changes = await change(item, { "system.pool": -edges.out });
      await backUp(hero, track);
      await tell(hero, `<p>${esc(game.i18n?.format(`SOTS-EXTRAS.Defeat.NextScene.${track}`, { name: hero.name, band: bandName(track, 2), n: -edges.out }) ?? "")}</p>`, { changes });
    }
  }
}

export function registerNextScene() {
  Hooks.on(/** @type {any} */ (MOVED), () => {
    if (game.users?.activeGM?.isSelf) void comeBack();
  });
}
