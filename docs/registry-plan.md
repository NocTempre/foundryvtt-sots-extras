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
3. Beats (finding 11), landed: beat ids; the scene's beats are the one
   record of a clue's beat; the clue sheet picks it.
4. Ability groups (finding 20): kept on the system's own categoryId, which
   the GUMSHOE system itself treats as the group's identity; a rename moves
   every ability and the folded state with it.
5. Scene pictures (finding 19), landed: `follows` flag naming the scene's
   page; set by import, migration and the image page's sheet.
