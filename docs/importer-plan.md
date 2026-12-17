# Importer plan (Phase 1)

The importer reads the user's own PDF and writes the book's content into the
world: names behind the neutral keys, rules values, Allegiances, pregens,
foes, the adventure and its art ([IP.md](IP.md)). Losing Face is the baseline
import; every other book is optional and combinable. The frame is reused from
the acks-extras importer and styled for SotS. Delete this file when the
importer lands.

## Scene map

The GM always gets a scene map. When the book prints a plot map, the
importer attaches it beside the generated one; otherwise the generated map is
the only one.

The map is generated from each scene header's lead-in and lead-out lines.

| Case found in the books | Rule |
|---|---|
| Headers in two layouts: separate heading lines, or one run-on line | The parser reads both |
| Both ends name a link | Solid arrow |
| Only one end names it (LF Scene 2 lists 3 as a lead-out; Scene 3 omits 2 as a lead-in) | Arrow drawn, faded |
| A lead that holds only under a condition | Dashed arrow |
| A scene with no lead lines (LF Scene 5, some Brought to Light scenes) | Linked in book order and flagged for the GM to check |
| Many cross-links (a dense investigation) | Hub layout instead of a chain |

Owner ruling, 2026-12-17: the GM must have a scene map, generated when the
book has none.

Shipped: an `adventure` entry (`flow`: page range, column split, body top
and bottom, heading heights; `leads`: the scene, lead-in and lead-out
patterns) becomes a GM-only journal, the map first as an SVG in the world's
own folder, then a page a chapter. Statblock lines leave the text and the
foe's heading links its actor. Not yet: the hub layout, conditional
(dashed) leads, and attaching a printed plot map.

## Register (shipped per book)

`register/<book>.json`, one per book, written before any row:

| Key | Shape | Holds |
|---|---|---|
| `schema` | `"sots-register/1"` | The op set below, frozen per version |
| `pdfjs` | `"6.5.438"` | The pdf.js the boxes were measured with: Foundry's own, served at `scripts/pdfjs`. A different version refuses with a message |
| `book` | `{id, label, pages, probe}` | `probe`: `{page, box, text}`, a short title read off one page. Book titles may show in the importer (IP.md) |
| `layouts` | `{<name>: {anchor, fields}}` | Optional. A form printed on many pages (the pregen sheet). `anchor`: `{text, x, y}`, a label whose position on each page moves every box by the same amount |
| `entries` | `{<key>: {kind, page, fields}}` or `{kind, page, layout}` | Keys are neutral (`foe1`, `hero1`), `kind` (`foe`, `hero`, `allegiances`) names the document it becomes. Allegiances go in a world compendium of their own book's (one a book, never shared), which the sheet's Allegiance rows link to |
| `fields` | `{<field>: op}` | One op per field the document takes |

Ops, all over the text runs inside a box (`{x0, y0, x1, y1}` in points from
the page's top left), joined into lines by baseline:

| Op | Returns | Extra keys |
|---|---|---|
| `text` | The box's text, one line per row | none |
| `value` | The first number `pattern`'s group 1 matches, or a miss | `pattern` |
| `flag` | Whether `pattern` matches | `pattern` |
| `mark` | The number printed nearest a drawn mark (`text`, such as a ring) on its line | `text` |
| `bullets` | A bulleted list read across `boxes` in order, one item a bullet, wrapped lines joined | `boxes` instead of `box` |
| `dots` | The filled dots in the box, read off a picture of the page (ink darker than the red outlines) | none |

A miss never writes a default: the field stays blank and the import reports
it. The lint (`tools/lint-register.mjs`, part of `npm run check`) holds every
string to 60 characters and every key to this table, so no book prose ships.
