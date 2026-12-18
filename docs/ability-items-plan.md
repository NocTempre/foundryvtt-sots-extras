# Shared ability items (plan)

Owner rule (2026-12-18): hero and foe abilities are objects with linking ids,
not per-actor recreations; damage, description and Talent are part of the
definition; GM and importer write through the same path.

## Model

- Rated hero abilities stay system items (`generalAbility`,
  `investigativeAbility`). Module links go in flags:
  `flags.sots-extras = {key, role: {hurts[], heals, dodgeable, corruption, talentUse}, ref, talent}`.
  Talent name and rank stay in `system.unlocks[0]`.
- Everything unrated is one module type `sots-extras.ability`, `system`:
  `kind` (attack | special | talent), `ability` (registry key it rolls with),
  `bonus`, `damage {modifier, fixed}`, `tracks[]`, `dodgeable`, `use`
  (dodge | heal | ...), `cost`, `pool` (owner's pool id), `ref` (page uuid),
  `talent` (item uuid).
- Definitions are world or compendium items stamped `flags.sots-extras.import.id`.
  Owners hold copies with `flags.sots-extras.source` = definition uuid.
  Values live on the copy; the link is provenance.

## Slices (one green commit each)

1. Fold `sots-extras.special` into `sots-extras.ability` with `kind`. Definitions
   keyed by import id, not name.
2. Foe attacks: `flags.foe.attacks.*` become `kind: attack` items (migration).
3. Hero roles on the item flags: stamp existing heroes once, and extend
   birthFlags. Rules read the flags, never the constant. Widen the role picker.
   Get damage and dodge specs green, or baseline them, first.
4. Hero damage modifier on attack items; Talent link; description `ref`
   replaces the journal scan (notes.mjs).
5. Clue ability options from items, not the constant (check).

6. Hit routing, on the role and the attack item alike (`Route`): `chain`
   (how many more targets a hit's damage may be sent on to, by a button on
   the card, each hop a new damage card with the same total), `drain` (pools
   a hit empties first, in order: `highest-general` or an ability key; the
   track takes the rest, after Threshold), `tags` (damage types, plain words
   for rules and later options to check). Edited in "What it does" and on
   the item sheet; the card carries the route it was rolled with.

Acceptance: a hand-made ability with no key, given "hurts Health" on the
sheet, does damage from its card with no code change.
