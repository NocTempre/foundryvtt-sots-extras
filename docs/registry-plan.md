# Plan: one ability registry and stable ids

Open feature, from the play-experience review (findings 5, 6, 11, 19, 20).
Deleted when the last slice lands.

Goal: no rule, finder or link is matched by a name or parsed text after
import. Each slice ships its own migration for existing worlds.

1. Ability keys (finding 6). `scripts/sheet/abilities.mjs` is the registry,
   built from `layout.mjs`. Rules read `abilityKey(item)`; there is no name
   fallback. Copies are stamped at birth by exact printed name, the GM's
   first load stamps older items, and the hero sheet's name menu sets a key.
2. Clue finders (finding 5), landed: ability and Allegiance pickers on the
   clue; Allegiances are journal entry uuids; old names linked on load.
   Still open: dropping an Allegiance on an existing hero line links that
   line (now a drop adds a new line).
3. Beats (finding 11): stable beat ids; a clue stores the id; beat picker.
4. Ability groups (finding 20): stable group id, separate label.
5. Scene pictures (finding 19): page flag with the scene number, not a
   name prefix.
