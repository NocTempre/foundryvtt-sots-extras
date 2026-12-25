# Swords of the Serpentine: Extras

An unofficial Foundry VTT module that adds table aids for *Swords of the
Serpentine* to the official GUMSHOE system (package `investigator`).

![The importer's report: what each book and site brought in](docs/promo/importer.png)

The [user guide](https://noctempre.github.io/foundryvtt-sots-extras/) shows how
to use it, with pictures.

Free to install and play. The source is public to read, not open source: see
[LICENSE](LICENSE).

**What it does:**

- **An importer** that reads your own PDFs of the core book and of three books
  of adventures, in any combination, and the free articles online: rules values
  and tables, heroes and foes, scenes and clues, gear, Spheres, maps, and
  journals of the books' text and art. Everything it fills in can also be typed
  by hand.
- **Hero and foe sheets** laid out like the game's own blank character sheet:
  circles to mark, tests, spends, attacks and damage from the sheet, Talents,
  Allegiances, Corruption, advancement, Lifestyle and a journal. A click rolls;
  a right click opens every number to change first.
- **Making a hero** a step at a time, with a check on each step and the lists
  from your own books to pick from.
- **A Stage Manager** over Foundry's own scenes: the GM runs an adventure scene
  by scene, with its parts, clues, handouts and cast; players see what the GM
  presents and the leads they have found.
- **Fights** as a row of portraits with turn passing, damage applied from chat
  cards, Health and Morale bands, and Refresh tokens. With the core book in,
  a range map for each hero, cover, weapons, wards, teamwork, foes' specials and
  waves of Mooks join them.
- **Quick references**, opened from the left-hand controls as windows to drag
  about: Difficulty, Health, Morale and Corruption, and many more once the core
  book is in.
- **Tools for the GM**: contests, chases and races, falls, fire and cold, poisons
  and diseases, travel montages, the spirit world, and one window for what a rest
  or the end of an adventure gives the party.
- **Official character sheets**: a hero is saved on your own blank sheet, and a
  filled-in sheet is read back.
- **One look, yours to set**: colours, icons, paper, shapes and fonts in the
  GM's Style window.
- **The GUMSHOE system set up for the game**: a preset and a sheet theme,
  applied the first time a GM loads the world. To change it, pick another
  preset in the GUMSHOE system settings; the module won't override that.
  `game.modules.get("sots-extras").api.gumshoe.restore()` puts the system's
  compendia for other games back where they were.

## Bring your own book

This module ships code and the names printed on the blank character sheet.
Everything else (rules text, values, other names, descriptions, foes, art)
comes from your own copy of the book, either typed in by hand or read by the
importer from your own PDF. Anything the importer writes stays in
your world. Do not share or upload compendia built from your book.

## Where to get the books

- ***Losing Face***, a complete adventure, is free (pay what you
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

The importer reads all of these, each on its own or together. A foe that an
adventure only names waits blank until the core book is imported.

## Install

1. On Foundry's setup screen, open **Game Systems**, choose **Install
   System**, search for **GUMSHOE** and install it.
2. Open **Add-on Modules**, choose **Install Module**, paste this address into
   **Manifest URL** and choose **Install**:

   ```text
   https://github.com/NocTempre/foundryvtt-sots-extras/releases/latest/download/module.json
   ```

3. Create a world on the GUMSHOE system and launch it. In **Game Settings**,
   **Manage Modules**, turn on **Swords of the Serpentine: Extras**. Say yes
   when Foundry offers the module it needs for its icons,
   [game-icons-net](https://foundryvtt.com/packages/game-icons-net).
4. To bring in a book, open the **Compendium Packs** tab, choose **Import
   books** at its foot and pick your own PDF of it.

Updates arrive through **Add-on Modules**, **Update All**.

### Requirements

- Foundry VTT 14
- The GUMSHOE system (`investigator`) 10.133 or later
- For importing only: your own PDF of any of the books above
