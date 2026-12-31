# The register

`register/<book>.json` says where the importer reads each thing in the user's own PDF, and what it fills in. It holds
places and neutral keys, never what the page says. Edit it here; it fits one edition, which `pages`, `probe` and `pdfjs` check.

**Everything is found by its place. Write no pattern, no heading's wording and no phrase of a book in a register or in
`scripts/importer/`.** `npm run lint:register` holds every row and op to the shape below. A convention test refuses the rest, but for one reader by labels, `foe-text.mjs` (owner, 2026-12-24).

## Places

Points from the page's top left; `y` is a line's baseline, as `pageRuns` gives it.

| Place | Written | Means |
| --- | --- | --- |
| Box | `"box": {"x0", "y0", "x1", "y1"}` | the runs that start inside it, in reading order |
| Boxes | `"boxes": [box, box]` | one text that runs on from box to box; a box may name another `page` |
| Spot | `"page", "x", "y"` | the heading or paragraph whose first run starts there, within 2 points |
| Word | `"word": 3` or `"word": [3, 7]` | those words of the place, counted from 0, the last one included; `[3, -1]` runs to the end; `[[3, 9], [14, 20]]` is two stretches |

A line broken at a hyphen is one word. Two numbers joined by a dash ("4-6") are two words. Make a box tight first; count words only where one line holds more than one thing.

## Ops

An op is `{"op", "page"?, place, ...}`. With no `page` it reads its entry's or row's page; in a row, with no box either,
it reads the paragraph at the row's spot.

| Op | Gives |
| --- | --- |
| `text` | the words, one line a row; with `word`, those words as one line; `"whole": true` drops the hyphen that ends a line, for a narrow column that breaks words; `"split": true` also parts words at a long dash, a slash and a list number's stop |
| `name` | the words without the punctuation or brackets round them |
| `number` | the first number, without its sign; `"signed": true` keeps it, and `"minutes": true` gives a length of time in minutes. Number words count ("two", "half", "twice", "no") |
| `flag` | yes where anything is printed there |
| `pick` | the module's own key in `key`, where anything is printed there: a choice, a band, a kind |
| `bullets` | a list, an item a bullet |
| `dots` | how many dots are filled, by the ink |
| `rings`, `ring` | how many of the `of` rings that fill the box, side by side, are shaded; which one of a track is, from the hero sheet's lowest |
| `mark` | the number nearest a drawn mark |

An op that finds nothing stays blank and the import says so. Numbers are read off the page; only a special's `does`, or a `pick` where the page says "one more" in words, may say 1. A `rules` entry's `effects` rows are ready-made effects: `name` is an op, what each changes is the module's own word; one whose key begins with the book's id (`btl-effect1`) stands beside another book's list instead of giving way to it, and a beat's ask may name it. Its `montages` rows are kinds of montage: each part's `label` and `asks` are ops, `who` is the module's own word; a scene or beat names its kind in `montage`.

## Rows

Whatever a book has many of is a list, `rows`, such as `{"key": "clue12", "page": 350, "x": 54.2, "y": 118.4, "to": ["scene5"]}`:

- `key` is neutral (letters, then a number) and unique in the book. Rows and entries name each other by key.
- `id` is only for what an older release stamped otherwise: an import finds a thing by `id`, or else by `key`.
- `page`, `x`, `y` is the spot where the row's own heading or paragraph starts. The row's text runs from there to the next
  row's spot; a box of the entry with a `row` is read at that row's end. A row with `"end": true` only ends the one before it.
- Anything else is a field: an op, a key of another row, or a kind of the module's own.

| Entry | Its rows | Fields |
| --- | --- | --- |
| `chapter` | places, each a journal page | `under`: the place whose group it is listed in; `of`: it opens that place's plot hooks; `pins`: its number and spot on the chapter's `map`. A chapter's `people` are rows too, each with a `name` |
| `abilities`, `professions`, `allegiances` | a chapter's sections (`flow`), or a list's items | `ability` or `group`: the sheet's own key for it; an item's `name` and `text`, and `more` under it |
| `equipment` | gear, Spheres, poisons, sicknesses | `labels`: spots of its labelled lines, which are not text; `fields`: an op for each field of the category, or a list of them set with commas; `weapon`: `modifier`, `tags`; `ranks`: what it does to ranks and points, each a `kind` (scripts/rules/ranks-math.mjs) with `from` and `to` picks of the sheet's keys and `n` a number, `low` for low Repute |
| `weapons` | a table's rows | `fields`, `tags`, `ranges` (a pick a band), `thrown` (a pick of the farthest) |
| `specials` | what foes can do | `name`, `cost`, `text`, `does`, `uses` |
| `foes` | stat blocks | see below |
| `standins` | foes another book prints, blank here | `of`: that book's stamp for it; `name` and `at` (its page there), ops |
| `tables` | tables to roll on | `name`, an op; `rows`, each `from`, `to` and `text` |
| `art` | none: one picture | Stored art by its `width` and `height`, with a `crop`; drawn art by its `cut` of the page, `drawn` for its lines without the paper and words, `spread` over two pages. `use` says where it goes, `foe`, `npc`, `hero` whose portrait it is, `faction` the Allegiance it shows one of, `cell` the rules table's cell it goes in, `look` the picture of the Style window it is too, `of` the row (`item`, or `foe` for a Profession's figure) or the journal (`ribbon`, `picture`) it is for; a `picture` with no `of` goes in the book's Rules pictures. `spare`: only in the picture picker |
| `adventure` | scenes, beats and clues, in the order printed, told apart by `is` | see below |

**A stat block** has `boxes`, the parts of the pages it fills (they leave the running text), and an op for each thing it prints: `fields`, then the lists `attacks`, `specials`, `pools` and `notes`. A special names its row in the `specials` entry. What it does is `does`: the module's own `stat` and `lasts`, with `n` an op, or the foe's own `"health"`, `"morale"` or `"modifier"`. `one` marks one person, not a sort; `many` how many its fight brings (`n`, `perHero`), `called` its name then. `guise` is the name its token shows while it is disguised. `forms` holds its other shapes, each a block of its own, and `as` what the first is called. `alt` is a Threshold, Armor or Grit it has at times (`n`, `when`, and `bonus`, its attack's own meanwhile). `ends` is what ends it besides its Health and Morale: its `name`, the `hit` that breaks it, and `maneuver` where one may.

**An adventure** is one entry each, however many a book has. Its rows say what they are in `is`: `scene` (`n`, `kind`, `ins` and `outs`, the scenes before and after it, and `foes`, those whose stat blocks stand elsewhere), `beat` (a room is a `place` with a `name` and `note`), `clue`, `foe` (a stat block's heading), `reveal` (what the scene reveals), `skip` (a sidebar or a map's lettering), `text` (the paragraph where the beat's prose goes on after a sidebar or a stat block; `back` names the beat, where the sidebar is a beat itself; on a `foe` it is the beat whose fight that is, so a beat put in later leaves the fight its name and id) and `end` (a chapter that is no scene). A `foe` and a `skip` say in `takes` how many paragraphs under them are their own; the import names one that takes more or fewer, as prose of the scene may have gone with it. A clue has `finders`, each a `name` matched whole with an ability's, its group's or an Allegiance's name, or a `pick` of the sheet's key where the book words it another way; `general` where anyone finds it; `under` and `nth`, its beat and its place in that beat's list, where its spot is not known; `core`, `note`, `text` and `gm`, ops; `after`, the clue it follows; `to`, where it leads; `meant`, the `hero` entries it is for; and `costs`, dice of `health` and `morale`. An `npc` or `start` entry names its `adventure`, and a `start` with a `scene` holds the questions that scene opens with; its `needed` says which of them (`nth`, from 1) an answer returns from. A `questions` entry has an adventure's open questions, which one scene settles and another needs: `name`, an op, and `options` the book suggests, ops; `who` settles it, the `table` or the `heroes`, or the GM where it is not said; `asked`, the scene it is settled in, none before play; `returns`, the scenes and clues that need the answer; `critical`, where the adventure cannot go on without it. A scene may also say what `starts` it with no lead; a scene or a beat, how `many` of a foe it brings (`n`, `perHero`), a beat's `foes` being a fight of its own, or one for each where they come `apart`; each has the `tables` rolled in it, and a beat a `grid`, a printed table's cells, `either` where it is another ending in place of the beat before it, and `asks`, the tests or points it wants of the heroes (`kind`, `keys`, picks of the sheet's abilities, what each kind needs, the effect it `leaves`, and `against`, the `foe` row that effect holds against). The entry itself may have `rewards` (`page`, and `rows` of a `kind`, `n`, `name` and `when`, and `one` where the heroes share it), `maps` (an `art` entry with a `cut`, its `scenes`, its `rooms`, whose `x`, `y` is where the number stands and whose `beat` is the beat that tells of the same place, `null` where the text has none, and the `ways` between them, which may need clues) and `boxes` that are no text. Its `flow` may set right what the page's look tells wrong: `breaks`, spots where a paragraph starts, and `joins`, where one runs on.

A `layout` is measured once and shared by pages that look the same: `at` is where its first label stood, and each entry's
own `at` where that label stands on its page. What such a page sets in its own way, as a hero's gear, is the entry's `fields`.
Measure with the pdf.js named in `pdfjs`. `npm run register:format` writes one row or op a line, so changes merge.
`register/web/` holds online articles, a place being a `"block"` of text counted from 0. An article may also give `rules` (numbers by rules key), `extras` (Professions, abilities, Talents, tables) and, with `journal`, its text. `adventure` holds its `rows` and `people` as a book's, the blocks of its `text` and those to `omit`; `away` its foes a book prints (`of`, `name`), `rewards` rows as a book's, `questions` as the rows of a book's.
