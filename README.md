# Swords of the Serpentine: Extras

An unofficial Foundry VTT module that adds table aids for *Swords of the
Serpentine* to the official GUMSHOE system (package `investigator`).

**What it does:**

- **Hero and foe sheets** laid out like the game's own blank character sheet:
  circles to mark, tests, spends, attacks and damage from the sheet, Talents,
  Allegiances, Corruption, advancement and a journal.
- **A scene screen** over Foundry's own scenes: the GM runs an adventure scene
  by scene, with its clues, beats, handouts and cast; players see what the GM
  presents and the leads they have found.
- **Fights** as a row of portraits with turn passing, damage applied from chat
  cards, Health and Morale bands, and Refresh tokens.
- **Quick references**, opened from the left-hand controls as windows to drag
  about: Difficulty, Health, Morale and Corruption.
- **An importer** that reads the free adventure *Losing Face* from your own
  PDF: its rules values, heroes, foes, scenes, clues and art. Everything it
  fills in can also be typed by hand.
- **The GUMSHOE system set up for the game**: a preset and a sheet theme,
  applied the first time a GM loads the world. To change it, pick another
  preset in the GUMSHOE system settings; the module won't override that.
  `game.modules.get("sots-extras").api.gumshoe.restore()` puts the system's
  compendia for other games back where they were.

## Install

1. On Foundry's setup screen, open **Game Systems**, choose **Install
   System**, search for **GUMSHOE** and install it.
2. Open **Add-on Modules**, choose **Install Module**, paste this address into
   **Manifest URL** and choose **Install**:

   ```text
   https://github.com/NocTempre/foundryvtt-sots-extras/releases/latest/download/module.json
   ```

3. Create a world on the GUMSHOE system and launch it. In **Game Settings**,
   **Manage Modules**, turn on **Swords of the Serpentine: Extras**. For icons
   on the sheets, also install and turn on
   [game-icons-net](https://foundryvtt.com/packages/game-icons-net).
4. To play *Losing Face*, open the **Compendium Packs** tab, choose **Import
   books** at its foot and pick your own PDF of the adventure.

Updates arrive through **Add-on Modules**, **Update All**.

### Requirements

- Foundry VTT 14
- The GUMSHOE system (`investigator`) 10.133 or later
- For importing only: your own *Losing Face* PDF

### From source

A clone has no compiled compendium until it is built. Clone it into Foundry's
`Data/modules` under the module's own name:

```sh
git clone https://github.com/NocTempre/foundryvtt-sots-extras.git sots-extras
cd sots-extras
npm install
npm run build:packs
```

## Where to get the books

- ***Losing Face***, the adventure this release plays, is free (pay what you
  want) from [Pelgrane Press's page of free adventures](https://pelgranepress.com/2020/04/15/pay-what-you-want-for-free-rpg-day-adventures/).
- ***Swords of the Serpentine***, the core book, direct from
  [Pelgrane Press](https://pelgranepress.com/product/swords-of-the-serpentine/),
  where the print book comes with the PDF, or as a PDF from
  [DriveThruRPG](https://www.drivethrurpg.com/en/product/408716/swords-of-the-serpentine).
- ***Brought to Light***, four one-shots:
  [Pelgrane Press](https://pelgranepress.com/product/brought-to-light/) or
  [DriveThruRPG](https://www.drivethrurpg.com/en/product/501338/brought-to-light).
- ***Pillars Built on Sand***, a campaign:
  [Pelgrane Press](https://pelgranepress.com/product/pillars-built-on-sand/).
- Free on the web: Pelgrane's
  [articles, adventure seeds and playtest rules](https://pelgranepress.com/category/products/swords-of-the-serpentine/)
  for the game.

The importer reads *Losing Face* today. It lists the other books too, stamped
Coming Soon, each with a link to buy it.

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
  adventure, and turns on the automation its rules allow. Released.
- **Phase 2 and later:** the core book, then each further book or web post,
  each optional and combinable.

See [docs/IP.md](docs/IP.md) and [docs/TABLES.md](docs/TABLES.md).

### Not now

None of these are built until Losing Face has been played on the module:

- a Discord bridge
- generators beyond roll tables

## Legal

This is an unofficial, free fan project. It is not published, endorsed or
approved by Pelgrane Press. *Swords of the Serpentine*, *Losing Face* and
GUMSHOE are names belonging to [Pelgrane Press Ltd](https://pelgranepress.com),
used here only to say what the module works with.

The module ships none of their books' text, art, rules values or PDFs. The
importer reads your own copy on your own machine, and what it reads stays in
your world.

The module's own code is under the MIT licence ([LICENSE](LICENSE)), which covers
nothing of Pelgrane's. The fonts in `fonts/` are under the SIL Open Font License,
included beside them.

## Development

Node 24 or later.

```sh
npm install      # also points git at .githooks
npm run check    # lint, types, styles, validator, unit tests
npm run e2e      # Playwright against a live Foundry 14 world (see tools/e2e/env.mjs)
```
