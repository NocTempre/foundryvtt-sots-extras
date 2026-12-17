# Swords of the Serpentine: Extras

An unofficial Foundry VTT module that adds table aids for *Swords of the
Serpentine* to the official GUMSHOE system (package `investigator`).

**Status:** early. What it does today:

- **GUMSHOE tailored for SotS.** The module adds a "Swords of the Serpentine"
  preset to the GUMSHOE system and applies it the first time a GM loads the
  world: the sheet's ability groups as investigative categories, Warfare, Sway
  and Sorcery as combat abilities, Health and Morale Thresholds, Armor and
  Grit, turn-passing initiative, NPC combat bonuses, and every other game's
  rules (Stability, Sanity, Bonds, Trauma, Network, cards, autofire) switched
  off. The system's compendia for other GUMSHOE games move into one folder.
  To change it, choose another preset in the GUMSHOE system settings; the
  module won't override that choice. To put the compendia back, run
  `game.modules.get("sots-extras").api.gumshoe.restore()`.
- **A Swords of the Serpentine theme.** The preset makes it the default for
  GUMSHOE sheets: a night city behind a character, flat pale pages, slate
  banner tabs and headings, the name in an uncial face, text in Garamond. No
  book art or texture ships. To show your own imported art behind character
  sheets, pick the image in the module setting "Sheet backdrop art". Any
  other theme can still be chosen in the GUMSHOE settings or per sheet.

## Requirements

- Foundry VTT 14
- The GUMSHOE system (`investigator`) 10.133 or later

## Bring your own book

This module ships code and the names printed on the blank character sheet.
Everything else (rules text, values, other names, descriptions, foes, art)
comes from your own copy of the book, either typed in by hand or read by the
importer from your own PDF. Anything the importer writes stays in
your world. Do not share or upload compendia built from your book.

## Plan

- **Phase 0, enter, roll, track:** a hero sheet laid out like the blank
  character sheet, the abilities it prints, test and damage rolls, and every
  track and counter, with no import. The table interprets results.
- **Phase 1, Losing Face:** the importer reads your own copy of the free
  adventure and its web pages, and turns on the automation its rules allow.
  Ends with a played session.
- **Phase 2 and later:** the core book, then each further book or web post,
  each optional and combinable.

See [docs/IP.md](docs/IP.md) and [docs/TABLES.md](docs/TABLES.md).

### Not now

None of these are built until Losing Face has been played on the module:

- a Discord bridge
- a session dashboard
- generators beyond roll tables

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
