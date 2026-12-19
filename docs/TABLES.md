# Rules tables

Decided before the first feature reads one. Values come from the user's book;
only the schema ships.

- One literal-only schema file per table: columns, shape, whether it is
  rolled. Code derives everything else from it.
- A feature declares, as data, which tables an update reads. The table loads
  at the start of that update; a missing table refuses once with a clear
  message.
- An object at rest stores what it needs (a foe's thresholds, a hero's band).
  One keeper recomputes stored values when their table changes. Sheets read
  stored values only.

A table whose file says `reference` also shows as a quick reference panel
(scripts/rules/references.mjs), opened from its own group in the scene
controls; the panel reads the table and keeps nothing.

Every value lives where the GM can edit it in play (the last column); a
value with no editable home is a bug. Every value arrives by import from the user's copy, or typed by hand; the
module ships only the schema and a page reference. Off-sheet tables go by a
neutral key (docs/IP.md).

| Table | Read by | Source | GM edits it in | Phase |
| --- | --- | --- | --- | --- |
| Rules values (scripts/rules/schema.mjs); the Health and Morale bands and the Difficulty quick reference as tables (scripts/rules/tables/) | attack, damage, maneuvers, Corruption, Talents, Refresh, band status (kept by rules/band-watch.mjs), test dialog | Losing Face primer | Rules values form (module settings), one row per schema key, a grid per table; a band's own words for what it does are its last column, shown on its card and panel in place of what the values say | 1 |
| table4 (foe pools and special costs) | foe sheet | Losing Face foes | Foe sheet: its pools, special ability items, Refresh tokens | 1 |
| Party pools | Refresh claims | none (play state) | Hero sheet toolbar, GM only | 1 |
| Blank-sheet layout (scripts/sheet/layout.mjs: circles, track ends, Talent circle) | sheets | blank character sheet | Each ability item's own rating, min, max and Talent rank (the system's item sheet); a foe track's low end on the foe sheet | 0 |
| Build budgets and advancement costs (schema groups build, advance) | hero sheet Advancement points | core book | Rules values form; each hero's Advancement points earned and spent on the hero sheet | 1 (homes), 2 (automation) |
| Lifestyle levels: name, Wealth cost, Repute (scripts/rules/tables/lifestyle.mjs) | hero sheet Lifestyle pick | core book | Rules values form, a row per level; the hero's Wealth and Lifestyle level on the hero sheet | 1 (homes), 2 (automation) |
| What each imported book says of the rules (world setting `rulesBooks`, scripts/rules/sources.mjs) | the importer, to tell a book's value from the GM's own; page references | each book's import | nothing to edit: the values it set are in the Rules values form | 2 |
| Damage step by step, Investigative points on an attack, Corruption by range, stages of a corrupted place, a curse's strength (scripts/rules/tables/) | quick references | core book | Rules values form, a grid per table | 2 |
| How to play, Sorcery and Corruption, the Investigative and the General abilities at a glance (scripts/rules/tables/: howToPlay, sorcerySteps, investigativeList, generalList) | quick references | core book | Rules values form, a grid per table | 2 |
| Steps for making a hero (scripts/rules/tables/heroSteps.mjs) | quick reference | core book | Rules values form, a row per step | 2 |
| Coins, smallest first, and their Wealth (scripts/rules/tables/coins.mjs) | quick reference | core book | Rules values form, a row per coin | 2 |
| Build points by number of players (scripts/rules/tables/buildPoints.mjs) | quick reference | core book | Rules values form, a row per count of players | 2 |
| Heroes younger or older than usual (scripts/rules/tables/heroTiers.mjs) | hero sheet's building tally (scripts/sheet/build.mjs), with the schema group build and the build points by players | core book | Rules values form, a row per kind of hero | 2 |
| Templates for new heroes (scripts/rules/tables/heroTemplates.mjs) | hero sheet's building tally: starts a new hero from one (scripts/sheet/templates.mjs) | core book | Rules values form, a row per template, its lists as text | 2 |
| How dangerous a foe is (scripts/rules/tables/dangerLevels.mjs), and the Threshold and Refresh token values (schema group foes) | foe sheet's Danger pick, a GM-only quick reference | core book | Rules values form, a row per level | 2 |
| Ranges in a fight (scripts/rules/tables/ranges.mjs), and what range, cover and surprise do (schema group field) | fight screen, attack dialog and card (scripts/rules/field.mjs); what is set in a fight is kept on its combat | core book | Rules values form, a row per range; a weapon's own ranges on its item sheet | 2 |
| Wards (scripts/rules/tables/wards.mjs): uses, farthest range, most covered, a row a point | fight screen, damage cards (scripts/rules/wards.mjs); a ward is kept on its combat | core book | Rules values form | 2 |
| Falls and fire (scripts/rules/tables/hazards.mjs), and the tests without air (schema group hazard) | the GM's Hazards tool (scripts/rules/hazards.mjs); what a hero is in is kept on the hero | core book | Rules values form, a row per hazard | 2 |
| What being blinded adds (schema group blind) | test and attack dialogs (scripts/rules/blind.mjs); who is blinded is Foundry's own status | core book | Rules values form | 2 |
| A foe's Threshold, Armor or Grit at times, and when (scripts/rules/foe-alt.mjs) | attacks, damage cards | core book | Foe sheet, under its tracks | 2 |
| What gear gives while it is on: Armor, Grit, a lower Threshold, harder swimming, easier dodges, lent Corruption, help with a Maneuver (the protective and sorcerous equipment categories, scripts/gumshoe/categories.mjs) | Armor and Grit as they stand, tests, Maneuvers (scripts/rules/worn.mjs) | core book | the item's own sheet; a button on the hero's Gear line puts it on | 2 |
| Sheet colours: key, label, colour (scripts/rules/tables/palette.mjs) | hero sheet marks | module seed (its own picks) | Rules values form, a row per colour | 1 |
| table7 (group holdings) | its sheet | a web post | (to build with it) | 3+ |
