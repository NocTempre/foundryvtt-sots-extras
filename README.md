# Swords of the Serpentine: Extras

An unofficial Foundry VTT module that adds table aids for *Swords of the
Serpentine* to the official GUMSHOE system (package `investigator`).

**Status:** early. What it does today:

- **GUMSHOE tailored for SotS.** The module adds a "Swords of the Serpentine"
  preset to the GUMSHOE system and applies it the first time a GM loads the
  world: professions as investigative categories, Warfare, Sway and Sorcery
  as combat abilities, Health and Morale Thresholds, Armor and Grit,
  turn-passing initiative, NPC combat bonuses, and every other game's rules
  (Stability, Sanity, Bonds, Trauma, Network, cards, autofire) switched off.
  The system's compendia for other GUMSHOE games move into one folder.
  To change it, choose another preset in the GUMSHOE system settings; the
  module won't override that choice. To put the compendia back, run
  `game.modules.get("sots-extras").api.gumshoe.restore()`.
- **A Swords of the Serpentine theme.** The preset makes it the default for
  GUMSHOE sheets: the night over Eversink behind a character, marble pages,
  slate banner tabs and headings, the name in an uncial face, text in
  Garamond. No book art ships. To show your own imported art behind
  character sheets, pick the image in the module setting "Sheet backdrop
  art". Any other theme can still be chosen in the GUMSHOE settings or per
  sheet.

## Requirements

- Foundry VTT 14
- The GUMSHOE system (`investigator`) 10.133 or later

## Bring your own book

This module ships code and ability names only. Rules text, descriptions and
foes come from your own copy of the book, either typed in by hand or read by
the importer (planned) from your own PDF. Anything the importer writes stays in
your world. Do not share or upload compendia built from your book.

## Plan

The first playable version is milestone 1: abilities entered by hand, Health
and Morale with thresholds and Armor or Grit, the damage roll, bands, the
party Refresh pool and one foe with a Malus pool. Milestone 2 adds the
importer for the core book. See [docs/IP.md](docs/IP.md) and
[docs/TABLES.md](docs/TABLES.md).

Where the GUMSHOE system's maintainer accepts a change (a preset, combat
math), it goes upstream instead of living here.

### Not now

None of these are built until the first playable version has been played:

- a Discord bridge
- a session dashboard
- an art pipeline
- generators beyond roll tables
- factions, Wealth and Repute, sanctums, Ancestries, sorcery spheres, the
  Triskadane deck

## Legal

Swords of the Serpentine uses trademarks and/or copyrights owned by Pelgrane
Press Ltd, which are used under the Pelgrane Press Community Use Policy. We are
expressly prohibited from charging you to use or access this content. This
module is not published, endorsed, or specifically approved by Pelgrane Press.
For more information about Pelgrane Press and their products, please visit
pelgranepress.com.

The code is under the MIT licence ([LICENSE](LICENSE)).

## Development

Node 24 or later.

```sh
npm install      # also points git at .githooks
npm run check    # lint, types, styles, validator, unit tests
npm run e2e      # Playwright against a live Foundry 14 world (see tools/e2e/env.mjs)
```
