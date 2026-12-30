# Style guide

How every sheet, card, board and window of the module looks and works. This
site follows it too. Read it before a mockup or a change to a screen, and build
from the shared parts below.

## Colour

- Take each colour from its row in the [Style window](style-window.md): `var(--sots-extras-c-foe)` in a style, `paletteColor("foe")`, `groupColor("Social")` or `itemColor(ability)` in a script. A colour no row marks, such as the paper, has a name in `styles/values.css`, the one file a colour is written in; add a new one there only when none fits, and work it out from the row it goes with, so it follows that row's change.
- Give one colour one meaning, the same on every screen. A new meaning gets a new row, in the colour the core book prints it or its chapter in, and clear of every other. Never let two meanings look alike, even where a name or an icon tells them apart: at least 10 between them by CIEDE2000, and at least 5 as red-, green- and blue-blind readers see them, both as marks and as window frames (`apart` in `scripts/style/style-math.mjs`). Where two clash, move the one with less behind it: a colour from the book almost never, and then to a shade the book prints for it; one people already link with its meaning as little as it can; any other freely, in its own family where possible. The darker states of Health and Morale are shades of one meaning, only ever on their own track, and stay out of this.
- Put colour on shapes: pips, tokens, icons, banners. Words are ink, text or cream; only page links and the names and numbers of Health, Morale, foes and heroes take their own colour.
- Make every page of a book a link to that page of the PDF, underlined, in `link`, changing colour under the pointer. `scripts/importer/page-links.mjs` makes them all: write the page as text with the book's short name, as in "SotS p. 12", never in a tooltip or a button.
- Give every row an icon of its own, no two alike, beside its colour in the table. It marks what can be pressed or what stands for a whole group: a title bar, a heading, a tag, a button; never each row under a heading that has it, a pip, or running text. Never write in `turn`, `refresh`, `wealth`, `uses`, `temporary` or `spirit` on paper, and write on any row’s colour in `var(--sots-extras-on-<key>)`, light or dark by contrast. On paper `uses` and `temporary` have a 1.2px outline in the text colour; a spent one is a ring with one stroke through it. `spirit` is a ring, a frame or a square tab, never a disc, with a 1px line round it on paper. `lifestyle` is a ring round a pip in the colour of what pays, never a disc: filled while reserved, a dot once spent, always at the left. A point bought with Malus keeps its ability's colour and has a ring in `foe`, spent or not, on a pip and on a token of the stack alike. A Favor or a Grudge, gone once used, is a pip in `uses` with a ring in `ally` or `enemy`. Every ring round a pip is `.sots-pip.is-ringed`, its colour in `--sots-extras-ring`.

| Row | What it marks |
| --- | --- |
| `health` `health1` `health2` `health3` | Health, and its darker shade in each band below the top |
| `morale` `morale1` `morale2` `morale3` | Morale, the same way |
| `hero` `ally` | Heroes; an Allegiance for them |
| `foe` `enemy` | Foes and all their points; an Allegiance against the heroes |
| `social` `sentinel` `thief` `sorcerer` `warrior` `general` | The ability groups, in the ability groups table |
| `corruption` `ancestry` `talent` `advance` `temporary` `spirit` `sanctum` | Corruption, what an Ancestry gives, the Talent ring, Advancement points, temporary ranks and the hourglass that marks them, a spirit (the frame), the spirit world (the name band) and what a ghost carries, the party's sanctum: its points, and the ring round those it lends |
| `wealth` `lifestyle` `refresh` `uses` | Wealth and items; the points that pay for a Lifestyle; Refresh tokens; anything with a number of uses, What is Best in Life? included |
| `turn` `ink` `good` `link` `bar` | Whose turn it is and what is live on the stage; headings, borders and main buttons; good news; a page of the book; a window about nothing else here |

## Shared parts

| To show | Use | How |
| --- | --- | --- |
| The points of a pool | Pips: `pipsHtml` in `scripts/sheet/pips.mjs`, `.sots-pip` | Never a bar. Filled is there, dashed is about to be spent, a dot is spent, an empty ring is room to grow. One size on a screen, ten to a line, five where a column is too narrow for ten, the count beside a row of more than ten |
| Health and Morale | `.sots-tpip` on a sheet, `.sots-bubble` on a card, with `data-shades` and `data-band`; `trackColor` in `scripts/sheet/foe-card.mjs` for a lone number | Bright at the top, darker in each band below |
| A pool as one number, on a small card | The round token, `.sots-coin` | A flat circle with the number on it: no rim, shine, shadow or oval. What cannot be spent, such as Alertness, is a plain +1 or −1 |
| Points to spend, a foe's included | The stack: `stackHtml` in `scripts/sheet/stack.mjs`, `pointsRow` on a board; the party's own in `scripts/sheet/refresh-stack.mjs` | Wherever a window shows or asks for points, in that pool's colour; a number box may stand beside it (`stackField` in `scripts/sheet/board-parts.mjs`), never in its place. + and − change the pile, a click on the pile rolls |
| A value taken from a table | The pick list: `pickField` in `scripts/pick.mjs` | Off first, Custom with its own name and number last |
| A roll | A click rolls, a right click opens the board: `scripts/sheet/board-parts.mjs` | The card shows every value that went in; the board lets each be changed, for one roll or saved |
| A control that can't be changed now | The lock: `{{#sotsLock}}` in a template, `lockHtml` or, for lines of a pick list, `hold` in `scripts/locks.mjs` | The same control in the same place, greyed, its answer still marked, a few words of why beside it. The GM changes it with a right click or its lock; it then says “by hand”, and the same button puts it back |
| Threshold, Armor and Grit | `.sots-statbox` | The sheet's box, everywhere |
| An icon | `sotsIcon` in a template, `iconHtml` in a script | From the row's own icon in the tables, on a disc of its colour with a line in the text colour; without the disc (`bare=true`) where the ground is that colour already |
| Anything of a foe a player might see | `seesFoe` in `scripts/rules/sees.mjs` | Ask it before drawing |

## Windows

- A window with something of the game to go back to and edit, an object or a holder of objects in play, has a frame: a hero, a foe, a party, an ability, a clue, an origin, a journal; the Chase, the Contest, the clue manager. The Stage Manager stands in for the canvas and is no window, so none of this is about it: its pen stands beside the name of the part on show. Off, the scene is run; on, what it holds is changed, each thing where it is read. Any other window has none, even one that asks about an object: a question, a quick reference (a rules lookup, such as a book’s table), a tool or its settings. What shows how things stand, in the world or in play, is no reference and no window of its own: build it into the page where it is used. Give a window without a frame the class `sots-loose` (a board has it already): its name is a header on the page, and only an x stands beside it, while it is pointed at. It moves by any space that takes no press, its words are picked by a double click, and it opens whole, since it can’t be sized. A reference ends in its source, a question in its row of buttons. A quick reference opens to be read; the GM’s right click on its button opens what its page shows to be edited.
- Give a window the class `sots-extras` and its own, added to the list at the top of `styles/sheet.css`, which sets the paper, ink and text. Its frame is `styles/frame.css` alone: the colour of what the window is about, neutral for a tool, one edit pen (`WithPen` in `scripts/frame.mjs`, `WithItemPen` in `scripts/pen.mjs` for an item) on every object that shows something to read, off until pressed unless the thing was only just made, close last, a corner to size it by. The window says in its `bar` (`scripts/bar.mjs`) what stands in the title bar: the picture, the name, typed there in a frame while it may be edited, and whose or what kind it is; no page has a head of its own or says the name again. A `scene` in it makes the taller bar, for what has no single body, such as a party: the picture across it, the name on a solid strip of the bar’s colour. One that asks something is a board: the classes `sots-extras sots-roll-dialog sots-board`, with `boardHead` for its title bar. Foundry's journal wears the frame too, in look alone: `styles/journal.css`.
- Build a sheet's page from `.sots-page`, a box with one cut corner from `.sots-box`, a section's notched head from `.sots-banner`. A chat card is `.sots-chat`; anything of a foe takes the foe colour as its ink.
- Fill one button, the one the window is for, and outline the rest. Give each action one button and each fact one place. Nothing stands on a portrait: a card's buttons have a row under it, a mark or a count goes before the name. Over the tabs stand the picture, the name and the figures used in play, nothing else; a notice stands on the page it belongs to. Up to seven pages are tabs in one row, more stand in groups down the side.
- Fill what is picked or open with ink, its words in cream: a tab, a switch, a level. Over the dark scene, fill it with the light text colour, its words in `night`, since a style may turn the ordinary text pale. Never mark it with a thicker frame. A dashed line is what is not there: empty, about to go, or drop here. What the players do not know has the eye and its word, `{{> sotsUnseen}}`. What cannot be pressed now is grey, and says why. A dark pip on the fill gets a cream edge. An open dropdown takes its ground and words from `styles/frame.css` alone.
- Write text in `var(--sots-extras-serif)` and titles in `var(--sots-extras-display)`, never a font by name. Check a layout in both [fonts](fonts.md): Foundry's letters run wider.
- Take space, corners, lines, banners and sizes of lettering from `styles/values.css`, by the name nearest in size; a button, a field or a card has Foundry’s small round corner, `corner-4`, and controls joined in one bar have it at the bar’s ends alone; size anything else in `rem`. A window opens at one of the sizes in `scripts/window-size.mjs`, where the smallest it can be made and the drawers’ width are too, and draws its tabs with `{{> sotsTabs}}`. It fits a 1366 by 768 screen with nothing cut off, cramped or left empty. A window that mirrors a web tool’s page follows that page’s layout instead, even against these rules; its colours and icons are still ours. Let every page stand whole, with no scroll bar, at the size its window opens at and at its smallest. Only a list with no natural end scrolls, alone: mark it `data-endless` in its template, never one inside another. `scripts/frame.mjs` measures each page and holds the window no smaller. Where a page is too tall, group it anew, then fold away what is seldom used, then split it into two tabs. The hero sheet a player sets to show whole scrolls as one page.
- Let every list be added to, removed from and reordered. Use Foundry's own tools before making one.

## See the parts

1. Open the **Actors** sidebar tab. Press **Example hero**. Open the **General** tab. You see **General Abilities**.

   ![Pips, the Health and Morale tracks, boxes and banners on a hero sheet](shots/style-sheet.png)
2. Right-click **Athletics**. Press **+**.

   ![The banner, the points and their stack, and the one filled button on a roll’s board](shots/style-board.png)
